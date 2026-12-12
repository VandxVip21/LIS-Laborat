"""Aturan Westgard multi-aturan untuk QC harian (temuan audit T2).

z_lama berisi skor-z hasil QC sebelumnya untuk material yang sama, terbaru dulu.
Urutan pemeriksaan: aturan tolak dulu (1-3s, 2-2s, R-4s, 4-1s, 10x), lalu peringatan 1-2s.
"""


def evaluasi(z: float, z_lama: list[float]) -> tuple[str, str | None]:
    if abs(z) > 3:
        return "DITOLAK", "1-3s"
    if z_lama:
        p = z_lama[0]
        if abs(z) > 2 and abs(p) > 2 and (z > 0) == (p > 0):
            return "DITOLAK", "2-2s"
        if (z > 2 and p < -2) or (z < -2 and p > 2):
            return "DITOLAK", "R-4s"
    empat = [z, *z_lama[:3]]
    if len(empat) == 4 and (all(x > 1 for x in empat) or all(x < -1 for x in empat)):
        return "DITOLAK", "4-1s"
    sepuluh = [z, *z_lama[:9]]
    if len(sepuluh) == 10 and (all(x > 0 for x in sepuluh) or all(x < 0 for x in sepuluh)):
        return "DITOLAK", "10x"
    if abs(z) > 2:
        return "PERINGATAN", "1-2s"
    return "DITERIMA", None
