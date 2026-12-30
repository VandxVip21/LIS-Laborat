import { ALAT_LAYANAN_MATI, buka, foto, fotoAktif, PERINGATAN_RAMAI, stubLis, test, type Foto } from './lis'

/** Screenshot sebelum/sesudah di server tanpa flag fitur baru (tampilan yang dipakai sekarang). Lihat foto.spec.ts. */
const FOTO_LAMA: Foto[] = [
  { id: 'T-01-notifikasi-tanpa-flag', tahap: 'A', peran: 'ANALIS', url: '/order', judul: 'Daftar order',
    opsi: { peringatan: PERINGATAN_RAMAI, data: { '/alat/status': ALAT_LAYANAN_MATI } } },
]

for (const f of FOTO_LAMA) {
  test(`foto ${f.id}`, async ({ page, context }, info) => {
    test.skip(!fotoAktif(f.tahap), `foto tahap ${f.tahap} tidak diminta`)
    await stubLis(context, f.peran, f.opsi)
    await buka(page, f.url, f.judul)
    await f.siapkan?.(page)
    await foto(page, info, f.id, { fullPage: f.fullPage })
  })
}
