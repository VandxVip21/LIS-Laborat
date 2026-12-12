from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from lis.api import audit, auth, cetak, hasil, health, master, order, pasien, pengaturan, spesimen, users
from lis.core.config import get_settings
from lis.core.errors import pasang_handler

METODE_UBAH = {"POST", "PUT", "PATCH", "DELETE"}


def create_app() -> FastAPI:
    settings = get_settings()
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
    for r in (health.router, auth.router, users.router, master.router, pasien.router, order.router, spesimen.router, hasil.router, cetak.router, pengaturan.router, audit.router):
        app.include_router(r, prefix="/api/v1")
    return app


app = create_app()
