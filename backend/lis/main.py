from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from pathlib import Path

from fastapi.responses import FileResponse, JSONResponse

from lis.api import alat, audit, auth, cetak, critical, hasil, health, inventory, laporan, master, order, pasien, pengaturan, qc, spesimen, users, verifikasi, wa, validation_requests
from lis.api import validation_links
from lis.core.config import get_settings
from lis.core.errors import pasang_handler

METODE_UBAH = {"POST", "PUT", "PATCH", "DELETE"}


def create_app() -> FastAPI:
    settings = get_settings()
    from lis.core.config import periksa_produksi

    periksa_produksi(settings)
    app = FastAPI(title="LIS API", version="0.1.0", docs_url="/api/docs", openapi_url="/api/openapi.json")
    if settings.cors_origins:
        app.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origins,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
        )

    @app.middleware("http")
    async def csrf(request: Request, call_next):
        # Pertahanan CSRF tambahan selain SameSite=Strict: form lintas situs tidak bisa memasang header ini.
        if (request.method in METODE_UBAH and request.url.path.startswith("/api/")
                and request.headers.get("x-requested-with") != "lis"):
            return JSONResponse({"detail": "Permintaan ditolak.", "kode": "CSRF"}, status_code=403)
        return await call_next(request)

    pasang_handler(app)
    routers = [
        health.router, auth.router, users.router, master.router, pasien.router, order.router,
        spesimen.router, hasil.router, cetak.router, pengaturan.router, audit.router, verifikasi.router,
        qc.router, alat.router, inventory.router, laporan.router, wa.router, critical.router, validation_requests.router, validation_links.router,
    ]
    for r in routers:
        app.include_router(r, prefix="/api/v1")
    if settings.frontend_dist:
        _pasang_spa(app, Path(settings.frontend_dist))
    return app


def _pasang_spa(app: FastAPI, dist: Path) -> None:
    """Layani hasil build Vue di / (satu origin dengan API). Rute SPA jatuh ke index.html,
    kecuali /api/* yang tetap 404 JSON."""
    indeks = dist / "index.html"

    @app.get("/{path:path}", include_in_schema=False)
    async def spa(path: str):
        if path.startswith("api/"):
            return JSONResponse({"detail": "Tidak ditemukan.", "kode": "TIDAK_DITEMUKAN"}, status_code=404)
        berkas = (dist / path).resolve()
        if path and berkas.is_file() and berkas.is_relative_to(dist.resolve()):
            return FileResponse(berkas)
        return FileResponse(indeks)


app = create_app()