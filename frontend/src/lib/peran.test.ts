// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { peranBoleh } from './peran'
import { halamanAwal, menuUntuk } from '@/router/menu'

describe('peranBoleh', () => {
  it('koordinator mewarisi akses analis, tidak sebaliknya', () => {
    expect(peranBoleh('KOORDINATOR', ['ADMIN', 'ANALIS'])).toBe(true)
    expect(peranBoleh('ANALIS', ['ADMIN', 'KOORDINATOR'])).toBe(false)
    expect(peranBoleh('LOGISTIK', ['ADMIN', 'ANALIS'])).toBe(false)
    expect(peranBoleh(undefined, ['ADMIN'])).toBe(false)
  })

  it('logistik hanya melihat menu inventory dan langsung diarahkan ke sana', () => {
    const menu = menuUntuk('LOGISTIK').flatMap((g) => g.item.map((m) => m.nama))
    expect(menu).toEqual(['inventory'])
    expect(halamanAwal('LOGISTIK')).toBe('inventory')
  })

  it('koordinator melihat menu analis ditambah inventory', () => {
    const menu = menuUntuk('KOORDINATOR').flatMap((g) => g.item.map((m) => m.nama))
    expect(menu).toEqual(expect.arrayContaining(['penerimaan', 'hasil', 'qc', 'inventory']))
    expect(menu).not.toContain('users')
  })
})
