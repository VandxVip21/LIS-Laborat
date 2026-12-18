import argparse
import asyncio
import subprocess
import sys
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]


async def _seed(contoh: bool) -> None:
    from lis.core.db import SessionLocal, engine
    from lis.seed import seed_contoh, seed_inventory_contoh, seed_master

    async with SessionLocal() as s:
        await seed_master(s)
        if contoh:
            await seed_contoh(s)
            await seed_inventory_contoh(s)
        await s.commit()
    await engine.dispose()


PERAN = ("ADMIN", "SAMPLING", "ANALIS", "DOKTER_PK", "KASIR", "KOORDINATOR", "LOGISTIK")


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


async def _inventory_harian() -> int:
    """Tugas harian inventory (dipanggil systemd timer lis-inventory-harian): tandai kedaluwarsa, cetak ringkasan peringatan."""
    from lis.core.audit import catat_audit
    from lis.core.db import SessionLocal, engine
    from lis.services.inventory import operasi, pantau

    async with SessionLocal() as s:
        hasil = await operasi.tandai_kadaluarsa(s)
        await catat_audit(s, None, "INVENTORY_HARIAN", None, None, hasil)
        await s.commit()
        p = await pantau.ringkas_peringatan(s)
    await engine.dispose()
    print(f"inventory: {hasil['batch_kadaluarsa']} batch dan {hasil['vial_kadaluarsa']} vial ditandai kedaluwarsa")
    print(f"peringatan: stok menipis {p['stok_menipis']}, ED <= 30 hari {p['kedaluwarsa_30_hari']}, "
          f"pemakaian tertunda {p['pemakaian_tertunda']}, log suhu belum diisi {p['suhu_belum_diisi']}")
    return 0


async def _akun_harian() -> int:
    """Nonaktifkan akun non-ADMIN yang melewati batas tidak aktif (pengaturan batas_akun_tidak_aktif_hari)."""
    from lis.core.db import SessionLocal, engine
    from lis.services.akun import nonaktifkan_tidak_aktif

    async with SessionLocal() as s:
        akun = await nonaktifkan_tidak_aktif(s)
        await s.commit()
    await engine.dispose()
    print(f"akun dinonaktifkan: {', '.join(akun) if akun else 'tidak ada'}")
    return 0


async def _alat_jalankan(alat_ids: list[int] | None, host: str) -> None:
    import logging
    import signal

    from lis.alat.layanan import Layanan
    from lis.core.db import engine

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    lay = Layanan(alat_ids, host_dengar=host)
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, lambda: asyncio.ensure_future(lay.berhenti()))
    await lay.jalankan()
    await lay.berhenti()
    await engine.dispose()
    logging.getLogger("lis.alat").info("Layanan interfacing alat berhenti")


async def _alat_simulasi(a) -> None:
    from lis.alat.astm import parse_astm
    from lis.alat.contoh import astm_query
    from lis.alat.profil import PROFIL
    from lis.alat.simulator import kirim_astm, kirim_hl7

    p = PROFIL[a.profil]
    teks = Path(a.file).read_text(encoding="latin1") if a.file else p.pesan_contoh(a.barcode)
    tampil = lambda t: t.replace("\r", "\n").strip()  # noqa: E731
    if p.protokol == "HL7":
        print("ACK dari LIS:\n" + tampil(await kirim_hl7(a.host, a.port, teks)))
        return
    if a.query:
        balas = await kirim_astm(a.host, a.port, astm_query(a.barcode), tunggu_balasan=True)
        print("Balasan host query dari LIS:\n" + tampil(balas or ""))
    await kirim_astm(a.host, a.port, teks)
    n = sum(len(s.hasil) for s in parse_astm(teks).spesimen)
    print(f"Hasil {p.nama} untuk {a.barcode} terkirim ({n} parameter).")


def _alat_profil() -> None:
    from lis.alat.profil import PROFIL

    for p in PROFIL.values():
        print(f"{p.kode:<14} {p.protokol:<5} {p.koneksi:<11} {'dua arah' if p.dua_arah else 'satu arah':<9}  {p.nama}")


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
    al = sub.add_parser("alat", help="middleware alat lab (analyzer)").add_subparsers(dest="aksi", required=True)
    j = al.add_parser("jalankan", help="jalankan layanan interfacing untuk semua alat aktif")
    j.add_argument("--alat", default="", help="hanya id alat ini, dipisah koma (mis. 1,3)")
    j.add_argument("--host", default="0.0.0.0", help="alamat dengar untuk koneksi TCP_SERVER")
    si = al.add_parser("simulasi", help="kirim pesan contoh seperti alat sungguhan (uji sambungan)")
    si.add_argument("--profil", required=True, help="kode profil, lihat: lis alat profil")
    si.add_argument("--host", default="127.0.0.1")
    si.add_argument("--port", type=int, required=True)
    si.add_argument("--barcode", required=True, help="barcode tabung yang sudah diorder, mis. 2612130001-01")
    si.add_argument("--query", action="store_true", help="kirim host query dulu (ASTM)")
    si.add_argument("--file", help="kirim isi file ini, bukan pesan contoh")
    al.add_parser("profil", help="daftar profil alat yang tersedia")
    inv = sub.add_parser("inventory", help="inventory laboratorium").add_subparsers(dest="aksi", required=True)
    inv.add_parser("harian", help="tandai batch/vial kedaluwarsa dan cetak ringkasan peringatan (jalankan tiap pagi)")
    ak = sub.add_parser("akun", help="pengelolaan akun").add_subparsers(dest="aksi", required=True)
    ak.add_parser("nonaktifkan-lama", help="nonaktifkan akun yang lama tidak dipakai (jalankan tiap hari)")
    a = p.parse_args(argv)
    if a.perintah == "akun":
        sys.exit(asyncio.run(_akun_harian()))
    if a.perintah == "inventory":
        sys.exit(asyncio.run(_inventory_harian()))
    if a.perintah == "alat":
        if a.aksi == "jalankan":
            asyncio.run(_alat_jalankan([int(x) for x in a.alat.split(",") if x.strip()] or None, a.host))
        elif a.aksi == "simulasi":
            asyncio.run(_alat_simulasi(a))
        else:
            _alat_profil()
        return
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
