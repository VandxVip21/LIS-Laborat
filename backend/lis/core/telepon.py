"""Nomor HP WhatsApp akun (users.no_wa).

Format tersimpan: 62xxxxxxxxxx, angka saja, 10–15 digit, tanpa +, spasi, atau strip. Kosong (NULL) berarti akun itu
tidak bisa dikirimi WhatsApp. Aturan yang sama dipakai frontend (frontend/src/lib/noWa.ts); ubah keduanya bersamaan.
"""
import re

from lis.core.errors import TidakValid

_PEMISAH = re.compile(r"[\s-]+")
_ANGKA = re.compile(r"[0-9]+")
CONTOH = "Contoh: 0812xxxxxxxx."


def _salah(pesan: str) -> TidakValid:
    return TidakValid("NO_WA_TIDAK_VALID", f"{pesan} {CONTOH}")


def normalkan_no_wa(nilai: str | None) -> str | None:
    """08xx, +62xx, atau 62xx (boleh berspasi/berstrip) -> 62xx. Kosong -> None. Format salah -> 422 NO_WA_TIDAK_VALID."""
    if nilai is None or not nilai.strip():
        return None
    s = _PEMISAH.sub("", nilai)
    plus = s.startswith("+")
    if plus:
        s = s[1:]
    if not _ANGKA.fullmatch(s):
        raise _salah("No. HP WhatsApp hanya boleh berisi angka (boleh diawali +, dipisah spasi atau strip).")
    if plus and not s.startswith("62"):
        raise _salah("No. HP WhatsApp harus nomor Indonesia: diawali 08, +62, atau 62.")
    if s.startswith("0"):
        s = "62" + s[1:]
    if not s.startswith("62"):
        raise _salah("No. HP WhatsApp harus nomor Indonesia: diawali 08, +62, atau 62.")
    if s[2:3] == "0":
        raise _salah("No. HP WhatsApp: setelah kode negara 62, nomor tidak diawali 0 (tulis 62812…, bukan 620812…).")
    if not 10 <= len(s) <= 15:
        raise _salah(f"No. HP WhatsApp harus 10–15 digit dalam format 62 (sekarang {len(s)} digit).")
    return s


def samarkan_no_wa(nomor: str | None) -> str | None:
    """628123456789 -> 6281•••••789. Jumlah titik tetap, jadi panjang nomor tidak terbaca."""
    if not nomor:
        return None
    return f"{nomor[:4]}•••••{nomor[-3:]}"
