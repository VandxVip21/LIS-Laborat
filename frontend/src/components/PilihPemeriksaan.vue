<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { NInput } from 'naive-ui'
import { get } from '@/api/client'
import type { Pemeriksaan } from '@/api/tipe'
import { rupiah } from '@/lib/format'

const dipilih = defineModel<number[]>({ required: true })
const semua = ref<Pemeriksaan[]>([])
const q = ref('')

onMounted(async () => {
  semua.value = (await get<Pemeriksaan[]>('/master/pemeriksaan?aktif=true')).filter((t) => t.is_orderable)
})

/** Kode parameter yang tercakup sebuah pemeriksaan (panel = anggotanya). */
const cakupan = (t: Pemeriksaan) => (t.is_panel ? t.anggota.map((a) => a.kode) : [t.kode])
const terpakai = computed(() => new Set(semua.value.filter((t) => dipilih.value.includes(t.id)).flatMap(cakupan)))

function bentrok(t: Pemeriksaan) {
  return !dipilih.value.includes(t.id) && cakupan(t).some((k) => terpakai.value.has(k))
}

const tampil = computed(() => {
  const s = q.value.trim().toLowerCase()
  return semua.value.filter((t) => !s || t.kode.toLowerCase().includes(s) || t.nama.toLowerCase().includes(s))
})
const terpilih = computed(() => dipilih.value.map((id) => semua.value.find((t) => t.id === id)).filter(Boolean) as Pemeriksaan[])
const total = computed(() => terpilih.value.reduce((a, t) => a + Number(t.tarif), 0))

function alih(t: Pemeriksaan) {
  if (dipilih.value.includes(t.id)) dipilih.value = dipilih.value.filter((x) => x !== t.id)
  else if (!bentrok(t)) dipilih.value = [...dipilih.value, t.id]
}
</script>

<template>
  <div class="pilih">
    <div>
      <NInput v-model:value="q" placeholder="Cari kode atau nama pemeriksaan" clearable />
      <ul class="katalog">
        <li v-for="t in tampil" :key="t.id">
          <label :class="{ mati: bentrok(t) }">
            <input type="checkbox" :checked="dipilih.includes(t.id)" :disabled="bentrok(t)" @change="alih(t)" />
            <span class="kode">{{ t.kode }}</span>
            <span class="nama">{{ t.nama }}
              <small v-if="t.is_panel" class="redup">{{ t.anggota.map((a) => a.kode).join(', ') }}</small>
              <small v-if="bentrok(t)" class="redup">sudah tercakup pilihan lain</small>
            </span>
            <span class="tarif">{{ rupiah(t.tarif) }}</span>
          </label>
        </li>
      </ul>
    </div>
    <aside class="ringkas">
      <h3>Dipesan</h3>
      <p v-if="!terpilih.length" class="redup">Belum ada pemeriksaan dipilih.</p>
      <ul>
        <li v-for="t in terpilih" :key="t.id"><span>{{ t.nama }}</span><span>{{ rupiah(t.tarif) }}</span></li>
      </ul>
      <p class="total"><span>Total</span><strong>{{ rupiah(total) }}</strong></p>
    </aside>
  </div>
</template>

<style scoped>
.pilih { display: grid; grid-template-columns: 1fr 280px; gap: 1rem; }
.katalog { list-style: none; padding: 0; margin: 0.5rem 0 0; max-height: 320px; overflow-y: auto; border: 1px solid var(--rule); border-radius: 4px; }
.katalog li + li { border-top: 1px solid var(--rule-2); }
.katalog label { display: grid; grid-template-columns: 20px 70px 1fr auto; gap: 0.6rem; align-items: baseline; padding: 0.45rem 0.7rem; cursor: pointer; }
.katalog label:hover { background: var(--steel-bg); }
.katalog label.mati { cursor: not-allowed; color: var(--ink-3); }
.nama small { display: block; }
.tarif { color: var(--ink-2); }
.ringkas { background: var(--page); border: 1px solid var(--rule); border-radius: 4px; padding: 0.8rem 0.9rem; align-self: start; }
.ringkas h3 { font-size: 0.95rem; margin-bottom: 0.4rem; }
.ringkas ul { list-style: none; padding: 0; margin: 0; }
.ringkas li, .total { display: flex; justify-content: space-between; gap: 0.5rem; padding: 0.2rem 0; }
.total { border-top: 1px solid var(--rule); margin: 0.5rem 0 0; padding-top: 0.5rem; }
@media (max-width: 900px) { .pilih { grid-template-columns: 1fr; } }
</style>
