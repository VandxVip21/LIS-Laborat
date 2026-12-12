"""Evaluator rumus pemeriksaan HITUNG (mis. LDL Friedewald 'CHOL - HDL - TG/5').

Hanya angka, kode pemeriksaan [A-Z_][A-Z0-9_]*, + - * / dan kurung yang diizinkan."""
import ast
import re
from decimal import Decimal, DivisionByZero, InvalidOperation

_KODE = re.compile(r"^[A-Z_][A-Z0-9_]*$")
_OPERATOR = (ast.Add, ast.Sub, ast.Mult, ast.Div)


class RumusTidakValid(ValueError):
    pass


def _parse(rumus: str) -> ast.Expression:
    try:
        pohon = ast.parse(rumus, mode="eval")
    except SyntaxError as e:
        raise RumusTidakValid(f"Rumus tidak bisa dibaca: {rumus!r}") from e
    for node in ast.walk(pohon):
        if isinstance(node, (ast.Expression, ast.Load, *_OPERATOR, ast.USub)):
            continue
        if isinstance(node, ast.BinOp) and isinstance(node.op, _OPERATOR):
            continue
        if isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.USub):
            continue
        if isinstance(node, ast.Constant) and type(node.value) in (int, float):
            continue
        if isinstance(node, ast.Name) and _KODE.match(node.id):
            continue
        raise RumusTidakValid(f"Rumus memuat bagian yang tidak diizinkan: {rumus!r}")
    return pohon


def kode_dalam_rumus(rumus: str) -> set[str]:
    return {n.id for n in ast.walk(_parse(rumus)) if isinstance(n, ast.Name)}


def evaluasi_rumus(rumus: str, nilai: dict[str, Decimal]) -> Decimal | None:
    pohon = _parse(rumus)

    def ev(n: ast.AST) -> Decimal:
        if isinstance(n, ast.Expression):
            return ev(n.body)
        if isinstance(n, ast.Constant):
            return Decimal(str(n.value))
        if isinstance(n, ast.Name):
            return nilai[n.id]
        if isinstance(n, ast.UnaryOp):
            return -ev(n.operand)
        a, b = ev(n.left), ev(n.right)
        if isinstance(n.op, ast.Add):
            return a + b
        if isinstance(n.op, ast.Sub):
            return a - b
        if isinstance(n.op, ast.Mult):
            return a * b
        return a / b

    try:
        return ev(pohon)
    except (KeyError, ZeroDivisionError, DivisionByZero, InvalidOperation):
        return None
