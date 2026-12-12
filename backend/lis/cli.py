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


PERAN = ("ADMIN", "SAMPLING", "ANALIS", "DOKTER_PK", "KASIR")


async def _buat_user(username: str, nama: str, peran: str = "ADMIN", no_sip: str | None = None) -> str | None:
    """Buat akun; password awal dari env LIS_PASSWORD_AWAL (untuk uji otomatis) atau acak.
    Mengembalikan password acak, atau None bila memakai password dari env."""
    import os
    import secrets

    from sqlalchemy import select

    from lis.core.db import SessionLocal, engine
    from lis.core.security import hash_password
    from lis.models import Role, User

    async with SessionLocal() as s:
        if (await s.execute(select(User.id).where(User.username == username))).first():
            raise SystemExit(f"Username {username!r} sudah dipakai.")
        role_id = (await s.execute(select(Role.id).where(Role.kode == peran))).scalar_one()
        from lis.core.security import cek_kekuatan

        dari_env = os.environ.get("LIS_PASSWORD_AWAL")
        if dari_env:
            cek_kekuatan(dari_env, username)
        password = dari_env
        while password is None:
            calon = secrets.token_urlsafe(12)
            try:
                cek_kekuatan(calon, username)
                password = calon
            except Exception:
                continue
        s.add(User(username=username, nama=nama, role_id=role_id, no_sip=no_sip, password_hash=hash_password(password),
                   wajib_ganti_password=True))
        await s.commit()
    await engine.dispose()
    return None if dari_env else password


async def _cek_audit() -> int:
    from lis.core.db import SessionLocal, engine
    from lis.services.audit_integritas import periksa

    async with SessionLocal() as s:
        d = await periksa(s)
    await engine.dispose()
    if d["utuh"]:
        print(f"audit_log utuh: {d['jumlah']} baris, hash terakhir {d['hash_terakhir']}")
        return 0
    print(f"audit_log RUSAK mulai urutan {d['rusak_pada']} ({d['jumlah']} baris). Laporkan ke penanggung jawab lab.")
    return 1


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="lis")
    sub = p.add_subparsers(dest="perintah", required=True)
    sub.add_parser("migrasi", help="jalankan migrasi database sampai terbaru")
    sd = sub.add_parser("seed", help="isi data awal")
    sd.add_argument("--contoh", action="store_true", help="tambah data contoh (hanya pengembangan)")
    ba = sub.add_parser("buat-admin", help="buat akun ADMIN pertama")
    ba.add_argument("username")
    ba.add_argument("nama")
    bu = sub.add_parser("buat-user", help="buat akun dengan peran tertentu")
    bu.add_argument("username")
    bu.add_argument("nama")
    bu.add_argument("--peran", required=True, choices=PERAN)
    bu.add_argument("--no-sip", default=None, help="nomor SIP (dokter)")
    sub.add_parser("cek-audit", help="periksa rantai hash audit_log; keluar 1 bila rusak")
    a = p.parse_args(argv)
    if a.perintah == "cek-audit":
        sys.exit(asyncio.run(_cek_audit()))
    if a.perintah == "migrasi":
        sys.exit(subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND).returncode)
    if a.perintah == "seed":
        asyncio.run(_seed(a.contoh))
        print("Seed selesai.")
    if a.perintah in ("buat-admin", "buat-user"):
        peran = getattr(a, "peran", "ADMIN")
        password = asyncio.run(_buat_user(a.username, a.nama, peran, getattr(a, "no_sip", None)))
        if password is None:
            print(f"Akun {a.username} ({peran}) dibuat dengan password dari LIS_PASSWORD_AWAL. Wajib diganti saat masuk pertama.")
        else:
            print(f"Akun {a.username} ({peran}) dibuat. Password ini hanya ditampilkan sekali dan wajib diganti saat masuk pertama:")
            print(f"password: {password}")


if __name__ == "__main__":
    main()
