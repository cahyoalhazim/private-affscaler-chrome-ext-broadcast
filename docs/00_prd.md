# Product Requirements Document (PRD)

## Ekstensi Chrome: TikTok Shop / Tokopedia Seller Center Affiliate Auto-Broadcast

| Atribut Dokumen        | Detail                                                                    |
| :--------------------- | :------------------------------------------------------------------------ |
| **Nama Produk**        | Affiliate Auto-Broadcast Chrome Extension                                 |
| **Platform Target**    | Google Chrome (Manifest V3)                                               |
| **Integrasi Utama**    | Tokopedia / TikTok Shop Seller Center (`https://seller-id.tokopedia.com`) |
| **Halaman Chat Utama** | `https://seller-id.tokopedia.com/affiliate/im`                            |
| **Target Pengguna**    | _Product Owner_ / _Seller_ TikTok Shop & Tokopedia                        |
| **Status**             | Implemented v1.1 (Affscaler Design System & Direct IM Flow)             |
| **Tanggal**            | 20 Desember 2026                                                          |

---

## 1. Ringkasan Produk & Latar Belakang

### 1.1 Masalah

Saat ini, _seller_ atau pemilik produk di **Tokopedia / TikTok Shop Seller Center** harus mencari kreator/affiliator secara manual melalui halaman **Temukan Kreator**, melakukan _scroll_ berulang kali untuk melihat daftar yang panjang, lalu membuka profil atau ruang _chat_ satu per satu untuk mengirim pesan penawaran kolaborasi. Proses ini memakan waktu, rentan terlewat, dan mengganggu pekerjaan lain di browser.

### 1.2 Solusi

Membangun **Ekstensi Google Chrome** khusus untuk _seller_ yang mengotomatisasi alur mulai dari:

1. Memvalidasi sesi login Seller Center.
2. Menyediakan seluruh filter kreator langsung di dalam antarmuka ekstensi secara dinamis.
3. Mengumpulkan (_scrape_) daftar affiliator hasil filter hingga batas maksimum yang ditentukan melalui **JSON Interceptor** API Seller Center (dengan _fallback_ DOM), lalu menutup tab scraping dan menampilkan daftar **Review Affiliator** di popup sebelum pengiriman.
4. Mengirimkan pesan _broadcast_ 1-on-1 berdasarkan _Master Template_ langsung melalui URL percakapan `https://seller-id.tokopedia.com/affiliate/im?creator_id=<creator_id>` pada satu tab terisolasi di latar belakang (tanpa mengganggu produktivitas pengguna dan terkunci dari intervensi manual).
5. Memberikan laporan ringkasan lengkap beserta notifikasi suara/ekstensi setelah selesai.

---

## 2. Tujuan & Metrik Keberhasilan (KPI)

- **Efisiensi Operasional:** Mengurangi waktu penjangkauan (_outreach_) ratusan hingga ribuan affiliator secara signifikan dibanding metode manual.
- **Akurasi Sinkronisasi Filter:** Seluruh opsi filter yang aktif di halaman _Temukan Kreator_ Seller Center dapat dimuat dan dipilih melalui ekstensi secara dinamis.
- **Tingkat Keberhasilan Pengiriman:** Persentase pesan terkirim (_Delivery Success Rate_) yang terukur jelas beserta pencatatan kegagalan per akun.
- **Non-Disruptive UX:** Pengguna tetap dapat bekerja normal di tab atau aplikasi lain tanpa intervensi manual yang tidak disengaja pada tab kerja otomatis.

---

## 3. Ruang Lingkup (Scope)

### 3.1 Termasuk dalam Versi 1.0 (_In-Scope_)

- Deteksi & validasi sesi login aktif pada `https://seller-id.tokopedia.com`.
- CRUD _Master Template Broadcast_ (banyak template pesan).
- Sinkronisasi & tampilan dinamis filter **Kreator**, **Pengikut**, dan **Performa** dari halaman _Temukan Kreator_.
- _Auto-scroll scraping_ daftar affiliator dengan batas maksimum (_max limit_) yang dapat dikonfigurasi.
- Pengiriman pesan otomatis 1-on-1 melalui halaman **Chat** (`https://seller-id.tokopedia.com/affiliate/im`).
- Eksekusi di latar belakang pada satu tab Chrome khusus dengan mekanisme kunci interaksi pengguna (_anti-intervention overlay_).
- Pelacakan progres _real-time_, notifikasi suara & sistem saat selesai, serta tab laporan ringkasan (_Start Time_, _End Time_, jumlah berhasil, jumlah gagal).

### 3.2 Di Luar Ruang Lingkup Versi 1.0 (_Out-of-Scope_)

- Manajemen balasan _chat_ otomatis (AI chatbot/auto-reply).
- Integrasi ke _marketplace_ selain TikTok Shop / Tokopedia Seller Center.
- Aplikasi desktop/mobile native di luar Chrome Extension.

---

## 4. Target Pengguna (_User Persona_)

- **Seller / Product Owner TikTok Shop & Tokopedia:** Mengelola toko aktif dan secara rutin merekrut affiliator baru untuk mempromosikan produk melalui pesan langsung (_direct outreach_).
- **Tim Affiliate / Campaign Operator:** Membutuhkan cara cepat untuk menyaring kreator spesifik (berdasarkan GMV, kategori, demografi pengikut) dan menyebarkan beberapa variasi pesan _broadcast_ tanpa harus memantau layar terus-menerus.

---

## 5. Kebutuhan Fungsional (_Functional Requirements_)

### 5.1 Autentikasi & Validasi Sesi (`FR-01`)

- Saat ekstensi dibuka, sistem harus memeriksa apakah terdapat _session_ aktif di `seller-id.tokopedia.com` (mendeteksi status login dan `shop_id` aktif).
- Jika sesi tidak ditemukan atau kedaluwarsa (_expired_), ekstensi menonaktifkan tombol eksekusi dan menampilkan pesan agar pengguna login terlebih dahulu ke Seller Center beserta tombol pintas menuju halaman login.
- Hanya berlaku bagi akun _product owner_ atau _seller_ yang memiliki akses ke menu **Afiliasi**.

### 5.2 Manajemen Master Template Broadcast (`FR-02`)

- Pengguna dapat membuat, melihat, mengedit, menduplikasi, dan menghapus lebih dari satu **Master Template Broadcast**.
- Saat akan memulai kampanye, pengguna memilih satu template aktif dari daftar dropdown/kartu template.
- **Rekomendasi Variabel Dinamis (Opsional/Nilai Tambah):** Dukungan placeholder seperti `{{username}}` atau `{{nama_kreator}}` agar pesan terasa personal.

### 5.3 Sinkronisasi Filter Dinamis (_Dynamic Filter Mirroring_) (`FR-03`)

- Ekstensi harus mengekstrak seluruh struktur dan opsi filter yang tersedia di halaman **Temukan Kreator** (`Filter menurut`) dan menampilkannya langsung di antarmuka ekstensi—sehingga pengguna memilih filter di ekstensi, bukan di halaman web Seller Center.
- **Mekanisme Adaptif:** Jika TikTok Shop / Tokopedia mengubah, menambah, atau menghapus opsi filter di halaman Seller Center, ekstensi harus memperbarui daftar filternya secara dinamis mengikuti struktur terbaru (tidak di-_hardcode_ kaku).
- Daftar kelompok filter yang teridentifikasi pada halaman referensi:

| Tab Filter          | Parameter / Opsi Filter                                                                                                                                                                                                                                                                                                                      |
| :------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Kreator**         | Kategori produk (mis. _Perlengkapan Rumah Tangga_, _Perlengkapan Dapur_, _Tekstil & Soft Furnishing_, _Peralatan Rumah Tangga_, _Pakaian & Dalaman Wanita_), Rata-rata penayangan konsep, Jenis Konten, Agensi Kreator, Level Kreator, Bahasa Konten, serta filter cepat seperti _Star Creator_ dan _Tidak diundang dalam 90 hari terakhir_. |
| **Pengikut**        | Umur pengikut, Gender pengikut, Jumlah pengikut.                                                                                                                                                                                                                                                                                             |
| **Performa**        | GMV, Produk terjual, Rata-rata tayangan per video, Rata-rata penonton per LIVE, Tingkat interaksi, Perkiraan kemungkinan memosting, Kolaborasi merek, serta opsi _Filter berdasarkan GMV LIVE jualan_ (rentang/preset nominal).                                                                                                              |
| **Umum / Tambahan** | Pengurutan (_Urutkan berdasarkan: Relevansi_, dll.) dan sinkronisasi ulang filter (_Refresh Filter_).                                                                                                                                                                                                                                        |

### 5.4 Pengumpulan Daftar Affiliator (_JSON Interceptor, Auto-Scroll & Review_) (`FR-04`)

- Setelah pengguna menerapkan filter dari ekstensi dan menentukan **Batas Maksimum Affiliator (_Max Limit_)** (misalnya: `100`, `500`, `1000`), ekstensi menjalankan proses pengumpulan data (Tahap 1: **Cari Affiliator**).
- **JSON Interceptor (`world: "MAIN"`):** Ekstensi menyadap response API `POST /api/v1/oec/affiliate/creator/marketplace/find` (`creator_profile_list`) untuk mengekstrak `creator_oecuid.value` (`creator_id`), `handle.value` (`username`), dan `nickname.value` (`display_name`) secara akurat tanpa bergantung pada class CSS UI, dengan _fallback_ DOM (`input[type="checkbox"][value]` untuk `creator_id` serta pengecualian widget chatbot/asisten).
- Karena daftar kreator menggunakan _infinite scroll_, ekstensi melakukan _auto-scroll_ ke bagian bawah halaman secara bertahap hingga salah satu kondisi terpenuhi:
  1. Jumlah affiliator unik yang tersimpan mencapai nilai _Max Limit_.
  2. Seluruh data hasil filter telah habis (tidak ada data baru yang dimuat setelah beberapa percobaan scroll).
- Data minimal yang disimpan per affiliator: `username`, `display_name`, `creator_id` (wajib valid 10–25 digit untuk jalur langsung), dan `profile_url`.
- Ekstensi melakukan deduplikasi otomatis (berdasarkan `username`, `creator_id`, atau `display_name`) agar tidak ada kreator yang diproses dua kali dalam satu kampanye.
- Setelah selesai, tab scraping ditutup otomatis dan daftar masuk ke tahap **Review Affiliator** di popup agar pengguna dapat memeriksa, mencari, mencentang/menghapus pilihan, atau melakukan **Reset Data** sebelum mengirim.

### 5.5 Pengiriman Pesan Broadcast 1-on-1 (`FR-05`)

Ekstensi mengutamakan pembukaan percakapan langsung via `creator_id` agar pengiriman cepat dan akurat:

1. **Metode Utama (Direct Chat IM via `creator_id`):**
   - Membuka langsung `https://seller-id.tokopedia.com/affiliate/im?creator_id=<creator_id>` (beserta `shop_id` dan `shop_region` aktif).
   - Mengisi teks dari _Master Template_ ke `#imTextarea` secara bertahap (_bursts_) agar tahan terhadap _background tab timer throttling_.
   - Menekan tombol kirim `#im_sdk_chat_input button.core-btn-primary` (dengan _fallback_ klik `MAIN` world via `__reactProps$.onClick` dan tombol `Enter`), lalu memverifikasi bahwa `#imTextarea` benar-benar kosong serta menangkap _toast_ penolakan Seller Center (mis. kuota 5 pesan tanpa balasan / jeda 30 hari).
2. **Metode Cadangan (Pencarian Chat IM / Profil Kreator):**
   - Jika `creator_id` tidak tersedia, ekstensi mencari `username`/`display_name` secara eksak di Chat IM atau membuka profil kreator (`/affiliate/creator/detail?cid=...`) untuk menekan tombol ikon chat.

### 5.6 Eksekusi Latar Belakang & Kunci Anti-Intervensi (`FR-06`)

- Seluruh proses _scraping_ dan pengiriman _chat_ berjalan di dalam **satu tab Chrome khusus** (_dedicated worker tab_) di latar belakang agar tidak mengganggu produktivitas pengguna pada tab lain maupun aplikasi di laptop.
- **Human Intervention Lock:** Selama proses berjalan, tab khusus tersebut menampilkan _overlay_ semi-transparan yang hanya memblokir klik, ketikan, dan _scroll_ manual manusia (`e.isTrusted === true`), sambil tetap mengizinkan event otomatis milik ekstensi (`!e.isTrusted`) berjalan normal.
- **MV3 Keep-Alive & Jeda Aman:** Service worker menjaga loop tetap hidup di latar belakang, menerapkan jeda acak antar pesan (`minDelayMs`–`maxDelayMs`), jeda batch (`batchSize`), batas kuota jendela waktu (`windowLimit` / `windowCooldownHours`), serta _auto-pause_ jika gagal beruntun mencapai batas atau terdeteksi CAPTCHA/rate-limit.

### 5.7 Pelacakan Progres _Real-Time_ (`FR-07`)

Selama kampanye berjalan, antarmuka ekstensi maupun _status bar_ pada tab khusus harus menampilkan:

- Total affiliator yang menjadi target pengiriman (contoh: `1.000`).
- Posisi/nomor urut affiliator yang sedang diproses (contoh: `Mengirim ke 142 / 1.000`).
- Jumlah **Berhasil Terkirim** dan **Gagal Terkirim**.
- Status aktivitas saat ini (mis. _Memindai daftar kreator_, _Mencari username @..._, _Mengirim pesan_, _Menunggu jeda_).

### 5.8 Notifikasi Penyelesaian & Laporan Akhir (`FR-08`)

Ketika seluruh antrean selesai diproses:

1. **Notifikasi Suara & Ekstensi:** Memutar suara notifikasi singkat (_chime_) dan memunculkan _browser notification_ serta _badge_ penanda selesai pada ikon ekstensi.
2. **Tab Laporan Ringkasan (_Summary Report_):** Otomatis membuka satu tab baru yang menampilkan ringkasan hasil broadcast:
   - Waktu mulai (_Start Time_)
   - Waktu selesai (_End Time_) & total durasi
   - Total target affiliator
   - Jumlah affiliator **berhasil** dikirimi pesan
   - Jumlah affiliator **gagal** dikirimi pesan (beserta alasan kegagalan per akun, mis. _username tidak ditemukan_, _fitur chat tidak tersedia_, _timeout_)
   - Tombol opsional untuk mengunduh log hasil (CSV)

---

## 6. Alur Pengguna (_User Flow_)

```text
[1. Buka Ekstensi]
        │
        ▼
[2. Validasi Session Seller Center] ──(Expired/Belum Login)──► [Arahkan ke Halaman Login]
        │ (Aktif)
        ▼
[3. Sinkronisasi Filter Dinamis dari Halaman "Temukan Kreator"]
        │
        ▼
[4. Pilih Filter (Kreator/Pengikut/Performa) + Set Max Limit (mis. 1000)]
        │
        ▼
[5. Pilih Master Template Broadcast]
        │
        ▼
[6. Klik "1. Cari Affiliator"]
        │
        ▼
[7. Tab Kerja Terisolasi: JSON Interceptor + Auto-Scroll hingga Max Limit → Tutup Tab Scraping]
        │
        ▼
[8. Tahap Review di Popup: Cek/Pilih Affiliator (atau Reset Data) → Klik "2. Kirim Campaign"]
        │
        ▼
[9. Tahap Pengiriman: Loop per Affiliator → Buka /affiliate/im?creator_id=... → Isi #imTextarea → Klik Kirim & Verifikasi → Jeda Aman]
        │
        ▼
[10. Selesai: Bunyi Notifikasi (Offscreen) + Notifikasi Ekstensi + Buka Tab Laporan Ringkasan]
```

---

## 7. Kebutuhan Non-Fungsional (_Non-Functional Requirements_)

| ID       | Kategori                               | Spesifikasi                                                                                                                                                                                          |
| :------- | :------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NFR-01` | **Performa & Isolasi**                 | Proses otomasi berjalan di satu tab khusus tanpa mencuri fokus jendela (_focus stealing_) agar tab/aplikasi lain tetap responsif.                                                                    |
| `NFR-02` | **Stabilitas & Rate Limiting**         | Menyertakan jeda acak antar aksi pencarian dan pengiriman pesan untuk mencegah pembatasan (_rate limit_) atau deteksi bot oleh platform.                                                             |
| `NFR-03` | **Adaptabilitas DOM**                  | Selektor elemen filter dan chat menggunakan atribut stabil serta mekanisme _fallback_ agar tidak mudah rusak saat ada pembaruan UI minor pada Seller Center.                                         |
| `NFR-04` | **Keamanan & Privasi**                 | Seluruh _session_, daftar kreator, dan _Master Template_ disimpan secara lokal di browser pengguna (`chrome.storage.local`). Tidak ada kredensial login yang dikirim ke server eksternal.            |
| `NFR-05` | **Pemulihan Kesalahan (_Resilience_)** | Jika 1 kreator gagal dikirim (mis. akun tidak ditemukan atau _network timeout_), sistem mencatat kegagalan tersebut dan tetap melanjutkan ke kreator berikutnya tanpa menghentikan seluruh kampanye. |

---

## 8. Arsitektur Teknis Ringkas (Chrome Extension Manifest V3)

- **Popup UI (`src/popup/popup.html`, `popup.js`, `popup.css`):** Antarmuka utama berukuran `430×600px` dengan identitas visual **Affscaler** (`Plus Jakarta Sans`, aksen `#E64325`, permukaan `#FFFFFF`/`#F8F8F9`) untuk cek sesi, kelola _Master Template_, atur filter dinamis, review daftar affiliator, reset data/riwayat, konfigurasi lanjutan terlipat (**Pengaturan Lanjutan: Jeda & Kuota**), dan pantau progres _real-time_.
- **Background Service Worker (`src/background/service-worker.js`):** Mengatur _state machine_ kampanye (`IDLE`, `SCRAPING`, `REVIEWING`, `SENDING`, `PAUSED_*`, `COMPLETED`, `ABORTED`), manajemen tab khusus, kuota jendela waktu, keep-alive heartbeat, notifikasi sistem (`chrome.notifications`), serta pembukaan tab laporan akhir.
- **Offscreen Document (`src/offscreen/offscreen.html`, `offscreen.js`):** Memutar suara notifikasi (_chime_) saat kampanye selesai.
- **Content Scripts (pada `https://seller-id.tokopedia.com/affiliate/*`):**
  - `src/content/json-interceptor.js` (`world: "MAIN"`, `document_start`): Menyadap response JSON API `creator_profile_list` dan mendukung eksekusi klik React di `MAIN` world (`AFFSCALER_MAIN_CLICK_SEND`).
  - `src/content/creator-scraper.js`: Mengekstrak opsi filter dinamis, menerapkan filter, dan mengumpulkan daftar affiliator via buffer JSON Interceptor + fallback DOM.
  - `src/content/chat-sender.js`: Mengisi `#imTextarea`, menekan tombol kirim `#im_sdk_chat_input button.core-btn-primary`, memverifikasi pengiriman, dan menangkap _toast_ penolakan/rate-limit/CAPTCHA.
  - `src/content/overlay.js`: Merender _read-only overlay_ anti-intervensi yang memblokir input manual manusia (`e.isTrusted`) serta menampilkan progres _real-time_.
- **Shared Modules (`src/shared/`):** `constants.js`, `storage.js`, dan `template-engine.js` (placeholder dinamis & spintax).
- **Host Permissions (`manifest.json`):** `https://seller-id.tokopedia.com/*`
- **Local Storage (`chrome.storage.local`):** Menyimpan daftar template pesan, cache struktur filter, antrean daftar affiliator, kuota sesi, dan riwayat laporan kampanye.
- **Report Page (`src/report/report.html`, `report.js`):** Halaman internal ekstensi yang dibuka otomatis setelah kampanye selesai untuk menampilkan ringkasan metrik dan ekspor CSV.

---

## 9. Penanganan Kasus Khusus (_Edge Cases_)

1. **Sesi Login Terputus di Tengah Proses:** Proses langsung dijeda otomatis (_auto-pause_), memunculkan notifikasi agar pengguna login ulang, sehingga tidak menghasilkan ratusan log gagal palsu.
2. **Jumlah Hasil Filter < Max Limit:** Jika pengguna mengatur batas `1000` namun hasil filter hanya `240`, _auto-scroll_ berhenti setelah halaman mencapai batas akhir dan langsung memproses `240` kreator tersebut.
3. **Username Ganda / Mirip di Kolom Pencarian Chat:** Ekstensi melakukan pencocokan eksak (_exact match_) terhadap `username` / `display_name` sebelum mengklik percakapan agar pesan tidak salah kirim.
4. **Halaman Chat Mengalami Loading Lambat:** Menggunakan mekanisme _wait-for-element_ dengan batas _timeout_ dan _retry_ singkat (mis. maksimal 2 kali) sebelum menandai akun tersebut sebagai gagal.
5. **Pengguna Menutup Tab Kerja secara Tidak Sengaja:** Ekstensi mendeteksi `tab.onRemoved`, menghentikan proses dengan aman, dan menyimpan progres terakhir pada laporan.

---

## 10. Kriteria Penerimaan (_Acceptance Criteria_)

- [x] Ekstensi mampu mendeteksi apakah sesi `seller-id.tokopedia.com` aktif atau tidak sebelum mengizinkan proses berjalan.
- [x] Pengguna dapat menyimpan, mengedit, menghapus, dan memilih lebih dari satu _Master Template Broadcast_.
- [x] Filter **Kreator**, **Pengikut**, dan **Performa** muncul di dalam UI ekstensi dan ikut berubah jika ada pembaruan di halaman _Temukan Kreator_.
- [x] Pengumpulan data mendukung _JSON Interceptor_ + _auto-scroll_, berhenti otomatis saat mencapai _Max Limit_ atau akhir daftar, menutup tab scraping, dan menampilkan daftar review sebelum dikirim.
- [x] Pengiriman pesan berjalan di 1 tab terisolasi langsung ke `https://seller-id.tokopedia.com/affiliate/im?creator_id=...` di latar belakang tanpa mengganggu aktivitas di tab lain.
- [x] Tab kerja yang sedang aktif memblokir klik/ketikan manual pengguna (`e.isTrusted`) selama proses berlangsung, namun tetap menampilkan progres _real-time_.
- [x] Saat selesai, ekstensi mengeluarkan suara notifikasi / notifikasi ekstensi dan membuka tab ringkasan yang mencantumkan waktu mulai, waktu selesai, total berhasil, total gagal, serta ekspor CSV.
