import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { GalatApi } from '@/api/client'
import { criticalApi } from '@/api/critical'
import { doctorApi, labValidationApi } from '@/api/validation'
import type { CriticalReportBody } from '@/api/types'
import { resetCriticalDb, simulateNewCritical } from './critical'
import { resetScenario, setScenario, type Scenario } from './scenarios'
import { server } from './server'
import { OTP_BENAR, resetValidationDb, simulasikanBalasan } from './validation'

// fetch di Node tidak menerima URL relatif; client memanggil "/api/v1/...". fetch diambil SETELAH MSW
// memasang penyadapnya, supaya permintaan tetap tertangkap mock dan tidak keluar ke jaringan.
beforeAll(() => {
  server.listen({ onUnhandledFrame: 'error' })
  const fetchMsw = globalThis.fetch
  vi.stubGlobal('fetch', (u: RequestInfo | URL, i?: RequestInit) => fetchMsw(new URL(String(u), 'http://lis.test'), i))
})
afterAll(() => { server.close(); vi.unstubAllGlobals() })
beforeEach(() => { resetScenario(); resetCriticalDb(); resetValidationDb() })
afterEach(() => server.resetHandlers())

const pakai = (s: Scenario) => setScenario(s)
async function galat(p: Promise<unknown>): Promise<GalatApi> {
  try { await p } catch (e) { return e as GalatApi }
  throw new Error('seharusnya gagal')
}
const laporan = (ubah: Partial<CriticalReportBody> = {}): CriticalReportBody => ({
  actions: ['report_dpjp'], receiver_name: 'dr. Contoh DPJP', receiver_role: 'DPJP', reported_at: new Date().toISOString(),
  method: 'phone', read_back: true, ...ubah,
})

describe('mock nilai kritis', () => {
  it('normal: tidak ada kasus baru; data jelas fiktif', async () => {
    const k = await criticalApi.listToday()
    expect(k.filter((x) => x.status === 'new')).toHaveLength(0)
    expect(k.every((x) => x.patient.name.startsWith('Pasien Contoh'))).toBe(true)
  })
  it('critical dan multi_critical memberi 1 dan 3 kasus baru', async () => {
    pakai('critical')
    expect((await criticalApi.listToday()).filter((x) => x.status === 'new')).toHaveLength(1)
    pakai('multi_critical')
    expect((await criticalApi.listToday()).filter((x) => x.status === 'new')).toHaveLength(3)
  })
  it('escalated memberi kasus berstatus escalated', async () => {
    pakai('escalated')
    expect((await criticalApi.listToday()).some((x) => x.status === 'escalated')).toBe(true)
  })
  it('tangani lalu lapor: new → handled → awaiting_doctor dengan batas eskalasi', async () => {
    pakai('critical')
    const baru = (await criticalApi.listToday()).find((x) => x.status === 'new')!
    expect((await galat(criticalApi.report(baru.id, laporan()))).status).toBe(409)
    expect((await criticalApi.acknowledge(baru.id)).handled_at).toBeTruthy()
    const hasil = await criticalApi.report(baru.id, laporan())
    expect(hasil.status).toBe('awaiting_doctor')
    expect(hasil.escalation_due_at).toBeTruthy()
  })
  it('laporan ditolak tanpa tindakan, penerima, atau read-back', async () => {
    pakai('critical')
    const baru = (await criticalApi.listToday()).find((x) => x.status === 'new')!
    await criticalApi.acknowledge(baru.id)
    expect((await galat(criticalApi.report(baru.id, laporan({ actions: [] })))).status).toBe(422)
    expect((await galat(criticalApi.report(baru.id, laporan({ receiver_name: ' ' })))).status).toBe(422)
    expect((await galat(criticalApi.report(baru.id, laporan({ read_back: false as true })))).status).toBe(422)
  })
  it('simulasi menambah satu kasus baru', async () => {
    await criticalApi.listToday()
    const baru = simulateNewCritical()
    expect((await criticalApi.listToday()).map((x) => x.id)).toContain(baru.id)
  })
  it('network_error: gagal jaringan menjadi GalatApi status 0', async () => {
    pakai('network_error')
    expect((await galat(criticalApi.listToday())).status).toBe(0)
  })
})

describe('mock status WhatsApp', () => {
  it('wa_failed: ada permintaan gagal dengan riwayat berisi pesan galat gateway', async () => {
    pakai('wa_failed')
    const gagal = (await labValidationApi.listPending()).find((x) => x.wa_status === 'failed')!
    const log = await labValidationApi.waLogs(gagal.id)
    expect(log[0]!.status).toBe('failed')
    expect(log[0]!.error).toBeTruthy()
    expect(log.every((l) => /\*{4}/.test(l.masked_phone))).toBe(true)
  })
  it('kirim ulang ke cadangan mengganti dokter dan mencatat petugas', async () => {
    pakai('wa_failed')
    const gagal = (await labValidationApi.listPending()).find((x) => x.wa_status === 'failed')!
    const p = await labValidationApi.resend(gagal.id, 'backup')
    expect(p.wa_status).toBe('sent')
    expect(p.doctor_name).toContain('Cadangan')
    expect((await labValidationApi.waLogs(gagal.id))[0]!.resent_by).toBe('Analis Contoh')
  })
})

describe('mock halaman dokter', () => {
  it.each([['expired', 'expired'], ['used', 'used'], ['revoked', 'revoked'], ['normal', 'active']] as const)(
    'skenario %s → tautan %s', async (s, status) => {
      pakai(s)
      expect((await doctorApi.link('tok')).status).toBe(status)
    })
  it('bawaan tanpa OTP: otp_required false dan open memberi access token untuk detail', async () => {
    pakai('critical')
    expect((await doctorApi.link('tok')).otp_required).toBe(false)
    const a = await doctorApi.open('tok')
    expect(a.request_id).toBe(7001)
    expect((await doctorApi.detail(a.request_id, a.access_token)).patient.name).toBe('Pasien Contoh 01')
  })
  it.each(['with_otp', 'otp_wrong'] as const)('%s: otp_required true dan open ditolak 403', async (s) => {
    pakai(s)
    expect((await doctorApi.link('tok')).otp_required).toBe(true)
    expect((await galat(doctorApi.open('tok'))).status).toBe(403)
  })
  it('open pada tautan yang tidak aktif: 410', async () => {
    pakai('expired')
    expect((await galat(doctorApi.open('tok'))).status).toBe(410)
  })
  it('OTP benar memberi access token; detail hanya bisa dibaca dengan token itu', async () => {
    pakai('with_otp')
    expect((await doctorApi.sendOtp('tok')).masked_phone).toMatch(/\*{4}/)
    const v = await doctorApi.verifyOtp('tok', OTP_BENAR)
    expect((await galat(doctorApi.detail(v.request_id, 'palsu'))).status).toBe(401)
    const d = await doctorApi.detail(v.request_id, v.access_token)
    expect(d.results.some((r) => r.is_critical)).toBe(true)
    expect(d.patient.name).toBe('Pasien Contoh 01')
  })
  it('otp_wrong: 401 dengan sisa percobaan berkurang sampai 0', async () => {
    pakai('otp_wrong')
    await doctorApi.sendOtp('tok')
    const sisa = []
    for (let i = 0; i < 4; i++) sisa.push((await galat(doctorApi.verifyOtp('tok', OTP_BENAR))).ekstra.attempts_left)
    expect(sisa).toEqual([2, 1, 0, 0])
  })
  it('detail membawa kode balasan, nomor WA LIS, dan keputusan pending', async () => {
    pakai('waiting_reply')
    const v = await doctorApi.verifyOtp('tok', OTP_BENAR)
    const d = await doctorApi.detail(v.request_id, v.access_token)
    expect(d.reply_code).toBe('A7K2')
    expect(d.wa_reply_number).toMatch(/^62\d+$/)
    expect(d.decision).toEqual({ status: 'pending', by: null, at: null, is_self: false })
    expect(d.doctor_reply).toBeNull()
  })
  it('balasan SETUJU dengan catatan mengubah keputusan, balasan, dan catatan', async () => {
    pakai('waiting_reply')
    const v = await doctorApi.verifyOtp('tok', OTP_BENAR)
    expect(simulasikanBalasan(v.request_id, { command: 'approve', note: 'Sesuai klinis.' })).toBe(true)
    const d = await doctorApi.detail(v.request_id, v.access_token)
    expect([d.decision.status, d.decision.is_self]).toEqual(['approved', true])
    expect(d.doctor_reply).toMatchObject({ command: 'approve', text: 'SETUJU A7K2 Sesuai klinis.', note: 'Sesuai klinis.' })
    expect(d.notes.map((n) => [n.text, n.source])).toEqual([['Sesuai klinis.', 'whatsapp']])
  })
  it('ULANG tanpa alasan dianggap tidak dikenali dan tidak mengubah keputusan', async () => {
    pakai('waiting_reply')
    const v = await doctorApi.verifyOtp('tok', OTP_BENAR)
    simulasikanBalasan(v.request_id, { command: 'rerun' })
    const d = await doctorApi.detail(v.request_id, v.access_token)
    expect(d.decision.status).toBe('pending')
    expect(d.doctor_reply?.command).toBe('unrecognized')
  })
  it('conflict: decision dari dokter lain dengan is_self false (GET tetap 200)', async () => {
    pakai('conflict')
    const v = await doctorApi.verifyOtp('tok', OTP_BENAR)
    const d = await doctorApi.detail(v.request_id, v.access_token)
    expect(d.decision).toMatchObject({ status: 'approved', by: 'dr. Contoh Lain, Sp.PK', is_self: false })
  })
})

describe('mock balasan WhatsApp di lab', () => {
  it('balasan dari nomor lain tidak mengubah status; riwayat mencatatnya sebagai diabaikan', async () => {
    pakai('waiting_reply')
    const sebelum = (await labValidationApi.listPending()).find((p) => p.id === 7001)!
    expect(simulasikanBalasan(7001, { command: 'approve', from_other: true })).toBe(false)
    const sesudah = (await labValidationApi.listPending()).find((p) => p.id === 7001)!
    expect([sesudah.wa_status, sesudah.last_reply_summary]).toEqual([sebelum.wa_status, null])
    const masuk = (await labValidationApi.waLogs(7001)).find((l) => l.direction === 'in')!
    expect(masuk).toMatchObject({ matched: false, reason: 'Balasan dari nomor tidak dikenal – diabaikan', from_masked: '0857-****-1234' })
  })
  it('reply_unrecognized: status dan ringkasan balasan berisi teks apa adanya', async () => {
    pakai('reply_unrecognized')
    const p = (await labValidationApi.listPending()).find((x) => x.id === 7001)!
    expect(p.wa_status).toBe('reply_unrecognized')
    expect(p.last_reply_summary).toMatchObject({ command: 'unrecognized', text: 'Oke, nanti saya lihat' })
  })
  it('TERIMA menghentikan eskalasi tanpa memutuskan', async () => {
    pakai('waiting_reply')
    simulasikanBalasan(7001, { command: 'ack' })
    const p = (await labValidationApi.listPending()).find((x) => x.id === 7001)!
    expect([p.wa_status, p.escalation_due_at]).toEqual(['acknowledged', null])
  })
  it('balasan kedua setelah keputusan diabaikan dan dicatat', async () => {
    pakai('replied_approve')
    expect(simulasikanBalasan(7001, { command: 'rerun', note: 'Hemolisis' })).toBe(false)
    expect((await labValidationApi.listPending()).find((x) => x.id === 7001)!.wa_status).toBe('approved')
    const log = await labValidationApi.waLogs(7001)
    expect(log[0]).toMatchObject({ direction: 'in', matched: false, reason: 'A7K2 sudah diputuskan oleh dr. Contoh Jaga, Sp.PK – diabaikan' })
  })
  it('order_id memberi catatan dokter untuk order itu saja', async () => {
    const isi = await labValidationApi.byOrder(9104)
    expect(isi).toHaveLength(1)
    expect(isi[0]).toMatchObject({ id: 7004, reply_code: 'D2R6', wa_status: 'approved' })
    expect(isi[0]!.notes.map((n) => n.text)).toEqual(['Sesuai klinis.'])
    expect(await labValidationApi.byOrder(9999)).toEqual([])
  })
  it('POST __mock/doctor-reply menerapkan balasan seperti simulasi langsung', async () => {
    pakai('waiting_reply')
    const res = await fetch('/api/v1/__mock/doctor-reply', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ request_id: 7001, command: 'note', note: 'Pantau EKG.' }),
    })
    expect(res.ok).toBe(true)
    const p = (await labValidationApi.listPending()).find((x) => x.id === 7001)!
    expect([p.wa_status, p.last_reply_summary?.note]).toEqual(['acknowledged', 'Pantau EKG.'])
  })
})

describe('skenario', () => {
  it('?scenario= di URL berlaku dan diingat di sessionStorage', async () => {
    const { getScenario } = await import('./scenarios')
    window.history.replaceState({}, '', '/?scenario=wa_failed')
    expect(getScenario()).toBe('wa_failed')
    window.history.replaceState({}, '', '/')
    expect(getScenario()).toBe('wa_failed')
    expect(sessionStorage.getItem('lis.mock.scenario')).toBe('wa_failed')
  })
})
