# Temuan lain (di luar fitur yang sedang dikerjakan)

Temuan yang terlihat saat mengerjakan fitur lain, tetapi bukan berasal dari fitur itu. Tidak diubah di branch
tempat temuan dicatat; dikerjakan terpisah.

## 2026-12-24 · Sidebar (AppLayout), dicatat di branch `feature/dashboard-baru`

Ditemukan pada screenshot Dashboard (`docs/screenshots/dashboard/01–12`). Diperiksa di browser (Chrome, mode mock,
peran ADMIN, halaman Dashboard skenario `dashboard_ramai`) pada 1024x768 dan 1440x900.

### 1. Latar sidebar berhenti di tinggi layar pada screenshot satu halaman penuh

- Yang terlihat: di screenshot `fullPage`, panel gelap sidebar hanya setinggi layar (768 atau 900 px); di bawahnya
  latar halaman.
- Penyebab: `.samping` memakai `position: sticky; top: 0; height: 100vh`. Screenshot satu halaman penuh menggambar
  seluruh halaman sekaligus, jadi elemen setinggi `100vh` tampil setinggi layar saja.
- Pemakaian nyata: **tidak bermasalah.** Saat halaman Dashboard digulir sampai bawah (gulir 956 px di 1024x768,
  351 px di 1440x900), sidebar tetap menempel di atas (`top` 0) dan setinggi layar penuh (768 / 900 px).
- Usulan: tidak perlu mengubah tata letak. Bila screenshot dokumentasi perlu sidebar penuh, ambil screenshot
  setinggi layar, atau samakan tinggi viewport dengan tinggi halaman sebelum mengambil screenshot.

### 2. Menu terakhir ADMIN terpotong di bawah

- Yang terlihat: menu ADMIN (17 tautan, terakhir "Audit log") tidak muat. Di 1440x900 tautan di bagian bawah
  terpotong di atas kotak akun; di 1024x768 lebih banyak lagi yang tersembunyi.
- Hasil pengukuran (`nav[aria-label="Menu utama"]`):

  | Layar | Tinggi isi menu | Tinggi area menu | Perlu digulir |
  |---|---|---|---|
  | 1024x768 | 878 px | 599 px | 279 px |
  | 1440x900 | 878 px | 731 px | 147 px |

- Bisa dicapai: **ya.**
  - Roda tetikus di atas menu menggulir menu sampai "Audit log" tampil utuh di tepi bawah area menu, tidak
    tertutup kotak akun (diperiksa dengan `elementFromPoint` di tengah tautan).
  - Tab keyboard sampai ke "Audit log", dan browser menggulir menu sehingga tautan itu tampil utuh.
- Masalahnya:
  - Tidak ada penanda bahwa menu bisa digulir selain tautan yang terpotong. Scrollbar bisa tidak terlihat,
    tergantung sistem operasi.
  - Komentar di `AppLayout.vue` (`@media (max-height: 900px)`) berbunyi "agar semua menu admin muat tanpa gulir",
    padahal menu ADMIN tetap perlu digulir di kedua ukuran.
  - Media query yang sama menurunkan tinggi tautan menu ke 40 px. Pedoman target sentuh di dashboard baru minimal
    44 px.
- Usulan untuk pekerjaan terpisah, pilih salah satu atau gabungan:
  - padatkan menu ADMIN, misalnya dengan grup yang bisa dilipat atau jarak antargrup yang lebih kecil;
  - beri bayangan atau gradasi di tepi bawah area menu saat masih ada isi di bawahnya;
  - perbaiki komentar media query supaya sesuai dengan perilaku sebenarnya.

## 2026-12-24 · e2e koneksi alat, dicatat di branch `feature/dashboard-baru`

### 3. Test "tambah alat TCP client" kadang gagal (tidak stabil)

- Test: `e2e/koneksi-alat/alur.spec.ts`, "tambah alat TCP client → Simpan → pop-up → berhasil → baris Terhubung dan
  disorot", baris `expect(... .langkah li .nth(2)).toHaveClass(/s-berjalan/)`.
- Yang terlihat: langkah ketiga pop-up berpindah dari `s-menunggu` langsung ke `s-selesai`, tanpa pernah terlihat
  `s-berjalan`.
- Frekuensi: 1 dari 10 kali tanpa pengaman backend e2e, 1 dari 5 kali dengan pengaman. Jadi bukan akibat pengaman.
- Penyebab yang paling mungkin: di mock, tiap langkah tes koneksi hanya berlangsung 0,9 detik (`LANGKAH_MS`), dan
  pop-up membaca status dengan polling. Bila dua polling jatuh tepat sebelum dan sesudah langkah ketiga, keadaan
  "berjalan" tidak pernah tampil. Ini juga bisa terjadi di pemakaian nyata untuk langkah yang cepat, dan tidak
  salah.
- Usulan untuk pekerjaan terpisah: test memeriksa keadaan "sedang berjalan" pada skenario `alat_lambat` (langkah 3
  detik); di skenario cepat cukup diperiksa bahwa langkah ketiga sampai di `s-berjalan` atau `s-selesai`.
- **Status 2026-12-25: diperbaiki di test, aplikasi dan mock tidak diubah.**
  - Penyebab pasti: polling pertama langsung setelah POST, lalu 1 detik setelah tiap jawaban, ditambah jeda mock
    350 ms. Status terbaca kira-kira pada 0,35, 1,7, dan 3,05 detik, sedangkan tahap menyimpan hanya 1,8–2,7 detik.
    Polling kedua jatuh di tepi awal jendela itu. Sebelum perbaikan, test ini gagal 13 dari 30 kali bila diulang.
  - Test `alat_ok` kini memeriksa ketiga langkah berakhir `s-selesai`. Keadaan "sedang berjalan" diperiksa di test
    baru dengan skenario `alat_lambat`, yang tahap menyimpannya 3 detik.
  - Hasil: 60/60 lulus (kedua test, masing-masing diulang 30 kali). Uji mutasi (tahap menyimpan tidak pernah
    "berjalan") menggagalkan test baru.

## 2026-12-29 · API pengguna, dicatat di branch `feature/dokter-no-wa`

### 4. `PUT /users/{id}` dengan `"peran": null` menghasilkan 500

- Yang terlihat: `PUT /api/v1/users/{id}` dengan badan `{"peran": null}` dijawab **500**, bukan 422. Frontend tidak
  pernah mengirim `null` untuk peran (dropdown Peran selalu terisi), jadi layar Pengguna tidak terkena. Klien lain
  yang memanggil API langsung bisa terkena.
- Sudah ada sebelum `feature/dokter-no-wa`: kode yang sama ada di `081fa76` (`feature/dashboard-baru`).
- Penyebab (`backend/lis/api/users.py`):
  - `UserUbah.peran` bertipe `Peran | None`, jadi `null` lolos validasi.
  - `model_dump(exclude_unset=True)` tetap menyimpan kunci `peran` bernilai `None`, sehingga `"peran" in d` benar.
  - `_role_id(db, None)` mencari `Role.kode IS NULL`; tidak ada barisnya, dan `scalar_one()` melempar
    `NoResultFound`, yang tidak ditangani.
- Kemungkinan bernasib sama (belum dicoba): `"nama": null` (kolom `nama` wajib terisi), `"aktif": null`, dan
  `"password": null` (`cek_kekuatan` menerima `None`).
- Usulan untuk branch tersendiri:
  - tolak `null` untuk isian yang tidak boleh kosong (`nama`, `peran`, `aktif`, `password`) dengan 422 di skema,
    tetapi tetap izinkan `null` untuk `no_sip` dan `no_wa` (artinya dikosongkan);
  - `_role_id` menjawab 422 bila kode peran tidak dikenal, bukan melempar galat yang tidak ditangani;
  - tambahkan test backend untuk tiap isian bernilai `null`.

## 2026-12-30 · e2e dashboard, dicatat di branch `fix/tata-letak`

### 5. Test "satu kasus dengan rincian: Laporkan sekarang membuka order kasus itu" sekali gagal

- Test: `e2e/dashboard/kritis-wa-mati.spec.ts:25`, proyek `kritis-wa-mati-1024`. Server 5198 (flag kritis-wa
  mati), data diteruskan dari halaman mode mock dengan skenario `dashboard_ramai_rinci`. Test membuka dashboard
  sebagai ANALIS, mengeklik "Laporkan sekarang", lalu menunggu alamat `/hasil/order/9001`.
- Yang terlihat: gagal satu kali pada run pertama seluruh suite dashboard di `fix/tata-letak`, sesudah branch itu
  ditumpuk di atas `feature/dokter-no-wa`: 115 lulus, 1 gagal, 2 dilewati. Pesan galatnya tidak tercatat, karena
  dari keluaran run itu hanya ringkasannya yang dibaca.
- Diulang:
  - test itu saja: lulus;
  - seluruh suite: 116 lulus, 2 dilewati;
  - berkasnya diulang 10 kali (`--repeat-each=10`): 40/40 lulus;
  - di `feature/dokter-no-wa`, seluruh suite juga 116 lulus, 2 dilewati.
- Penyebab: **belum diketahui.** Dugaan bahwa server Vite mengoptimasi ulang dependensi lalu memuat ulang halaman
  tidak terbukti, karena cache `node_modules/.vite/deps` terakhir ditulis 29-12-2026, sebelum run itu.
- Jejak: `playwright.dashboard.config.ts` sudah memakai `trace: 'retain-on-failure'` dan
  `screenshot: 'only-on-failure'`, jadi run yang gagal itu sempat meninggalkan trace di
  `frontend/test-results/dashboard/`. Trace itu hilang karena Playwright mengosongkan `outputDir` setiap kali run
  dimulai, dan suite langsung dijalankan ulang.
- Bila gagal lagi, sebelum menjalankan ulang:
  - salin `frontend/test-results/dashboard/` ke luar repo;
  - simpan keluaran reporter selengkapnya, bukan hanya ringkasan;
  - buka trace-nya dengan `npx playwright show-trace <folder test>/trace.zip`.
- Status: belum diperbaiki. Test, aplikasi, dan konfigurasi tidak diubah.
