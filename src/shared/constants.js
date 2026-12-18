export const SELLER_ORIGIN = 'https://seller-id.tokopedia.com';
export const CREATOR_FIND_URL = `${SELLER_ORIGIN}/affiliate/creator/find`;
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
};

export const CAMPAIGN_STATUS = {
  IDLE: 'IDLE',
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
  SCRAPE_PREVIEW: 'SCRAPE_PREVIEW',
  CONFIRM_AND_SEND: 'CONFIRM_AND_SEND',
  CLEAR_PREVIEW: 'CLEAR_PREVIEW',
  RESET_DATA: 'RESET_DATA',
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

  // Background -> Offscreen
  PLAY_CHIME: 'PLAY_CHIME',
};

export const DEFAULT_SETTINGS = {
  maxLimit: 100,
  windowLimit: 100,
  windowCooldownHours: 2,
  consecutiveFailLimit: 5,
  minDelayMs: 4000,
  maxDelayMs: 8500,
  batchSize: 20,
  batchCooldownMinMs: 25000,
  batchCooldownMaxMs: 50000,
  maxRetries: 2,
  useProfileFallback: true,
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
          label: 'Kategori Produk',
          type: 'multi',
          options: [
            'Perlengkapan Rumah Tangga',
            'Perlengkapan Dapur',
            'Tekstil & Soft Furnishing',
            'Peralatan Rumah Tangga',
            'Pakaian & Dalaman Wanita',
          ],
        },
        {
          id: 'rata_tayangan_konsep',
          label: 'Rata-rata penayangan konsep',
          type: 'single',
          options: ['Semua', '> 1.000', '> 10.000', '> 50.000', '> 100.000'],
        },
        {
          id: 'jenis_konten',
          label: 'Jenis Konten',
          type: 'multi',
          options: ['Video', 'LIVE'],
        },
        {
          id: 'agensi_kreator',
          label: 'Agensi Kreator',
          type: 'single',
          options: ['Semua', 'Dikelola Agensi', 'Independen'],
        },
        {
          id: 'level_kreator',
          label: 'Level Kreator',
          type: 'multi',
          options: ['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5+'],
        },
        {
          id: 'bahasa_konten',
          label: 'Bahasa Konten',
          type: 'multi',
          options: ['Bahasa Indonesia', 'Bahasa Inggris'],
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
          options: ['18-24', '25-34', '35-44', '45-54', '55+'],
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
          options: ['Semua', '1K - 10K', '10K - 50K', '50K - 100K', '100K - 500K', '> 500K'],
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
          type: 'single',
          options: ['Semua', '> Rp 1 Jt', '> Rp 10 Jt', '> Rp 50 Jt', '> Rp 100 Jt'],
        },
        {
          id: 'produk_terjual',
          label: 'Produk terjual',
          type: 'single',
          options: ['Semua', '> 10', '> 100', '> 500', '> 1.000'],
        },
        {
          id: 'rata_tayangan_video',
          label: 'Rata-rata tayangan per video',
          type: 'single',
          options: ['Semua', '> 1.000', '> 5.000', '> 20.000', '> 100.000'],
        },
        {
          id: 'rata_penonton_live',
          label: 'Rata-rata penonton per LIVE',
          type: 'single',
          options: ['Semua', '> 50', '> 200', '> 1.000'],
        },
        {
          id: 'tingkat_interaksi',
          label: 'Tingkat interaksi',
          type: 'single',
          options: ['Semua', '> 2%', '> 5%', '> 10%'],
        },
        {
          id: 'perkiraan_memosting',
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
        {
          id: 'gmv_live_jualan',
          label: 'Filter berdasarkan GMV LIVE jualan',
          type: 'single',
          options: ['Semua', '> Rp 1 Jt', '> Rp 10 Jt', '> Rp 50 Jt'],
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
          options: ['Relevansi', 'GMV Tertinggi', 'Produk Terjual', 'Jumlah Pengikut'],
        },
      ],
    },
  ],
};
