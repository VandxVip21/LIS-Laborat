from decimal import Decimal as D

import pytest

from lis.models import NilaiRujukan
from lis.services.flag import hitung_flag, parse_number


@pytest.mark.parametrize("masuk,keluar", [
    ("12.4", (D("12.4"), "")), ("3,10", (D("3.10"), "")), ("<0.1", (D("0.1"), "<")),
    (">= 500", (D("500"), ">=")), ("-2", (D("-2"), "")), (" 7 ", (D("7"), "")),
    ("hemolisis", None), ("12..4", None), ("", None), (None, None),
])
def test_parse_number(masuk, keluar):
    assert parse_number(masuk) == keluar


HGB_P = NilaiRujukan(nilai_min=D("12"), nilai_max=D("15"), kritis_min=D("7"), kritis_max=D("20"))


@pytest.mark.parametrize("nilai,flag", [
    ("6.9", "LL"), ("7", "L"), ("11.9", "L"), ("12", "N"), ("15", "N"), ("15.1", "H"), ("20", "H"), ("20.1", "HH"),
])
def test_flag(nilai, flag):
    assert hitung_flag(D(nilai), HGB_P) == flag


def test_flag_tanpa_rujukan_atau_nilai():
    assert hitung_flag(D("5"), None) is None
    assert hitung_flag(None, HGB_P) is None


def test_flag_rujukan_sebagian():
    assert hitung_flag(D("200"), NilaiRujukan(nilai_max=D("140"))) == "H"
    assert hitung_flag(D("10"), NilaiRujukan(nilai_max=D("140"))) == "N"
