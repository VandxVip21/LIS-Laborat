"""Bentuk pesan alat setelah di-parse, sama untuk ASTM dan HL7."""
from dataclasses import dataclass, field


@dataclass
class PasienAlat:
    id: str = ""
    nama: str = ""
    tgl_lahir: str = ""
    jk: str = ""


@dataclass
class HasilAlat:
    kode: list[str]          # semua kode yang dikirim alat untuk parameter ini, urut prioritas pencocokan mapping
    nilai: str
    satuan: str = ""
    rujukan: str = ""
    flag: str = ""
    status: str = ""         # ASTM R-9 / HL7 OBX-11: F final, C koreksi, X tidak bisa diperiksa, ...
    waktu: str = ""
    tipe: str = ""           # HL7 OBX-2 (NM, ST, IS, ...); kosong untuk ASTM


@dataclass
class SpesimenAlat:
    kandidat: list[str]      # nomor sampel/barcode yang mungkin, urut prioritas
    pasien: PasienAlat | None = None
    hasil: list[HasilAlat] = field(default_factory=list)

    @property
    def barcode(self) -> str:
        return self.kandidat[0] if self.kandidat else ""


@dataclass
class QueryAlat:
    kandidat: list[str]
    asli: str = ""           # field spesimen Q-3 apa adanya, untuk alat yang minta disalin di balasan (Sysmex)

    @property
    def barcode(self) -> str:
        return self.kandidat[0] if self.kandidat else ""


@dataclass
class PesanAlat:
    protokol: str
    pengirim: str = ""
    spesimen: list[SpesimenAlat] = field(default_factory=list)
    query: list[QueryAlat] = field(default_factory=list)
    # khusus HL7, untuk ACK
    jenis: str = ""
    control_id: str = ""
    versi: str = "2.3.1"
    aplikasi: str = ""
    fasilitas: str = ""


def terpanjang(nilai: list[str]) -> str:
    """Komponen terpanjang biasanya nomor sampel/barcode (mis. Sysmex: '^^   2612110014-01^B')."""
    v = sorted((x.strip() for x in nilai if x and x.strip()), key=len, reverse=True)
    return v[0] if v else ""


def unik(nilai: list[str]) -> list[str]:
    hasil: list[str] = []
    for v in nilai:
        v = (v or "").strip()
        if v and v not in hasil:
            hasil.append(v)
    return hasil
