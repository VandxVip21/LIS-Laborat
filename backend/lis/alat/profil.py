"""Profil alat yang umum dipakai di lab Indonesia: protokol, cara sambung, kekhasan format, dan mapping kode lazim.

Profil adalah titik awal, bukan jaminan: kode tes kimia/imun mengikuti nama tes yang diatur di alat, dan format
host query bisa berbeda per versi firmware. Uji setiap alat dengan sampel sungguhan sebelum dipakai (lihat docs/11).
"""
import re
from dataclasses import dataclass, field

from lis.alat import contoh


@dataclass(frozen=True)
class Profil:
    kode: str
    nama: str
    merk: str
    bidang: str
    protokol: str                 # ASTM | HL7
    koneksi: str                  # cara sambung yang lazim
    port: str                     # contoh isian kolom port
    dua_arah: bool                # host query/worklist didukung dan formatnya sudah diuji
    catatan: str
    # (kode yang dikirim alat, calon kode pemeriksaan di LIS, urut prioritas)
    peta: tuple[tuple[str, tuple[str, ...]], ...] = ()
    format_tes: str = "^^^{kode}"         # ASTM: Universal Test ID di balasan query
    format_spesimen: str = "{barcode}"    # ASTM: O-3 di balasan query; {asli} = salin Q-3 apa adanya
    hanya_tipe: frozenset[str] = field(default_factory=frozenset)  # HL7: OBX-2 yang dianggap hasil (kosong=semua)
    abaikan: str = ""                     # regex kode non-hasil yang dilewati tanpa peringatan
    contoh: str = "astm_kimia"            # nama fungsi di lis.alat.contoh untuk simulator

    def diabaikan(self, kode: list[str], tipe: str) -> bool:
        if self.hanya_tipe and tipe and tipe not in self.hanya_tipe:
            return True
        return bool(self.abaikan) and any(re.fullmatch(self.abaikan, k, re.IGNORECASE) for k in kode)

    def pesan_contoh(self, barcode: str) -> str:
        return getattr(contoh, self.contoh)(barcode)


def _sama(*kode: str) -> tuple[tuple[str, tuple[str, ...]], ...]:
    return tuple((k, (k,)) for k in kode)


_HEMA_DASAR = _sama("WBC", "RBC", "HGB", "HCT", "MCV", "MCH", "MCHC", "PLT", "RDW-CV", "RDW-SD", "MPV", "PDW", "PCT")
_KIMIA = (
    ("GLU", ("GDS", "GLU", "GLUKOSA")), ("CHOL", ("CHOL", "KOLESTEROL")), ("TG", ("TG", "TRIGLISERIDA")),
    ("HDL", ("HDL", "HDL-C")), ("HDL-C", ("HDL", "HDL-C")), ("LDL", ("LDL", "LDL-C")), ("LDL-C", ("LDL", "LDL-C")),
    ("UREA", ("UREUM", "UREA")), ("BUN", ("BUN",)), ("CREA", ("KREA", "CREA", "KREATININ")),
    ("UA", ("UA", "ASAM-URAT")), ("ALT", ("SGPT", "ALT")), ("AST", ("SGOT", "AST")), ("ALP", ("ALP",)),
    ("GGT", ("GGT",)), ("TBIL", ("BILT", "TBIL")), ("DBIL", ("BILD", "DBIL")), ("TP", ("TP", "PROTEIN")),
    ("ALB", ("ALB", "ALBUMIN")),
)

PROFIL: dict[str, Profil] = {p.kode: p for p in [
    Profil(
        kode="sysmex-xn", nama="Sysmex XN-L / XN (XN-330, 350, 450, 550, 1000)", merk="Sysmex", bidang="Hematologi",
        protokol="ASTM", koneksi="TCP_SERVER", port="5100", dua_arah=True,
        catatan="Di alat: Settings > Host > ASTM, isi IP komputer LIS dan port. Alat menyambung ke LIS. "
                "Host query aktif bila 'Query' dinyalakan; LIS membalas daftar tes per barcode.",
        peta=_HEMA_DASAR + _sama("P-LCR") + (
            ("NEUT%", ("NEUT%", "NEUT", "SEG")), ("LYMPH%", ("LYMPH%", "LYMPH", "LIMFOSIT")),
            ("MONO%", ("MONO%", "MONO", "MONOSIT")), ("EO%", ("EO%", "EOS", "EOSINOFIL")),
            ("BASO%", ("BASO%", "BASO", "BASOFIL")), ("NEUT#", ("NEUT#",)), ("LYMPH#", ("LYMPH#",)),
            ("MONO#", ("MONO#",)), ("EO#", ("EO#",)), ("BASO#", ("BASO#",)), ("IG%", ("IG%",)), ("IG#", ("IG#",)),
        ),
        format_tes="^^^^{kode}^1", format_spesimen="{asli}", contoh="astm_sysmex",
    ),
    Profil(
        kode="sysmex-xp", nama="Sysmex XP-100 / XP-300", merk="Sysmex", bidang="Hematologi",
        protokol="ASTM", koneksi="SERIAL", port="/dev/ttyUSB0@9600", dua_arah=False,
        catatan="Kabel RS-232 (USB-serial) ke komputer LIS. Di alat pilih format output ASTM, 9600 baud, 8N1.",
        peta=_HEMA_DASAR + _sama("P-LCR") + (
            ("NEUT%", ("NEUT%", "NEUT", "SEG")), ("LYM%", ("LYMPH%", "LYMPH", "LIMFOSIT")), ("MXD%", ("MXD%", "MXD")),
            ("NEUT#", ("NEUT#",)), ("LYM#", ("LYMPH#",)), ("MXD#", ("MXD#",)),
        ),
        contoh="astm_sysmex",
    ),
    Profil(
        kode="mindray-bc", nama="Mindray BC (BC-20s, 30s, 5000, 5150, 5380, 6000)", merk="Mindray",
        bidang="Hematologi", protokol="HL7", koneksi="TCP_SERVER", port="5200", dua_arah=False,
        catatan="Di alat: Setup > Communication > LIS, protokol HL7, isi IP komputer LIS dan port. "
                "Kode dicocokkan dengan nama parameter (WBC, HGB, ...) atau kode LOINC yang dikirim alat.",
        peta=_HEMA_DASAR + (
            ("NEU%", ("NEUT%", "NEUT", "SEG")), ("LYM%", ("LYMPH%", "LYMPH", "LIMFOSIT")),
            ("MON%", ("MONO%", "MONO", "MONOSIT")), ("EOS%", ("EO%", "EOS", "EOSINOFIL")),
            ("BAS%", ("BASO%", "BASO", "BASOFIL")), ("NEU#", ("NEUT#",)), ("LYM#", ("LYMPH#",)),
            ("MON#", ("MONO#",)), ("EOS#", ("EO#",)), ("BAS#", ("BASO#",)),
        ),
        hanya_tipe=frozenset({"NM"}), abaikan=r"30525-0|Age|08\d{3}|01\d{3}|15\d{3}|.*Histogram.*",
        contoh="hl7_mindray_bc",
    ),
    Profil(
        kode="mindray-bs", nama="Mindray BS (BS-120, 200, 230, 240, 380, 430, 480, 800)", merk="Mindray",
        bidang="Kimia klinik", protokol="HL7", koneksi="TCP_SERVER", port="5300", dua_arah=False,
        catatan="Di alat: Setup > Communication > Host, protokol HL7. Kode tes = nama/nomor tes yang Anda atur di "
                "menu tes alat; samakan dengan kolom 'Kode di alat' di mapping.",
        peta=_KIMIA, contoh="hl7_mindray_bs",
    ),
    Profil(
        kode="erba-xl", nama="Erba XL-200 / XL-640 / XL-1000", merk="Erba Mannheim", bidang="Kimia klinik",
        protokol="ASTM", koneksi="SERIAL", port="/dev/ttyUSB0@9600", dua_arah=False,
        catatan="ASTM lewat RS-232 atau LAN. Kode tes = nama pendek tes di alat.",
        peta=_KIMIA,
    ),
    Profil(
        kode="snibe-maglumi", nama="Snibe Maglumi (800, 2000, X3, X8)", merk="Snibe", bidang="Imunologi",
        protokol="ASTM", koneksi="TCP_SERVER", port="5400", dua_arah=False,
        catatan="LIS setting di software Maglumi: ASTM, TCP/IP. Kode tes = nama tes di Maglumi (TSH, FT4, ...).",
        peta=_sama("TSH", "FT3", "FT4", "T3", "T4", "CEA", "AFP", "PSA", "FPSA", "CA125", "CA153", "CA199",
                   "FERRITIN", "HBSAG", "VITD", "PCT", "HSCRP", "TROPI", "CKMB", "NTPROBNP"),
    ),
    Profil(
        kode="astm-umum", nama="ASTM E1394 umum (alat lain)", merk="", bidang="Umum",
        protokol="ASTM", koneksi="TCP_SERVER", port="5500", dua_arah=False,
        catatan="Untuk alat ASTM yang tidak ada di daftar (mis. cobas c111, DiaSys, Dirui). Kode tes dibaca dari "
                "Universal Test ID record R. Cek pesan pertama di menu Alat lalu isi mapping.",
    ),
    Profil(
        kode="hl7-umum", nama="HL7 v2 ORU umum (alat lain)", merk="", bidang="Umum",
        protokol="HL7", koneksi="TCP_SERVER", port="5600", dua_arah=False,
        catatan="Untuk alat HL7 v2.x (MLLP) yang tidak ada di daftar. Kode dari OBX-3/OBX-4, barcode dari OBR-3/OBR-2.",
        contoh="hl7_mindray_bs",
    ),
]}

UMUM = {"ASTM": PROFIL["astm-umum"], "HL7": PROFIL["hl7-umum"]}


def profil_untuk(kode: str | None, protokol: str) -> Profil:
    """Profil alat; bila kosong/tidak dikenal pakai profil umum sesuai protokol."""
    return PROFIL.get(kode or "") or UMUM.get("HL7" if protokol == "HL7" else "ASTM")
