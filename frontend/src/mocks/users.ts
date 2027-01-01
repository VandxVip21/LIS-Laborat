import { delay, http, HttpResponse } from 'msw'
import { PESAN_NO_WA_DIPAKAI, periksaNoWa } from '@/lib/noWa'
import { getScenario, JEDA_MS } from './scenarios'

/**
 * Mock halaman Pengguna (Master data › Pengguna), hanya pada skenario `pengguna_no_wa`. Skenario lain meneruskan
 * `/users` ke backend asli, jadi demo biasa tetap memakai akun sungguhan.
 *
 * Bentuk jawaban = backend (`UserBaca`, termasuk `no_wa` lengkap karena /users hanya untuk ADMIN). Aturan nomor
 * WhatsApp sama dengan backend/lis/api/users.py: format lewat `periksaNoWa` (422 `NO_WA_TIDAK_VALID`), hanya untuk
 * Dokter PK (422 `NO_WA_KHUSUS_DOKTER_PK`), unik antar akun (409 `NO_WA_DIPAKAI`), dan peran yang diganti dari
 * Dokter PK melepas nomornya. Password hanya diperiksa garis besarnya (minimal 10 karakter, berisi huruf dan
 * angka). Semua data fiktif.
 */
export interface UserMock {
  id: number; username: string; nama: string; peran: string; no_sip: string | null; no_wa: string | null
  aktif: boolean; wajib_ganti_password: boolean; terakhir_login: string | null; terkunci: boolean
}

const MENIT = 60_000
const lalu = (m: number) => new Date(Date.now() - m * MENIT).toISOString()

function awal(): UserMock[] {
  const dasar = { no_sip: null, no_wa: null, aktif: true, wajib_ganti_password: false, terkunci: false }
  return [
    { ...dasar, id: 9001, username: 'admin_contoh', nama: 'Admin Contoh', peran: 'ADMIN', terakhir_login: lalu(3) },
    { ...dasar, id: 9002, username: 'dr_rina', nama: 'dr. Rina Contoh, Sp.PK', peran: 'DOKTER_PK',
      no_sip: 'SIP-CONTOH-001', no_wa: '628123456789', terakhir_login: lalu(60 * 20) },
    { ...dasar, id: 9003, username: 'dr_bayu', nama: 'dr. Bayu Contoh, Sp.PK', peran: 'DOKTER_PK',
      no_sip: 'SIP-CONTOH-002', terakhir_login: lalu(60 * 26) },
    { ...dasar, id: 9004, username: 'analis_sari', nama: 'Sari Analis Contoh', peran: 'ANALIS', terakhir_login: lalu(15) },
  ]
}

let db: { users: UserMock[]; nomor: number } | null = null
const data = () => (db ??= { users: awal(), nomor: 0 })

/** Untuk test: buang data agar disusun ulang. */
export function resetUserDb() { db = null }

const galat = (status: number, detail: string, kode: string) => HttpResponse.json({ detail, kode }, { status })
const urut = (u: UserMock[]) => [...u].sort((a, b) => a.nama.localeCompare(b.nama, 'id'))
const ID_FIKTIF = /^9\d{3}$/

/** true bila skenario ini milik mock Pengguna; selain itu permintaan diteruskan. */
async function aktif(): Promise<boolean> {
  if (getScenario() !== 'pengguna_no_wa') return false
  if (JEDA_MS) await delay(JEDA_MS)
  return true
}

function passwordLemah(p: unknown): boolean {
  return typeof p !== 'string' || p.length < 10 || !/[a-zA-Z]/.test(p) || !/\d/.test(p)
}

/** Aturan nomor WhatsApp setelah format lolos; null = boleh. */
function tolakNoWa(nomor: string | null, peran: string, kecualiId?: number) {
  if (nomor && peran !== 'DOKTER_PK') {
    return galat(422, 'No. HP WhatsApp hanya untuk akun Dokter PK. Kosongkan isian ini untuk peran lain.', 'NO_WA_KHUSUS_DOKTER_PK')
  }
  if (nomor && data().users.some((u) => u.no_wa === nomor && u.id !== kecualiId)) {
    return galat(409, PESAN_NO_WA_DIPAKAI, 'NO_WA_DIPAKAI')
  }
  return null
}

export const userHandlers = [
  http.get('*/api/v1/users', async () => {
    if (!(await aktif())) return
    return HttpResponse.json(urut(data().users))
  }),
  http.post('*/api/v1/users', async ({ request }) => {
    if (!(await aktif())) return
    const b = (await request.json()) as Partial<UserMock> & { password?: string }
    if (passwordLemah(b.password)) return galat(422, 'Password harus minimal 10 karakter, berisi huruf dan angka.', 'PASSWORD_LEMAH')
    const wa = periksaNoWa(b.no_wa)
    if (!wa.ok) return galat(422, wa.pesan, 'NO_WA_TIDAK_VALID')
    const tolak = tolakNoWa(wa.nomor, b.peran ?? 'ANALIS')
    if (tolak) return tolak
    const d = data()
    if (d.users.some((u) => u.username === b.username)) return galat(409, 'Data dengan kode/nomor yang sama sudah ada.', 'DATA_GANDA')
    d.nomor += 1
    const baru: UserMock = {
      id: 9100 + d.nomor, username: b.username ?? '', nama: b.nama ?? '', peran: b.peran ?? 'ANALIS', no_sip: b.no_sip ?? null,
      no_wa: wa.nomor, aktif: true, wajib_ganti_password: true, terakhir_login: null, terkunci: false,
    }
    d.users.push(baru)
    return HttpResponse.json(baru, { status: 201 })
  }),
  http.put('*/api/v1/users/:id', async ({ params, request }) => {
    if (!ID_FIKTIF.test(String(params.id)) || !(await aktif())) return
    const u = data().users.find((x) => x.id === Number(params.id))
    if (!u) return galat(404, 'User tidak ditemukan.', 'TIDAK_DITEMUKAN')
    const { password, ...b } = (await request.json()) as Partial<UserMock> & { password?: string }
    if (password !== undefined && passwordLemah(password)) {
      return galat(422, 'Password harus minimal 10 karakter, berisi huruf dan angka.', 'PASSWORD_LEMAH')
    }
    const peran = b.peran ?? u.peran
    if ('no_wa' in b) {
      const wa = periksaNoWa(b.no_wa)
      if (!wa.ok) return galat(422, wa.pesan, 'NO_WA_TIDAK_VALID')
      const tolak = tolakNoWa(wa.nomor, peran, u.id)
      if (tolak) return tolak
      b.no_wa = wa.nomor
    }
    if (peran !== 'DOKTER_PK') b.no_wa = null // peran diganti dari Dokter PK: nomornya dilepas
    Object.assign(u, b, password ? { wajib_ganti_password: true } : {})
    return HttpResponse.json(u)
  }),
  http.post('*/api/v1/users/:id/buka-kunci', async ({ params }) => {
    if (!ID_FIKTIF.test(String(params.id)) || !(await aktif())) return
    const u = data().users.find((x) => x.id === Number(params.id))
    if (!u) return galat(404, 'User tidak ditemukan.', 'TIDAK_DITEMUKAN')
    u.terkunci = false
    return HttpResponse.json(u)
  }),
]
