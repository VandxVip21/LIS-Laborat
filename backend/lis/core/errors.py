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


def pasang_handler(app: FastAPI) -> None:
    from sqlalchemy.exc import IntegrityError

    @app.exception_handler(IntegrityError)
    async def _integritas(_: Request, e: IntegrityError):
        kode = getattr(getattr(e.orig, "__cause__", None), "sqlstate", None) or getattr(e.orig, "sqlstate", None)
        if kode == "23505":
            return JSONResponse({"detail": "Data dengan kode/nomor yang sama sudah ada.", "kode": "DATA_GANDA"}, 409)
        if kode == "23503":
            return JSONResponse({"detail": "Data masih dipakai atau rujukan tidak ditemukan.",
                                 "kode": "REFERENSI_TIDAK_VALID"}, 409)
        return JSONResponse({"detail": "Data tidak valid.", "kode": "DATA_TIDAK_VALID"}, 422)

    @app.exception_handler(AturanDilanggar)
    async def _aturan(_: Request, e: AturanDilanggar):
        return JSONResponse({"detail": e.pesan, "kode": e.kode, **e.ekstra}, status_code=e.status_code)
