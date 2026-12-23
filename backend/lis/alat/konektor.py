"""Satu baris tabel `alat` -> jalur fisik (TCP server/klien, serial, folder) + protokolnya.

Port dari src/connector.js dan src/transport.js. Setiap pesan masuk dicatat mentah dulu (tidak pernah hilang,
bisa diproses ulang dari menu Alat), lalu di-parse dan disimpan. Pesan dalam satu sambungan diproses berurutan.
"""
import asyncio
import ipaddress
import logging
import socket
import threading
import time
from collections.abc import Callable
from dataclasses import astuple, dataclass
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy import update

from lis.alat.astm import AstmLink, balasan_query, parse_astm
from lis.alat.hl7 import MllpLink, buat_ack, parse_hl7
from lis.alat.profil import profil_untuk
from lis.alat.simpan import daftar_kerja, proses_pesan
from lis.core.audit import catat_audit
from lis.core.db import SessionLocal
from lis.models import Alat, InstrumentMessage

log = logging.getLogger("lis.alat")
JEDA_ULANG = 5.0  # detik sebelum menyambung ulang (TCP klien/serial)


@dataclass(frozen=True)
class KonfigAlat:
    id: int
    nama: str
    protokol: str
    koneksi: str
    host: str | None
    port: str | None
    bidirectional: bool
    profil: str | None
    ip_diizinkan: str | None = None

    @classmethod
    def dari(cls, a: Alat) -> "KonfigAlat":
        return cls(a.id, a.nama, a.protokol, a.koneksi, a.host, a.port, a.bidirectional, a.profil, a.ip_diizinkan)

    def boleh(self, ip: str | None) -> bool:
        """IP pengirim termasuk daftar yang diizinkan (daftar kosong = semua boleh)."""
        if not self.ip_diizinkan:
            return True
        try:
            alamat = ipaddress.ip_address(ip or "")
        except ValueError:
            return False
        if alamat.version == 6 and alamat.ipv4_mapped:
            alamat = alamat.ipv4_mapped
        return any(alamat in ipaddress.ip_network(x.strip(), strict=False)
                   for x in self.ip_diizinkan.split(",") if x.strip())

    @property
    def hl7(self) -> bool:
        return self.protokol == "HL7"

    def kunci(self) -> tuple:
        return astuple(self)


class Konektor:
    def __init__(self, cfg: KonfigAlat, host_dengar: str = "0.0.0.0", poll_folder: float = 3.0):
        self.cfg = cfg
        self.host_dengar = host_dengar
        self.poll_folder = poll_folder
        self.status, self.ket = "MATI", ""
        self.port: int | None = None
        self._tugas: set[asyncio.Task] = set()
        self._server: asyncio.Server | None = None
        self._writer_aktif: set[asyncio.StreamWriter] = set()
        self._henti = asyncio.Event()
        self._antre = 0
        self._diam = asyncio.Event()
        self._diam.set()
        self._log = logging.getLogger(f"lis.alat.{cfg.id}")

    # ------------------------------------------------------------------ status
    def _status(self, status: str, ket: str) -> None:
        if (status, ket) == (self.status, self.ket):
            return
        self.status, self.ket = status, ket[:255]
        self._log.info("%s: %s %s", self.cfg.nama, status, ket)
        self._latar(self.tulis_status())

    async def tulis_status(self) -> None:
        try:
            async with SessionLocal() as db:
                await db.execute(update(Alat).where(Alat.id == self.cfg.id).values(
                    status_koneksi=self.status, status_ket=self.ket, status_waktu=datetime.now(timezone.utc)))
                await db.commit()
        except Exception as e:  # database sesaat tidak bisa dihubungi: status ditulis lagi di denyut berikutnya
            self._log.warning("Gagal menulis status alat %s: %s", self.cfg.nama, e)

    def _latar(self, coro) -> asyncio.Task:
        t = asyncio.create_task(coro)
        self._tugas.add(t)
        t.add_done_callback(self._tugas.discard)
        return t

    # ------------------------------------------------------------------ siklus hidup
    async def mulai(self) -> None:
        k = self.cfg.koneksi
        if k == "TCP_SERVER":
            self._server = await asyncio.start_server(self._klien_masuk, self.host_dengar, int(self.cfg.port or 0))
            self.port = self._server.sockets[0].getsockname()[1]
            self._status("MENUNGGU", f"Menunggu alat di port {self.port}")
        elif k == "TCP_CLIENT":
            if not self.cfg.host or not self.cfg.port:
                raise ValueError("Koneksi TCP_CLIENT butuh host dan port alat")
            self._latar(self._klien_keluar())
        elif k == "SERIAL":
            self._latar(self._serial())
        elif k == "FOLDER":
            if not self.cfg.host:
                raise ValueError("Koneksi FOLDER butuh path folder di kolom host")
            self._latar(self._folder())
        else:
            raise ValueError(f"Jenis koneksi {k} tidak dikenal")

    async def berhenti(self) -> None:
        self._henti.set()
        if self._server is not None:
            self._server.close()
        for w in list(self._writer_aktif):
            w.close()
        if self._server is not None:
            await self._server.wait_closed()
        await self.tunggu_diam()
        for t in list(self._tugas):
            t.cancel()
        await asyncio.gather(*self._tugas, return_exceptions=True)
        self.status, self.ket = "MATI", "Layanan interfacing berhenti"
        await self.tulis_status()

    async def tunggu_diam(self, batas: float = 10) -> None:
        """Tunggu sampai semua pesan yang sudah diterima selesai diproses."""
        await asyncio.sleep(0.05)
        await asyncio.wait_for(self._diam.wait(), batas)

    # ------------------------------------------------------------------ sesi (satu sambungan fisik)
    def _sesi(self, tulis: Callable[[bytes], None]) -> Callable[[bytes], None]:
        antre: asyncio.Queue = asyncio.Queue()
        if self.cfg.hl7:
            link = MllpLink(tulis)
        else:
            link = AstmLink(tulis)
            link.on_peringatan = lambda w: self._log.warning("%s: %s", self.cfg.nama, w)

        def masuk(teks: str) -> None:
            self._antre += 1
            self._diam.clear()
            antre.put_nowait(teks)

        link.on_pesan = masuk

        async def pekerja():
            while True:
                teks = await antre.get()
                try:
                    await (self._tangani_hl7 if self.cfg.hl7 else self._tangani_astm)(teks, link)
                except Exception:
                    self._log.exception("%s: gagal memproses pesan", self.cfg.nama)
                finally:
                    self._antre -= 1
                    if self._antre == 0:
                        self._diam.set()

        self._latar(pekerja())
        return link.feed

    async def _baca(self, reader: asyncio.StreamReader, feed: Callable[[bytes], None]) -> None:
        while not self._henti.is_set():
            data = await reader.read(4096)
            if not data:
                return
            feed(data)

    async def _klien_masuk(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        asal = writer.get_extra_info("peername")
        if not self.cfg.boleh(asal[0] if asal else None):
            writer.close()
            self._log.warning("%s: sambungan dari %s ditolak (bukan IP alat yang diizinkan)", self.cfg.nama,
                              asal[0] if asal else "?")
            self._latar(self._catat_tolak(asal[0] if asal else None))
            return
        sock = writer.get_extra_info("socket")
        if sock is not None:
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
        self._writer_aktif.add(writer)
        self._status("TERHUBUNG", f"Tersambung dari {asal[0]}:{asal[1]} (port {self.port})" if asal else "Tersambung")
        try:
            await self._baca(reader, self._sesi(writer.write))
        except (ConnectionError, asyncio.CancelledError):
            pass
        finally:
            self._writer_aktif.discard(writer)
            writer.close()
            if not self._writer_aktif and not self._henti.is_set():
                self._status("MENUNGGU", f"Menunggu alat di port {self.port}")

    async def _catat_tolak(self, ip: str | None) -> None:
        try:
            async with SessionLocal() as db:
                await catat_audit(db, None, "ALAT_SAMBUNGAN_DITOLAK", "alat", self.cfg.id,
                                  {"alat": self.cfg.nama, "ip": ip}, ip=ip)
                await db.commit()
        except Exception as e:
            self._log.warning("Gagal mencatat sambungan yang ditolak: %s", e)

    async def _klien_keluar(self) -> None:
        tujuan = f"{self.cfg.host}:{self.cfg.port}"
        while not self._henti.is_set():
            try:
                reader, writer = await asyncio.wait_for(
                    asyncio.open_connection(self.cfg.host, int(self.cfg.port)), 10)
            except (OSError, TimeoutError) as e:
                self._status("TERPUTUS", f"Gagal menyambung ke {tujuan}: {e or 'timeout'}; dicoba lagi")
                await self._tidur(JEDA_ULANG)
                continue
            self._writer_aktif.add(writer)
            self._status("TERHUBUNG", f"Tersambung ke alat {tujuan}")
            try:
                await self._baca(reader, self._sesi(writer.write))
            except ConnectionError:
                pass
            finally:
                self._writer_aktif.discard(writer)
                writer.close()
            if not self._henti.is_set():
                self._status("TERPUTUS", f"Sambungan ke {tujuan} terputus; dicoba lagi")
                await self._tidur(JEDA_ULANG)

    async def _serial(self) -> None:
        """Port serial RS-232/USB. Kolom port: '/dev/ttyUSB0@9600' atau 'COM3@9600' (baud bawaan 9600, 8N1)."""
        import serial

        dev, _, baud = (self.cfg.port or "").partition("@")
        loop = asyncio.get_running_loop()
        while not self._henti.is_set():
            try:
                ser = serial.Serial(dev, int(baud or 9600), timeout=0.2)
            except (serial.SerialException, ValueError, OSError) as e:
                self._status("GALAT", f"Port serial {dev} tidak bisa dibuka: {e}")
                await self._tidur(JEDA_ULANG)
                continue
            self._status("TERHUBUNG", f"Port serial {dev} terbuka ({ser.baudrate} baud)")
            feed = self._sesi(ser.write)
            putus = threading.Event()

            def baca(ser=ser, feed=feed, putus=putus):
                while not putus.is_set():
                    try:
                        data = ser.read(ser.in_waiting or 1)
                    except (serial.SerialException, OSError, TypeError):
                        break
                    if data:
                        loop.call_soon_threadsafe(feed, data)
                putus.set()

            th = threading.Thread(target=baca, name=f"serial-{dev}", daemon=True)
            th.start()
            while not putus.is_set() and not self._henti.is_set():
                await asyncio.sleep(0.2)
            putus.set()
            await asyncio.to_thread(th.join, 2)
            ser.close()
            if not self._henti.is_set():
                self._status("GALAT", f"Port serial {dev} terputus; dicoba lagi")
                await self._tidur(JEDA_ULANG)

    async def _folder(self) -> None:
        """Alat yang menaruh file hasil di folder. File diproses lalu dipindah ke 'terproses' (atau 'gagal')."""
        d = Path(self.cfg.host)
        selesai, gagal = d / "terproses", d / "gagal"
        try:
            for x in (selesai, gagal):
                x.mkdir(parents=True, exist_ok=True)
        except OSError as e:
            self._status("GALAT", f"Folder {d} tidak bisa dipakai: {e}")
            return
        self._status("TERHUBUNG", f"Memantau folder {d}")
        while not self._henti.is_set():
            for f in sorted(p for p in d.iterdir() if p.is_file()):
                if time.time() - f.stat().st_mtime < 1:  # mungkin masih ditulis alat
                    continue
                tujuan = selesai
                self._antre += 1
                self._diam.clear()
                try:
                    teks = f.read_text(encoding="latin1")
                    await (self._tangani_hl7 if self.cfg.hl7 else self._tangani_astm)(teks, None)
                except Exception:
                    self._log.exception("%s: file %s gagal diproses", self.cfg.nama, f.name)
                    tujuan = gagal
                finally:
                    self._antre -= 1
                    if self._antre == 0:
                        self._diam.set()
                f.rename(tujuan / f"{int(time.time() * 1000)}_{f.name}")
            await self._tidur(self.poll_folder)

    async def _tidur(self, detik: float) -> None:
        try:
            await asyncio.wait_for(self._henti.wait(), detik)
        except TimeoutError:
            pass

    # ------------------------------------------------------------------ penanganan pesan
    async def _catat(self, db, teks: str, arah: str = "IN", **kw) -> InstrumentMessage:
        m = InstrumentMessage(alat_id=self.cfg.id, arah=arah, payload=teks, **kw)
        db.add(m)
        await db.commit()
        return m

    async def _proses(self, db, msg: InstrumentMessage, pesan) -> None:
        try:
            alat = await db.get(Alat, self.cfg.id)
            rincian = await proses_pesan(db, alat, msg, pesan)
            await db.commit()
            if rincian:
                self._log.info("%s: %s", self.cfg.nama, msg.error_msg)
        except Exception as e:
            await db.rollback()
            msg = await db.get(InstrumentMessage, msg.id)
            msg.status_parse, msg.perlu_tindakan, msg.error_msg = "GAGAL", True, f"gagal menyimpan: {e}"[:255]
            await db.commit()
            raise

    async def _tangani_astm(self, teks: str, link: AstmLink | None) -> None:
        async with SessionLocal() as db:
            msg = await self._catat(db, teks)
            try:
                pesan = parse_astm(teks)
            except Exception as e:
                msg.status_parse, msg.perlu_tindakan, msg.error_msg = "GAGAL", True, f"parse: {e}"[:255]
                await db.commit()
                return
            if pesan.query and link is not None:
                await self._balas_query(db, pesan, link)
            await self._proses(db, msg, pesan)

    async def _balas_query(self, db, pesan, link: AstmLink) -> None:
        alat = await db.get(Alat, self.cfg.id)
        profil = profil_untuk(alat.profil, alat.protokol)
        for q in pesan.query:
            if alat.bidirectional:
                wl = await daftar_kerja(db, alat, q.kandidat)
            else:
                wl = {"ditemukan": False, "kode": [], "pasien": None}
            balas = balasan_query(q.barcode, wl["pasien"], wl["kode"], wl["ditemukan"],
                                  profil.format_tes, profil.format_spesimen, q.asli)
            ket = (f"daftar tes: {', '.join(wl['kode'])}" if wl["ditemukan"]
                   else "dua arah tidak aktif" if not alat.bidirectional else "tidak ada tes untuk barcode ini")
            out = await self._catat(db, balas, "OUT", barcode=(q.barcode or None) and q.barcode[:30],
                                    status_parse="OK", error_msg=ket)
            try:
                await link.kirim(balas)
            except Exception as e:
                out.status_parse, out.perlu_tindakan, out.error_msg = "GAGAL", True, f"tidak terkirim: {e}"[:255]
                await db.commit()

    async def _tangani_hl7(self, teks: str, link: MllpLink | None) -> None:
        async with SessionLocal() as db:
            msg = await self._catat(db, teks)
            try:
                pesan = parse_hl7(teks)
            except Exception as e:
                msg.status_parse, msg.perlu_tindakan, msg.error_msg = "GAGAL", True, f"parse: {e}"[:255]
                await db.commit()
                if link:
                    link.kirim(buat_ack(None, "AR", str(e)))
                return
            if not pesan.spesimen and not pesan.jenis.startswith("ORU"):
                msg.status_parse, msg.error_msg = "OK", f"jenis pesan {pesan.jenis or '?'} tidak berisi hasil"
                await db.commit()
                if link:
                    link.kirim(buat_ack(pesan, "AA"))
                return
            try:
                await self._proses(db, msg, pesan)
            except Exception:
                if link:
                    link.kirim(buat_ack(pesan, "AE", "Gagal menyimpan hasil"))
                raise
            if link:
                link.kirim(buat_ack(pesan, "AA"))
