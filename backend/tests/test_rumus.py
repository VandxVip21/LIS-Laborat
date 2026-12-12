from decimal import Decimal as D

import pytest

from lis.services.rumus import RumusTidakValid, evaluasi_rumus, kode_dalam_rumus

LDL = "CHOL - HDL - TG/5"


def test_rumus_ldl():
    assert evaluasi_rumus(LDL, {"CHOL": D(200), "HDL": D(50), "TG": D(150)}) == D(120)
    assert kode_dalam_rumus(LDL) == {"CHOL", "HDL", "TG"}


def test_rumus_komponen_hilang():
    assert evaluasi_rumus(LDL, {"CHOL": D(200), "HDL": D(50)}) is None


def test_rumus_bagi_nol():
    assert evaluasi_rumus("A / B", {"A": D(1), "B": D(0)}) is None


def test_rumus_kurung_dan_minus():
    assert evaluasi_rumus("-(A + 2) * 1.5", {"A": D(2)}) == D("-6.0")


@pytest.mark.parametrize("rumus", [
    "__import__('os')", "CHOL.real", "CHOL**2", "[1]", "lambda: 1", "chol + 1", "A if B else C", "",
    "A +", "'teks'",
])
def test_rumus_berbahaya(rumus):
    with pytest.raises(RumusTidakValid):
        kode_dalam_rumus(rumus)
