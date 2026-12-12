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


def main(argv: list[str] | None = None) -> None:
    p = argparse.ArgumentParser(prog="lis")
    sub = p.add_subparsers(dest="perintah", required=True)
    sub.add_parser("migrasi", help="jalankan migrasi database sampai terbaru")
    sd = sub.add_parser("seed", help="isi data awal")
    sd.add_argument("--contoh", action="store_true", help="tambah data contoh (hanya pengembangan)")
    a = p.parse_args(argv)
    if a.perintah == "migrasi":
        sys.exit(subprocess.run([sys.executable, "-m", "alembic", "upgrade", "head"], cwd=BACKEND).returncode)
    if a.perintah == "seed":
        asyncio.run(_seed(a.contoh))
        print("Seed selesai.")


if __name__ == "__main__":
    main()
