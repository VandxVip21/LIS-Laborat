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


def pasang_handler(app: FastAPI) -> None:
    @app.exception_handler(AturanDilanggar)
    async def _aturan(_: Request, e: AturanDilanggar):
        return JSONResponse({"detail": e.pesan, "kode": e.kode, **e.ekstra}, status_code=e.status_code)
