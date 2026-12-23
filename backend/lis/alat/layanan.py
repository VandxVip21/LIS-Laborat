"""Layanan interfacing: menjalankan konektor untuk setiap alat aktif (`lis alat jalankan`).

Setiap `interval` detik tabel alat dibaca ulang: alat baru dijalankan, alat yang setelannya diubah dari menu
Master dimulai ulang, alat yang dinonaktifkan dihentikan. Status setiap alat ditulis ulang sebagai denyut
(alat.status_waktu): menu Alat menganggap layanan mati bila denyut lebih tua dari BATAS_DENYUT.
"""
import asyncio
import logging
from datetime import datetime, timezone

from sqlalchemy import select, update

from lis.alat.konektor import Konektor, KonfigAlat
from lis.alat.simpan import user_sistem
from lis.core.db import SessionLocal
from lis.models import Alat

log = logging.getLogger("lis.alat")
INTERVAL = 15
BATAS_DENYUT = 60  # detik; harus jauh di atas INTERVAL


class Layanan:
    def __init__(self, alat_ids: list[int] | None = None, host_dengar: str = "0.0.0.0", interval: float = INTERVAL):
        self.alat_ids = alat_ids
        self.host_dengar = host_dengar
        self.interval = interval
        self.konektor: dict[int, Konektor] = {}
        self._gagal: dict[int, tuple] = {}  # alat yang gagal mulai, dicoba lagi tiap sinkron
        self._henti = asyncio.Event()

    async def _alat_aktif(self) -> list[KonfigAlat]:
        async with SessionLocal() as db:
            await user_sistem(db)
            await db.commit()
            q = select(Alat).where(Alat.aktif.is_(True)).order_by(Alat.id)
            if self.alat_ids:
                q = q.where(Alat.id.in_(self.alat_ids))
            return [KonfigAlat.dari(a) for a in (await db.execute(q)).scalars()]

    async def _status(self, alat_id: int, status: str, ket: str) -> None:
        async with SessionLocal() as db:
            await db.execute(update(Alat).where(Alat.id == alat_id).values(status_koneksi=status, status_ket=ket[:255],
                                                                         status_waktu=datetime.now(timezone.utc)))
            await db.commit()

    async def sinkron(self) -> None:
        cfgs = {c.id: c for c in await self._alat_aktif()}
        for aid in [a for a in self.konektor if a not in cfgs]:
            await self.konektor.pop(aid).berhenti()
            await self._status(aid, "MATI", "Alat dinonaktifkan")
            log.info("Alat %s dihentikan (nonaktif)", aid)
        for aid, cfg in cfgs.items():
            k = self.konektor.get(aid)
            if k is not None and k.cfg.kunci() == cfg.kunci():
                await k.tulis_status()  # denyut
                continue
            if k is not None:
                log.info("Setelan %s berubah, konektor dimulai ulang", cfg.nama)
                await self.konektor.pop(aid).berhenti()
            k = Konektor(cfg, host_dengar=self.host_dengar)
            try:
                await k.mulai()
            except Exception as e:
                ket = f"Gagal dijalankan: {e}"
                if isinstance(e, OSError) and cfg.koneksi == "TCP_SERVER":
                    ket = f"Port {cfg.port} tidak bisa dipakai (sudah dipakai program lain?): {e}"
                if self._gagal.get(aid) != cfg.kunci():
                    log.error("Alat %s: %s", cfg.nama, ket)
                self._gagal[aid] = cfg.kunci()
                await k.berhenti()
                await self._status(aid, "GALAT", ket)
                continue
            self._gagal.pop(aid, None)
            self.konektor[aid] = k
            await k.tulis_status()

    async def jalankan(self) -> None:
        log.info("Layanan interfacing alat berjalan")
        while not self._henti.is_set():
            try:
                await self.sinkron()
            except Exception:
                log.exception("Sinkronisasi daftar alat gagal; dicoba lagi")
            try:
                await asyncio.wait_for(self._henti.wait(), self.interval)
            except TimeoutError:
                pass

    async def berhenti(self) -> None:
        self._henti.set()
        for k in list(self.konektor.values()):
            await k.berhenti()
        self.konektor.clear()
