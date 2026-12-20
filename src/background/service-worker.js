import {
  SELLER_ORIGIN,
  CREATOR_FIND_URL,
  CHAT_IM_URL,
  CAMPAIGN_STATUS,
  MESSAGE_TYPES,
  NOTIFICATION_SOUNDS,
  DEFAULT_FILTER_SCHEMA,
} from '../shared/constants.js';
import {
  getCampaignState,
  saveCampaignState,
  createInitialCampaignState,
  getTemplates,
  getActiveTemplateId,
  getFilterSchema,
  getSelectedFilters,
  getSettings,
  saveFilterSchema,
  saveReport,
  deduplicateCreators,
  getCreatorDatabase,
  saveCreatorDatabase,
  mergeCreatorsIntoDatabase,
  updateCreatorStatusInDatabase,
  getCreatorKey,
  getWindowQuota,
  incrementWindowQuota,
  isWindowQuotaReached,
  formatRemainingCooldown,
} from '../shared/storage.js';
import { renderTemplate } from '../shared/template-engine.js';

let isLoopRunning = false;
let isFilterSyncRunning = false;
let activeFilterSyncPromise = null;
const FILTER_SYNC_TTL_MS = 24 * 60 * 60 * 1000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const randomBetween = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;
const getCooldownHours = (settings) => {
  const mins = Number(settings?.windowCooldownMinutes);
  if (Number.isFinite(mins) && mins > 0) return mins / 60;
  return settings?.windowCooldownHours ?? 2;
};

function buildCreatorFindUrl(shopId, shopRegion = 'ID') {
  const url = new URL(CREATOR_FIND_URL);
  if (shopId) url.searchParams.set('shop_id', shopId);
  if (shopRegion) url.searchParams.set('shop_region', shopRegion);
  return url.toString();
}

function resolveCreatorId(creator) {
  if (creator?.creator_id) return String(creator.creator_id).trim();
  if (creator?.profile_url) {
    try {
      return new URL(creator.profile_url).searchParams.get('cid') || '';
    } catch {
      return '';
    }
  }
  return '';
}

function buildChatImUrl(shopId, shopRegion = 'ID', creatorId = '') {
  const url = new URL(CHAT_IM_URL);
  if (creatorId) url.searchParams.set('creator_id', creatorId);
  if (shopId) url.searchParams.set('shop_id', shopId);
  if (shopRegion) url.searchParams.set('shop_region', shopRegion);
  return url.toString();
}

function buildCreatorProfileUrl(creator, shopId, shopRegion = 'ID') {
  if (creator.profile_url && creator.profile_url.startsWith('http')) {
    return creator.profile_url;
  }
  const url = new URL(`${SELLER_ORIGIN}/affiliate/creator/detail`);
  if (creator.creator_id) url.searchParams.set('cid', creator.creator_id);
  if (shopId) url.searchParams.set('shop_id', shopId);
  if (shopRegion) url.searchParams.set('shop_region', shopRegion);
  return url.toString();
}

async function waitForTabLoad(tabId, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab.status === 'complete') {
        await sleep(800);
        return tab;
      }
    } catch {
      throw new Error('Tab kerja ditutup sebelum selesai memuat.');
    }
    await sleep(300);
  }
  throw new Error('Timeout menunggu halaman dimuat.');
}

async function sendMessageToTab(tabId, message, retries = 4, fallbackFiles = null) {
  for (let i = 0; i < retries; i++) {
    const alive = await isTabAlive(tabId);
    if (!alive) {
      throw new Error('Tab kerja ditutup sebelum proses selesai.');
    }
    try {
      return await chrome.tabs.sendMessage(tabId, message);
    } catch (err) {
      const msg = err?.message || '';
      if (
        fallbackFiles &&
        i < retries - 1 &&
        (msg.includes('Receiving end does not exist') || msg.includes('Could not establish connection'))
      ) {
        try {
          await chrome.scripting.executeScript({
            target: { tabId },
            files: fallbackFiles,
          });
          await sleep(800);
          continue;
        } catch {
          // Fall through to normal retry
        }
      }
      if (i === retries - 1) throw err;
      await sleep(900);
    }
  }
}

async function updateWorkerOverlay(tabId, state) {
  if (!tabId) return;
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: MESSAGE_TYPES.UPDATE_OVERLAY,
      payload: {
        status: state.status,
        phase: state.phase,
        activity: state.activity,
        currentIndex: state.currentIndex,
        totalTarget: state.totalTarget,
        sentCount: state.sentCount,
        failedCount: state.failedCount,
        currentCreator: state.currentCreator,
      },
    });
  } catch {
    // Tab might be navigating; ignore transient error
  }
}

async function hideWorkerOverlay(tabId) {
  if (!tabId) return;
  try {
    await chrome.tabs.sendMessage(tabId, { type: MESSAGE_TYPES.HIDE_OVERLAY });
  } catch {
    // Ignore
  }
}

async function checkSellerSession() {
  try {
    const tabs = await chrome.tabs.query({ url: `${SELLER_ORIGIN}/*` });
    const affiliateTab = tabs.find((t) => t.url && t.url.includes('/affiliate'));
    const anySellerTab = affiliateTab || tabs[0];

    if (anySellerTab) {
      if (anySellerTab.url?.includes('/account/login') || anySellerTab.url?.includes('/login')) {
        return { loggedIn: false, reason: 'Halaman login terdeteksi di Seller Center.' };
      }

      const urlObj = new URL(anySellerTab.url);
      const shopId = urlObj.searchParams.get('shop_id') || null;
      const shopRegion = urlObj.searchParams.get('shop_region') || 'ID';

      if (affiliateTab) {
        try {
          const res = await sendMessageToTab(
            affiliateTab.id,
            { type: MESSAGE_TYPES.CHECK_PAGE_SESSION },
            1
          );
          if (res) {
            return {
              loggedIn: Boolean(res.loggedIn),
              shopId: res.shopId || shopId,
              shopRegion: res.shopRegion || shopRegion,
              shopName: res.shopName || null,
              reason: res.reason || null,
            };
          }
        } catch {
          // Fall through to fetch check
        }
      }

      return {
        loggedIn: true,
        shopId,
        shopRegion,
        reason: 'Sesi Seller Center aktif.',
      };
    }

    // No Seller Center tab open: check via credentialed fetch
    const resp = await fetch(CREATOR_FIND_URL, {
      method: 'GET',
      credentials: 'include',
      redirect: 'follow',
    });

    if (resp.url.includes('/login') || resp.url.includes('/account/login')) {
      return { loggedIn: false, reason: 'Belum login ke Seller Center.' };
    }

    if (resp.ok) {
      const respUrl = new URL(resp.url);
      return {
        loggedIn: true,
        shopId: respUrl.searchParams.get('shop_id') || null,
        shopRegion: respUrl.searchParams.get('shop_region') || 'ID',
        reason: 'Sesi Seller Center aktif.',
      };
    }

    return { loggedIn: false, reason: `HTTP ${resp.status} dari Seller Center.` };
  } catch (err) {
    return {
      loggedIn: false,
      reason: `Gagal memeriksa sesi: ${err.message}`,
    };
  }
}

function mergeSyncedSchemaWithDefaults(liveSchema) {
  if (!liveSchema || !Array.isArray(liveSchema.tabs)) return DEFAULT_FILTER_SCHEMA;

  const mergedTabs = liveSchema.tabs.map((liveTab) => {
    const defTab = DEFAULT_FILTER_SCHEMA.tabs.find((t) => t.id === liveTab.id);
    if (!defTab) return liveTab;

    const liveGroupIds = new Set((liveTab.groups || []).map((g) => g.id));
    const missingGroups = (defTab.groups || []).filter((g) => !liveGroupIds.has(g.id));
    return {
      ...liveTab,
      groups: [...(liveTab.groups || []), ...missingGroups],
    };
  });

  const mergedTabIds = new Set(mergedTabs.map((t) => t.id));
  for (const defTab of DEFAULT_FILTER_SCHEMA.tabs) {
    if (!mergedTabIds.has(defTab.id)) {
      mergedTabs.push(defTab);
    }
  }

  return {
    ...liveSchema,
    tabs: mergedTabs,
  };
}

async function syncDynamicFilters() {
  if (activeFilterSyncPromise) {
    return await activeFilterSyncPromise;
  }
  const currentCampaign = await getCampaignState();
  if (
    currentCampaign.status === CAMPAIGN_STATUS.SCRAPING ||
    currentCampaign.status === CAMPAIGN_STATUS.SENDING
  ) {
    return await getFilterSchema();
  }

  isFilterSyncRunning = true;
  const syncKeepAlive = setInterval(() => {
    chrome.runtime.getPlatformInfo().catch(() => {});
  }, 10000);
  activeFilterSyncPromise = (async () => {
    let targetTab = null;
    const prevState = await getCampaignState();
    const canSetSyncState =
      prevState.status === CAMPAIGN_STATUS.IDLE ||
      prevState.status === CAMPAIGN_STATUS.COMPLETED ||
      prevState.status === CAMPAIGN_STATUS.ABORTED ||
      prevState.status === CAMPAIGN_STATUS.SYNCING_FILTERS;

    try {
      const session = await checkSellerSession();
      if (!session.loggedIn) {
        throw new Error('Silakan login ke Tokopedia / TikTok Shop Seller Center terlebih dahulu.');
      }

      if (canSetSyncState) {
        await saveCampaignState({
          ...createInitialCampaignState(),
          status: CAMPAIGN_STATUS.SYNCING_FILTERS,
          phase: 'Sinkronisasi Filter Dinamis',
          activity: 'Menyinkronkan filter terbaru dari Seller Center...',
        });
        await chrome.action.setBadgeText({ text: 'SYNC' }).catch(() => {});
        await chrome.action.setBadgeBackgroundColor({ color: '#e64325' }).catch(() => {});
      }

      const url = buildCreatorFindUrl(session.shopId, session.shopRegion || 'ID');
      targetTab = await chrome.tabs.create({ url, active: false });

      if (canSetSyncState) {
        const s = await getCampaignState();
        if (s.status === CAMPAIGN_STATUS.SYNCING_FILTERS) {
          s.workerTabId = targetTab.id;
          await saveCampaignState(s);
        }
      }

      await waitForTabLoad(targetTab.id);
      await sleep(1200);
      await updateWorkerOverlay(targetTab.id, {
        status: 'SYNC_FILTER',
        phase: 'Sinkronisasi Filter Dinamis',
        activity: 'Membaca struktur filter & sub-kategori dari Seller Center...',
        currentIndex: 1,
        totalTarget: 3,
        sentCount: 0,
        failedCount: 0,
      });

      const response = await sendMessageToTab(
        targetTab.id,
        { type: MESSAGE_TYPES.EXTRACT_FILTERS },
        3,
        ['src/content/overlay.js', 'src/content/creator-scraper.js']
      );

      if (!response || !response.success) {
        throw new Error(response?.error || 'Gagal mengekstrak filter dari halaman Temukan Kreator.');
      }

      const mergedSchema = mergeSyncedSchemaWithDefaults(response.schema);
      await saveFilterSchema(mergedSchema);
      return mergedSchema;
    } finally {
      clearInterval(syncKeepAlive);
      if (targetTab?.id) {
        try {
          await chrome.tabs.remove(targetTab.id);
        } catch {
          // Ignore
        }
      }
      isFilterSyncRunning = false;
      activeFilterSyncPromise = null;
      const afterState = await getCampaignState();
      if (afterState.status === CAMPAIGN_STATUS.SYNCING_FILTERS) {
        await saveCampaignState(createInitialCampaignState());
        await chrome.action.setBadgeText({ text: '' }).catch(() => {});
      }
    }
  })();

  return await activeFilterSyncPromise;
}

async function maybeAutoSyncFilters() {
  const currentCampaign = await getCampaignState();
  if (
    currentCampaign.status === CAMPAIGN_STATUS.SCRAPING ||
    currentCampaign.status === CAMPAIGN_STATUS.SENDING
  ) {
    return { updated: false, schema: await getFilterSchema() };
  }

  const currentSchema = await getFilterSchema();
  const ageMs = currentSchema?.syncedAt ? Date.now() - currentSchema.syncedAt : Infinity;
  if (currentSchema?.source === 'dom_live' && ageMs < FILTER_SYNC_TTL_MS) {
    return { updated: false, schema: currentSchema };
  }

  try {
    const freshSchema = await syncDynamicFilters();
    return { updated: true, schema: freshSchema };
  } catch {
    return { updated: false, schema: currentSchema };
  }
}

async function playCompletionChime(stage = 'broadcast') {
  try {
    const settings = await getSettings();
    const selectedId =
      stage === 'crawl'
        ? settings.crawlNotificationSound || 'anime-wow'
        : settings.notificationSound || 'tamatlah-sudah';
    const soundObj =
      NOTIFICATION_SOUNDS.find((s) => s.id === selectedId) || NOTIFICATION_SOUNDS[0];
    const offscreenUrl = chrome.runtime.getURL('src/offscreen/offscreen.html');
    const existingContexts = await chrome.runtime.getContexts({
      contextTypes: ['OFFSCREEN_DOCUMENT'],
      documentUrls: [offscreenUrl],
    });

    if (existingContexts.length === 0) {
      await chrome.offscreen.createDocument({
        url: offscreenUrl,
        reasons: ['AUDIO_PLAYBACK'],
        justification: 'Memutar suara notifikasi saat broadcast affiliate selesai.',
      });
    }

    await chrome.runtime.sendMessage({
      type: MESSAGE_TYPES.PLAY_CHIME,
      payload: { soundFile: soundObj.file },
    });
  } catch (err) {
    console.warn('Gagal memutar chime notifikasi:', err);
  }
}

async function finishCampaign(finalStatus, reasonText = '') {
  isLoopRunning = false;
  const state = await getCampaignState();
  state.status = finalStatus;
  state.endedAt = Date.now();
  state.activity =
    reasonText ||
    (finalStatus === CAMPAIGN_STATUS.COMPLETED
      ? 'Broadcast selesai!'
      : 'Kampanye dihentikan.');
  state.currentCreator = null;

  await hideWorkerOverlay(state.workerTabId);
  await saveCampaignState(state);

  const report = {
    id: state.id || `cmp_${Date.now()}`,
    templateName: state.templateName,
    startedAt: state.startedAt,
    endedAt: state.endedAt,
    status: finalStatus,
    totalTarget: state.totalTarget || state.scrapedCreators.length,
    sentCount: state.sentCount,
    failedCount: state.failedCount,
    results: state.results,
  };

  await saveReport(report);

  try {
    await chrome.action.setBadgeText({
      text: finalStatus === CAMPAIGN_STATUS.COMPLETED ? 'DONE' : 'STOP',
    });
    await chrome.action.setBadgeBackgroundColor({
      color: finalStatus === CAMPAIGN_STATUS.COMPLETED ? '#10b981' : '#f59e0b',
    });
  } catch {
    // Ignore badge errors
  }

  await playCompletionChime();

  try {
    chrome.notifications.create(`affscaler_${report.id}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title:
        finalStatus === CAMPAIGN_STATUS.COMPLETED
          ? 'Broadcast Affiliate Selesai!'
          : 'Broadcast Affiliate Dihentikan',
      message: `Berhasil: ${report.sentCount} | Gagal: ${report.failedCount} dari ${report.totalTarget} kreator.`,
      priority: 2,
    });
  } catch {
    // Ignore notification errors
  }

  const reportUrl = chrome.runtime.getURL(`src/report/report.html?id=${report.id}`);
  await chrome.tabs.create({ url: reportUrl, active: true });

  return report;
}

async function handleCaptchaOrLimit(tabId, state, reasonText) {
  state.status = CAMPAIGN_STATUS.PAUSED_RATE_LIMIT;
  state.activity =
    reasonText ||
    'Verifikasi / CAPTCHA terdeteksi. Silakan selesaikan secara manual di tab yang dibuka lalu klik Lanjutkan.';
  await saveCampaignState(state);
  // Unlock/hide our overlay so the user can interact with the CAPTCHA directly
  await hideWorkerOverlay(tabId);

  try {
    await chrome.action.setBadgeText({ text: 'CAPT' });
    await chrome.action.setBadgeBackgroundColor({ color: '#f7b009' });
  } catch {
    // Ignore badge error
  }

  // Bring the tab & its window into focus so the user sees the CAPTCHA immediately
  try {
    const tab = await chrome.tabs.get(tabId);
    if (tab?.windowId) {
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    await chrome.tabs.update(tabId, { active: true });
  } catch {
    // Ignore focus error
  }

  try {
    chrome.notifications.create(`affscaler_captcha_${Date.now()}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: 'Verifikasi / CAPTCHA Terdeteksi',
      message: state.activity,
      priority: 2,
    });
  } catch {
    // Ignore notification error
  }
}

async function runSendingLoop() {
  if (isLoopRunning) return;
  isLoopRunning = true;

  // Keep MV3 service worker alive while sending loop runs across background tab timers
  const keepAliveTimer = setInterval(() => {
    chrome.runtime.getPlatformInfo().catch(() => {});
  }, 10000);

  try {
    let state = await getCampaignState();
    const settings = await getSettings();

    const imUrl = buildChatImUrl(state.shopId, state.shopRegion);
    const firstCreatorId = resolveCreatorId(state.scrapedCreators[state.currentIndex]);
    const initialUrl = firstCreatorId
      ? buildChatImUrl(state.shopId, state.shopRegion, firstCreatorId)
      : imUrl;

    state.phase = 'Tahap B: Mengirim Pesan Chat IM';
    state.activity = firstCreatorId
      ? 'Membuka Chat IM langsung ke kreator...'
      : 'Membuka halaman Chat IM Seller Center...';

    if (!(await isTabAlive(state.workerTabId))) {
      const tab = await chrome.tabs.create({ url: initialUrl, active: false });
      state.workerTabId = tab.id;
      await saveCampaignState(state);
      await waitForTabLoad(state.workerTabId);
      await sleep(1500);
    } else if (!firstCreatorId) {
      await chrome.tabs.update(state.workerTabId, { url: imUrl, active: false });
      await saveCampaignState(state);
      await waitForTabLoad(state.workerTabId);
      await sleep(1500);
    } else {
      await saveCampaignState(state);
      await waitForTabLoad(state.workerTabId);
      await sleep(1200);
    }
    await updateWorkerOverlay(state.workerTabId, state);

    let consecutiveFailures = 0;
    const consecutiveFailLimit = settings.consecutiveFailLimit ?? 5;

    while (state.currentIndex < state.scrapedCreators.length) {
      state = await getCampaignState();

      if (
        state.status === CAMPAIGN_STATUS.PAUSED_USER ||
        state.status === CAMPAIGN_STATUS.PAUSED_AUTH ||
        state.status === CAMPAIGN_STATUS.PAUSED_RATE_LIMIT ||
        state.status === CAMPAIGN_STATUS.ABORTED
      ) {
        isLoopRunning = false;
        await updateWorkerOverlay(state.workerTabId, state);
        return;
      }

      const cooldownHours = getCooldownHours(settings);
      const cooldownMins = Math.round(cooldownHours * 60);
      const windowQuota = await getWindowQuota(cooldownHours);
      if (isWindowQuotaReached(windowQuota, settings.windowLimit)) {
        const waitStr = formatRemainingCooldown(windowQuota.remainingCooldownMs);
        state.status = CAMPAIGN_STATUS.PAUSED_RATE_LIMIT;
        state.activity = `Kuota ${settings.windowLimit} pesan/${cooldownMins} menit tercapai. Cooldown tersisa ${waitStr}.`;
        await saveCampaignState(state);
        await updateWorkerOverlay(state.workerTabId, state);
        chrome.notifications.create(`affscaler_quota_${Date.now()}`, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon128.png'),
          title: 'Cooldown Kuota Aktif',
          message: state.activity,
          priority: 2,
        });
        isLoopRunning = false;
        return;
      }

      const creator = state.scrapedCreators[state.currentIndex];
      const displayLabel = creator.username ? `@${creator.username.replace(/^@/, '')}` : creator.display_name;
      const resolvedCreatorId = resolveCreatorId(creator);
      const hasCreatorId = Boolean(resolvedCreatorId);

      state.currentCreator = displayLabel;
      state.activity = hasCreatorId
        ? `Membuka Chat IM langsung untuk ${displayLabel}...`
        : `Mencari ${displayLabel} di Chat IM...`;
      await saveCampaignState(state);
      await updateWorkerOverlay(state.workerTabId, state);

      if (hasCreatorId) {
        const directImUrl = buildChatImUrl(state.shopId, state.shopRegion, resolvedCreatorId);
        const currentTab = await chrome.tabs.get(state.workerTabId).catch(() => null);
        if (!currentTab || currentTab.url !== directImUrl) {
          await chrome.tabs.update(state.workerTabId, { url: directImUrl, active: false });
          await waitForTabLoad(state.workerTabId);
          await sleep(randomBetween(1200, 2000));
          await updateWorkerOverlay(state.workerTabId, state);
        } else if (currentTab.status !== 'complete') {
          await waitForTabLoad(state.workerTabId);
          await sleep(1200);
          await updateWorkerOverlay(state.workerTabId, state);
        }
      }

      const renderedMessage = renderTemplate(state.templateContent, creator);

      let sendResult = null;
      try {
        sendResult = await sendMessageToTab(
          state.workerTabId,
          {
            type: MESSAGE_TYPES.SEND_IM_MESSAGE,
            payload: {
              creator,
              message: renderedMessage,
              maxRetries: settings.maxRetries ?? 2,
              directByCreatorId: hasCreatorId,
            },
          },
          3,
          ['src/content/overlay.js', 'src/content/chat-sender.js']
        );
      } catch (err) {
        sendResult = { success: false, reason: err.message };
      }

      if (sendResult?.authExpired) {
        state.status = CAMPAIGN_STATUS.PAUSED_AUTH;
        state.activity = 'Sesi login Seller Center terputus! Silakan login ulang lalu lanjutkan.';
        await saveCampaignState(state);
        await updateWorkerOverlay(state.workerTabId, state);
        chrome.notifications.create(`affscaler_auth_${Date.now()}`, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon128.png'),
          title: 'Sesi Seller Center Terputus',
          message: 'Kampanye dijeda otomatis. Silakan login ulang ke Seller Center lalu klik Lanjutkan.',
          priority: 2,
        });
        isLoopRunning = false;
        return;
      }

      if (sendResult?.rateLimited) {
        await handleCaptchaOrLimit(state.workerTabId, state, sendResult.reason);
        isLoopRunning = false;
        return;
      }

      // Fallback via Creator Profile page ONLY if we didn't already open direct IM by creator_id
      if (
        !sendResult?.success &&
        !hasCreatorId &&
        settings.useProfileFallback &&
        creator.profile_url
      ) {
        state.activity = `Fallback ke profil ${displayLabel}...`;
        await saveCampaignState(state);
        await updateWorkerOverlay(state.workerTabId, state);

        try {
          const profileUrl = buildCreatorProfileUrl(creator, state.shopId, state.shopRegion);
          await chrome.tabs.update(state.workerTabId, { url: profileUrl, active: false });
          await waitForTabLoad(state.workerTabId);
          await sleep(randomBetween(1200, 2100));
          await updateWorkerOverlay(state.workerTabId, state);

          sendResult = await sendMessageToTab(state.workerTabId, {
            type: MESSAGE_TYPES.SEND_PROFILE_MESSAGE,
            payload: {
              creator,
              message: renderedMessage,
            },
          });

          // Return to Chat IM for next creator
          await chrome.tabs.update(state.workerTabId, { url: imUrl, active: false });
          await waitForTabLoad(state.workerTabId);
          await sleep(randomBetween(1100, 1900));
        } catch (fallbackErr) {
          sendResult = {
            success: false,
            reason: sendResult?.reason || fallbackErr.message,
          };
        }
      }

      const success = Boolean(sendResult?.success);
      if (success) {
        state.sentCount += 1;
        consecutiveFailures = 0;
        await incrementWindowQuota(1, getCooldownHours(settings));
      } else {
        state.failedCount += 1;
        consecutiveFailures += 1;
      }

      await updateCreatorStatusInDatabase(
        creator,
        success,
        state.templateName,
        sendResult?.reason || (success ? 'Terkirim via Chat IM' : 'Gagal mengirim')
      );

      state.results.push({
        username: creator.username || '',
        display_name: creator.display_name || '',
        creator_id: creator.creator_id || '',
        success,
        reason: sendResult?.reason || (success ? 'Terkirim via Chat IM' : 'Gagal mengirim'),
        timestamp: Date.now(),
      });

      state.currentIndex += 1;
      await saveCampaignState(state);
      await updateWorkerOverlay(state.workerTabId, state);

      if (consecutiveFailLimit > 0 && consecutiveFailures >= consecutiveFailLimit) {
        state.status = CAMPAIGN_STATUS.PAUSED_RATE_LIMIT;
        state.activity = `Terjadi ${consecutiveFailures} kegagalan beruntun. Kampanye dijeda otomatis untuk mencegah blokir.`;
        await saveCampaignState(state);
        await updateWorkerOverlay(state.workerTabId, state);
        chrome.notifications.create(`affscaler_failguard_${Date.now()}`, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon128.png'),
          title: 'Auto-Jeda: Gagal Beruntun',
          message: state.activity,
          priority: 2,
        });
        isLoopRunning = false;
        return;
      }

      if (state.currentIndex < state.scrapedCreators.length) {
        const batchSize = settings.batchSize || 20;
        const isBatchBoundary = state.currentIndex % batchSize === 0;

        if (isBatchBoundary) {
          const cooldownMs = randomBetween(
            settings.batchCooldownMinMs ?? 25000,
            settings.batchCooldownMaxMs ?? 50000
          );
          state.activity = `Istirahat batch ${batchSize} pesan (${Math.round(cooldownMs / 1000)} dtk) agar aman dari rate limit...`;
          await saveCampaignState(state);
          await updateWorkerOverlay(state.workerTabId, state);
          await sleep(cooldownMs);
        } else {
          const delayMs = randomBetween(
            settings.minDelayMs ?? 4000,
            settings.maxDelayMs ?? 8500
          );
          state.activity = `Menunggu jeda ${(delayMs / 1000).toFixed(1)} dtk sebelum kreator berikutnya...`;
          await saveCampaignState(state);
          await updateWorkerOverlay(state.workerTabId, state);
          await sleep(delayMs);
        }
      }
    }

    await finishCampaign(CAMPAIGN_STATUS.COMPLETED);
  } catch (err) {
    console.error('Error in sending loop:', err);
    await finishCampaign(CAMPAIGN_STATUS.ABORTED, `Terhenti karena error: ${err.message}`);
  } finally {
    clearInterval(keepAliveTimer);
    isLoopRunning = false;
  }
}

async function isTabAlive(tabId) {
  if (!tabId) return false;
  try {
    await chrome.tabs.get(tabId);
    return true;
  } catch {
    return false;
  }
}

async function scrapePreview(payload) {
  if (activeFilterSyncPromise) {
    try {
      await activeFilterSyncPromise;
    } catch {
      // Ignore sync error and proceed with scraping
    }
  }

  const current = await getCampaignState();
  if (current.status === CAMPAIGN_STATUS.SYNCING_FILTERS) {
    await saveCampaignState(createInitialCampaignState());
  } else if (
    current.status === CAMPAIGN_STATUS.SCRAPING ||
    current.status === CAMPAIGN_STATUS.SENDING
  ) {
    const alive = await isTabAlive(current.workerTabId);
    if (alive) {
      throw new Error('Kampanye lain sedang berjalan.');
    }
    await finishCampaign(CAMPAIGN_STATUS.ABORTED, 'Sesi scraping sebelumnya terhenti karena tab ditutup.');
  }

  const session = await checkSellerSession();
  if (!session.loggedIn) {
    throw new Error(session.reason || 'Sesi Seller Center tidak aktif. Silakan login terlebih dahulu.');
  }

  const templates = await getTemplates();
  const activeId = payload?.templateId || (await getActiveTemplateId());
  const template = templates.find((t) => t.id === activeId) || templates[0];
  if (!template) {
    throw new Error('Master Template Broadcast belum tersedia.');
  }

  const settings = await getSettings();
  const cooldownHours = getCooldownHours(settings);
  const cooldownMins = Math.round(cooldownHours * 60);
  const windowQuota = await getWindowQuota(cooldownHours);
  if (isWindowQuotaReached(windowQuota, settings.windowLimit)) {
    const waitStr = formatRemainingCooldown(windowQuota.remainingCooldownMs);
    throw new Error(
      `Kuota ${windowQuota.sent}/${settings.windowLimit} pesan (${cooldownMins} menit) tercapai. Cooldown tersisa ${waitStr}.`
    );
  }
  // Wait until any active filter sync finishes and closes its tab before starting scraping
  if (activeFilterSyncPromise) {
    try {
      await activeFilterSyncPromise;
    } catch {
      // Ignore sync error and proceed with scraping
    }
  }

  const maxLimit = Math.max(1, Number(payload?.maxLimit || settings.maxLimit || 100));
  const selectedFilters = payload?.selectedFilters || (await getSelectedFilters());
  const filterSchema = await getFilterSchema();

  await chrome.action.setBadgeText({ text: 'SCAN' });
  await chrome.action.setBadgeBackgroundColor({ color: '#e64325' });

  const creatorFindUrl = buildCreatorFindUrl(session.shopId, session.shopRegion || 'ID');
  let workerTab = null;
  try {
    // Open in its own unfocused Chrome window so:
    // 1. It does NOT steal focus from the user's active work window.
    // 2. document.hidden stays false so IntersectionObserver & #scroll-container scroll run at full speed.
    // 3. The user can glance at it anytime and the overlay prevents manual intervention.
    const win = await chrome.windows.create({
      url: creatorFindUrl,
      focused: false,
      type: 'popup',
      width: 900,
      height: 700,
      left: 40,
      top: 40,
    });
    workerTab = win?.tabs?.[0] || null;
  } catch {
    workerTab = null;
  }
  if (!workerTab) {
    workerTab = await chrome.tabs.create({
      url: creatorFindUrl,
      active: false,
    });
  }

  const state = {
    ...createInitialCampaignState(),
    id: `cmp_${Date.now()}`,
    status: CAMPAIGN_STATUS.SCRAPING,
    phase: 'Tahap 1: Mengumpulkan Daftar Affiliator',
    activity: 'Membuka halaman Temukan Kreator di tab latar belakang...',
    workerTabId: workerTab.id,
    shopId: session.shopId,
    shopRegion: session.shopRegion || 'ID',
    templateId: template.id,
    templateName: template.name,
    templateContent: template.content,
    maxLimit,
    startedAt: Date.now(),
  };

  await saveCampaignState(state);

  try {
    await waitForTabLoad(workerTab.id);
    const loadedTab = await chrome.tabs.get(workerTab.id).catch(() => null);
    if (loadedTab?.url && (loadedTab.url.includes('/account/login') || loadedTab.url.includes('/login'))) {
      state.status = CAMPAIGN_STATUS.PAUSED_AUTH;
      state.activity = 'Sesi login terputus saat membuka Temukan Kreator. Silakan login ulang.';
      await saveCampaignState(state);
      return state;
    }
    await sleep(1500);
    await updateWorkerOverlay(workerTab.id, state);

    state.activity = 'Menerapkan filter & melakukan auto-scroll scraping...';
    await saveCampaignState(state);
    await updateWorkerOverlay(workerTab.id, state);

    const scrapeResponse = await sendMessageToTab(
      workerTab.id,
      {
        type: MESSAGE_TYPES.APPLY_FILTERS_AND_SCRAPE,
        payload: {
          selectedFilters,
          filterSchema,
          maxLimit,
        },
      },
      3,
      ['src/content/overlay.js', 'src/content/creator-scraper.js']
    );

    if (scrapeResponse?.authExpired) {
      state.status = CAMPAIGN_STATUS.PAUSED_AUTH;
      state.activity = 'Sesi login terputus saat scraping. Silakan login ulang.';
      await saveCampaignState(state);
      await updateWorkerOverlay(workerTab.id, state);
      return state;
    }

    if (scrapeResponse?.rateLimited) {
      await handleCaptchaOrLimit(workerTab.id, state, scrapeResponse.error);
      return state;
    }

    if (!scrapeResponse?.success) {
      try {
        await chrome.tabs.remove(workerTab.id);
      } catch {
        // Ignore
      }
      await finishCampaign(
        CAMPAIGN_STATUS.ABORTED,
        scrapeResponse?.error || 'Gagal mengumpulkan daftar kreator.'
      );
      return await getCampaignState();
    }

    const uniqueCreators = deduplicateCreators(scrapeResponse.creators || [], maxLimit).map((c) => ({
      ...c,
      selected: true,
    }));

    if (uniqueCreators.length === 0) {
      const detail = scrapeResponse?.debugInfo ? ` (${scrapeResponse.debugInfo})` : '';
      const emptyState = {
        ...createInitialCampaignState(),
        activity: `Tidak ada kreator yang ditemukan sesuai filter.${detail}`,
      };
      await saveCampaignState(emptyState);
      try {
        await chrome.action.setBadgeText({ text: '' });
      } catch {
        // Ignore badge error
      }
      try {
        await chrome.tabs.remove(workerTab.id);
      } catch {
        // Ignore tab close error
      }
      return emptyState;
    }

    const { database } = await mergeCreatorsIntoDatabase(uniqueCreators);
    const pendingInDb = database.filter((c) => c.status === 'pending');

    const updatedState = await getCampaignState();
    updatedState.status = CAMPAIGN_STATUS.REVIEWING;
    updatedState.phase = 'Tahap 2: Pilih Target & Pesan Campaign';
    updatedState.scrapedCreators = pendingInDb.length > 0 ? pendingInDb : uniqueCreators;
    updatedState.totalTarget = updatedState.scrapedCreators.length;
    updatedState.currentIndex = 0;
    updatedState.workerTabId = null;
    updatedState.activity = `Berhasil! ${uniqueCreators.length} kreator masuk Database (${pendingInDb.length} Belum Dikirim). Pilih template lalu klik Kirim.`;
    await saveCampaignState(updatedState);

    await updateWorkerOverlay(workerTab.id, updatedState);
    await sleep(1000);
    try {
      await chrome.tabs.remove(workerTab.id);
    } catch {
      // Ignore tab close error
    }

    await chrome.action.setBadgeText({ text: String(uniqueCreators.length) });
    await chrome.action.setBadgeBackgroundColor({ color: '#12b749' });
    await playCompletionChime('crawl');

    return updatedState;
  } catch (err) {
    try {
      await chrome.tabs.remove(workerTab.id);
    } catch {
      // Ignore
    }
    await finishCampaign(
      CAMPAIGN_STATUS.ABORTED,
      `Gagal tarik data affiliator: ${err?.message || 'Terjadi kesalahan tidak terduga.'}`
    );
    throw err;
  }
}

async function confirmAndSend(payload) {
  const state = await getCampaignState();
  if (
    state.status === CAMPAIGN_STATUS.SCRAPING ||
    state.status === CAMPAIGN_STATUS.SENDING
  ) {
    throw new Error('Kampanye lain sedang berjalan.');
  }

  const session = await checkSellerSession();
  if (!session.loggedIn) {
    throw new Error(session.reason || 'Sesi Seller Center tidak aktif. Silakan login terlebih dahulu.');
  }

  const settings = await getSettings();
  const cooldownHours = getCooldownHours(settings);
  const cooldownMins = Math.round(cooldownHours * 60);
  const windowQuota = await getWindowQuota(cooldownHours);
  if (isWindowQuotaReached(windowQuota, settings.windowLimit)) {
    const waitStr = formatRemainingCooldown(windowQuota.remainingCooldownMs);
    throw new Error(
      `Kuota ${windowQuota.sent}/${settings.windowLimit} pesan (${cooldownMins} menit) tercapai. Cooldown tersisa ${waitStr}.`
    );
  }

  const incomingCreators = Array.isArray(payload?.creators)
    ? payload.creators
    : state.scrapedCreators;
  const db = await getCreatorDatabase();
  const sentKeys = new Set(
    db.filter((item) => item.status === 'sent').map((item) => item.key || getCreatorKey(item))
  );
  const approvedCreators = incomingCreators.filter((c) => {
    if (c.selected === false) return false;
    if (settings.skipAlreadySent !== false && sentKeys.has(getCreatorKey(c))) return false;
    return true;
  });

  if (approvedCreators.length === 0) {
    throw new Error('Tidak ada affiliator (Belum Dikirim) yang dipilih untuk dikirimi pesan.');
  }

  // Refresh selected template in case user changed it before confirming
  if (payload?.templateId) {
    const templates = await getTemplates();
    const tpl = templates.find((t) => t.id === payload.templateId);
    if (tpl) {
      state.templateId = tpl.id;
      state.templateName = tpl.name;
      state.templateContent = tpl.content;
    }
  }

  // Ensure dedicated worker tab exists
  let hasWorkerTab = false;
  if (state.workerTabId) {
    try {
      await chrome.tabs.get(state.workerTabId);
      hasWorkerTab = true;
    } catch {
      hasWorkerTab = false;
    }
  }
  if (!hasWorkerTab) {
    const firstId = resolveCreatorId(approvedCreators[0]);
    const startUrl = buildChatImUrl(state.shopId, state.shopRegion, firstId);
    const tab = await chrome.tabs.create({ url: startUrl, active: false });
    state.workerTabId = tab.id;
  }

  state.status = CAMPAIGN_STATUS.SENDING;
  state.phase = 'Tahap 3: Mengirim Pesan Chat IM';
  state.scrapedCreators = approvedCreators;
  state.totalTarget = approvedCreators.length;
  state.currentIndex = 0;
  state.sentCount = 0;
  state.failedCount = 0;
  state.results = [];
  state.startedAt = Date.now();
  state.activity = `Mengirim ke ${approvedCreators.length} affiliator terpilih via Chat IM...`;
  await saveCampaignState(state);

  await chrome.action.setBadgeText({ text: 'RUN' });
  await chrome.action.setBadgeBackgroundColor({ color: '#e64325' });

  runSendingLoop();
  return state;
}

async function resetAllCampaignData() {
  isLoopRunning = false;
  const current = await getCampaignState();
  if (current.workerTabId && (await isTabAlive(current.workerTabId))) {
    try {
      await chrome.tabs.remove(current.workerTabId);
    } catch {
      // Ignore tab close error
    }
  }

  const freshState = createInitialCampaignState();
  await saveCampaignState(freshState);
  await chrome.storage.local.remove([
    'affscaler_window_quota',
    'affscaler_reports',
    'affscaler_creator_db',
  ]);

  try {
    await chrome.action.setBadgeText({ text: '' });
  } catch {
    // Ignore badge error
  }

  return freshState;
}

async function clearPreview() {
  const state = await getCampaignState();
  await hideWorkerOverlay(state.workerTabId);
  await chrome.action.setBadgeText({ text: '' });
  const fresh = createInitialCampaignState();
  await saveCampaignState(fresh);
  return fresh;
}

// Listen for accidental worker tab closure (Edge Case 5)
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const state = await getCampaignState();
  if (
    state.workerTabId === tabId &&
    [
      CAMPAIGN_STATUS.SCRAPING,
      CAMPAIGN_STATUS.SENDING,
      CAMPAIGN_STATUS.PAUSED_USER,
      CAMPAIGN_STATUS.PAUSED_AUTH,
    ].includes(state.status)
  ) {
    state.workerTabId = null;
    await saveCampaignState(state);
    await finishCampaign(
      CAMPAIGN_STATUS.ABORTED,
      'Tab kerja ditutup secara manual oleh pengguna.'
    );
  }
});

// Central message router
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const { type, payload } = message || {};

  (async () => {
    switch (type) {
      case MESSAGE_TYPES.CHECK_SESSION: {
        const result = await checkSellerSession();
        sendResponse({ success: true, session: result });
        break;
      }

      case MESSAGE_TYPES.SYNC_FILTERS: {
        const schema = await syncDynamicFilters();
        sendResponse({ success: true, schema });
        break;
      }

      case MESSAGE_TYPES.AUTO_SYNC_FILTERS: {
        const result = await maybeAutoSyncFilters();
        sendResponse({ success: true, ...result });
        break;
      }

      case MESSAGE_TYPES.GET_STATE: {
        const state = await getCampaignState();
        sendResponse({ success: true, state });
        break;
      }

      case MESSAGE_TYPES.SCRAPE_PREVIEW:
      case MESSAGE_TYPES.START_CAMPAIGN: {
        const state = await scrapePreview(payload);
        sendResponse({ success: true, state });
        break;
      }

      case MESSAGE_TYPES.CONFIRM_AND_SEND: {
        const state = await confirmAndSend(payload);
        sendResponse({ success: true, state });
        break;
      }

      case MESSAGE_TYPES.CLEAR_PREVIEW: {
        const state = await clearPreview();
        sendResponse({ success: true, state });
        break;
      }

      case MESSAGE_TYPES.RESET_DATA: {
        const state = await resetAllCampaignData();
        sendResponse({ success: true, state });
        break;
      }

      case MESSAGE_TYPES.RESET_DATABASE: {
        await saveCreatorDatabase([]);
        const current = await getCampaignState();
        if (current.status === CAMPAIGN_STATUS.REVIEWING) {
          const fresh = createInitialCampaignState();
          await saveCampaignState(fresh);
          sendResponse({ success: true, state: fresh });
        } else {
          sendResponse({ success: true, state: current });
        }
        break;
      }

      case MESSAGE_TYPES.PAUSE_CAMPAIGN: {
        const state = await getCampaignState();
        if (
          state.status === CAMPAIGN_STATUS.SCRAPING ||
          state.status === CAMPAIGN_STATUS.SENDING
        ) {
          state.status = CAMPAIGN_STATUS.PAUSED_USER;
          state.activity = 'Kampanye dijeda oleh pengguna.';
          await saveCampaignState(state);
          await updateWorkerOverlay(state.workerTabId, state);
        }
        sendResponse({ success: true, state });
        break;
      }

      case MESSAGE_TYPES.RESUME_CAMPAIGN: {
        const state = await getCampaignState();
        if (
          state.status === CAMPAIGN_STATUS.PAUSED_USER ||
          state.status === CAMPAIGN_STATUS.PAUSED_AUTH ||
          state.status === CAMPAIGN_STATUS.PAUSED_RATE_LIMIT
        ) {
          const session = await checkSellerSession();
          if (!session.loggedIn) {
            throw new Error('Sesi Seller Center masih belum aktif. Silakan login terlebih dahulu.');
          }
          state.status = CAMPAIGN_STATUS.SENDING;
          state.activity = 'Melanjutkan pengiriman broadcast...';
          await saveCampaignState(state);
          runSendingLoop();
        }
        sendResponse({ success: true, state });
        break;
      }

      case MESSAGE_TYPES.STOP_CAMPAIGN: {
        await finishCampaign(CAMPAIGN_STATUS.ABORTED, 'Dihentikan oleh pengguna.');
        const state = await getCampaignState();
        sendResponse({ success: true, state });
        break;
      }

      case MESSAGE_TYPES.SCRAPE_PROGRESS: {
        const state = await getCampaignState();
        if (state.status === CAMPAIGN_STATUS.SCRAPING) {
          const count = payload?.count || 0;
          const scrollInfo =
            typeof payload?.maxScrollTop === 'number'
              ? ` • ${payload.scrollerId || 'el'} ${payload.scrollTop}/${payload.maxScrollTop}${payload.hidden ? ' (bg)' : ''}`
              : '';
          state.activity = `Memindai daftar kreator (${count} / ${state.maxLimit})${scrollInfo}`;
          state.totalTarget = count;
          await saveCampaignState(state);
          await updateWorkerOverlay(state.workerTabId, {
            ...state,
            currentIndex: count,
            totalTarget: state.maxLimit || count,
          });
        }
        sendResponse({ success: true });
        break;
      }

      case MESSAGE_TYPES.FILTER_SYNC_PROGRESS: {
        const state = await getCampaignState();
        if (state.status === CAMPAIGN_STATUS.SYNCING_FILTERS) {
          state.currentIndex = payload?.currentIndex || state.currentIndex;
          state.totalTarget = payload?.totalTarget || 3;
          state.activity = `Menyinkronkan tab filter ${payload?.tabLabel || ''} (${state.currentIndex}/${state.totalTarget})...`;
          await saveCampaignState(state);
          await updateWorkerOverlay(state.workerTabId, state);
        }
        sendResponse({ success: true });
        break;
      }

      default:
        sendResponse({ success: false, error: `Unknown message type: ${type}` });
    }
  })().catch((err) => {
    console.error(`Error handling ${type}:`, err);
    sendResponse({ success: false, error: err.message });
  });

  return true;
});

const FILTER_SYNC_ALARM = 'affscaler_filter_auto_sync';

function getNextNoonTimestamp() {
  const now = new Date();
  const nextNoon = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    12,
    0,
    0,
    0
  );
  if (nextNoon.getTime() <= now.getTime()) {
    nextNoon.setDate(nextNoon.getDate() + 1);
  }
  return nextNoon.getTime();
}

function ensureFilterSyncAlarm() {
  if (!chrome.alarms) return;
  chrome.alarms.clear(FILTER_SYNC_ALARM, () => {
    chrome.alarms.create(FILTER_SYNC_ALARM, {
      when: getNextNoonTimestamp(),
      periodInMinutes: 24 * 60,
    });
  });
}

chrome.runtime.onInstalled.addListener(() => {
  ensureFilterSyncAlarm();
});

chrome.runtime.onStartup.addListener(() => {
  ensureFilterSyncAlarm();
});

if (chrome.alarms) {
  chrome.alarms.onAlarm.addListener((alarm) => {
    if (alarm?.name === FILTER_SYNC_ALARM) {
      maybeAutoSyncFilters().catch(() => {});
    }
  });
}

ensureFilterSyncAlarm();
