<script setup lang="ts">
import { computed } from 'vue'
import { CircleCheck, Phone, RotateCcw, TriangleAlert } from 'lucide-vue-next'
import type { CriticalAction, ValidationRequestDetail } from '@/api/types'
import { jam, tanggal, tanggalJam } from '@/lib/format'

/** Hasil lengkap untuk ditinjau dokter. Baca saja: keputusan dikirim lewat balasan WhatsApp. */
const props = defineProps<{ detail: ValidationRequestDetail }>()

const NAMA_TINDAKAN: Record<CriticalAction, string> = {
  report_dpjp: 'Dilaporkan ke DPJP',
  call_ward: 'Ruangan ditelepon',
  rerun: 'Sampel diperiksa ulang',
}
const jumlahKritis = computed(() => props.detail.results.filter((r) => r.is_critical).length)
const p = computed(() => props.detail.patient)
</script>

<template>
  <article class="tinjau" aria-labelledby="judul-pasien">
    <header class="identitas">
      <p v-if="detail.priority === 'critical'" class="label-kritis">
        <TriangleAlert :size="16" :stroke-width="2.4" aria-hidden="true" /> NILAI KRITIS
      </p>
      <h1 id="judul-pasien">{{ p.name }}</h1>
      <dl class="data">
        <div><dt>No. RM</dt><dd class="mono">{{ p.mrn }}</dd></div>
        <div><dt>Umur</dt><dd>{{ p.age }} th, {{ p.sex === 'L' ? 'laki-laki' : 'perempuan' }}</dd></div>
        <div><dt>Ruangan</dt><dd>{{ p.ward }}</dd></div>
        <div><dt>Pengirim</dt><dd>{{ detail.order.requested_by }}</dd></div>
        <div><dt>Sampel diambil</dt><dd class="angka">{{ tanggalJam(detail.order.sampled_at) }}</dd></div>
      </dl>
    </header>

    <section aria-labelledby="judul-hasil">
      <h2 id="judul-hasil">Hasil</h2>
      <p v-if="jumlahKritis" class="ringkas-kritis">
        <TriangleAlert :size="16" aria-hidden="true" />
        {{ jumlahKritis }} parameter bernilai kritis.
      </p>
      <table class="tabel-hasil">
        <thead>
          <tr><th scope="col">Parameter</th><th scope="col" class="kanan">Hasil</th><th scope="col">Tanda</th></tr>
        </thead>
        <tbody>
          <tr v-for="r in detail.results" :key="r.code" :class="{ kritis: r.is_critical }">
            <th scope="row">
              <span class="nama">{{ r.name }}</span>
              <span class="rujukan">Rujukan <span class="angka">{{ r.ref_text }}</span> {{ r.unit }}</span>
              <span v-if="r.history.length" class="riwayat">
                Sebelumnya:
                <template v-for="(h, i) in r.history" :key="h.date">
                  <span class="angka">{{ h.value }}</span> ({{ tanggal(h.date) }}){{ i < r.history.length - 1 ? ', ' : '' }}
                </template>
              </span>
              <span v-else class="riwayat">Belum ada hasil sebelumnya.</span>
            </th>
            <td class="kanan">
              <span class="nilai angka">{{ r.value }}</span>
              <span class="satuan">{{ r.unit }}</span>
            </td>
            <td>
              <span v-if="r.is_critical" class="tanda-kritis">
                <TriangleAlert :size="14" :stroke-width="2.6" aria-hidden="true" />KRITIS
              </span>
              <span v-else-if="r.flag" :class="['flag', `flag-${r.flag}`]">{{ r.flag === 'N' ? 'Normal' : r.flag }}</span>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <section aria-labelledby="judul-analis" class="blok">
      <h2 id="judul-analis">Validasi analis</h2>
      <p class="baris-ikon">
        <CircleCheck :size="18" class="ikon-baik" aria-hidden="true" />
        <span>{{ detail.analyst_validation.name }}, pukul <span class="angka">{{ jam(detail.analyst_validation.validated_at) }}</span></span>
      </p>
      <p v-if="detail.analyst_validation.note" class="catatan-analis">“{{ detail.analyst_validation.note }}”</p>
    </section>

    <section v-if="detail.critical_actions.length" aria-labelledby="judul-tindakan" class="blok">
      <h2 id="judul-tindakan">Tindakan nilai kritis</h2>
      <ul class="tindakan">
        <li v-for="(t, i) in detail.critical_actions" :key="i">
          <Phone v-if="t.action !== 'rerun'" :size="16" aria-hidden="true" />
          <RotateCcw v-else :size="16" aria-hidden="true" />
          <div>
            <strong>{{ NAMA_TINDAKAN[t.action] }}</strong>, pukul <span class="angka">{{ jam(t.at) }}</span>
            <br />Penerima: {{ t.receiver }}
            <br />Dibacakan ulang: {{ t.read_back ? 'ya' : 'tidak' }}
          </div>
        </li>
      </ul>
    </section>
  </article>
</template>

<style scoped>
.tinjau { display: flex; flex-direction: column; gap: 1.25rem; }
.identitas { display: flex; flex-direction: column; gap: 0.55rem; }
.label-kritis {
  align-self: flex-start; display: inline-flex; align-items: center; gap: 0.35rem; margin: 0;
  padding: 0.2rem 0.55rem; border-radius: 4px; background: var(--critical); color: #fff; font-weight: 900;
  font-size: 0.82rem; letter-spacing: 0.04em;
}
.data { display: grid; grid-template-columns: auto 1fr; gap: 0.25rem 0.9rem; margin: 0; }
.data div { display: contents; }
.data dt { color: var(--ink-3); }
.data dd { margin: 0; }
h2 { margin-bottom: 0.5rem; }
.ringkas-kritis { display: flex; align-items: center; gap: 0.35rem; margin: 0 0 0.5rem; color: var(--critical); font-weight: 700; }

.tabel-hasil { width: 100%; border-collapse: collapse; background: var(--surface); border: 1px solid var(--rule); }
.tabel-hasil thead th { text-align: left; font-size: 0.82rem; color: var(--ink-2); padding: 0.45rem 0.6rem;
  background: var(--page); border-bottom: 1px solid var(--rule); }
.tabel-hasil tbody th, .tabel-hasil td { padding: 0.6rem; border-bottom: 1px solid var(--rule-2); vertical-align: top;
  text-align: left; font-weight: 400; }
.tabel-hasil .kanan { text-align: right; }
.tabel-hasil tr.kritis th, .tabel-hasil tr.kritis td { background: var(--critical-bg); }
.tabel-hasil tr.kritis th { box-shadow: inset 4px 0 0 var(--critical); }
.nama { display: block; font-weight: 700; }
.rujukan, .riwayat { display: block; font-size: 0.82rem; color: var(--ink-2); }
.riwayat { color: var(--ink-3); }
.nilai { display: block; font-size: 1.1rem; font-weight: 700; }
tr.kritis .nilai { color: var(--critical); }
.satuan { font-size: 0.8rem; color: var(--ink-3); white-space: nowrap; }
.tanda-kritis { display: inline-flex; align-items: center; gap: 0.2rem; padding: 0.05rem 0.35rem; border-radius: 3px;
  background: var(--critical); color: #fff; font-weight: 900; font-size: 0.78rem; }

.blok p { margin: 0; }
.baris-ikon { display: flex; align-items: center; gap: 0.4rem; }
.ikon-baik { color: var(--good); flex: none; }
.catatan-analis { margin-top: 0.35rem !important; color: var(--ink-2); font-style: italic; }
.tindakan { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.6rem; }
.tindakan li { display: flex; gap: 0.5rem; align-items: flex-start; padding: 0.6rem 0.7rem; background: var(--surface);
  border: 1px solid var(--rule); border-radius: 6px; }
.tindakan li > svg { flex: none; margin-top: 0.2rem; color: var(--ink-2); }
</style>
