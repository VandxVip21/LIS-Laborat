import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref } from 'vue'
import { mount } from '@vue/test-utils'
import { useIdleLogout } from './useIdleLogout'

const MENIT = 60_000

function pasang(aktifAwal = true) {
  const keluar = vi.fn()
  const aktif = ref(aktifAwal)
  let api!: ReturnType<typeof useIdleLogout>
  const w = mount(defineComponent({
    setup() { api = useIdleLogout({ aktif, onKeluar: keluar }); return () => h('div') },
  }))
  return { w, api, keluar, aktif }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('useIdleLogout', () => {
  it('memberi peringatan 1 menit sebelum keluar, lalu keluar setelah 10 menit tanpa aktivitas', async () => {
    const { api, keluar, w } = pasang()
    await vi.advanceTimersByTimeAsync(9 * MENIT - 1000)
    expect(api.peringatan.value).toBe(false)
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.peringatan.value).toBe(true)
    expect(api.sisaDetik.value).toBe(60)
    await vi.advanceTimersByTimeAsync(30_000)
    expect(api.sisaDetik.value).toBe(30)
    expect(keluar).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(keluar).toHaveBeenCalledTimes(1)
    expect(api.peringatan.value).toBe(false)
    w.unmount()
  })

  it('ketukan atau ketikan mengulang hitungan dan menutup peringatan', async () => {
    const { api, keluar, w } = pasang()
    await vi.advanceTimersByTimeAsync(9 * MENIT + 5000)
    expect(api.peringatan.value).toBe(true)
    window.dispatchEvent(new Event('pointerdown'))
    await vi.advanceTimersByTimeAsync(1000)
    expect(api.peringatan.value).toBe(false)
    await vi.advanceTimersByTimeAsync(9 * MENIT)
    expect(keluar).not.toHaveBeenCalled()
    window.dispatchEvent(new KeyboardEvent('keydown'))
    await vi.advanceTimersByTimeAsync(9 * MENIT)
    expect(keluar).not.toHaveBeenCalled()
    w.unmount()
  })

  it('tombol "Tetap masuk" mengulang hitungan', async () => {
    const { api, keluar, w } = pasang()
    await vi.advanceTimersByTimeAsync(9 * MENIT + 30_000)
    api.tetapMasuk()
    await nextTick()
    expect(api.peringatan.value).toBe(false)
    await vi.advanceTimersByTimeAsync(9 * MENIT)
    expect(keluar).not.toHaveBeenCalled()
    w.unmount()
  })

  it('tidak menghitung selama belum aktif (belum masuk), dan mulai dari nol saat aktif', async () => {
    const { aktif, keluar, w } = pasang(false)
    await vi.advanceTimersByTimeAsync(20 * MENIT)
    expect(keluar).not.toHaveBeenCalled()
    aktif.value = true
    await nextTick()
    await vi.advanceTimersByTimeAsync(10 * MENIT - 1000)
    expect(keluar).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(keluar).toHaveBeenCalledTimes(1)
    w.unmount()
  })
})
