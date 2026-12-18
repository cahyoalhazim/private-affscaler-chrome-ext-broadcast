import {
  MESSAGE_TYPES,
  CAMPAIGN_STATUS,
  LOGIN_URL,
} from '../shared/constants.js';
import {
  getTemplates,
  saveTemplates,
  getActiveTemplateId,
  setActiveTemplateId,
  getFilterSchema,
  getSelectedFilters,
  saveSelectedFilters,
  getSettings,
  saveSettings,
  getCampaignState,
  getReports,
  getWindowQuota,
  formatRemainingCooldown,
} from '../shared/storage.js';
import { validateTemplate } from '../shared/template-engine.js';

let templates = [];
let activeTemplateId = null;
let editingTemplateId = null;
let filterSchema = null;
let selectedFilters = {};
let activeFilterTabId = 'kreator';
let isSessionValid = false;
let toastTimer = null;

const $ = (id) => document.getElementById(id);

function sendBg(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, payload });
}

function showToast(message, variant = 'error') {
  const toast = $('inlineToast');
  const text = $('inlineToastText');
  text.textContent = message;
  toast.classList.remove('hidden', 'toast-success');
  if (variant === 'success') {
    toast.classList.add('toast-success');
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast.classList.add('hidden');
  }, 4500);
}

function switchToTab(tabName) {
  document.querySelectorAll('.bottom-tab').forEach((b) => {
    const isMatch = b.dataset.tab === tabName;
    b.classList.toggle('active', isMatch);
    b.setAttribute('aria-selected', String(isMatch));
  });
  document.querySelectorAll('.tab-panel').forEach((p) => {
    const isMatch = p.id === `panel-${tabName}`;
    p.classList.toggle('active', isMatch);
    p.hidden = !isMatch;
  });
  if (tabName === 'riwayat') renderHistory();
}

function initNavTabs() {
  document.querySelectorAll('.bottom-tab').forEach((btn) => {
    btn.addEventListener('click', () => switchToTab(btn.dataset.tab));
  });
}

async function refreshSession() {
  $('sessionText').textContent = 'Memeriksa...';
  $('btnRecheckSession').disabled = true;
  const res = await sendBg(MESSAGE_TYPES.CHECK_SESSION);
  $('btnRecheckSession').disabled = false;

  const session = res?.session || { loggedIn: false, reason: 'Tidak dapat memeriksa sesi.' };
  isSessionValid = Boolean(session.loggedIn);

  const dot = $('sessionDot');
  dot.classList.remove('online', 'offline');
  dot.classList.add(isSessionValid ? 'online' : 'offline');

  if (isSessionValid) {
    $('sessionText').textContent = session.shopId ? `Aktif (${session.shopId})` : 'Terhubung';
    $('authBanner').classList.add('hidden');
  } else {
    $('sessionText').textContent = 'Belum Login';
    $('authBannerReason').textContent = session.reason || 'Silakan login ke Seller Center.';
    $('authBanner').classList.remove('hidden');
  }

  updateActionButtons(await getCampaignState());
}

function renderTemplateControls() {
  const select = $('selectCampaignTemplate');
  select.innerHTML = '';
  templates.forEach((t) => {
    const opt = document.createElement('option');
    opt.value = t.id;
    opt.textContent = t.name;
    if (t.id === activeTemplateId) opt.selected = true;
    select.appendChild(opt);
  });

  const activeTpl = templates.find((t) => t.id === activeTemplateId) || templates[0];
  $('campaignTemplatePreview').textContent = activeTpl ? activeTpl.content : '';

  const listEl = $('templateList');
  listEl.innerHTML = '';
  templates.forEach((t) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = `template-item ${t.id === editingTemplateId ? 'active' : ''}`;
    item.setAttribute('role', 'listitem');
    item.innerHTML = `
      <div>
        <strong>${t.name}</strong>
        <div style="font-size:11px;color:#6b7280;">${t.content.slice(0, 44)}...</div>
      </div>
      <span style="font-size:11px;color:#0066ff;font-weight:600;">${t.id === activeTemplateId ? 'Aktif' : 'Pilih'}</span>
    `;
    item.addEventListener('click', () => {
      editingTemplateId = t.id;
      loadTemplateIntoEditor(t);
      renderTemplateControls();
    });
    listEl.appendChild(item);
  });
}

function loadTemplateIntoEditor(tpl) {
  if (!tpl) return;
  $('editorTitle').textContent = `Edit: ${tpl.name}`;
  $('inputTemplateName').value = tpl.name;
  $('inputTemplateContent').value = tpl.content;
}

function countActiveFilters() {
  let count = 0;
  Object.values(selectedFilters).forEach((val) => {
    if (Array.isArray(val)) count += val.length;
    else if (val && val !== 'Semua') count += 1;
  });
  $('filterCountBadge').textContent = String(count);
}

function renderFilters() {
  if (!filterSchema?.tabs?.length) return;
  if (!filterSchema.tabs.some((t) => t.id === activeFilterTabId)) {
    activeFilterTabId = filterSchema.tabs[0].id;
  }

  const syncDate = filterSchema.syncedAt
    ? new Date(filterSchema.syncedAt).toLocaleString('id-ID')
    : 'Default PRD';
  $('filterSyncInfo').textContent = `Sumber: ${filterSchema.source === 'dom_live' ? 'Live Seller Center' : 'Default PRD'} • ${syncDate}`;

  const subtabsEl = $('filterSubtabs');
  subtabsEl.innerHTML = '';
  filterSchema.tabs.forEach((tab) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `filter-subtab ${tab.id === activeFilterTabId ? 'active' : ''}`;
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', String(tab.id === activeFilterTabId));
    btn.textContent = tab.label;
    btn.addEventListener('click', () => {
      activeFilterTabId = tab.id;
      renderFilters();
    });
    subtabsEl.appendChild(btn);
  });

  const activeTab = filterSchema.tabs.find((t) => t.id === activeFilterTabId);
  const container = $('filterGroupsContainer');
  container.innerHTML = '';

  (activeTab?.groups || []).forEach((group) => {
    const card = document.createElement('div');
    card.className = 'filter-group-card';

    const title = document.createElement('div');
    title.className = 'filter-group-title';
    title.textContent = group.label;
    card.appendChild(title);

    const optsWrap = document.createElement('div');
    optsWrap.className = 'filter-options';

    const currentVal = selectedFilters[group.id];

    group.options.forEach((optLabel) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'filter-opt';
      btn.textContent = optLabel;

      const isSelected = Array.isArray(currentVal)
        ? currentVal.includes(optLabel)
        : currentVal === optLabel;
      if (isSelected) btn.classList.add('selected');
      btn.setAttribute('aria-pressed', String(Boolean(isSelected)));

      btn.addEventListener('click', async () => {
        if (group.type === 'multi' || group.type === 'toggle') {
          const arr = Array.isArray(selectedFilters[group.id]) ? [...selectedFilters[group.id]] : [];
          const idx = arr.indexOf(optLabel);
          if (idx >= 0) arr.splice(idx, 1);
          else arr.push(optLabel);
          selectedFilters[group.id] = arr;
        } else {
          selectedFilters[group.id] = currentVal === optLabel ? 'Semua' : optLabel;
        }
        await saveSelectedFilters(selectedFilters);
        countActiveFilters();
        renderFilters();
      });

      optsWrap.appendChild(btn);
    });

    card.appendChild(optsWrap);
    container.appendChild(card);
  });

  countActiveFilters();
}

let reviewCreators = [];
let reviewSearchQuery = '';

function updateReviewHeaderCount() {
  const selectedCount = reviewCreators.filter((c) => c.selected !== false).length;
  $('reviewHeaderTitle').textContent = `Review Affiliator (${selectedCount} / ${reviewCreators.length})`;
  $('btnConfirmSend').textContent = `2. Kirim Campaign (${selectedCount})`;
  $('btnConfirmSend').disabled = !isSessionValid || selectedCount === 0;
}

function renderReviewList() {
  const listEl = $('reviewCreatorList');
  listEl.innerHTML = '';

  const filtered = reviewCreators
    .map((c, idx) => ({ ...c, _idx: idx }))
    .filter((c) => {
      if (!reviewSearchQuery) return true;
      const q = reviewSearchQuery.toLowerCase();
      return (
        (c.username || '').toLowerCase().includes(q) ||
        (c.display_name || '').toLowerCase().includes(q)
      );
    });

  if (filtered.length === 0) {
    listEl.innerHTML = '<div style="font-size:11px;color:#6b7280;text-align:center;padding:12px;">Tidak ada affiliator yang cocok.</div>';
    updateReviewHeaderCount();
    return;
  }

  filtered.forEach((c) => {
    const label = document.createElement('label');
    label.className = 'review-item';
    label.setAttribute('role', 'listitem');
    const checked = c.selected !== false;
    label.innerHTML = `
      <input type="checkbox" ${checked ? 'checked' : ''} />
      <div class="review-item-info">
        <div class="review-item-name">${c.display_name || c.username || 'Kreator'}</div>
        <div class="review-item-handle">${c.username ? '@' + c.username.replace(/^@/, '') : '-'} • ID: ${c.creator_id || '-'}</div>
      </div>
    `;
    label.querySelector('input').addEventListener('change', (e) => {
      reviewCreators[c._idx].selected = e.target.checked;
      updateReviewHeaderCount();
    });
    listEl.appendChild(label);
  });

  updateReviewHeaderCount();
}

function updateActionButtons(state) {
  const status = state?.status || CAMPAIGN_STATUS.IDLE;
  const isRunning = status === CAMPAIGN_STATUS.SCRAPING || status === CAMPAIGN_STATUS.SENDING;
  const isReviewing = status === CAMPAIGN_STATUS.REVIEWING;
  const isPaused =
    status === CAMPAIGN_STATUS.PAUSED_USER ||
    status === CAMPAIGN_STATUS.PAUSED_AUTH ||
    status === CAMPAIGN_STATUS.PAUSED_RATE_LIMIT;

  $('reviewListCard').classList.toggle('hidden', !isReviewing);
  $('campaignConfigCard').classList.toggle('hidden', isReviewing);

  $('btnStartCampaign').classList.toggle('hidden', isRunning || isPaused || isReviewing);
  $('btnStartCampaign').disabled = !isSessionValid;
  $('btnSearchFromFilter').disabled = !isSessionValid || isRunning;
  $('btnSearchFromFilter').textContent = !isSessionValid
    ? 'Login Seller Dulu untuk Cari Affiliator'
    : isRunning
      ? 'Sedang Memproses...'
      : 'Cari List Affiliator dari Filter Ini';
  $('btnRefreshFilters').disabled = !isSessionValid || isRunning;
  $('btnClearReview').classList.toggle('hidden', !isReviewing);
  $('btnConfirmSend').classList.toggle('hidden', !isReviewing);
  $('btnPauseCampaign').classList.toggle('hidden', !isRunning);
  $('btnResumeCampaign').classList.toggle('hidden', !isPaused);
  $('btnStopCampaign').classList.toggle('hidden', !isRunning && !isPaused);
}

function renderCampaignState(state) {
  if (!state) return;
  $('progressPhase').textContent = state.phase || 'Siap Broadcast ke Chat IM';
  $('progressStatusTag').textContent = state.status || 'IDLE';
  $('progressActivity').textContent = state.activity || 'Pilih Master Template & batas kreator, lalu cari affiliator.';

  const total = state.totalTarget || 0;
  const current = state.currentIndex || 0;
  const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;

  $('progressBarFill').style.width = `${pct}%`;
  $('progressBarWrap').setAttribute('aria-valuenow', String(pct));
  $('statProgress').textContent = `${current} / ${total} Kreator`;
  $('statSent').textContent = String(state.sentCount || 0);
  $('statFailed').textContent = String(state.failedCount || 0);

  if (state.status === CAMPAIGN_STATUS.REVIEWING) {
    const incoming = state.scrapedCreators || [];
    if (reviewCreators.length !== incoming.length) {
      reviewCreators = incoming.map((c) => ({ ...c, selected: c.selected !== false }));
      renderReviewList();
    }
  } else {
    reviewCreators = [];
  }

  updateActionButtons(state);
}

async function renderHistory() {
  const reports = await getReports();
  const listEl = $('historyList');
  listEl.innerHTML = '';

  if (!reports.length) {
    listEl.innerHTML = '<div class="card" style="color:#6b7280;text-align:center;">Belum ada riwayat kampanye.</div>';
    return;
  }

  reports.forEach((r) => {
    const item = document.createElement('div');
    item.className = 'history-item';
    const dateStr = r.startedAt ? new Date(r.startedAt).toLocaleString('id-ID') : '-';
    item.innerHTML = `
      <div>
        <strong>${r.templateName || 'Broadcast'}</strong>
        <div style="font-size:11px;color:#6b7280;">${dateStr}</div>
        <div style="font-size:11px;margin-top:3px;">
          <span class="text-green">Berhasil: ${r.sentCount}</span> &middot;
          <span class="text-red">Gagal: ${r.failedCount}</span> / ${r.totalTarget}
        </div>
      </div>
      <button type="button" class="btn btn-sm btn-soft-pill" style="flex:0 0 auto;">Laporan</button>
    `;
    item.querySelector('button').addEventListener('click', () => {
      chrome.tabs.create({
        url: chrome.runtime.getURL(`src/report/report.html?id=${r.id}`),
      });
    });
    listEl.appendChild(item);
  });
}

function validateDelayInputs() {
  const minVal = Number($('inputMinDelay').value);
  const maxVal = Number($('inputMaxDelay').value);
  const errEl = $('delayError');
  if (minVal > maxVal) {
    errEl.textContent = 'Jeda minimal tidak boleh lebih besar dari jeda maksimal.';
    errEl.classList.remove('hidden');
    return false;
  }
  errEl.classList.add('hidden');
  return true;
}

function bindEvents() {
  $('btnCloseToast').addEventListener('click', () => {
    $('inlineToast').classList.add('hidden');
  });

  $('btnOpenLogin').addEventListener('click', () => {
    chrome.tabs.create({ url: LOGIN_URL });
  });

  $('btnRecheckSession').addEventListener('click', refreshSession);

  $('selectCampaignTemplate').addEventListener('change', async (e) => {
    activeTemplateId = e.target.value;
    await setActiveTemplateId(activeTemplateId);
    renderTemplateControls();
  });

  document.querySelectorAll('[data-limit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('inputMaxLimit').value = btn.dataset.limit;
    });
  });

  $('inputMinDelay').addEventListener('blur', validateDelayInputs);
  $('inputMaxDelay').addEventListener('blur', validateDelayInputs);

  const triggerScrapePreview = async () => {
    await refreshSession();
    if (!isSessionValid) {
      showToast('Sesi Seller Center belum aktif. Silakan login terlebih dahulu.');
      return;
    }
    if (!validateDelayInputs()) return;
    const maxLimit = Number($('inputMaxLimit').value) || 100;
    const minDelayMs = Math.max(500, Number($('inputMinDelay').value) * 1000);
    const maxDelayMs = Math.max(minDelayMs, Number($('inputMaxDelay').value) * 1000);
    const windowLimit = Math.max(1, Number($('inputWindowLimit').value) || 100);
    const windowCooldownHours = Math.max(0.5, Number($('inputWindowCooldownHours').value) || 2);
    const consecutiveFailLimit = Math.max(1, Number($('inputConsecutiveFailLimit').value) || 5);

    await saveSettings({
      maxLimit,
      minDelayMs,
      maxDelayMs,
      windowLimit,
      windowCooldownHours,
      consecutiveFailLimit,
    });

    switchToTab('kampanye');

    const res = await sendBg(MESSAGE_TYPES.SCRAPE_PREVIEW, {
      templateId: activeTemplateId,
      maxLimit,
      selectedFilters,
    });

    if (!res?.success) {
      showToast(res?.error || 'Gagal mencari affiliator.');
      return;
    }
    renderCampaignState(res.state);
  };

  $('btnStartCampaign').addEventListener('click', triggerScrapePreview);
  $('btnSearchFromFilter').addEventListener('click', triggerScrapePreview);

  $('btnConfirmSend').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.CONFIRM_AND_SEND, {
      templateId: activeTemplateId,
      creators: reviewCreators,
    });
    if (!res?.success) {
      showToast(res?.error || 'Gagal memulai pengiriman.');
      return;
    }
    renderCampaignState(res.state);
  });

  $('btnClearReview').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.CLEAR_PREVIEW);
    reviewCreators = [];
    if (res?.state) renderCampaignState(res.state);
  });

  const handleResetData = async () => {
    const res = await sendBg(MESSAGE_TYPES.RESET_DATA);
    reviewCreators = [];
    if (!res?.success) {
      showToast(res?.error || 'Gagal mereset data.');
      return;
    }
    if (res?.state) renderCampaignState(res.state);
    await renderHistory();
    const limit = Number($('inputWindowLimit').value) || 100;
    $('windowQuotaText').textContent = `0 / ${limit}`;
    showToast('Data kampanye, daftar affiliator & riwayat berhasil direset.', 'success');
  };

  $('btnResetCampaign').addEventListener('click', handleResetData);
  $('btnResetAllData').addEventListener('click', handleResetData);

  $('btnSelectAllReview').addEventListener('click', () => {
    reviewCreators = reviewCreators.map((c) => ({ ...c, selected: true }));
    renderReviewList();
  });

  $('btnDeselectAllReview').addEventListener('click', () => {
    reviewCreators = reviewCreators.map((c) => ({ ...c, selected: false }));
    renderReviewList();
  });

  $('inputReviewSearch').addEventListener('input', (e) => {
    reviewSearchQuery = e.target.value.trim();
    renderReviewList();
  });

  $('btnPauseCampaign').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.PAUSE_CAMPAIGN);
    if (res?.state) renderCampaignState(res.state);
  });

  $('btnResumeCampaign').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.RESUME_CAMPAIGN);
    if (!res?.success) showToast(res?.error || 'Gagal melanjutkan.');
    if (res?.state) renderCampaignState(res.state);
  });

  $('btnStopCampaign').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.STOP_CAMPAIGN);
    if (res?.state) renderCampaignState(res.state);
  });

  $('btnRefreshFilters').addEventListener('click', async () => {
    $('btnRefreshFilters').disabled = true;
    $('btnRefreshFilters').textContent = 'Menyinkronkan...';
    const res = await sendBg(MESSAGE_TYPES.SYNC_FILTERS);
    $('btnRefreshFilters').disabled = false;
    $('btnRefreshFilters').textContent = 'Refresh Filter';

    if (!res?.success) {
      showToast(res?.error || 'Gagal menyinkronkan filter.');
      return;
    }
    filterSchema = res.schema;
    renderFilters();
    showToast('Filter berhasil disinkronkan dari Seller Center.', 'success');
  });

  $('btnResetFilters').addEventListener('click', async () => {
    selectedFilters = {};
    await saveSelectedFilters(selectedFilters);
    renderFilters();
    showToast('Semua filter direset.', 'success');
  });

  document.querySelectorAll('.var-chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ta = $('inputTemplateContent');
      const pos = ta.selectionStart || ta.value.length;
      ta.value = ta.value.slice(0, pos) + btn.dataset.var + ta.value.slice(pos);
      ta.focus();
    });
  });

  $('btnQuickNewTemplate').addEventListener('click', () => {
    switchToTab('template');
    $('btnNewTemplate').click();
  });

  $('btnNewTemplate').addEventListener('click', () => {
    editingTemplateId = null;
    $('editorTitle').textContent = 'Template Baru';
    $('inputTemplateName').value = '';
    $('inputTemplateContent').value = '';
    $('inputTemplateName').focus();
  });

  $('btnSaveTemplate').addEventListener('click', async () => {
    const name = $('inputTemplateName').value.trim();
    const content = $('inputTemplateContent').value;
    const validation = validateTemplate({ name, content });
    if (!validation.valid) {
      showToast(validation.errors.join(' '));
      return;
    }

    if (editingTemplateId) {
      templates = templates.map((t) =>
        t.id === editingTemplateId ? { ...t, name, content, updatedAt: Date.now() } : t
      );
    } else {
      const newTpl = {
        id: `tpl_${Date.now()}`,
        name,
        content,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      templates.push(newTpl);
      editingTemplateId = newTpl.id;
      activeTemplateId = newTpl.id;
      await setActiveTemplateId(activeTemplateId);
    }

    await saveTemplates(templates);
    renderTemplateControls();
    showToast('Master Template berhasil disimpan.', 'success');
  });

  $('btnDuplicateTemplate').addEventListener('click', async () => {
    const src = templates.find((t) => t.id === editingTemplateId);
    if (!src) return;
    const copy = {
      ...src,
      id: `tpl_${Date.now()}`,
      name: `${src.name} (Salinan)`,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    templates.push(copy);
    editingTemplateId = copy.id;
    await saveTemplates(templates);
    loadTemplateIntoEditor(copy);
    renderTemplateControls();
    showToast('Template berhasil diduplikasi.', 'success');
  });

  $('btnDeleteTemplate').addEventListener('click', async () => {
    if (templates.length <= 1) {
      showToast('Minimal harus ada 1 Master Template.');
      return;
    }
    templates = templates.filter((t) => t.id !== editingTemplateId);
    editingTemplateId = templates[0].id;
    if (!templates.some((t) => t.id === activeTemplateId)) {
      activeTemplateId = templates[0].id;
      await setActiveTemplateId(activeTemplateId);
    }
    await saveTemplates(templates);
    loadTemplateIntoEditor(templates[0]);
    renderTemplateControls();
    showToast('Template dihapus.', 'success');
  });
}

async function init() {
  initNavTabs();
  bindEvents();

  templates = await getTemplates();
  activeTemplateId = await getActiveTemplateId();
  editingTemplateId = activeTemplateId || templates[0]?.id;
  loadTemplateIntoEditor(templates.find((t) => t.id === editingTemplateId));
  renderTemplateControls();

  filterSchema = await getFilterSchema();
  selectedFilters = await getSelectedFilters();
  renderFilters();

  const settings = await getSettings();
  $('inputMaxLimit').value = settings.maxLimit;
  $('inputMinDelay').value = (settings.minDelayMs / 1000).toFixed(1);
  $('inputMaxDelay').value = (settings.maxDelayMs / 1000).toFixed(1);
  $('inputWindowLimit').value = settings.windowLimit ?? 100;
  $('inputWindowCooldownHours').value = settings.windowCooldownHours ?? 2;
  $('inputConsecutiveFailLimit').value = settings.consecutiveFailLimit ?? 5;

  const refreshQuotaUi = async () => {
    const cooldownHours = Number($('inputWindowCooldownHours').value) || settings.windowCooldownHours || 2;
    const limit = Number($('inputWindowLimit').value) || settings.windowLimit || 100;
    const quota = await getWindowQuota(cooldownHours);
    const resetInfo = quota.sent > 0 ? ` • Reset ${formatRemainingCooldown(quota.remainingCooldownMs)}` : '';
    $('windowQuotaText').textContent = `${quota.sent} / ${limit}${resetInfo}`;
  };
  await refreshQuotaUi();

  await refreshSession();
  renderCampaignState(await getCampaignState());

  setInterval(async () => {
    const state = await getCampaignState();
    renderCampaignState(state);
    await refreshQuotaUi();
  }, 1000);
}

init();
