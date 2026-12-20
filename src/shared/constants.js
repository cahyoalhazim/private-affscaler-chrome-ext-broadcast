export const SELLER_ORIGIN = 'https://seller-id.tokopedia.com';
export const CREATOR_FIND_URL = `${SELLER_ORIGIN}/affiliate/creator`;
export const CHAT_IM_URL = `${SELLER_ORIGIN}/affiliate/im`;
export const LOGIN_URL = `${SELLER_ORIGIN}/account/login`;

export const STORAGE_KEYS = {
  TEMPLATES: 'affscaler_templates',
  ACTIVE_TEMPLATE_ID: 'affscaler_active_template_id',
  FILTER_SCHEMA: 'affscaler_filter_schema',
  SELECTED_FILTERS: 'affscaler_selected_filters',
  CAMPAIGN_STATE: 'affscaler_campaign_state',
  REPORTS: 'affscaler_reports',
  SETTINGS: 'affscaler_settings',
  WINDOW_QUOTA: 'affscaler_window_quota',
  CREATOR_DB: 'affscaler_creator_db',
};

export const CAMPAIGN_STATUS = {
  IDLE: 'IDLE',
  SYNCING_FILTERS: 'SYNCING_FILTERS',
  SCRAPING: 'SCRAPING',
  REVIEWING: 'REVIEWING',
  SENDING: 'SENDING',
  PAUSED_AUTH: 'PAUSED_AUTH',
  PAUSED_RATE_LIMIT: 'PAUSED_RATE_LIMIT',
  PAUSED_USER: 'PAUSED_USER',
  COMPLETED: 'COMPLETED',
  ABORTED: 'ABORTED',
};

export const MESSAGE_TYPES = {
  // Popup -> Background
  CHECK_SESSION: 'CHECK_SESSION',
  SYNC_FILTERS: 'SYNC_FILTERS',
  AUTO_SYNC_FILTERS: 'AUTO_SYNC_FILTERS',
  SCRAPE_PREVIEW: 'SCRAPE_PREVIEW',
  CONFIRM_AND_SEND: 'CONFIRM_AND_SEND',
  CLEAR_PREVIEW: 'CLEAR_PREVIEW',
  RESET_DATA: 'RESET_DATA',
  RESET_DATABASE: 'RESET_DATABASE',
  START_CAMPAIGN: 'START_CAMPAIGN',
  PAUSE_CAMPAIGN: 'PAUSE_CAMPAIGN',
  RESUME_CAMPAIGN: 'RESUME_CAMPAIGN',
  STOP_CAMPAIGN: 'STOP_CAMPAIGN',
  GET_STATE: 'GET_STATE',

  // Background -> Content Scripts
  EXTRACT_FILTERS: 'EXTRACT_FILTERS',
  APPLY_FILTERS_AND_SCRAPE: 'APPLY_FILTERS_AND_SCRAPE',
  SEND_IM_MESSAGE: 'SEND_IM_MESSAGE',
  SEND_PROFILE_MESSAGE: 'SEND_PROFILE_MESSAGE',
  CHECK_PAGE_SESSION: 'CHECK_PAGE_SESSION',
  UPDATE_OVERLAY: 'UPDATE_OVERLAY',
  HIDE_OVERLAY: 'HIDE_OVERLAY',

  // Content Script -> Background
  SCRAPE_PROGRESS: 'SCRAPE_PROGRESS',
  FILTER_SYNC_PROGRESS: 'FILTER_SYNC_PROGRESS',

  // Background -> Offscreen
  PLAY_CHIME: 'PLAY_CHIME',
};

export const NOTIFICATION_SOUNDS = [
  { id: 'tamatlah-sudah', label: 'Tamatlah Sudah', file: 'src/offscreen/sounds/tamatlah-sudah.mp3' },
  { id: 'anime-wow', label: 'Anime Wow', file: 'src/offscreen/sounds/anime-wow.mp3' },
  { id: 'hidup-jokowi', label: 'Hidup Jokowi', file: 'src/offscreen/sounds/hidup-jokowi.mp3' },
  { id: 'cihuy', label: 'Cihuy', file: 'src/offscreen/sounds/cihuy.mp3' },
  { id: 'original-fah', label: 'Original Fah', file: 'src/offscreen/sounds/original-fah.mp3' },
  { id: 'hiihuu', label: 'Hiihuu', file: 'src/offscreen/sounds/hiihuu.mp3' },
  { id: 'oh-my-god', label: 'Oh My God', file: 'src/offscreen/sounds/oh-my-god.mp3' },
  { id: 'yo-ndak-tau', label: 'Yo Ndak Tau', file: 'src/offscreen/sounds/yo-ndak-tau.mp3' },
  { id: 'saya-akan-lawan', label: 'Saya Akan Lawan', file: 'src/offscreen/sounds/saya-akan-lawan.mp3' },
  { id: 'prabowo-sorry-ye', label: 'Sorry Ye', file: 'src/offscreen/sounds/prabowo-sorry-ye.mp3' },
  {
    id: 'ngakak-laugh-annoying',
    label: 'Ngakak Laugh (Alert CAPTCHA)',
    file: 'src/offscreen/sounds/ngakak-laugh-annoying.mp3',
  },
];

export const DEFAULT_SETTINGS = {
  maxLimit: 100,
  windowLimit: 100,
  windowCooldownMinutes: 120,
  windowCooldownHours: 2,
  consecutiveFailLimit: 5,
  minDelayMs: 4000,
  maxDelayMs: 8500,
  batchSize: 20,
  batchCooldownMinMs: 25000,
  batchCooldownMaxMs: 50000,
  maxRetries: 2,
  useProfileFallback: true,
  skipAlreadySent: true,
  crawlNotificationSound: 'anime-wow',
  notificationSound: 'tamatlah-sudah',
  captchaNotificationSound: 'ngakak-laugh-annoying',
};

export const DEFAULT_TEMPLATES = [
  {
    id: 'tpl_default_1',
    name: 'Penawaran Kolaborasi Umum',
    content:
      'Halo Kak {{nama_kreator}} (@{{username}}) 👋\n\nKami melihat konten Kakak sangat cocok dengan produk di toko kami. Apakah Kakak tertarik untuk kolaborasi affiliate dengan komisi menarik & sampel gratis?\n\nJika berkenan, boleh kabari kami ya Kak. Terima kasih! 🙏',
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

/**
 * Fallback/initial filter schema mirroring PRD FR-03.
 * Dynamically overwritten whenever "Refresh Filter" syncs from the live Seller Center DOM.
 */
export const DEFAULT_FILTER_SCHEMA = {
  syncedAt: null,
  source: 'default',
  tabs: [
    {
      id: 'kreator',
      label: 'Kreator',
      groups: [
        {
          id: 'kategori_produk',
          label: 'Kategori produk',
          type: 'cascader',
          options: [
            {
              label: 'Perlengkapan Rumah Tangga',
              children: [
                'Perlengkapan Kamar Mandi',
                'Rak & Penyimpanan',
                'Dekorasi Rumah',
                'Perlengkapan Perawatan Rumah',
                'Alat & Aksesori Binatu',
                'Perlengkapan Perayaan & Pesta',
                'Perlengkapan Rumah Lainnya',
              ],
            },
            {
              label: 'Perlengkapan Dapur',
              children: [
                'Peralatan Minum Teh & Kopi',
                'Pisau Dapur',
                'Barbeku',
                'Peralatan Bar & Wine',
                'Alat Panggang',
                'Peralatan Masak',
                'Alat Makan & Pecah Belah',
                'Peralatan Minum',
                'Alat & Gadget Dapur',
              ],
            },
            {
              label: 'Tekstil & Soft Furnishing',
              children: ['Bedding & Linen', 'Tekstil Rumah Tangga', 'Kain & Perlengkapan Jahit'],
            },
            {
              label: 'Peralatan Rumah Tangga',
              children: [
                'Peralatan Dapur',
                'Peralatan Rumah',
                'Peralatan Rumah Tangga Berukuran Besar',
                'Peralatan Komersial',
              ],
            },
            {
              label: 'Pakaian & Dalaman Wanita',
              children: [
                'Atasan Wanita',
                'Bawahan Wanita',
                'Gaun Wanita',
                'Pakaian Khusus Wanita',
                "Women's Suits & Sets",
                'Dalaman Wanita',
                'Baju Tidur dan Baju Santai Wanita',
              ],
            },
            {
              label: 'Muslim Fashion',
              children: [
                'Hijab',
                'Pakaian Muslim Wanita',
                'Pakaian Muslim Pria',
                'Luaran',
                'Pakaian Anak Muslim',
                'Aksesori Muslim',
                'Pakaian & Peralatan Ibadah',
                'Pakaian Olahraga Muslim',
                'Peralatan Umrah',
              ],
            },
            {
              label: 'Sepatu',
              children: ['Sepatu Wanita', 'Sepatu Pria', 'Aksesori Sepatu'],
            },
            {
              label: 'Kecantikan & Perawatan Pribadi',
              children: [
                'Makeup',
                'Perawatan Kulit',
                'Haircare & Styling',
                'Hand & Foot Care',
                'Mandi & Perawatan Tubuh',
                'Perawatan Pria',
                'Peralatan Perawatan Diri',
                'Perawatan Mata & Telinga',
                'Perawatan Hidung & Mulut',
                'Perawatan Area Kewanitaan',
                'Pewangi',
                'Perawatan Pribadi Khusus',
                'Perawatan Kuku',
              ],
            },
            {
              label: 'Ponsel & Elektronik',
              children: [
                'Mobile Phone Accessories',
                'Kamera & Fotografi',
                'Audio & Video',
                'Game & Konsol',
                'Perangkat Cerdas & Wearable',
                'Perangkat Edukasi',
                'Aksesori Universal',
                'Aksesori Tablet & Komputer',
                'Ponsel & Tablet',
              ],
            },
            {
              label: 'Komputer & Peralatan Kantor',
              children: [
                'Komputer Desktop, Laptop, & Tablet',
                'Komponen Desktop & Laptop',
                'Aksesori Komputer',
                'Penyimpanan Data & Perangkat Lunak',
                'Komponen Jaringan',
                'Perlengkapan Kantor',
                'Alat Tulis & Perlengkapan Kantor',
              ],
            },
            {
              label: 'Perlengkapan Hewan Peliharaan',
              children: [
                'Pakan Anjing & Kucing',
                'Furnitur Anjing & Kucing',
                'Pakaian Anjing & Kucing',
                'Perlengkapan Buang Air Anjing & Kucing',
                'Grooming Anjing & Kucing',
                'Kesehatan Anjing & Kucing',
                'Aksesori Anjing & Kucing',
                'Perlengkapan Ikan & Akuarium',
                'Perlengkapan Reptil & Amfibi',
                'Perlengkapan Burung',
                'Perlengkapan Hewan Kecil',
                'Perlengkapan Hewan Ternak & Unggas',
              ],
            },
            {
              label: 'Ibu & Bayi',
              children: [
                'Pakaian & Sepatu Bayi',
                'Perlengkapan Perjalanan Bayi',
                'Menyusui & Memberi Makan Bayi',
                'Furnitur Bayi',
                'Keselamatan Bayi',
                'Mainan Bayi',
                'Perawatan & Kesehatan Bayi',
                'Susu Formula & Makanan Bayi',
                'Perlengkapan Ibu Hamil',
                'Aksesori Pakaian Bayi',
              ],
            },
            {
              label: 'Olahraga & Outdoor',
              children: [
                'Pakaian Olahraga & Outdoor',
                'Alas Kaki Olahraga',
                'Aksesori Olahraga & Outdoor',
                'Olahraga Bola',
                'Olahraga Air',
                'Olahraga Musim Dingin',
                'Fitness',
                'Camping & Hiking',
                'Peralatan Bersantai & Rekreasi Outdoor',
                'Baju renang, baju selancar, & baju selam',
                'Merchandise Penggemar Olahraga',
              ],
            },
            {
              label: 'Mainan & Hobi',
              children: [
                'Boneka & Boneka Plushie',
                'Mainan Edukasi',
                'Olahraga & Permainan Outdoor',
                'Mainan Elektronik & Remote Control',
                'Game & Teka-teki',
                'Mainan Klasik & Unik',
                'Alat & Aksesori Musik',
                'Swakarya',
              ],
            },
            {
              label: 'Furnitur',
              children: [
                'Furnitur Indoor',
                'Furnitur Outdoor',
                'Furnitur Anak',
                'Furnitur Komersial',
              ],
            },
            {
              label: 'Peralatan & Perkakas',
              children: [
                'Perkakas Listrik',
                'Perkakas Tangan',
                'Measuring Tools',
                'Alat Berkebun',
                'Peralatan Solder',
                'Wadah Perkakas',
                'Perkakas',
                'Pompa & Perpipaan',
              ],
            },
            {
              label: 'Renovasi Rumah',
              children: [
                'Tenaga Surya & Angin',
                'Lampu & Pencahayaan',
                'Peralatan & Perlengkapan Listrik',
                'Perabot Dapur',
                'Sistem Rumah Pintar',
                'Bahan Bangunan',
                'Perabot Kamar Mandi',
                'Keamanan & Keselamatan',
                'Perlengkapan Berkebun',
              ],
            },
            {
              label: 'Otomotif & Motor',
              children: [
                'Suku Cadang Kendaraan',
                'Suku Cadang Sepeda Motor',
                'Car Electronics',
                'Aksesori Eksterior Mobil',
                'Aksesori Interior Mobil',
                'Alat Perbaikan Mobil',
                'Lampu Mobil',
                'Pencucian & Perawatan Mobil',
                'Aksesori Sepeda Motor',
              ],
            },
            {
              label: 'Aksesori Pakaian',
              children: [
                'Ekstensi Rambut & Wig',
                'Kain Bahan Pakaian',
                'Aksesori Pernikahan',
                'Aksesori Pakaian',
                'Kacamata',
                'Fashion Watches & Accessories',
                'Costume Jewelry & Accessories',
                'Aksesori Rambut',
              ],
            },
            {
              label: 'Makanan & Minuman',
              children: [
                'Susu & Olahannya',
                'Minuman',
                'Makanan Tahan Lama',
                'Kebutuhan Pokok & Memasak',
                'Memanggang',
                'Makanan Ringan',
                'Makanan Segar & Beku',
              ],
            },
            {
              label: 'Kesehatan',
              children: [
                'Nutrisi & Wellness',
                'Perlengkapan Medis',
                'Kesehatan Seksual',
                'Pengobatan & Terapi Alternatif',
              ],
            },
            {
              label: 'Buku, Majalah & Audio',
              children: [
                'Humaniora & Ilmu Sosial',
                'Majalah & Surat Kabar',
                'Sastra & Seni',
                'Ekonomi & Manajemen',
                'Buku Anak-Anak & Bayi',
                'Ilmu Pengetahuan & Teknologi',
                'Gaya Hidup & Hobi',
                'Pendidikan & Sekolah',
                'Video & Musik',
              ],
            },
            {
              label: 'Fashion Anak',
              children: [
                'Pakaian Anak Laki-Laki',
                'Pakaian Anak Perempuan',
                'Alas Kaki Anak Laki-laki',
                'Alas Kaki Anak Perempuan',
                'Aksesori Pakaian Anak',
              ],
            },
            {
              label: 'Pakaian & Dalaman Pria',
              children: [
                'Atasan Pria',
                'Bawahan Pria',
                'Pakaian Pria untuk Acara Khusus',
                'Dalaman & Kaus Kaki Pria',
                'Baju Tidur dan Baju Santai Pria',
                'Setelan & Set Pria',
              ],
            },
            {
              label: 'Koper & Tas',
              children: [
                'Tas Wanita',
                'Tas Pria',
                'Bagasi & Tas Traveling',
                'Tas Fungsional',
                'Aksesori Tas',
              ],
            },
            {
              label: 'Produk Virtual',
              children: ['Voucher'],
            },
            {
              label: 'Koleksi',
              children: [
                'Barang Budaya',
                'Kartu Koleksi & Aksesori',
                'Barang Koleksi Olahraga',
                'Koin & Uang Koleksi',
                'Hiburan',
              ],
            },
            {
              label: 'Aksesori Perhiasan & Turunannya',
              children: [
                'Perak',
                'Kristal Alami',
                'Kristal Buatan',
                'Batu Giok',
                'Rubi, Safir & Zamrud',
                'Batu Semimulia',
                'Batu Permata Artifisial',
                'Mutiara',
                'Amber',
                'Batu Madu',
              ],
            },
          ],
        },
        {
          id: 'rata_persentase_komisi',
          label: 'Rata-rata persentase komisi',
          type: 'single',
          options: [
            'Semua',
            'Kurang dari 20%',
            'Kurang dari 15%',
            'Kurang dari 10%',
            'Kurang dari 5%',
          ],
        },
        {
          id: 'jenis_konten',
          label: 'Jenis konten',
          type: 'single',
          options: ['Semua', 'Video', 'LIVE'],
        },
        {
          id: 'agensi_kreator',
          label: 'Agensi kreator',
          type: 'single',
          options: ['Semua', 'Dikelola Agensi', 'Independen'],
        },
        {
          id: 'level_kreator',
          label: 'Level kreator',
          type: 'multi',
          options: ['Lv. 1', 'Lv. 2', 'Lv. 3', 'Lv. 4', 'Lv. 5', 'Lv. 6', 'Lv. 7'],
        },
        {
          id: 'bahasa_konten',
          label: 'Bahasa konten',
          type: 'multi',
          options: ['Bahasa Indonesia', 'Inggris'],
        },
        {
          id: 'quick_filters',
          label: 'Filter Cepat',
          type: 'toggle',
          options: ['Star Creator', 'Tidak diundang dalam 90 hari terakhir'],
        },
      ],
    },
    {
      id: 'pengikut',
      label: 'Pengikut',
      groups: [
        {
          id: 'umur_pengikut',
          label: 'Umur pengikut',
          type: 'multi',
          options: ['18—24', '25—34', '35—44', '45—54', '55+'],
        },
        {
          id: 'gender_pengikut',
          label: 'Gender pengikut',
          type: 'single',
          options: ['Semua', 'Perempuan', 'Laki-laki'],
        },
        {
          id: 'jumlah_pengikut',
          label: 'Jumlah pengikut',
          type: 'single',
          options: ['Semua', '1K - 10K', '10K - 100K', '100K - 1JT', '> 1JT'],
        },
      ],
    },
    {
      id: 'performa',
      label: 'Performa',
      groups: [
        {
          id: 'gmv',
          label: 'GMV',
          type: 'multi',
          options: [
            'Rp0-Rp50RB',
            'Rp50RB-Rp100RB',
            'Rp100RB-Rp500RB',
            'Rp500RB-Rp1JT',
            'Rp1JT+',
          ],
        },
        {
          id: 'produk_terjual',
          label: 'Produk terjual',
          type: 'single',
          options: ['Semua', '> 10', '> 100', '> 500', '> 1.000'],
        },
        {
          id: 'rata_tayangan_per_video',
          label: 'Rata-rata tayangan per video',
          type: 'single',
          options: ['Semua', '> 1.000', '> 5.000', '> 20.000', '> 100.000'],
        },
        {
          id: 'rata_penonton_per_live',
          label: 'Rata-rata penonton per LIVE',
          type: 'single',
          options: ['Semua', '> 50', '> 200', '> 1.000'],
        },
        {
          id: 'tingkat_interaksi',
          label: 'Tingkat interaksi',
          type: 'single',
          options: ['Semua', '> 5%', '> 10%', '> 20%'],
        },
        {
          id: 'perkiraan_kemungkinan_memosting',
          label: 'Perkiraan kemungkinan memosting',
          type: 'single',
          options: ['Semua', 'Tinggi', 'Sedang'],
        },
        {
          id: 'kolaborasi_merek',
          label: 'Kolaborasi merek',
          type: 'single',
          options: ['Semua', 'Pernah kolaborasi', 'Belum pernah'],
        },
      ],
    },
    {
      id: 'umum',
      label: 'Umum',
      groups: [
        {
          id: 'urutkan_berdasarkan',
          label: 'Urutkan berdasarkan',
          type: 'single',
          options: [
            'Relevansi',
            'GMV',
            'Produk terjual',
            'Pengikut',
            'Rata-rata tayangan video',
            'Tingkat interaksi',
          ],
        },
      ],
    },
  ],
};
