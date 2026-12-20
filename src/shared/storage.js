import {
  STORAGE_KEYS,
  DEFAULT_TEMPLATES,
  DEFAULT_FILTER_SCHEMA,
  DEFAULT_SETTINGS,
  CAMPAIGN_STATUS,
} from './constants.js';

function getStorageArea() {
  if (typeof chrome !== 'undefined' && chrome.storage?.local) {
    return chrome.storage.local;
  }
  throw new Error('chrome.storage.local is not available');
}

export async function getFromStorage(key, fallback = null) {
  const area = getStorageArea();
  const result = await area.get([key]);
  return result[key] !== undefined ? result[key] : fallback;
}

export async function setInStorage(key, value) {
  const area = getStorageArea();
  await area.set({ [key]: value });
}

export async function getTemplates() {
  const templates = await getFromStorage(STORAGE_KEYS.TEMPLATES, null);
  if (!Array.isArray(templates) || templates.length === 0) {
    await setInStorage(STORAGE_KEYS.TEMPLATES, DEFAULT_TEMPLATES);
    await setInStorage(STORAGE_KEYS.ACTIVE_TEMPLATE_ID, DEFAULT_TEMPLATES[0].id);
    return DEFAULT_TEMPLATES;
  }
  return templates;
}

export async function saveTemplates(templates) {
  await setInStorage(STORAGE_KEYS.TEMPLATES, templates);
}

export async function getActiveTemplateId() {
  const id = await getFromStorage(STORAGE_KEYS.ACTIVE_TEMPLATE_ID, null);
  if (!id) {
    const templates = await getTemplates();
    const firstId = templates[0]?.id || null;
    if (firstId) await setInStorage(STORAGE_KEYS.ACTIVE_TEMPLATE_ID, firstId);
    return firstId;
  }
  return id;
}

export async function setActiveTemplateId(id) {
  await setInStorage(STORAGE_KEYS.ACTIVE_TEMPLATE_ID, id);
}

export async function getFilterSchema() {
  const saved = await getFromStorage(STORAGE_KEYS.FILTER_SCHEMA, null);
  const kreatorTab = saved?.tabs?.find((t) => t.id === 'kreator');
  const catGroup = kreatorTab?.groups?.find((g) => g.id === 'kategori_produk');
  if (!saved || !catGroup || (catGroup.options || []).length < 20) {
    return DEFAULT_FILTER_SCHEMA;
  }
  return saved;
}

export async function saveFilterSchema(schema) {
  await setInStorage(STORAGE_KEYS.FILTER_SCHEMA, schema);
}

export async function getSelectedFilters() {
  return await getFromStorage(STORAGE_KEYS.SELECTED_FILTERS, {});
}

export async function saveSelectedFilters(filters) {
  await setInStorage(STORAGE_KEYS.SELECTED_FILTERS, filters);
}

export async function getSettings() {
  const saved = await getFromStorage(STORAGE_KEYS.SETTINGS, {});
  return { ...DEFAULT_SETTINGS, ...saved };
}

export async function saveSettings(settings) {
  const current = await getSettings();
  const merged = { ...DEFAULT_SETTINGS, ...current, ...settings };
  await setInStorage(STORAGE_KEYS.SETTINGS, merged);
  return merged;
}

export function createInitialCampaignState() {
  return {
    id: null,
    status: CAMPAIGN_STATUS.IDLE,
    phase: 'Menunggu',
    activity: 'Siap memulai kampanye',
    workerTabId: null,
    shopId: null,
    shopRegion: 'ID',
    templateId: null,
    templateName: '',
    templateContent: '',
    maxLimit: 100,
    totalTarget: 0,
    currentIndex: 0,
    currentCreator: null,
    sentCount: 0,
    failedCount: 0,
    scrapedCreators: [],
    results: [],
    startedAt: null,
    endedAt: null,
  };
}

export async function getCampaignState() {
  const state = await getFromStorage(STORAGE_KEYS.CAMPAIGN_STATE, null);
  return state || createInitialCampaignState();
}

export async function saveCampaignState(state) {
  await setInStorage(STORAGE_KEYS.CAMPAIGN_STATE, state);
}

export async function getReports() {
  return await getFromStorage(STORAGE_KEYS.REPORTS, []);
}

export async function saveReport(report) {
  const reports = await getReports();
  const filtered = reports.filter((r) => r.id !== report.id);
  const updated = [report, ...filtered].slice(0, 50);
  await setInStorage(STORAGE_KEYS.REPORTS, updated);
  return updated;
}

/**
 * Pure helper to deduplicate creators by normalized username or creator_id.
 */
export function getCreatorKey(c) {
  const cleanId = String(c?.creator_id || '').trim();
  const cleanUsername = (c?.username || '').replace(/^@/, '').trim().toLowerCase();
  const cleanName = (c?.display_name || '').trim().toLowerCase();
  return (
    (cleanId ? `c:${cleanId}` : '') ||
    (cleanUsername ? `u:${cleanUsername}` : '') ||
    (cleanName ? `n:${cleanName}` : '')
  );
}

export function deduplicateCreators(creators, maxLimit = Infinity) {
  const seen = new Set();
  const unique = [];

  for (const c of creators) {
    const key = getCreatorKey(c);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(c);
    if (unique.length >= maxLimit) break;
  }

  return unique;
}

export async function getCreatorDatabase() {
  return await getFromStorage(STORAGE_KEYS.CREATOR_DB, []);
}

export async function saveCreatorDatabase(list) {
  await setInStorage(STORAGE_KEYS.CREATOR_DB, list);
}

export async function mergeCreatorsIntoDatabase(newCreators) {
  const existing = await getCreatorDatabase();
  const byKey = new Map(existing.map((item) => [item.key || getCreatorKey(item), item]));
  const now = Date.now();
  let addedCount = 0;

  for (const c of newCreators) {
    const key = getCreatorKey(c);
    if (!key) continue;
    const prev = byKey.get(key);
    if (prev) {
      // Preserve 'sent' status so already-messaged creators are never reset to pending
      byKey.set(key, {
        ...prev,
        username: c.username || prev.username || '',
        display_name: c.display_name || prev.display_name || '',
        creator_id: c.creator_id || prev.creator_id || '',
        profile_url: c.profile_url || prev.profile_url || '',
      });
    } else {
      addedCount += 1;
      byKey.set(key, {
        key,
        username: c.username || '',
        display_name: c.display_name || c.username || '',
        creator_id: c.creator_id || '',
        profile_url: c.profile_url || '',
        status: 'pending',
        lastTemplateName: '',
        lastReason: '',
        crawledAt: now,
        sentAt: null,
        selected: true,
      });
    }
  }

  const merged = Array.from(byKey.values());
  await saveCreatorDatabase(merged);
  return { database: merged, addedCount };
}

export async function updateCreatorStatusInDatabase(creator, success, templateName = '', reason = '') {
  const db = await getCreatorDatabase();
  const key = getCreatorKey(creator);
  if (!key) return;

  const idx = db.findIndex((item) => (item.key || getCreatorKey(item)) === key);
  const nextStatus = success ? 'sent' : 'failed';
  const now = Date.now();

  if (idx >= 0) {
    db[idx] = {
      ...db[idx],
      status: nextStatus,
      lastTemplateName: templateName || db[idx].lastTemplateName || '',
      lastReason: reason || '',
      sentAt: success ? now : db[idx].sentAt,
      selected: success ? false : db[idx].selected,
    };
  } else {
    db.push({
      key,
      username: creator.username || '',
      display_name: creator.display_name || creator.username || '',
      creator_id: creator.creator_id || '',
      profile_url: creator.profile_url || '',
      status: nextStatus,
      lastTemplateName: templateName || '',
      lastReason: reason || '',
      crawledAt: now,
      sentAt: success ? now : null,
      selected: false,
    });
  }

  await saveCreatorDatabase(db);
}

/**
 * Formats campaign results into CSV string for download.
 */
export function formatReportCsv(report) {
  const headers = [
    'No',
    'Username',
    'Display Name',
    'Creator ID',
    'Status',
    'Alasan / Keterangan',
    'Waktu Proses',
  ];

  const escapeCsv = (val) => {
    const str = String(val ?? '');
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = (report.results || []).map((item, idx) => [
    idx + 1,
    item.username || '',
    item.display_name || '',
    item.creator_id || '',
    item.success ? 'BERHASIL' : 'GAGAL',
    item.reason || (item.success ? 'Terkirim via Chat IM' : 'Gagal'),
    item.timestamp ? new Date(item.timestamp).toISOString() : '',
  ]);

  return [headers, ...rows].map((row) => row.map(escapeCsv).join(',')).join('\n');
}

export function computeWindowQuotaState(stored, cooldownHours = 2, nowMs = Date.now()) {
  const windowMs = Math.max(0.1, Number(cooldownHours) || 2) * 60 * 60 * 1000;
  if (!stored || !stored.windowStartMs || nowMs - stored.windowStartMs >= windowMs) {
    return {
      windowStartMs: nowMs,
      sent: 0,
      remainingCooldownMs: windowMs,
      expired: true,
    };
  }
  const elapsed = Math.max(0, nowMs - stored.windowStartMs);
  return {
    windowStartMs: stored.windowStartMs,
    sent: stored.sent || 0,
    remainingCooldownMs: Math.max(0, windowMs - elapsed),
    expired: false,
  };
}

export async function getWindowQuota(cooldownHours = 2, nowMs = Date.now()) {
  const stored = await getFromStorage(STORAGE_KEYS.WINDOW_QUOTA, null);
  const state = computeWindowQuotaState(stored, cooldownHours, nowMs);
  if (state.expired) {
    await setInStorage(STORAGE_KEYS.WINDOW_QUOTA, {
      windowStartMs: state.windowStartMs,
      sent: 0,
    });
  }
  return state;
}

export async function incrementWindowQuota(amount = 1, cooldownHours = 2, nowMs = Date.now()) {
  const current = await getWindowQuota(cooldownHours, nowMs);
  const nextSent = current.sent + amount;
  await setInStorage(STORAGE_KEYS.WINDOW_QUOTA, {
    windowStartMs: current.windowStartMs,
    sent: nextSent,
  });
  return {
    ...current,
    sent: nextSent,
  };
}

export function isWindowQuotaReached(quota, windowLimit) {
  if (!windowLimit || windowLimit <= 0) return false;
  return (quota?.sent || 0) >= windowLimit && (quota?.remainingCooldownMs ?? 0) > 0;
}

export function formatRemainingCooldown(ms) {
  const totalSec = Math.max(0, Math.ceil((ms || 0) / 1000));
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  if (hours > 0) return `${hours}j ${mins}m`;
  if (mins > 0) return `${mins}m`;
  return `${totalSec} dtk`;
}

