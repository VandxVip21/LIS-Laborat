/** Pemeriksaan format alamat jaringan untuk form alat. Dipakai juga oleh mock agar aturannya sama. */

/** IPv4 bertitik empat bagian, 0–255, tanpa nol di depan (mis. "192.168.10.21"). */
export function ipv4Sah(teks: string): boolean {
  const bagian = teks.trim().split('.')
  return bagian.length === 4 && bagian.every((b) => /^(0|[1-9]\d{0,2})$/.test(b) && Number(b) <= 255)
}

/** Port TCP 1–65535, angka bulat. */
export function portSah(nilai: string | number | null | undefined): boolean {
  if (nilai === null || nilai === undefined) return false
  const teks = String(nilai).trim()
  if (!/^\d{1,5}$/.test(teks)) return false
  const n = Number(teks)
  return n >= 1 && n <= 65535
}
