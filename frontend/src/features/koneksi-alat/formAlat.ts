import {
  BAUD_BAWAAN, FRAMING_BAWAAN, type ConnectionType, type Instrument, type InstrumentInput,
} from '@/api/instruments'
import { ipv4Sah, portSah } from '@/lib/jaringan'

/** Isian form tambah/ubah alat apa adanya (teks), sebelum diperiksa. */
export interface IsianAlat {
  name: string
  kategori_id: number | null
  model: string
  profile: string | null
  type: Exclude<ConnectionType, 'folder'> | null
  host: string
  port: string
  allowed_ips: string
  serial_port: string
  baud: number | null
  framing: string | null
  protocol: 'astm' | 'hl7' | null
  direction: 'bi' | 'uni' | null
}

export type KolomAlat =
  | 'name' | 'kategori_id' | 'type' | 'host' | 'port' | 'allowed_ips' | 'serial_port' | 'baud' | 'framing'
  | 'protocol' | 'direction'

/** Urutan kolom di layar: galat pertama menurut urutan ini yang diberi fokus. */
export const URUTAN_KOLOM: readonly KolomAlat[] = [
  'name', 'kategori_id', 'type', 'host', 'port', 'allowed_ips', 'serial_port', 'baud', 'framing', 'protocol', 'direction',
]

export const PILIHAN_BAUD = [1200, 2400, 4800, 9600, 19200, 38400, 57600, 115200] as const
export const PILIHAN_FRAMING = ['8N1', '7E1', '7O1', '8E1', '8O1', '7N1', '8N2'] as const

export const JENIS_KONEKSI: { value: Exclude<ConnectionType, 'folder'>; judul: string; ket: string }[] = [
  { value: 'tcp_server', judul: 'TCP/IP, LIS sebagai server', ket: 'Alat yang menghubungi LIS' },
  { value: 'tcp_client', judul: 'TCP/IP, LIS sebagai client', ket: 'LIS yang menghubungi alat' },
  { value: 'serial', judul: 'Serial RS-232', ket: 'Kabel serial atau USB-serial' },
]

export function isianKosong(): IsianAlat {
  return {
    name: '', kategori_id: null, model: '', profile: null, type: null, host: '', port: '', allowed_ips: '',
    serial_port: '', baud: BAUD_BAWAAN, framing: FRAMING_BAWAAN, protocol: 'astm', direction: 'bi',
  }
}

/** Isian dari alat yang sudah ada (Ubah) atau dari isian terakhir (Ubah pengaturan setelah gagal). */
export function isianDari(x: Instrument | InstrumentInput): IsianAlat {
  const c = x.connection
  return {
    name: x.name,
    kategori_id: x.kategori_id,
    model: x.model ?? '',
    profile: x.profile,
    type: c.type === 'folder' ? null : c.type,
    host: c.type === 'tcp_client' ? c.host ?? '' : '',
    port: c.port !== null && c.port !== undefined ? String(c.port) : '',
    allowed_ips: c.allowed_ips ?? '',
    serial_port: c.serial_port ?? '',
    baud: c.baud ?? BAUD_BAWAAN,
    framing: c.framing ?? FRAMING_BAWAAN,
    protocol: x.protocol === 'hl7' ? 'hl7' : 'astm',
    direction: x.direction,
  }
}

/** Satu IP/jaringan IPv4: "192.168.10.31" atau "192.168.10.0/24". */
function jaringanSah(teks: string): boolean {
  const [ip = '', prefiks, ...lebih] = teks.split('/')
  if (lebih.length || !ipv4Sah(ip)) return false
  return prefiks === undefined || (/^\d{1,2}$/.test(prefiks) && Number(prefiks) <= 32)
}

/** Galat per kolom; kosong berarti isian sah. Hanya kolom milik jenis koneksi terpilih yang diperiksa. */
export function periksaIsian(f: IsianAlat): Partial<Record<KolomAlat, string>> {
  const g: Partial<Record<KolomAlat, string>> = {}
  if (!f.name.trim()) g.name = 'Isi nama alat.'
  else if (f.name.trim().length > 80) g.name = 'Nama alat paling panjang 80 karakter.'
  if (f.kategori_id === null) g.kategori_id = 'Pilih jenis pemeriksaan.'
  if (!f.type) g.type = 'Pilih jenis koneksi.'
  const portTeks = f.port.trim()
  if (f.type === 'tcp_client') {
    if (!f.host.trim()) g.host = 'Isi alamat IP alat.'
    else if (!ipv4Sah(f.host)) g.host = 'Alamat IP tidak valid. Contoh: 192.168.10.21.'
  }
  if (f.type === 'tcp_client' || f.type === 'tcp_server') {
    if (!portTeks) g.port = 'Isi nomor port.'
    else if (!portSah(portTeks)) g.port = 'Port harus angka 1 sampai 65535.'
  }
  if (f.type === 'tcp_server' && f.allowed_ips.trim()) {
    const bagian = f.allowed_ips.split(',').map((s) => s.trim()).filter(Boolean)
    if (!bagian.every(jaringanSah)) g.allowed_ips = 'Tulis IP atau jaringan IPv4, pisahkan dengan koma. Contoh: 192.168.10.31.'
  }
  if (f.type === 'serial') {
    if (!f.serial_port.trim()) g.serial_port = 'Isi nama port serial.'
    else if (!/^[^\s@:]+$/.test(f.serial_port.trim())) g.serial_port = 'Nama port tanpa spasi, @, atau titik dua. Contoh: /dev/ttyUSB0 atau COM3.'
    if (!f.baud) g.baud = 'Pilih baud rate.'
    if (!f.framing) g.framing = 'Pilih data bit, paritas, dan stop bit.'
  }
  if (!f.protocol) g.protocol = 'Pilih protokol.'
  if (!f.direction) g.direction = 'Pilih arah data.'
  return g
}

/** Kolom bergalat pertama menurut urutan layar, untuk diberi fokus. */
export function kolomPertama(g: Partial<Record<KolomAlat, string>>): KolomAlat | null {
  return URUTAN_KOLOM.find((k) => g[k]) ?? null
}

/** Isian sah → bentuk `InstrumentInput`. Panggil hanya bila `periksaIsian` kosong. */
export function keInstrumentInput(f: IsianAlat): InstrumentInput {
  const type = f.type!
  return {
    name: f.name.trim(),
    kategori_id: f.kategori_id,
    model: f.model.trim() || null,
    profile: f.profile || null,
    protocol: f.protocol ?? 'astm',
    direction: f.direction ?? 'bi',
    connection: {
      type,
      host: type === 'tcp_client' ? f.host.trim() : null,
      port: type === 'serial' ? null : Number(f.port.trim()),
      serial_port: type === 'serial' ? f.serial_port.trim() : null,
      baud: type === 'serial' ? f.baud : null,
      framing: type === 'serial' ? f.framing : null,
      allowed_ips: type === 'tcp_server' ? f.allowed_ips.split(',').map((s) => s.trim()).filter(Boolean).join(', ') || null : null,
    },
  }
}
