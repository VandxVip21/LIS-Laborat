<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue'
import { NButton, NInput, NModal } from 'naive-ui'
import { ArrowDownToLine, ArrowUpFromLine, Cable, X } from 'lucide-vue-next'
import type { InstrumentInput, Kategori } from '@/api/instruments'
import type { ProfilAlat } from '@/api/tipe'
import {
  isianKosong, JENIS_KONEKSI, keInstrumentInput, kolomPertama, periksaIsian, PILIHAN_BAUD, PILIHAN_FRAMING,
  type IsianAlat, type KolomAlat,
} from './formAlat'

/**
 * Form tambah/ubah alat (hanya ADMIN). Galat tampil di bawah kolomnya setelah Simpan ditekan, dan kolom bergalat
 * pertama diberi fokus. Simpan hanya memancarkan isian yang sah; penyimpanan ke server diurus pemanggil.
 */
const props = defineProps<{
  show: boolean
  /** null = tambah alat baru. */
  alatId: number | null
  awal: IsianAlat | null
  kategori: Kategori[]
  profil: ProfilAlat[]
  sibuk: boolean
  galatServer: string
}>()
const emit = defineEmits<{ tutup: []; simpan: [InstrumentInput] }>()

const isian = reactive<IsianAlat>(isianKosong())
const dicoba = ref(false)
const formEl = ref<HTMLFormElement | null>(null)

watch(() => [props.show, props.awal] as const, ([buka]) => {
  if (!buka) return
  Object.assign(isian, props.awal ? { ...props.awal } : isianKosong())
  dicoba.value = false
}, { immediate: true })

const galat = computed(() => (dicoba.value ? periksaIsian(isian) : {}))
const judul = computed(() => (props.alatId === null ? 'Tambah alat' : `Ubah ${props.awal?.name ?? 'alat'}`))
const ID = (k: KolomAlat) => `fa-${k}`
const idGalat = (k: KolomAlat) => `fa-${k}-galat`
/** Atribut aksesibilitas untuk kolom isian. */
const atribut = (k: KolomAlat, bantuan?: string) => ({
  id: ID(k),
  'aria-invalid': galat.value[k] ? ('true' as const) : undefined,
  'aria-describedby': [galat.value[k] ? idGalat(k) : '', bantuan ?? ''].filter(Boolean).join(' ') || undefined,
})

async function simpan() {
  dicoba.value = true
  const g = periksaIsian(isian)
  const pertama = kolomPertama(g)
  if (pertama) {
    await nextTick()
    const wadah = formEl.value?.querySelector<HTMLElement>(`[data-kolom="${pertama}"]`)
    wadah?.querySelector<HTMLElement>('input, select, textarea, button')?.focus()
    return
  }
  emit('simpan', keInstrumentInput(isian))
}

const IKON_JENIS = { tcp_server: ArrowDownToLine, tcp_client: ArrowUpFromLine, serial: Cable }
const MASTER = { name: 'master', params: { entitas: 'alat' } }
</script>

<template>
  <NModal :show="show" :mask-closable="false" :auto-focus="true" @update:show="(v: boolean) => { if (!v) emit('tutup') }">
    <div class="form-alat" role="dialog" aria-modal="true" aria-labelledby="judul-form-alat">
      <header class="kepala">
        <h2 id="judul-form-alat">{{ judul }}</h2>
        <button type="button" class="tutup" aria-label="Tutup" @click="emit('tutup')"><X :size="20" aria-hidden="true" /></button>
      </header>

      <form ref="formEl" novalidate @submit.prevent="simpan">
        <div class="kisi">
          <div class="kolom" data-kolom="name">
            <label :for="ID('name')">Nama alat</label>
            <NInput v-model:value="isian.name" placeholder="Contoh: Imunologi 01" :maxlength="80"
              :status="galat.name ? 'error' : undefined" :input-props="atribut('name')" />
            <p v-if="galat.name" :id="idGalat('name')" class="galat">{{ galat.name }}</p>
          </div>
          <div class="kolom" data-kolom="kategori_id">
            <label :for="ID('kategori_id')">Jenis pemeriksaan</label>
            <select v-model="isian.kategori_id" class="isian" :class="{ salah: galat.kategori_id }" v-bind="atribut('kategori_id')">
              <option :value="null" disabled>Pilih jenis pemeriksaan</option>
              <option v-for="k in kategori" :key="k.id" :value="k.id">{{ k.nama }}</option>
            </select>
            <p v-if="galat.kategori_id" :id="idGalat('kategori_id')" class="galat">{{ galat.kategori_id }}</p>
          </div>
          <div class="kolom">
            <label for="fa-model">Merk dan model</label>
            <NInput v-model:value="isian.model" placeholder="Contoh: Contoh IM-100" :maxlength="120" :input-props="{ id: 'fa-model' }" />
          </div>
          <div class="kolom">
            <label for="fa-profil">Profil alat <span class="redup">(opsional)</span></label>
            <select id="fa-profil" v-model="isian.profile" class="isian" aria-describedby="fa-profil-bantuan">
              <option :value="null">Tanpa profil</option>
              <option v-for="p in profil" :key="p.kode" :value="p.kode">{{ p.nama }}</option>
            </select>
            <p id="fa-profil-bantuan" class="bantuan">Dipakai untuk saran pemetaan kode di Master data.</p>
          </div>
        </div>

        <fieldset class="kelompok" data-kolom="type" :aria-describedby="galat.type ? idGalat('type') : undefined">
          <legend>Jenis koneksi</legend>
          <div class="kartu-jenis">
            <button v-for="j in JENIS_KONEKSI" :key="j.value" type="button" class="kartu" :class="{ terpilih: isian.type === j.value }"
              :aria-pressed="isian.type === j.value" @click="isian.type = j.value">
              <component :is="IKON_JENIS[j.value]" :size="20" aria-hidden="true" />
              <span class="judul-kartu">{{ j.judul }}</span>
              <span class="ket-kartu">{{ j.ket }}</span>
            </button>
          </div>
          <p v-if="galat.type" :id="idGalat('type')" class="galat">{{ galat.type }}</p>

          <div v-if="isian.type === 'tcp_client'" class="kisi rincian-jenis">
            <div class="kolom" data-kolom="host">
              <label :for="ID('host')">IP alat</label>
              <NInput v-model:value="isian.host" placeholder="192.168.10.21" class="mono"
                :status="galat.host ? 'error' : undefined" :input-props="{ ...atribut('host'), inputmode: 'decimal', autocomplete: 'off' }" />
              <p v-if="galat.host" :id="idGalat('host')" class="galat">{{ galat.host }}</p>
            </div>
            <div class="kolom kecil" data-kolom="port">
              <label :for="ID('port')">Port</label>
              <NInput v-model:value="isian.port" placeholder="5000" class="mono"
                :status="galat.port ? 'error' : undefined" :input-props="{ ...atribut('port'), inputmode: 'numeric' }" />
              <p v-if="galat.port" :id="idGalat('port')" class="galat">{{ galat.port }}</p>
            </div>
          </div>

          <div v-else-if="isian.type === 'tcp_server'" class="kisi rincian-jenis">
            <div class="kolom kecil" data-kolom="port">
              <label :for="ID('port')">Port</label>
              <NInput v-model:value="isian.port" placeholder="5100" class="mono"
                :status="galat.port ? 'error' : undefined" :input-props="{ ...atribut('port', 'fa-port-bantuan'), inputmode: 'numeric' }" />
              <p v-if="galat.port" :id="idGalat('port')" class="galat">{{ galat.port }}</p>
              <p id="fa-port-bantuan" class="bantuan">Port yang dibuka LIS. Isikan port yang sama di menu LIS pada alat.</p>
            </div>
            <div class="kolom" data-kolom="allowed_ips">
              <label :for="ID('allowed_ips')">IP alat yang diizinkan <span class="redup">(disarankan)</span></label>
              <NInput v-model:value="isian.allowed_ips" placeholder="192.168.10.31" class="mono"
                :status="galat.allowed_ips ? 'error' : undefined" :input-props="{ ...atribut('allowed_ips', 'fa-ip-bantuan'), autocomplete: 'off' }" />
              <p v-if="galat.allowed_ips" :id="idGalat('allowed_ips')" class="galat">{{ galat.allowed_ips }}</p>
              <p id="fa-ip-bantuan" class="bantuan">Hanya alamat ini yang boleh menyambung. Kosong berarti semua komputer di jaringan.</p>
            </div>
          </div>

          <div v-else-if="isian.type === 'serial'" class="kisi rincian-jenis tiga">
            <div class="kolom" data-kolom="serial_port">
              <label :for="ID('serial_port')">Port serial</label>
              <NInput v-model:value="isian.serial_port" placeholder="/dev/ttyUSB0 atau COM3" class="mono"
                :status="galat.serial_port ? 'error' : undefined" :input-props="{ ...atribut('serial_port'), autocomplete: 'off' }" />
              <p v-if="galat.serial_port" :id="idGalat('serial_port')" class="galat">{{ galat.serial_port }}</p>
            </div>
            <div class="kolom" data-kolom="baud">
              <label :for="ID('baud')">Baud</label>
              <select v-model="isian.baud" class="isian mono" :class="{ salah: galat.baud }" v-bind="atribut('baud')">
                <option v-for="b in PILIHAN_BAUD" :key="b" :value="b">{{ b }}</option>
              </select>
              <p v-if="galat.baud" :id="idGalat('baud')" class="galat">{{ galat.baud }}</p>
            </div>
            <div class="kolom" data-kolom="framing">
              <label :for="ID('framing')">Data/paritas/stop</label>
              <select v-model="isian.framing" class="isian mono" :class="{ salah: galat.framing }" v-bind="atribut('framing', 'fa-framing-bantuan')">
                <option v-for="f in PILIHAN_FRAMING" :key="f" :value="f">{{ f }}</option>
              </select>
              <p v-if="galat.framing" :id="idGalat('framing')" class="galat">{{ galat.framing }}</p>
              <p id="fa-framing-bantuan" class="bantuan">Samakan dengan menu komunikasi di alat. Umumnya 8N1.</p>
            </div>
          </div>
        </fieldset>

        <div class="kisi">
          <fieldset class="kelompok" data-kolom="protocol" :aria-describedby="galat.protocol ? idGalat('protocol') : undefined">
            <legend>Protokol</legend>
            <label class="pilihan"><input v-model="isian.protocol" type="radio" name="fa-protokol" value="astm" /> ASTM E1381/E1394</label>
            <label class="pilihan"><input v-model="isian.protocol" type="radio" name="fa-protokol" value="hl7" /> HL7 v2.x</label>
            <p v-if="galat.protocol" :id="idGalat('protocol')" class="galat">{{ galat.protocol }}</p>
          </fieldset>
          <fieldset class="kelompok" data-kolom="direction" :aria-describedby="galat.direction ? idGalat('direction') : undefined">
            <legend>Arah data</legend>
            <label class="pilihan"><input v-model="isian.direction" type="radio" name="fa-arah" value="bi" /> Dua arah: worklist dan hasil</label>
            <label class="pilihan"><input v-model="isian.direction" type="radio" name="fa-arah" value="uni" /> Satu arah: hasil saja</label>
            <p v-if="galat.direction" :id="idGalat('direction')" class="galat">{{ galat.direction }}</p>
          </fieldset>
        </div>

        <p class="catatan redup">
          Alat berbasis folder, aktif/nonaktif, dan pemetaan kode diatur di
          <RouterLink :to="MASTER" @click="emit('tutup')">Master data</RouterLink>.
        </p>
        <p v-if="galatServer" class="galat-server" role="alert">Alat belum tersimpan: {{ galatServer }}</p>

        <footer class="tombol">
          <NButton :disabled="sibuk" @click="emit('tutup')">Batal</NButton>
          <NButton type="primary" attr-type="submit" :loading="sibuk">Simpan</NButton>
        </footer>
      </form>
    </div>
  </NModal>
</template>

<style scoped>
.form-alat {
  width: min(760px, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); overflow-y: auto; padding: 1rem 1.3rem 1.1rem;
  background: var(--surface); border-radius: 6px; box-shadow: 0 18px 50px rgba(29, 43, 42, 0.35);
}
.kepala { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 0.8rem; }
.kepala h2 { font-size: 1.2rem; }
.tutup {
  display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; padding: 0;
  background: none; border: 1px solid transparent; border-radius: 4px; color: var(--ink-2); cursor: pointer;
}
.tutup:hover { border-color: var(--rule); }
.kisi { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 0.8rem 1rem; margin-bottom: 0.8rem; }
.kisi.tiga { grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) minmax(0, 1fr); }
.kolom { display: flex; flex-direction: column; gap: 0.25rem; min-width: 0; }
.kolom > label, legend { font-weight: 700; font-size: 0.9rem; color: var(--ink); }
.isian {
  height: 34px; padding: 0 0.5rem; border: 1px solid #e0e0e6; border-radius: 3px; background: var(--surface);
  font: inherit; color: var(--ink); width: 100%;
}
.isian:hover { border-color: var(--steel); }
.isian.salah { border-color: var(--critical); }
.mono :deep(input), select.mono { font-family: var(--mono); }
.galat { margin: 0; color: var(--critical); font-size: 0.84rem; }
.bantuan { margin: 0; color: var(--ink-3); font-size: 0.82rem; }
.kelompok { border: 0; padding: 0; margin: 0 0 0.9rem; min-width: 0; }
.kelompok legend { padding: 0; margin-bottom: 0.35rem; }
.kartu-jenis { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 0.6rem; }
.kartu {
  display: grid; grid-template-columns: auto 1fr; grid-template-rows: auto auto; column-gap: 0.5rem; align-items: center;
  text-align: left; padding: 0.6rem 0.7rem; background: var(--surface); border: 1px solid var(--rule); border-radius: 6px;
  cursor: pointer; font: inherit; color: var(--ink-2);
}
.kartu svg { grid-row: span 2; color: var(--ink-3); }
.kartu:hover { border-color: var(--steel); }
.kartu.terpilih { border: 2px solid var(--steel); background: var(--steel-bg); padding: calc(0.6rem - 1px) calc(0.7rem - 1px); color: var(--ink); }
.kartu.terpilih svg { color: var(--steel); }
.judul-kartu { font-weight: 700; color: var(--ink); font-size: 0.9rem; }
.ket-kartu { font-size: 0.82rem; }
.rincian-jenis { margin: 0.8rem 0 0; padding: 0.8rem; background: var(--page); border-radius: 6px; }
.pilihan { display: flex; align-items: center; gap: 0.45rem; padding: 0.2rem 0; cursor: pointer; }
.pilihan input { width: 16px; height: 16px; accent-color: var(--steel); margin: 0; }
.catatan { font-size: 0.86rem; margin: 0.2rem 0 0.6rem; }
.galat-server { color: var(--critical); background: var(--critical-bg); padding: 0.5rem 0.7rem; border-radius: 4px; margin: 0 0 0.6rem; }
.tombol { display: flex; justify-content: flex-end; gap: 0.5rem; border-top: 1px solid var(--rule); padding-top: 0.8rem; }
@media (max-width: 720px) {
  .kisi, .kisi.tiga, .kartu-jenis { grid-template-columns: 1fr; }
}
</style>
