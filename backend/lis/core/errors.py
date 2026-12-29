from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse


class AturanDilanggar(Exception):
    """Pelanggaran aturan alur kerja -> HTTP 409 {"detail", "kode"}."""

    status_code = 409

    def __init__(self, kode: str, pesan: str, **ekstra):
        super().__init__(pesan)
        self.kode, self.pesan, self.ekstra = kode, pesan, ekstra


class TidakDitemukan(AturanDilanggar):
    status_code = 404


class Ditolak(AturanDilanggar):
    status_code = 403


class TidakValid(AturanDilanggar):
    status_code = 422


class TerlaluBanyak(AturanDilanggar):
    status_code = 429


NO_WA_DIPAKAI = ("NO_WA_DIPAKAI", "Nomor ini sudah terdaftar di akun lain.")  # tanpa menyebut pemiliknya

# Indeks unik yang punya galat sendiri, lebih jelas dari DATA_GANDA umum: nama indeks -> (kode, pesan).
_GANDA_KHUSUS = {"uq_users_no_wa": NO_WA_DIPAKAI}


def pasang_handler(app: FastAPI) -> None:
    from sqlalchemy.exc import IntegrityError

    @app.exception_handler(IntegrityError)
    async def _integritas(_: Request, e: IntegrityError):
        asal = getattr(e.orig, "__cause__", None)
        kode = getattr(asal, "sqlstate", None) or getattr(e.orig, "sqlstate", None)
        if kode == "23505":
            khusus = _GANDA_KHUSUS.get(getattr(asal, "constraint_name", None))
            if khusus:
                return JSONResponse({"detail": khusus[1], "kode": khusus[0]}, 409)
            return JSONResponse({"detail": "Data dengan kode/nomor yang sama sudah ada.", "kode": "DATA_GANDA"}, 409)
        if kode == "23503":
            return JSONResponse({"detail": "Data masih dipakai atau rujukan tidak ditemukan.",
                                 "kode": "REFERENSI_TIDAK_VALID"}, 409)
        return JSONResponse({"detail": "Data tidak valid.", "kode": "DATA_TIDAK_VALID"}, 422)

    @app.exception_handler(AturanDilanggar)
    async def _aturan(_: Request, e: AturanDilanggar):
        return JSONResponse({"detail": e.pesan, "kode": e.kode, **e.ekstra}, status_code=e.status_code)
