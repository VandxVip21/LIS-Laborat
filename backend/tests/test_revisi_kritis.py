"""Temuan audit T8 (koreksi wajib disampaikan ke pengirim) dan T9 (eskalasi nilai kritis terlambat)."""
from sqlalchemy import text

from tests.conftest import buat_order_uji, hasil_order, isi
from tests.test_hasil_alur import LAPOR, _selesai

SAMPAIKAN = {"disampaikan_ke": "dr. Andi (DPJP)", "via": "TELEPON", "keterangan": "Lembar revisi dikirim ke ruangan"}


async def test_koreksi_menjadi_revisi_yang_harus_disampaikan(masuk, db):
    o, a, h, d = await _selesai(masuk)
    assert (await d.post(f"/hasil/{h['HGB']['id']}/koreksi", json={"nilai": "11.4", "alasan": "Salah ketik"})).status_code == 200
    [r] = (await d.get("/hasil/revisi")).json()
    assert (r["no_lab"], r["kode"], r["nilai_lama"], r["nilai_baru"]) == (o["no_lab"], "HGB", "12.4", "11.4")
    assert r["pasien_nama"] == "Siti Aminah" and r["alasan"] == "Salah ketik"
    assert (await d.get("/hasil/peringatan")).json()["revisi_belum_disampaikan"] == 1
    assert (await a.post(f"/hasil/revisi/{r['id']}/sampaikan", json=SAMPAIKAN)).status_code == 200
    assert (await d.get("/hasil/revisi")).json() == []
    assert (await d.get("/hasil/peringatan")).json()["revisi_belum_disampaikan"] == 0
    rw = (await db.execute(text("SELECT disampaikan_ke, via, petugas_id IS NOT NULL FROM pemberitahuan_revisi"))).one()
    assert tuple(rw) == ("dr. Andi (DPJP)", "TELEPON", True)
    assert (await db.execute(text("SELECT count(*) FROM audit_log WHERE aksi='SAMPAIKAN_REVISI'"))).scalar() == 1
    r2 = await a.post(f"/hasil/revisi/{r['id']}/sampaikan", json=SAMPAIKAN)
    assert r2.status_code == 409


async def _kritis(masuk, menit_lalu: int):
    o = await buat_order_uji(await masuk("SAMPLING"))
    a = await masuk("ANALIS")
    await isi(a, o["id"], {"PLT": "18"})
    return o, a


async def _mundurkan(db, menit: int):
    await db.execute(text("UPDATE hasil SET input_at = now() - make_interval(mins => :m) WHERE flag IN ('LL','HH')"),
                     {"m": menit})
    await db.commit()


async def test_nilai_kritis_terlambat_dilapor_naik_ke_atas_dan_diperingatkan(masuk, db):
    o_baru = await buat_order_uji(await masuk("SAMPLING"), prioritas="CITO")
    o, a = await _kritis(masuk, 45)
    await _mundurkan(db, 45)
    daftar = (await a.get("/hasil/daftar", params={"tahap": "isi"})).json()
    assert daftar[0]["no_lab"] == o["no_lab"], "kritis terlambat di atas, mendahului CITO"
    assert daftar[0]["kritis_terlambat"] is True and daftar[0]["kritis_menit"] >= 45
    p = (await a.get("/hasil/peringatan")).json()
    assert (p["kritis_belum_lapor"], p["kritis_terlambat"], p["batas_menit"]) == (1, 1, 30)
    plt = (await hasil_order(a, o["id"]))["PLT"]["id"]
    await a.post(f"/hasil/{plt}/lapor-kritis", json=LAPOR)
    p = (await a.get("/hasil/peringatan")).json()
    assert (p["kritis_belum_lapor"], p["kritis_terlambat"]) == (0, 0)
    assert o_baru


async def test_nilai_kritis_baru_belum_terlambat(masuk, db):
    o, a = await _kritis(masuk, 5)
    await _mundurkan(db, 5)
    [x] = [x for x in (await a.get("/hasil/daftar", params={"tahap": "isi"})).json() if x["no_lab"] == o["no_lab"]]
    assert x["kritis_terlambat"] is False and 4 <= x["kritis_menit"] <= 6
    assert (await a.get("/hasil/peringatan")).json()["kritis_terlambat"] == 0


async def test_peringatan_hanya_untuk_peran_lab(masuk):
    k = await masuk("KASIR")
    assert (await k.get("/hasil/peringatan")).status_code == 403
