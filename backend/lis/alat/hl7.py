"""HL7 v2.x: framing MLLP (VT ... FS CR), parsing ORU^R01, dan ACK. Port dari src/hl7/hl7.js."""
import re
from collections.abc import Callable
from datetime import datetime

from lis.alat.pesan import HasilAlat, PasienAlat, PesanAlat, SpesimenAlat, terpanjang, unik

VT, FS, CR = 0x0B, 0x1C, 0x0D
TIPE_BUKAN_NILAI = ("ED", "RP")  # gambar histogram/scattergram dan penunjuk file


class MllpLink:
    def __init__(self, tulis: Callable[[bytes], None]):
        self.tulis = tulis
        self.on_pesan: Callable[[str], None] | None = None
        self._buf = b""

    def feed(self, data: bytes) -> None:
        self._buf += data
        while True:
            s = self._buf.find(VT)
            if s < 0:
                self._buf = b""
                return
            e = self._buf.find(FS, s + 1)
            if e < 0:
                self._buf = self._buf[s:]
                return
            pesan = self._buf[s + 1:e].decode("latin1")
            lanjut = e + 1
            if lanjut < len(self._buf) and self._buf[lanjut] == CR:
                lanjut += 1
            self._buf = self._buf[lanjut:]
            if self.on_pesan:
                self.on_pesan(pesan)

    def kirim(self, teks: str) -> None:
        self.tulis(bytes([VT]) + teks.encode("latin1") + bytes([FS, CR]))


def _unescape(v: str, d: dict) -> str:
    e = d["esc"]
    if not v or e not in v:
        return v or ""
    for kode, ganti in (("F", d["field"]), ("S", d["comp"]), ("R", d["rep"]), ("T", d["sub"])):
        v = v.replace(f"{e}{kode}{e}", ganti)
    return v.replace(f"{e}E{e}", e)


def parse_hl7(teks: str) -> PesanAlat:
    seg = [s for s in re.split(r"\r\n|\r|\n", teks) if s]
    msh = next((s for s in seg if s.startswith("MSH")), None)
    if msh is None or len(msh) < 8:
        raise ValueError("Bukan pesan HL7: segmen MSH tidak ditemukan")
    fs = msh[3]
    enc = (msh.split(fs) + ["", ""])[1] or "^~\\&"
    enc = enc + "^~\\&"[len(enc):]
    d = {"field": fs, "comp": enc[0], "rep": enc[1], "esc": enc[2], "sub": enc[3]}

    def get(s: str, n: int) -> str:
        """MSH-n = elemen ke n-1 (MSH-1 adalah pemisah itu sendiri); segmen lain: elemen ke n."""
        f = s.split(d["field"])
        i = n - 1 if s.startswith("MSH") else n
        return f[i] if i < len(f) else ""

    def komp(v: str) -> list[str]:
        return (v or "").split(d["rep"])[0].split(d["comp"])

    out = PesanAlat(protokol="HL7", jenis="^".join(x for x in komp(get(msh, 9))[:2] if x),
                    control_id=get(msh, 10), versi=get(msh, 12) or "2.3.1",
                    aplikasi=komp(get(msh, 3))[0], fasilitas=komp(get(msh, 4))[0])
    out.pengirim = " ".join(unik([out.aplikasi, out.fasilitas]))
    pasien: PasienAlat | None = None
    cur: SpesimenAlat | None = None
    for s in seg:
        t = s[:3]
        if t == "PID":
            pasien = PasienAlat(id=terpanjang(komp(get(s, 3))[:1] + komp(get(s, 2))[:1]),
                                nama=" ".join(x for x in komp(get(s, 5)) if x), tgl_lahir=get(s, 7), jk=get(s, 8))
            cur = None
        elif t == "OBR":
            cur = SpesimenAlat(kandidat=unik([komp(get(s, 3))[0], komp(get(s, 2))[0]]), pasien=pasien)
            out.spesimen.append(cur)
        elif t == "SPM":
            if cur is not None:
                cur.kandidat = unik(cur.kandidat + [terpanjang(komp(get(s, 2)))])
        elif t == "OBX":
            tipe = get(s, 2).strip().upper()
            if tipe in TIPE_BUKAN_NILAI:
                continue
            if cur is None:
                cur = SpesimenAlat(kandidat=[], pasien=pasien)
                out.spesimen.append(cur)
            ce = komp(get(s, 3)) + [""] * 6
            # CE: kode^teks^sistem^kode alternatif^teks alternatif^sistem alternatif. Nama sistem (LN, 99MRC) dilewati.
            kode = unik([ce[0], ce[1], ce[3], ce[4], get(s, 4)])
            cur.hasil.append(HasilAlat(
                kode=kode, nilai=_unescape(get(s, 5), d).strip(), satuan=komp(get(s, 6))[0].strip(),
                rujukan=get(s, 7).strip(), flag=get(s, 8).strip(), status=get(s, 11).strip(),
                waktu=get(s, 14).strip(), tipe=tipe))
    return out


def waktu_hl7(t: datetime | None = None) -> str:
    return (t or datetime.now()).strftime("%Y%m%d%H%M%S")


def buat_ack(p: PesanAlat | None, kode: str = "AA", teks: str = "") -> str:
    ts = waktu_hl7()
    trigger = ((p.jenis if p else "").split("^") + ["", ""])[1] or "R01"

    def aman(v) -> str:
        return re.sub(r"[|^~\\&\r\n]", " ", str(v or ""))

    msa = f"MSA|{kode}|{aman(p.control_id if p else '')}" + (f"|{aman(teks)[:80]}" if teks else "")
    return "\r".join([
        f"MSH|^~\\&|LIS|LAB|{aman(p.aplikasi if p else '')}|{aman(p.fasilitas if p else '')}|{ts}||ACK^{trigger}|"
        f"ACK{ts}|P|{(p.versi if p else '') or '2.3.1'}",
        msa,
    ]) + "\r"
