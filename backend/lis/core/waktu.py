from datetime import date, datetime
from zoneinfo import ZoneInfo

from lis.core.config import get_settings


def zona() -> ZoneInfo:
    return ZoneInfo(get_settings().tz_tampilan)


def sekarang_lokal() -> datetime:
    return datetime.now(zona())


def hari_ini() -> date:
    """Tanggal kalender lab (WIB), dipakai untuk penomoran harian."""
    return sekarang_lokal().date()


def tanggal_lokal(t: datetime) -> date:
    return t.astimezone(zona()).date()


def format_tanggal(t: datetime) -> str:
    """dd-mm-yyyy HH:MM waktu lab, untuk pesan ke pengguna."""
    return t.astimezone(zona()).strftime("%d-%m-%Y %H:%M")
