# AffScaler - Affiliate Auto-Broadcast Chrome Extension (MV3)

Ekstensi Google Chrome (Manifest V3) untuk mengotomatisasi pencarian, pemfilteran dinamis, *auto-scroll scraping*, dan pengiriman pesan *broadcast* 1-on-1 ke kreator/affiliator di **TikTok Shop / Tokopedia Seller Center** (`https://seller-id.tokopedia.com/affiliate/im`).

## Fitur Utama
- **Validasi Sesi Seller Center (`FR-01`):** Memeriksa status login dan `shop_id` aktif sebelum kampanye dapat dijalankan.
- **Manajemen Master Template (`FR-02`):** CRUD banyak template pesan dengan dukungan variabel dinamis (`{{username}}`, `{{nama_kreator}}`).
- **Sinkronisasi Filter Dinamis (`FR-03`):** Menyediakan filter **Kreator**, **Pengikut**, **Performa**, dan **Umum** di dalam UI ekstensi serta tombol **Refresh Filter** untuk menyinkronkan opsi terbaru dari halaman *Temukan Kreator*.
- **Auto-Scroll Scraping & Deduplikasi (`FR-04`):** Mengumpulkan daftar kreator hingga *Max Limit* atau batas akhir daftar tanpa duplikasi.
- **Broadcast via Chat IM + Profil Fallback (`FR-05`):** Mengirim pesan 1-on-1 melalui `https://seller-id.tokopedia.com/affiliate/im` dengan pencocokan eksak (*exact match*) dan *fallback* ke halaman profil kreator.
- **Tab Kerja Latar Belakang & Anti-Intervensi (`FR-06` & `FR-07`):** Berjalan pada satu tab khusus di latar belakang dengan *overlay* kunci interaksi manusia dan HUD progres *real-time*.
- **Notifikasi & Laporan Akhir (`FR-08`):** Memutar suara notifikasi (*chime*), menampilkan notifikasi sistem, dan membuka halaman laporan ringkasan lengkap dengan ekspor CSV.

## Cara Memasang di Google Chrome
1. Buka `chrome://extensions/` di Google Chrome.
2. Aktifkan **Developer mode** (pojok kanan atas).
3. Klik **Load unpacked** dan pilih folder repository ini (`private-affscaler-chrome-ext-broadcast`).
4. Pin ekstensi **AffScaler Broadcast** di toolbar Chrome.

## Pengujian
```bash
npm test
```
