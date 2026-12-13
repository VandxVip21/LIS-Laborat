"""ASTM E1381 (lapisan link: ENQ/ACK, frame STX..ETX, checksum, EOT) dan E1394 (record H P O R Q L).

Port dari src/astm/link.js dan src/astm/records.js. Satu AstmLink per koneksi fisik; dipakai dua arah:
menerima hasil dari alat dan mengirim balasan host query (worklist). Alat yang mengirim record "mentah"
tanpa framing (langsung 'H|...') dideteksi otomatis.
"""
import asyncio
import re
from collections.abc import Callable
from datetime import date, datetime

from lis.alat.pesan import HasilAlat, PasienAlat, PesanAlat, QueryAlat, SpesimenAlat, terpanjang, unik

ENQ, ACK, NAK, EOT, STX, ETX, ETB, CR, LF = 0x05, 0x06, 0x15, 0x04, 0x02, 0x03, 0x17, 0x0D, 0x0A
MAKS_FRAME = 240        # karakter data per frame (E1381: maks 247 termasuk kontrol)
MAKS_COBA = 6           # E1381: frame dikirim ulang paling banyak 6 kali


def checksum(body: str) -> str:
    return f"{sum(body.encode('latin1')) & 0xFF:02X}"


def bangun_frame(teks: str, maks: int = MAKS_FRAME) -> list[bytes]:
    """Setiap record mulai di frame baru; record panjang dipecah ETB, frame terakhir record ditutup ETX."""
    record = [r + "\r" for r in re.split(r"\r\n|\r|\n", teks) if r]
    frames, fn = [], 1
    for rec in record:
        for i in range(0, len(rec), maks):
            potong = rec[i:i + maks]
            akhir = ETX if i + maks >= len(rec) else ETB
            body = f"{fn}{potong}{chr(akhir)}"
            frames.append(f"\x02{body}{checksum(body)}\r\n".encode("latin1"))
            fn = (fn + 1) % 8
    return frames


class AstmLink:
    """Mesin status satu sambungan. `tulis(bytes)` dipanggil untuk mengirim ke alat; `feed(bytes)` untuk data masuk."""

    def __init__(self, tulis: Callable[[bytes], None], timeout: float = 15, idle_reset: float = 30):
        self.tulis = tulis
        self.timeout = timeout
        self.idle_reset = idle_reset
        self.on_pesan: Callable[[str], None] | None = None
        self.on_peringatan: Callable[[str], None] | None = None
        self.state = "idle"     # idle | receiving | raw | sending
        self.mode = "framed"    # framed | raw, diketahui dari cara alat mengirim
        self._frame: bytearray | None = None
        self._teks = ""
        self._raw = ""
        self._fn_terakhir: str | None = None
        self._menunggu: asyncio.Future | None = None
        self._kunci = asyncio.Lock()
        self._idle: asyncio.TimerHandle | None = None

    # ------------------------------------------------------------------ menerima
    def _keluar(self, b: int | bytes) -> None:
        self.tulis(bytes([b]) if isinstance(b, int) else b)

    def _peringatan(self, teks: str) -> None:
        if self.on_peringatan:
            self.on_peringatan(teks)

    def _reset(self) -> None:
        self.state, self._frame, self._teks, self._raw, self._fn_terakhir = "idle", None, "", "", None
        if self._idle:
            self._idle.cancel()
            self._idle = None

    def _sentuh(self) -> None:
        if self._idle:
            self._idle.cancel()
            self._idle = None
        if self.state in ("receiving", "raw"):
            def habis():
                self._peringatan("Tidak ada data dari alat terlalu lama, penerimaan direset")
                self._reset()
            try:
                self._idle = asyncio.get_running_loop().call_later(self.idle_reset, habis)
            except RuntimeError:
                pass

    def feed(self, data: bytes) -> None:
        for b in data:
            self._byte(b)
        self._sentuh()

    def _byte(self, b: int) -> None:
        if self.state == "sending":
            if self._menunggu and not self._menunggu.done() and b in (ACK, NAK, EOT, ENQ):
                self._menunggu.set_result(b)
            return
        if self.state == "idle":
            if b == ENQ:
                self.state, self.mode, self._teks, self._fn_terakhir = "receiving", "framed", "", None
                self._keluar(ACK)
            elif b == 0x48:  # 'H' tanpa ENQ: alat mengirim record mentah
                self.state, self.mode, self._raw = "raw", "raw", "H"
            return
        if self.state == "receiving":
            if self._frame is not None:
                self._frame.append(b)
                if b == LF:
                    self._frame_selesai()
                elif len(self._frame) > 1100:
                    self._frame = None
                    self._keluar(NAK)
                return
            if b == STX:
                self._frame = bytearray([b])
            elif b == EOT:
                self._pesan_selesai(self._teks)
            elif b == ENQ:
                self._teks, self._fn_terakhir = "", None
                self._keluar(ACK)
            return
        if self.state == "raw":
            self._raw += chr(b)
            if b in (CR, LF):
                baris = [x for x in re.split(r"\r\n|\r|\n", self._raw) if x]
                if baris and baris[-1].startswith("L|"):
                    self._pesan_selesai("\r".join(baris) + "\r")

    def _frame_selesai(self) -> None:
        f = bytes(self._frame or b"")
        self._frame = None
        i = len(f) - 5  # ... ETX|ETB C1 C2 CR LF
        if len(f) < 7 or f[i] not in (ETX, ETB):
            self._keluar(NAK)
            return
        body = f[1:i + 1].decode("latin1")
        cs = f[i + 1:i + 3].decode("latin1").upper()
        if checksum(body) != cs:
            self._peringatan(f"Checksum frame salah (diterima {cs}, dihitung {checksum(body)}), minta kirim ulang")
            self._keluar(NAK)
            return
        fn = body[0]
        if fn == self._fn_terakhir:  # frame dikirim ulang karena ACK kita tidak sampai: isinya sudah tercatat
            self._keluar(ACK)
            return
        self._fn_terakhir = fn
        self._teks += body[1:-1]
        self._keluar(ACK)

    def _pesan_selesai(self, teks: str) -> None:
        self._reset()
        if teks and self.on_pesan:
            self.on_pesan(teks)

    # ------------------------------------------------------------------ mengirim (balasan host query)
    async def _tunggu_idle(self) -> None:
        batas = asyncio.get_running_loop().time() + self.idle_reset + 1
        while self.state != "idle" and asyncio.get_running_loop().time() < batas:
            await asyncio.sleep(0.02)
        if self.state != "idle":
            self._reset()

    async def _balasan(self) -> int:
        self._menunggu = asyncio.get_running_loop().create_future()
        try:
            return await asyncio.wait_for(self._menunggu, self.timeout)
        except TimeoutError:
            raise TimeoutError("Timeout menunggu balasan alat") from None
        finally:
            self._menunggu = None

    async def kirim(self, teks: str) -> None:
        async with self._kunci:
            for _ in range(3):
                await self._tunggu_idle()
                if self.mode == "raw":
                    self._keluar(re.sub(r"\r\n|\n", "\r", teks).encode("latin1"))
                    return
                if await self._kirim_sekali(teks):
                    return
            raise RuntimeError("Alat terus mengirim data, balasan tidak terkirim")

    async def _kirim_sekali(self, teks: str) -> bool:
        """False bila terjadi kontensi ENQ (alat juga mulai mengirim): alat didahulukan, kita kirim ulang nanti."""
        self.state = "sending"
        selesai_normal = True
        try:
            self._keluar(ENQ)
            r = await self._balasan()
            if r == ENQ:
                # E1381 8.2.7.1: instrumen didahulukan. Langsung terima pesannya, kirim ulang setelah selesai.
                selesai_normal = False
                self.state, self.mode, self._teks, self._fn_terakhir = "receiving", "framed", "", None
                self._keluar(ACK)
                return False
            if r != ACK:
                raise RuntimeError("Alat menolak ENQ (NAK)")
            for frame in bangun_frame(teks):
                for _ in range(MAKS_COBA):
                    self._keluar(frame)
                    if await self._balasan() in (ACK, EOT):
                        break
                else:
                    raise RuntimeError(f"Frame ditolak alat {MAKS_COBA} kali")
            return True
        finally:
            if selesai_normal:
                self._keluar(EOT)
                self.state = "idle"


# ---------------------------------------------------------------------- E1394: parsing record
def _unescape(v: str, d: dict) -> str:
    e = d["esc"]
    if not v or e not in v:
        return v or ""
    for kode, ganti in (("F", d["field"]), ("S", d["comp"]), ("R", d["rep"])):
        v = v.replace(f"{e}{kode}{e}", ganti)
    return v.replace(f"{e}E{e}", e)


def parse_astm(teks: str) -> PesanAlat:
    baris = [re.sub(r"^\x02?[0-7](?=[A-Za-z]\|)", "", x) for x in re.split(r"\r\n|\r|\n", teks)]
    baris = [x for x in baris if re.match(r"^[A-Za-z]\|", x) or re.match(r"^H.{4}", x)]
    h = next((x for x in baris if x[0].upper() == "H"), None)
    d = ({"field": h[1], "rep": h[2], "comp": h[3], "esc": h[4]} if h and len(h) >= 5
         else {"field": "|", "rep": "\\", "comp": "^", "esc": "&"})

    def komp(v: str | None) -> list[str]:
        return (v or "").split(d["rep"])[0].split(d["comp"])

    def f_(f: list[str], i: int) -> str:
        return f[i] if i < len(f) else ""

    out = PesanAlat(protokol="ASTM")
    pasien: PasienAlat | None = None
    cur: SpesimenAlat | None = None
    for line in baris:
        f = line.split(d["field"])
        jenis = f[0].upper()
        if jenis == "H":
            out.pengirim = " ".join(x for x in komp(f_(f, 4)) if x)
        elif jenis == "P":
            pasien = PasienAlat(id=terpanjang(komp(f_(f, 2)) + komp(f_(f, 3))),
                                nama=" ".join(_unescape(x, d) for x in komp(f_(f, 5)) if x),
                                tgl_lahir=f_(f, 7).strip(), jk=f_(f, 8).strip())
            cur = None
        elif jenis == "O":
            cur = SpesimenAlat(kandidat=unik([terpanjang(komp(f_(f, 2))), terpanjang(komp(f_(f, 3)))]), pasien=pasien)
            out.spesimen.append(cur)
        elif jenis == "R":
            if cur is None:
                cur = SpesimenAlat(kandidat=[], pasien=pasien)
                out.spesimen.append(cur)
            semua = [x.strip() for x in komp(f_(f, 2))]
            kode = [x for x in semua[3:] if x] or [x for x in semua if x]
            nilai = next((x.strip() for x in komp(f_(f, 3)) if x.strip()), "")
            cur.hasil.append(HasilAlat(
                kode=kode, nilai=_unescape(nilai, d), satuan=komp(f_(f, 4))[0].strip(), rujukan=f_(f, 5).strip(),
                flag=f_(f, 6).strip(), status=f_(f, 8).strip(), waktu=f_(f, 12).strip()))
        elif jenis == "Q":
            ids = [terpanjang(r.split(d["comp"])) for r in f_(f, 2).split(d["rep"])]
            out.query.append(QueryAlat(kandidat=unik([i for i in ids if i.upper() != "ALL"]),
                                       asli=f_(f, 2).split(d["rep"])[0].strip("\r\n")))
    return out


# ---------------------------------------------------------------------- E1394: balasan host query
def waktu_astm(t: datetime | None = None) -> str:
    return (t or datetime.now()).strftime("%Y%m%d%H%M%S")


def _bersih(v) -> str:
    return re.sub(r"[|\\^&\r\n]", " ", "" if v is None else str(v)).strip()


def balasan_query(barcode: str, pasien: dict | None, kode: list[str], ditemukan: bool,
                  format_tes: str = "^^^{kode}", format_spesimen: str = "{barcode}", asli: str = "") -> str:
    """Daftar tes untuk barcode yang ditanyakan alat. Format kode tes/spesimen mengikuti manual alat (lihat profil)."""
    baris = [f"H|\\^&|||LIS^1.0|||||||P|1394-97|{waktu_astm()}"]
    p = [""] * 9
    p[0], p[1] = "P", "1"
    if pasien:
        p[2], p[5] = _bersih(pasien.get("no_rm")), _bersih(pasien.get("nama"))
        tgl = pasien.get("tgl_lahir")
        p[7] = tgl.strftime("%Y%m%d") if isinstance(tgl, date) else str(tgl or "")[:10].replace("-", "")
        p[8] = {"L": "M", "P": "F"}.get(pasien.get("jk") or "", "U")
    else:
        p[8] = "U"
    baris.append("|".join(p))
    o = [""] * 26
    o[0], o[1] = "O", "1"
    if "{asli}" in format_spesimen and asli:
        o[2] = format_spesimen.replace("{asli}", re.sub(r"[|\r\n]", " ", asli))
    else:
        o[2] = format_spesimen.replace("{asli}", "{barcode}").replace("{barcode}", _bersih(barcode))
    o[4] = "\\".join(format_tes.replace("{kode}", _bersih(k)) for k in kode)
    o[5] = "R"
    o[11] = "N" if ditemukan else ""
    o[25] = "O" if ditemukan else "Y"  # Y = tidak ada informasi untuk sampel ini
    baris.append("|".join(o))
    baris.append("L|1|N")
    return "\r".join(baris) + "\r"
