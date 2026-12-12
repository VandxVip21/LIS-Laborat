import argparse
import asyncio
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]


async def _seed(contoh: bool) -> None:
    from lis.core.db import SessionLocal, engine
    from lis.seed import seed_contoh, seed_master

    async with SessionLocal() as s:
        await seed_master(s)
        if contoh:
            await seed_contoh(s)
        await s.commit()
    await engine.dispose()


async def _buat_admin(username: str, nama: str) -> str:
    import secrets

    from sqlalchemy import select

    from lis.core.db import SessionLocal, engine
    from lis.core.security import hash_password
    from lis.models import Role, User

    async with SessionLocal() as s:
        if (await s.execute(select(User.id).where(User.username == username))).first():
            raise SystemExit(f"Username {username!r} sudah dipakai.")
        role_id = (await s.execute(select(Role.id).where(Role.kode == "ADMIN"))).scalar_one()
        password = secrets.token_urlsafe(9)
        s.add(User(username=username, nama=nama, role_id=role_id, password_hash=hash_password(password),
                   wajib_ganti_password=True))
        await s.commit()
    await engine.dispose()
    return password


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="lis")
    sub = p.add_subparsers(dest="perintah", required=True)
    sub.add_parser("migrasi", help="jalankan migrasi database sampai terbaru")
    sd = sub.add_parser("seed", help="isi data awal")
    sd.add_argument("--contoh", action="store_true", help="tambah data contoh (hanya pengembangan)")
    ba = sub.add_parser("buat-admin", help="buat akun ADMIN pertama")
    ba.add_argument("username")
    ba.add_argument("nama")
    a = p.parse_args(argv)
    if a.perintah == "migrasi":
        sys.exit(subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND).returncode)
    if a.perintah == "seed":
        asyncio.run(_seed(a.contoh))
        print("Seed selesai.")
    if a.perintah == "buat-admin":
        password = asyncio.run(_buat_admin(a.username, a.nama))
        print("Akun dibuat. Password ini hanya ditampilkan sekali dan wajib diganti saat masuk pertama:")
        print(f"password: {password}")


if __name__ == "__main__":
    main()
