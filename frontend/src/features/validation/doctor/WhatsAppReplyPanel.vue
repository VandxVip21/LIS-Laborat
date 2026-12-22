<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { Check, Copy, MessageCircle, NotebookPen, RotateCcw } from 'lucide-vue-next'
import { FORMAT_BALASAN, tautanWa, teksBalasan } from '../balasan'

/**
 * Dokter memutuskan dengan membalas WhatsApp ke nomor LIS. Tombol membuka WhatsApp dengan teks awal terisi
 * (wa.me); halaman ini sendiri tidak mengirim keputusan apa pun. Nomor LIS datang dari API (wa_reply_number).
 */
const props = defineProps<{ kode: string; nomor: string; sudahDiputuskan: boolean }>()

const tautan = computed(() => ({
  setuju: tautanWa(props.nomor, teksBalasan('approve', props.kode)),
  ulang: tautanWa(props.nomor, teksBalasan('rerun', props.kode)),
  catatan: tautanWa(props.nomor, teksBalasan('note', props.kode)),
}))

const salin = ref<'awal' | 'tersalin' | 'manual'>('awal')
const kotakKode = ref<HTMLElement | null>(null)
let jeda: ReturnType<typeof setTimeout> | null = null

async function salinKode() {
  try {
    await navigator.clipboard.writeText(props.kode)
    salin.value = 'tersalin'
  } catch {
    // Browser lama atau izin ditolak: pilih teks kode supaya dokter bisa menyalin sendiri.
    const r = document.createRange()
    if (kotakKode.value) r.selectNodeContents(kotakKode.value)
    window.getSelection()?.removeAllRanges()
    window.getSelection()?.addRange(r)
    salin.value = 'manual'
  }
  if (jeda) clearTimeout(jeda)
  jeda = setTimeout(() => (salin.value = 'awal'), 2500)
}
onBeforeUnmount(() => { if (jeda) clearTimeout(jeda) })
</script>

<template>
  <section class="balas" aria-labelledby="judul-balas">
    <h2 id="judul-balas">Balas lewat WhatsApp</h2>
    <p class="arah">
      Keputusan Anda dicatat dari balasan WhatsApp ke nomor laboratorium, bukan dari halaman ini.
      Sertakan kode permintaan berikut.
    </p>

    <div class="kode-baris">
      <span class="label-kode">Kode permintaan</span>
      <span ref="kotakKode" class="kode-besar mono" data-kode>{{ kode }}</span>
      <button type="button" class="tombol kedua salin" @click="salinKode">
        <Check v-if="salin === 'tersalin'" :size="18" aria-hidden="true" />
        <Copy v-else :size="18" aria-hidden="true" />
        {{ salin === 'tersalin' ? 'Tersalin' : 'Salin kode' }}
      </button>
      <p class="info-salin" aria-live="polite">
        <template v-if="salin === 'manual'">Kode sudah dipilih. Salin secara manual.</template>
      </p>
    </div>

    <p v-if="sudahDiputuskan" class="sudah">Keputusan Anda sudah tercatat. Anda masih bisa menambah catatan.</p>
    <div class="aksi">
      <template v-if="!sudahDiputuskan">
        <a class="tombol utama" :href="tautan.setuju" target="_blank" rel="noopener noreferrer" data-aksi="setuju">
          <MessageCircle :size="20" aria-hidden="true" /> Setujui lewat WhatsApp
        </a>
        <p class="petunjuk">Teks “<span class="mono">SETUJU {{ kode }}</span>” sudah terisi. Tambahkan catatan bila perlu, lalu kirim.</p>
        <a class="tombol kedua" :href="tautan.ulang" target="_blank" rel="noopener noreferrer" data-aksi="ulang">
          <RotateCcw :size="20" aria-hidden="true" /> Minta ulang lewat WhatsApp
        </a>
        <p class="petunjuk">Tulis alasan setelah kode. <strong>Alasan wajib</strong>, mis. “<span class="mono">ULANG {{ kode }} sampel hemolisis</span>”.</p>
      </template>
      <a class="tombol kedua" :href="tautan.catatan" target="_blank" rel="noopener noreferrer" data-aksi="catatan">
        <NotebookPen :size="20" aria-hidden="true" /> Tambah catatan
      </a>
    </div>

    <div class="format">
      <h3>Format balasan</h3>
      <dl>
        <template v-for="f in FORMAT_BALASAN" :key="f.perintah">
          <dt class="mono">{{ f.contoh(kode) }}</dt>
          <dd>{{ f.arti }}</dd>
        </template>
      </dl>
      <p class="redup">Huruf besar atau kecil sama saja. Bila Anda membalas langsung pesan notifikasi, kode boleh tidak ditulis.</p>
    </div>
  </section>
</template>

<style scoped>
.balas { display: flex; flex-direction: column; gap: 0.75rem; padding: 1rem 0.9rem; background: var(--surface);
  border: 1px solid var(--rule); border-radius: 8px; }
.arah { margin: 0; color: var(--ink-2); }
.kode-baris { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 0.2rem 0.75rem; }
.label-kode { grid-column: 1 / -1; font-size: 0.85rem; color: var(--ink-3); font-weight: 700; }
.kode-besar { font-size: 2.1rem; font-weight: 700; letter-spacing: 0.18em; color: var(--ink); user-select: all; }
.salin { width: auto; min-height: 44px; }
.info-salin { grid-column: 1 / -1; margin: 0; font-size: 0.85rem; color: var(--ink-2); min-height: 0; }
.info-salin:empty { display: none; }
.sudah { margin: 0; padding: 0.5rem 0.65rem; background: var(--good-bg); color: var(--good); font-weight: 700; border-radius: 6px; }
.aksi { display: flex; flex-direction: column; gap: 0.45rem; }
.aksi .tombol { text-decoration: none; }
.petunjuk { margin: -0.1rem 0 0.35rem; font-size: 0.85rem; color: var(--ink-2); }
.format { border-top: 1px solid var(--rule); padding-top: 0.75rem; }
.format h3 { margin: 0 0 0.45rem; font-size: 0.95rem; }
.format dl { margin: 0 0 0.45rem; display: grid; gap: 0.15rem; }
.format dt { font-weight: 700; font-size: 0.9rem; margin-top: 0.3rem; }
.format dd { margin: 0; color: var(--ink-2); font-size: 0.88rem; }
.format p { margin: 0; font-size: 0.85rem; }
</style>
