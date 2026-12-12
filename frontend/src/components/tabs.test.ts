import { mount } from '@vue/test-utils'
import { NTab, NTabPane, NTabs } from 'naive-ui'
import { h } from 'vue'
import { describe, expect, it } from 'vitest'

const label = (w: ReturnType<typeof mount>) => w.findAll('.n-tabs-tab').map((t) => t.text())

// naive-ui 2.45.3: NTabPane TANPA isi kehilangan labelnya (slot kosong menimpa prop `tab`).
// Tab tanpa panel (HasilDaftarView) memakai NTab dengan teks di slot; NTabPane hanya untuk tab yang berisi panel.
describe('label tab', () => {
  it('NTab dengan teks di slot tampil', () => {
    const w = mount(() => h(NTabs, { value: 'a' }, () => [h(NTab, { name: 'a' }, () => 'Perlu diisi'), h(NTab, { name: 'b' }, () => 'Revisi')]))
    expect(label(w)).toEqual(['Perlu diisi', 'Revisi'])
  })
  it('NTabPane berisi panel tampil dengan prop tab', () => {
    const w = mount(() => h(NTabs, { value: 'a' }, () => [h(NTabPane, { name: 'a', tab: 'Data' }, () => 'isi'), h(NTabPane, { name: 'b', tab: 'Mapping kode' }, () => 'isi')]))
    expect(label(w)).toEqual(['Data', 'Mapping kode'])
  })
})
