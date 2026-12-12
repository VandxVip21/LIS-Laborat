"""Port dari src/services/flag.js: parsing angka hasil dan flag dari nilai rujukan."""
import re
from decimal import Decimal, InvalidOperation

from lis.models import NilaiRujukan

_ANGKA = re.compile(r"^([<>]=?)?\s*(-?\d+(?:[.,]\d+)?)$")


def parse_number(v: str | None) -> tuple[Decimal, str] | None:
    """'12.4', '3,10', '<0.1', '>= 500' -> (angka, prefix); selain itu None (hasil teks)."""
    m = _ANGKA.match(str(v if v is not None else "").strip())
    if not m:
        return None
    try:
        return Decimal(m.group(2).replace(",", ".")), m.group(1) or ""
    except InvalidOperation:
        return None


def hitung_flag(num: Decimal | None, ref: NilaiRujukan | None) -> str | None:
    """Batas kritis didahulukan, lalu batas normal."""
    if num is None or ref is None:
        return None
    if ref.kritis_min is not None and num < ref.kritis_min:
        return "LL"
    if ref.kritis_max is not None and num > ref.kritis_max:
        return "HH"
    if ref.nilai_min is not None and num < ref.nilai_min:
        return "L"
    if ref.nilai_max is not None and num > ref.nilai_max:
        return "H"
    return "N"
