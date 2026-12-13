"""Lapisan protokol alat: port dari test/protocol.test.js (patokan perilaku service Node)."""
import asyncio

from lis.alat import contoh
from lis.alat.astm import ACK, ENQ, EOT, ETB, ETX, NAK, STX, AstmLink, balasan_query, bangun_frame, checksum, parse_astm
from lis.alat.hl7 import MllpLink, buat_ack, parse_hl7


def test_checksum_astm_sesuai_contoh_standar():
    body = "1H|\\^&\r\x03"
    assert checksum(body) == f"{sum(body.encode('latin1')) & 0xFF:02X}"


def test_record_panjang_dipecah_etb_lalu_etx():
    frames = bangun_frame("R|1|" + "x" * 600 + "\r")
    assert len(frames) == 3
    assert frames[0][-5] == ETB and frames[2][-5] == ETX
    assert frames[0][0] == STX


def _pasangan(**kw):
    """Dua AstmLink yang saling tersambung seperti kabel (pengiriman ditunda satu putaran loop)."""
    loop = asyncio.get_running_loop()
    a = b = None
    a = AstmLink(lambda buf: loop.call_soon(b.feed, buf), timeout=2, **kw)
    b = AstmLink(lambda buf: loop.call_soon(a.feed, buf), timeout=2, **kw)
    return a, b


async def _tunggu_pesan(link: AstmLink) -> asyncio.Future:
    f = asyncio.get_running_loop().create_future()
    link.on_pesan = lambda t: f.done() or f.set_result(t)
    return f


async def test_handshake_enq_ack_mengirim_pesan_utuh():
    alat, lis = _pasangan()
    teks = contoh.astm_sysmex("2612110014-01") + "C|1|" + "y" * 500 + "\r"
    dapat = await _tunggu_pesan(lis)
    await alat.kirim(teks)
    assert await asyncio.wait_for(dapat, 2) == "\r".join(x for x in teks.split("\r") if x) + "\r"


async def test_frame_checksum_salah_ditolak_lalu_dikirim_ulang():
    loop = asyncio.get_running_loop()
    rusak = [True]
    lis = None

    def kabel(buf: bytes):
        b = bytearray(buf)
        if rusak[0] and b[0] == STX:
            b[-3] = 0x5A
            rusak[0] = False
        loop.call_soon(lis.feed, bytes(b))

    alat = AstmLink(kabel, timeout=2)
    lis = AstmLink(lambda buf: loop.call_soon(alat.feed, buf), timeout=2)
    peringatan = []
    lis.on_peringatan = peringatan.append
    dapat = await _tunggu_pesan(lis)
    await alat.kirim("H|\\^&\rL|1|N\r")
    assert await asyncio.wait_for(dapat, 2) == "H|\\^&\rL|1|N\r"
    assert len(peringatan) == 1


async def test_frame_dikirim_ulang_tidak_terduplikasi():
    """Alat yang tidak menerima ACK mengirim ulang frame bernomor sama: isinya tidak boleh tercatat dua kali."""
    keluar = []
    lis = AstmLink(keluar.append, timeout=2)
    dapat = await _tunggu_pesan(lis)
    lis.feed(bytes([ENQ]))
    frame = bangun_frame("H|\\^&\rL|1|N\r")
    lis.feed(frame[0])
    lis.feed(frame[0])  # dikirim ulang
    lis.feed(frame[1])
    lis.feed(bytes([EOT]))
    assert await asyncio.wait_for(dapat, 1) == "H|\\^&\rL|1|N\r"
    assert keluar == [bytes([ACK])] * 4


async def test_frame_rusak_tanpa_etx_dijawab_nak():
    keluar = []
    lis = AstmLink(keluar.append, timeout=2)
    lis.feed(bytes([ENQ]))
    lis.feed(b"\x021H|\\^&\rXX\r\n")
    assert keluar[-1] == bytes([NAK])


async def test_mode_mentah_tanpa_framing_terdeteksi_otomatis():
    lis = AstmLink(lambda b: None)
    dapat = await _tunggu_pesan(lis)
    lis.feed(b"H|\\^&|||X\r\nP|1\r\nO|1|BC1\r\nR|1|^^^GLU|99|mg/dL\r\nL|1|N\r\n")
    p = parse_astm(await asyncio.wait_for(dapat, 1))
    assert p.spesimen[0].barcode == "BC1"
    assert p.spesimen[0].hasil[0].kode == ["GLU"]


def test_parser_astm_format_sysmex():
    p = parse_astm(contoh.astm_sysmex("2612110014-01"))
    assert len(p.spesimen) == 1
    s = p.spesimen[0]
    assert s.barcode == "2612110014-01"
    assert len(s.hasil) == 5
    assert s.hasil[0].kode == ["WBC", "1"]
    assert s.hasil[0].nilai == "3.10" and s.hasil[0].flag == "L"
    assert s.hasil[4].nilai == "18"


def test_parser_astm_host_query():
    p = parse_astm(contoh.astm_query("2612110014-01"))
    assert [q.barcode for q in p.query] == ["2612110014-01"]


def test_parser_astm_escape_dan_kandidat_barcode():
    teks = "H|\\^&\rP|1||RM9||Nama&F&Lain\rO|1|BC77|SEQ12|^^^GLU\rR|1|^^^GLU|5&S&2|mg/dL\rL|1\r"
    p = parse_astm(teks)
    s = p.spesimen[0]
    assert s.kandidat == ["BC77", "SEQ12"]
    assert s.pasien.nama == "Nama|Lain"
    assert s.hasil[0].nilai == "5^2"


def test_balasan_query_berisi_kode_tes_dan_bisa_diparse_ulang():
    r = balasan_query("BC9", {"no_rm": "1", "nama": "A|B", "jk": "P", "tgl_lahir": "1972-03-15"}, ["WBC", "HGB"], True)
    baris = r.split("\r")
    assert baris[1] == "P|1|1|||A B||19720315|F"
    assert baris[2].startswith("O|1|BC9||^^^WBC\\^^^HGB|R|")
    assert parse_astm(r).spesimen[0].barcode == "BC9"


def test_balasan_query_format_khusus_alat():
    r = balasan_query("BC9", None, ["WBC"], True, format_tes="^^^^{kode}^1", format_spesimen="^^{barcode}^B")
    assert "|^^BC9^B||^^^^WBC^1|" in r.split("\r")[2]


def test_balasan_query_menyalin_field_spesimen_dari_query():
    q = parse_astm(contoh.astm_query("2612110014-01")).query[0]
    r = balasan_query(q.barcode, None, ["HGB"], True, format_spesimen="{asli}", asli=q.asli)
    assert r.split("\r")[2].split("|")[2] == "^^2612110014-01^B"


def test_balasan_query_tanpa_order():
    o = balasan_query("BCX", None, [], False).split("\r")[2].split("|")
    assert o[25] == "Y" and o[4] == ""


def test_hl7_mllp_parse_oru_dan_ack():
    pesan = []
    link = MllpLink(lambda b: None)
    link.on_pesan = pesan.append
    msg = contoh.hl7_mindray_bs("2612110014-02")
    framed = b"\x0b" + msg.encode("latin1") + b"\x1c\x0d"
    link.feed(framed[:20])
    link.feed(framed[20:])
    assert len(pesan) == 1
    p = parse_hl7(pesan[0])
    assert p.jenis == "ORU^R01"
    assert p.spesimen[0].barcode == "2612110014-02"
    assert p.spesimen[0].hasil[0].kode == ["GLU", "Glukosa"]
    assert p.spesimen[0].hasil[0].nilai == "118"
    assert buat_ack(p).endswith(f"\rMSA|AA|{p.control_id}\r")


def test_hl7_mindray_bc_loinc_dan_obx_non_hasil_diabaikan():
    p = parse_hl7(contoh.hl7_mindray_bc("2612110014-01"))
    s = p.spesimen[0]
    assert s.barcode == "2612110014-01"
    kode = [h.kode for h in s.hasil]
    assert ["6690-2", "WBC"] in kode
    # ED (gambar histogram) dibuang parser; IS (mode sampel) tetap dibaca, disaring oleh profil alat.
    assert all(h.tipe != "ED" for h in s.hasil)
    assert any(h.tipe == "IS" for h in s.hasil)


def test_hl7_dua_pesan_dalam_satu_paket_tcp():
    pesan = []
    link = MllpLink(lambda b: None)
    link.on_pesan = pesan.append
    a = b"\x0b" + contoh.hl7_mindray_bs("A1").encode() + b"\x1c\x0d"
    b = b"\x0b" + contoh.hl7_mindray_bs("A2").encode() + b"\x1c\x0d"
    link.feed(b"sampah" + a + b)
    assert [parse_hl7(m).spesimen[0].barcode for m in pesan] == ["A1", "A2"]


def test_hl7_tanpa_msh_ditolak():
    import pytest

    with pytest.raises(ValueError):
        parse_hl7("PID|1\rOBX|1|NM|GLU||5\r")
