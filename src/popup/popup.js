import {
  CAMPAIGN_STATUS,
  MESSAGE_TYPES,
  LOGIN_URL,
  DEFAULT_SETTINGS,
  NOTIFICATION_SOUNDS,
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
  getCreatorDatabase,
  saveCreatorDatabase,
  getWindowQuota,
  formatRemainingCooldown,
} from '../shared/storage.js';
import { validateTemplate } from '../shared/template-engine.js';

const $ = (id) => document.getElementById(id);

let templates = [];
let activeTemplateId = null;
let editingTemplateId = null;
let filterSchema = null;
let selectedFilters = {};
let activeFilterTabId = 'kreator';
let activeCascaderParent = null;
let cascaderSearchQuery = '';
let isSessionValid = false;
let toastTimer = null;

let creatorDatabase = [];
let activeDbTab = 'pending'; // 'pending' | 'sent' | 'failed'
let dbSearchQuery = '';
let step2Targets = [];
let manualWizardStep = null; // null = auto from campaign state; 1 | 2 = manual navigation

function showToast(msg, variant = 'error') {
  const toast = $('inlineToast');
  const text = $('inlineToastText');
  if (!toast || !text) return;
  text.textContent = msg;
  toast.classList.remove('hidden', 'toast-success');
  if (variant === 'success') toast.classList.add('toast-success');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.add('hidden'), 4200);
}

async function sendBg(type, payload = {}) {
  return await chrome.runtime.sendMessage({ type, payload });
}

function switchToTab(tabName) {
  document.querySelectorAll('.bottom-tab').forEach((t) => {
    const isMatch = t.dataset.tab === tabName;
    t.classList.toggle('active', isMatch);
    t.setAttribute('aria-selected', String(isMatch));
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    const isMatch = panel.id === `panel-${tabName}`;
    panel.classList.toggle('active', isMatch);
    panel.hidden = !isMatch;
  });
  if (tabName === 'riwayat') renderHistory();
  if (tabName === 'database') refreshDatabaseUi();
}

function initNavTabs() {
  document.querySelectorAll('.bottom-tab').forEach((tab) => {
    tab.addEventListener('click', () => switchToTab(tab.dataset.tab));
  });
}

/* ==================== SESSION ==================== */
async function refreshSession() {
  const dot = $('sessionDot');
  const txt = $('sessionText');
  const banner = $('authBanner');
  const main = $('mainContainer');
  dot.className = 'dot';
  txt.textContent = 'Cek...';

  try {
    const res = await sendBg(MESSAGE_TYPES.CHECK_SESSION);
    const session = res?.session;
    isSessionValid = Boolean(session?.loggedIn);

    if (isSessionValid) {
      dot.classList.add('online');
      txt.textContent = session.shopName ? session.shopName.slice(0, 14) : 'Terhubung';
      banner.classList.add('hidden');
      main.classList.remove('hidden');
    } else {
      dot.classList.add('offline');
      txt.textContent = 'Offline';
      $('authBannerReason').textContent =
        session?.reason || 'Silakan login ke Seller Center terlebih dahulu.';
      banner.classList.remove('hidden');
      main.classList.add('hidden');
    }
  } catch {
    isSessionValid = false;
    dot.classList.add('offline');
    txt.textContent = 'Error';
    banner.classList.remove('hidden');
    main.classList.add('hidden');
  }
}

/* ==================== TEMPLATES ==================== */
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
  $('campaignTemplatePreview').textContent = activeTpl ? activeTpl.content : 'Belum ada template.';

  const list = $('templateList');
  list.innerHTML = '';
  templates.forEach((t) => {
    const item = document.createElement('div');
    item.className = `template-item ${t.id === activeTemplateId ? 'active' : ''}`;
    item.innerHTML = `
      <div class="row-between">
        <span class="template-item-title">${t.name}</span>
        <span style="font-size:11px;color:#e64325;font-weight:600;">${
          t.id === activeTemplateId ? 'Aktif' : 'Pilih'
        }</span>
      </div>
      <div class="template-item-snippet">${t.content.slice(0, 72)}...</div>
    `;
    item.addEventListener('click', async () => {
      activeTemplateId = t.id;
      editingTemplateId = t.id;
      await setActiveTemplateId(t.id);
      loadTemplateIntoEditor(t);
      renderTemplateControls();
    });
    list.appendChild(item);
  });
}

function loadTemplateIntoEditor(tpl) {
  if (!tpl) {
    editingTemplateId = null;
    $('templateEditorTitle').textContent = 'Template Baru';
    $('inputTemplateName').value = '';
    $('inputTemplateContent').value = '';
    $('btnDeleteTemplate').classList.add('hidden');
    return;
  }
  editingTemplateId = tpl.id;
  $('templateEditorTitle').textContent = 'Edit Template';
  $('inputTemplateName').value = tpl.name;
  $('inputTemplateContent').value = tpl.content;
  $('btnDeleteTemplate').classList.toggle('hidden', templates.length <= 1);
}

/* ==================== FILTERS ==================== */
function getActiveFilterEntries() {
  const entries = [];
  Object.entries(selectedFilters).forEach(([key, val]) => {
    if (Array.isArray(val) && val.length > 0) {
      val.forEach((v) => entries.push({ key, label: v }));
    } else if (typeof val === 'string' && val && val !== 'Semua') {
      entries.push({ key, label: val });
    }
  });
  return entries;
}

function updateActiveFilterHeader() {
  const entries = getActiveFilterEntries();
  $('activeFilterSummary').textContent =
    entries.length > 0
      ? `${entries.length} filter aktif diterapkan`
      : 'Semua kreator (belum ada filter aktif)';

  const chipsEl = $('activeFilterChips');
  chipsEl.innerHTML = '';
  entries.slice(0, 6).forEach((e) => {
    const tag = document.createElement('span');
    tag.className = 'active-filter-tag';
    tag.textContent = e.label;
    chipsEl.appendChild(tag);
  });
  if (entries.length > 6) {
    const more = document.createElement('span');
    more.className = 'active-filter-tag';
    more.textContent = `+${entries.length - 6} lainnya`;
    chipsEl.appendChild(more);
  }
}

function renderFilters() {
  updateActiveFilterHeader();

  const tabsContainer = $('filterSubTabs');
  const groupsContainer = $('filterGroupsContainer');
  if (!filterSchema?.tabs?.length) return;

  if (!filterSchema.tabs.some((t) => t.id === activeFilterTabId)) {
    activeFilterTabId = filterSchema.tabs[0].id;
  }

  tabsContainer.innerHTML = '';
  filterSchema.tabs.forEach((tab) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `subtab-btn ${tab.id === activeFilterTabId ? 'active' : ''}`;
    btn.textContent = tab.label;
    btn.addEventListener('click', () => {
      activeFilterTabId = tab.id;
      renderFilters();
    });
    tabsContainer.appendChild(btn);
  });

  const activeTab = filterSchema.tabs.find((t) => t.id === activeFilterTabId);
  groupsContainer.innerHTML = '';
  if (!activeTab) return;

  activeTab.groups.forEach((group) => {
    const wrap = document.createElement('div');
    const title = document.createElement('div');
    title.className = 'filter-group-title';
    title.textContent = group.label;
    wrap.appendChild(title);

    if (group.type === 'cascader') {
      const box = document.createElement('div');
      box.className = 'cascader-box';

      const searchInput = document.createElement('input');
      searchInput.type = 'text';
      searchInput.className = 'cascader-search';
      searchInput.placeholder = 'Cari kategori atau sub-kategori...';
      searchInput.value = cascaderSearchQuery;
      box.appendChild(searchInput);

      const cols = document.createElement('div');
      cols.className = 'cascader-columns';
      box.appendChild(cols);

      const renderCascaderColumns = () => {
        cols.innerHTML = '';
        const leftCol = document.createElement('div');
        leftCol.className = 'cascader-col';
        const rightCol = document.createElement('div');
        rightCol.className = 'cascader-col';

        const q = cascaderSearchQuery.trim().toLowerCase();
        const options = (group.options || []).map((opt) =>
          typeof opt === 'string' ? { label: opt, children: [] } : opt
        );
        const filteredParents = options.filter((p) => {
          if (!q) return true;
          if (p.label.toLowerCase().includes(q)) return true;
          return (p.children || []).some((ch) => ch.toLowerCase().includes(q));
        });

        if (!activeCascaderParent || !filteredParents.some((p) => p.label === activeCascaderParent)) {
          activeCascaderParent = filteredParents[0]?.label || null;
        }

        const currentArr = Array.isArray(selectedFilters[group.id])
          ? [...selectedFilters[group.id]]
          : [];

        filteredParents.forEach((parent) => {
          const row = document.createElement('div');
          row.className = `cascader-row ${parent.label === activeCascaderParent ? 'expanded' : ''}`;

          const cb = document.createElement('input');
          cb.type = 'checkbox';
          cb.checked = currentArr.includes(parent.label);
          cb.addEventListener('click', (e) => e.stopPropagation());
          cb.addEventListener('change', async () => {
            const arr = Array.isArray(selectedFilters[group.id]) ? [...selectedFilters[group.id]] : [];
            const idx = arr.indexOf(parent.label);
            if (cb.checked && idx < 0) arr.push(parent.label);
            else if (!cb.checked && idx >= 0) arr.splice(idx, 1);
            selectedFilters[group.id] = arr;
            await saveSelectedFilters(selectedFilters);
            updateActiveFilterHeader();
            renderCascaderColumns();
          });

          const lbl = document.createElement('span');
          lbl.className = 'cascader-row-label';
          lbl.textContent =
            parent.children?.length > 0 ? `${parent.label} (${parent.children.length})` : parent.label;

          row.appendChild(cb);
          row.appendChild(lbl);

          if (parent.children?.length > 0) {
            const arrow = document.createElement('span');
            arrow.className = 'cascader-arrow';
            arrow.textContent = '›';
            row.appendChild(arrow);
          }

          row.addEventListener('click', () => {
            activeCascaderParent = parent.label;
            renderCascaderColumns();
          });
          leftCol.appendChild(row);
        });

        const activeParentObj = filteredParents.find((p) => p.label === activeCascaderParent);
        const children = (activeParentObj?.children || []).filter(
          (ch) => !q || ch.toLowerCase().includes(q) || activeParentObj.label.toLowerCase().includes(q)
        );

        if (children.length === 0) {
          rightCol.innerHTML =
            '<div style="padding:10px;font-size:11px;color:#828288;">Pilih kategori di kiri</div>';
        } else {
          children.forEach((childLabel) => {
            const fullPath = `${activeParentObj.label} > ${childLabel}`;
            const row = document.createElement('label');
            row.className = 'cascader-row';

            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = currentArr.includes(fullPath);
            cb.addEventListener('change', async () => {
              const arr = Array.isArray(selectedFilters[group.id]) ? [...selectedFilters[group.id]] : [];
              const idx = arr.indexOf(fullPath);
              if (cb.checked && idx < 0) arr.push(fullPath);
              else if (!cb.checked && idx >= 0) arr.splice(idx, 1);
              selectedFilters[group.id] = arr;
              await saveSelectedFilters(selectedFilters);
              updateActiveFilterHeader();
              renderCascaderColumns();
            });

            const lbl = document.createElement('span');
            lbl.className = 'cascader-row-label';
            lbl.textContent = childLabel;

            row.appendChild(cb);
            row.appendChild(lbl);
            rightCol.appendChild(row);
          });
        }

        cols.appendChild(leftCol);
        cols.appendChild(rightCol);
      };

      searchInput.addEventListener('input', (e) => {
        cascaderSearchQuery = e.target.value || '';
        renderCascaderColumns();
      });

      renderCascaderColumns();
      wrap.appendChild(box);
      groupsContainer.appendChild(wrap);
      return;
    }

    const optRow = document.createElement('div');
    optRow.className = 'chip-row';

    group.options.forEach((opt) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'chip-btn';
      chip.textContent = opt;

      const currentVal = selectedFilters[group.id];
      const isSelected =
        group.type === 'multi' || group.type === 'toggle'
          ? Array.isArray(currentVal) && currentVal.includes(opt)
          : currentVal === opt;
      if (isSelected) chip.classList.add('active');

      chip.addEventListener('click', async () => {
        if (group.type === 'multi' || group.type === 'toggle') {
          const arr = Array.isArray(selectedFilters[group.id]) ? [...selectedFilters[group.id]] : [];
          const idx = arr.indexOf(opt);
          if (idx >= 0) arr.splice(idx, 1);
          else arr.push(opt);
          selectedFilters[group.id] = arr;
        } else {
          selectedFilters[group.id] = currentVal === opt ? null : opt;
        }
        await saveSelectedFilters(selectedFilters);
        renderFilters();
      });

      optRow.appendChild(chip);
    });

    wrap.appendChild(optRow);
    groupsContainer.appendChild(wrap);
  });
}

/* ==================== DATABASE POOL ==================== */
async function refreshDatabaseUi() {
  creatorDatabase = await getCreatorDatabase();
  const pending = creatorDatabase.filter((c) => c.status === 'pending');
  const sent = creatorDatabase.filter((c) => c.status === 'sent');
  const failed = creatorDatabase.filter((c) => c.status === 'failed');

  $('dbCountPending').textContent = String(pending.length);
  $('dbCountSent').textContent = String(sent.length);
  $('dbCountFailed').textContent = String(failed.length);
  $('dbPendingBadge').textContent = String(pending.length);

  // Update Step 1 shortcut if pending creators exist
  const shortcutRow = $('jumpToStep2Row');
  if (pending.length > 0) {
    $('pendingShortcutCount').textContent = String(pending.length);
    shortcutRow.classList.remove('hidden');
  } else {
    shortcutRow.classList.add('hidden');
  }

  renderDatabaseList();
}

function renderDatabaseList() {
  const listEl = $('databaseList');
  listEl.innerHTML = '';

  const q = dbSearchQuery.toLowerCase();
  const filtered = creatorDatabase
    .map((c, idx) => ({ ...c, _idx: idx }))
    .filter((c) => c.status === activeDbTab)
    .filter((c) => {
      if (!q) return true;
      return (
        (c.username || '').toLowerCase().includes(q) ||
        (c.display_name || '').toLowerCase().includes(q) ||
        (c.creator_id || '').toLowerCase().includes(q)
      );
    });

  const isPendingTab = activeDbTab === 'pending';
  const isFailedTab = activeDbTab === 'failed';
  const allowSelection = isPendingTab || isFailedTab;

  $('dbSelectControls').classList.toggle('hidden', !allowSelection);
  $('dbStickyCta').classList.toggle('hidden', !allowSelection);

  const selectedReadyCount = creatorDatabase.filter(
    (c) => (c.status === 'pending' || c.status === 'failed') && c.status === activeDbTab && c.selected !== false
  ).length;
  $('dbSelectedCount').textContent = String(selectedReadyCount);

  if (filtered.length === 0) {
    const emptyMsg =
      activeDbTab === 'pending'
        ? 'Belum ada affiliator siap kirim. Lakukan Crawling di Step 1.'
        : activeDbTab === 'sent'
        ? 'Belum ada affiliator yang terkirim.'
        : 'Tidak ada data gagal.';
    listEl.innerHTML = `<div class="card" style="text-align:center;color:#828288;font-size:12px;">${emptyMsg}</div>`;
    return;
  }

  filtered.forEach((c) => {
    const row = document.createElement(allowSelection ? 'label' : 'div');
    row.className = 'db-item';
    row.setAttribute('role', 'listitem');

    const handleText = c.username ? `@${c.username.replace(/^@/, '')}` : '-';
    const idText = c.creator_id ? `ID: ${c.creator_id}` : 'ID: -';
    let subText = `${handleText} • ${idText}`;
    if (c.status === 'sent') {
      const timeStr = c.sentAt
        ? new Date(c.sentAt).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
        : '';
      subText = `${handleText} • ${c.lastTemplateName || 'Terkirim'}${timeStr ? ` • ${timeStr}` : ''}`;
    } else if (c.status === 'failed' && c.lastReason) {
      subText = `${handleText} • ${c.lastReason}`;
    }

    const tagLabel = c.status === 'pending' ? 'Siap Kirim' : c.status === 'sent' ? 'Terkirim' : 'Gagal';

    row.innerHTML = `
      ${allowSelection ? `<input type="checkbox" ${c.selected !== false ? 'checked' : ''} />` : ''}
      <div class="db-item-info">
        <div class="db-item-name">${c.display_name || c.username || 'Kreator'}</div>
        <div class="db-item-meta">${subText}</div>
      </div>
      <span class="db-status-tag ${c.status}">${tagLabel}</span>
    `;

    if (allowSelection) {
      row.querySelector('input').addEventListener('change', async (e) => {
        creatorDatabase[c._idx].selected = e.target.checked;
        await saveCreatorDatabase(creatorDatabase);
        const count = creatorDatabase.filter(
          (item) => item.status === activeDbTab && item.selected !== false
        ).length;
        $('dbSelectedCount').textContent = String(count);
      });
    }

    listEl.appendChild(row);
  });
}

/* ==================== WIZARD STEPPER & CAMPAIGN STATE ==================== */
function renderStep2Preview() {
  const activeTargets = step2Targets.filter((c) => c.selected !== false);
  $('step2TargetCount').textContent = String(activeTargets.length);

  const previewEl = $('step2TargetPreview');
  previewEl.innerHTML = '';
  activeTargets.slice(0, 6).forEach((c) => {
    const pill = document.createElement('span');
    pill.className = 'target-pill';
    pill.textContent = c.username ? `@${c.username.replace(/^@/, '')}` : c.display_name;
    previewEl.appendChild(pill);
  });
  if (activeTargets.length > 6) {
    const more = document.createElement('span');
    more.className = 'target-pill';
    more.textContent = `+${activeTargets.length - 6} lainnya`;
    previewEl.appendChild(more);
  }
}

function setStepperVisual(activeStep) {
  const navs = [$('stepNav1'), $('stepNav2'), $('stepNav3')];
  const lines = [$('stepLine1'), $('stepLine2')];

  navs.forEach((nav, idx) => {
    const stepNum = idx + 1;
    nav.classList.remove('active', 'done');
    if (stepNum < activeStep) nav.classList.add('done');
    else if (stepNum === activeStep) nav.classList.add('active');
  });

  lines.forEach((line, idx) => {
    line.classList.toggle('done', idx + 1 < activeStep);
  });

  $('wizardStep1').classList.toggle('hidden', activeStep !== 1);
  $('wizardStep2').classList.toggle('hidden', activeStep !== 2);
  $('wizardStep3').classList.toggle('hidden', activeStep !== 3);
}

function renderCampaignState(state) {
  const status = state.status || CAMPAIGN_STATUS.IDLE;
  const isSyncingFilters = status === CAMPAIGN_STATUS.SYNCING_FILTERS;
  const isScraping = status === CAMPAIGN_STATUS.SCRAPING;
  const isReviewing = status === CAMPAIGN_STATUS.REVIEWING;
  const isSending = status === CAMPAIGN_STATUS.SENDING;
  const isPaused =
    status === CAMPAIGN_STATUS.PAUSED_USER ||
    status === CAMPAIGN_STATUS.PAUSED_AUTH ||
    status === CAMPAIGN_STATUS.PAUSED_RATE_LIMIT;
  const isFinished =
    status === CAMPAIGN_STATUS.COMPLETED || status === CAMPAIGN_STATUS.ABORTED;

  let activeStep = 1;
  if (isSending || isPaused || (isFinished && (state.sentCount > 0 || state.failedCount > 0))) {
    activeStep = 3;
    manualWizardStep = null;
  } else if (manualWizardStep === 1 || manualWizardStep === 2) {
    activeStep = manualWizardStep;
  } else if (isReviewing) {
    activeStep = 2;
    if (step2Targets.length === 0 && Array.isArray(state.scrapedCreators)) {
      step2Targets = state.scrapedCreators.map((c) => ({ ...c, selected: c.selected !== false }));
    }
  }

  setStepperVisual(activeStep);

  // Step 1 Crawling / Filter Sync UI
  const isBusyStep1 = isScraping || isSyncingFilters;
  $('crawlingProgressCard').classList.toggle('hidden', !isBusyStep1);
  $('btnStopCrawling').classList.toggle('hidden', !isScraping);
  $('btnStartCampaign').classList.toggle('hidden', isScraping);
  $('btnStartCampaign').disabled = isSyncingFilters;
  $('btnStartCampaign').textContent = isSyncingFilters
    ? 'Menyinkronkan Filter...'
    : '1. Mulai Crawling Affiliator';
  $('btnSyncFilters').disabled = isBusyStep1;

  const badgeEl = $('crawlingProgressCard').querySelector('.badge-pill');
  if (isSyncingFilters) {
    if (badgeEl) badgeEl.textContent = 'SYNC FILTER';
    $('crawlPctText').textContent = '...';
    $('crawlActivityText').textContent =
      state.activity || 'Menyinkronkan filter terbaru dari Seller Center...';
    $('crawlProgressBar').style.width = '35%';
  } else if (isScraping) {
    if (badgeEl) badgeEl.textContent = 'CRAWLING BERJALAN';
    const target = state.maxLimit || 100;
    const count = state.totalTarget || 0;
    const pct = Math.min(100, Math.round((count / target) * 100));
    $('crawlPctText').textContent = `${pct}%`;
    $('crawlActivityText').textContent = state.activity || 'Menarik data kreator...';
    $('crawlProgressBar').style.width = `${pct}%`;
  }

  // Step 2 Target Preview
  if (activeStep === 2) {
    if (step2Targets.length === 0 && Array.isArray(state.scrapedCreators)) {
      step2Targets = state.scrapedCreators.map((c) => ({ ...c, selected: c.selected !== false }));
    }
    renderStep2Preview();
  }

  // Step 3 Sending UI
  if (activeStep === 3) {
    const badge = $('statusBadge');
    badge.textContent = status;
    badge.className = 'badge-pill';
    if (status === CAMPAIGN_STATUS.COMPLETED) badge.classList.add('success');
    if (status === CAMPAIGN_STATUS.ABORTED || isPaused) badge.classList.add('danger');

    const total = state.totalTarget || 0;
    const current = state.currentIndex || 0;
    const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;

    $('progressPhase').textContent = state.phase || 'Mengirim Pesan Broadcast';
    $('progressActivity').textContent = state.activity || '';
    $('progressPctText').textContent = `${pct}%`;
    $('progressBar').style.width = `${pct}%`;
    $('statProcessed').textContent = `${current} / ${total}`;
    $('statSent').textContent = String(state.sentCount || 0);
    $('statFailed').textContent = String(state.failedCount || 0);

    $('btnPauseCampaign').classList.toggle('hidden', !isSending);
    $('btnStopCampaign').classList.toggle('hidden', !isSending && !isPaused);
    $('btnResumeCampaign').classList.toggle('hidden', !isPaused);
    $('btnNewCampaignAfterDone').classList.toggle('hidden', !isFinished);
  }
}

/* ==================== CONFIG & HISTORY ==================== */
function updateStep2ConfigSummary(settings = {}) {
  const s = settings || {};
  const minS = ((s.minDelayMs ?? 4000) / 1000).toFixed(1);
  const maxS = ((s.maxDelayMs ?? 8500) / 1000).toFixed(1);
  const limit = s.windowLimit ?? 100;
  const mins = Math.round(s.windowCooldownMinutes ?? (s.windowCooldownHours ?? 2) * 60);
  $('step2ConfigSummary').textContent = `Jeda ${minS}–${maxS} dtk • Kuota ${limit} / ${mins} mnt`;
}

function validateDelayInputs() {
  const minVal = Number($('inputMinDelay').value);
  const maxVal = Number($('inputMaxDelay').value);
  const errEl = $('delayError');
  if (Number.isNaN(minVal) || Number.isNaN(maxVal) || minVal < 1 || maxVal < minVal) {
    errEl.textContent = 'Jeda minimal ≥ 1 detik dan Jeda Maksimal ≥ Jeda Minimal.';
    errEl.classList.remove('hidden');
    return false;
  }
  errEl.classList.add('hidden');
  return true;
}

async function renderHistory() {
  const reports = await getReports();
  $('historyCountLabel').textContent = `${reports.length} Kampanye`;
  const container = $('historyList');
  container.innerHTML = '';

  if (reports.length === 0) {
    container.innerHTML =
      '<div class="card" style="text-align:center;color:#828288;font-size:12px;">Belum ada riwayat kampanye.</div>';
    return;
  }

  reports.forEach((r) => {
    const item = document.createElement('div');
    item.className = 'history-item';
    const dt = r.startedAt ? new Date(r.startedAt).toLocaleString('id-ID') : '-';
    item.innerHTML = `
      <div class="row-between">
        <span class="history-item-title">${r.templateName || 'Kampanye'}</span>
        <span class="link-btn">Buka Laporan</span>
      </div>
      <div class="history-item-meta">${dt} • Target: ${r.totalTarget} • Berhasil: ${r.sentCount} • Gagal: ${r.failedCount}</div>
    `;
    item.addEventListener('click', () => {
      chrome.tabs.create({ url: chrome.runtime.getURL(`src/report/report.html?id=${r.id}`) });
    });
    container.appendChild(item);
  });
}

/* ==================== EVENTS ==================== */
function bindEvents() {
  $('btnCloseToast').addEventListener('click', () => $('inlineToast').classList.add('hidden'));
  $('btnOpenLogin').addEventListener('click', () => chrome.tabs.create({ url: LOGIN_URL }));
  $('btnRecheckSession').addEventListener('click', refreshSession);

  $('btnToggleFilterDrawer').addEventListener('click', () => {
    const drawer = $('filterDrawer');
    drawer.classList.toggle('hidden');
    $('btnToggleFilterDrawer').textContent = drawer.classList.contains('hidden')
      ? 'Atur Filter'
      : 'Tutup Filter';
  });

  $('btnSyncFilters').addEventListener('click', async () => {
    $('btnSyncFilters').disabled = true;
    $('btnSyncFilters').textContent = 'Menyinkronkan...';
    const res = await sendBg(MESSAGE_TYPES.SYNC_FILTERS);
    $('btnSyncFilters').disabled = false;
    $('btnSyncFilters').textContent = 'Sync Filter';
    if (!res?.success) {
      showToast(res?.error || 'Gagal menyinkronkan filter.');
      return;
    }
    filterSchema = res.schema;
    renderFilters();
    showToast('Filter berhasil disinkronkan.', 'success');
  });

  $('btnResetFilters').addEventListener('click', async () => {
    selectedFilters = {};
    await saveSelectedFilters({});
    renderFilters();
    showToast('Filter direset.', 'success');
  });

  document.querySelectorAll('[data-limit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      $('inputMaxLimit').value = btn.dataset.limit;
    });
  });

  // Step 1: Crawling
  $('btnStartCampaign').addEventListener('click', async () => {
    await refreshSession();
    if (!isSessionValid) {
      showToast('Sesi Seller Center belum aktif.');
      return;
    }
    const maxLimit = Math.max(1, Number($('inputMaxLimit').value) || 100);
    await saveSettings({ maxLimit });
    manualWizardStep = null;

    const res = await sendBg(MESSAGE_TYPES.SCRAPE_PREVIEW, {
      templateId: activeTemplateId,
      maxLimit,
      selectedFilters,
    });

    if (!res?.success) {
      showToast(res?.error || 'Gagal crawling affiliator.');
      return;
    }
    await refreshDatabaseUi();
    step2Targets = creatorDatabase.filter((c) => c.status === 'pending' && c.selected !== false);
    if (step2Targets.length > 0) {
      manualWizardStep = 2;
    }
    renderCampaignState(res.state);
  });

  $('btnStopCrawling').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.STOP_CAMPAIGN);
    manualWizardStep = 1;
    if (res?.state) renderCampaignState(res.state);
  });

  $('btnJumpToStep2').addEventListener('click', async () => {
    await refreshDatabaseUi();
    step2Targets = creatorDatabase.filter((c) => c.status === 'pending' && c.selected !== false);
    if (step2Targets.length === 0) {
      step2Targets = creatorDatabase.filter((c) => c.status === 'pending');
    }
    manualWizardStep = 2;
    renderCampaignState(await getCampaignState());
  });

  // Step 2: Select Template & Send
  $('selectCampaignTemplate').addEventListener('change', async (e) => {
    activeTemplateId = e.target.value;
    await setActiveTemplateId(activeTemplateId);
    renderTemplateControls();
  });

  $('btnEditTargetsInDb').addEventListener('click', () => switchToTab('database'));
  $('btnGoToConfigTab').addEventListener('click', () => switchToTab('config'));
  $('btnBackToStep1').addEventListener('click', () => {
    manualWizardStep = 1;
    getCampaignState().then(renderCampaignState);
  });

  $('btnConfirmSend').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.CONFIRM_AND_SEND, {
      templateId: activeTemplateId,
      creators: step2Targets,
    });
    if (!res?.success) {
      showToast(res?.error || 'Gagal memulai broadcast.');
      return;
    }
    manualWizardStep = null;
    renderCampaignState(res.state);
  });

  // Step 3 Controls
  $('btnPauseCampaign').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.PAUSE_CAMPAIGN);
    if (res?.state) renderCampaignState(res.state);
  });
  $('btnResumeCampaign').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.RESUME_CAMPAIGN);
    if (!res?.success) {
      showToast(res?.error || 'Gagal melanjutkan.');
      return;
    }
    renderCampaignState(res.state);
  });
  $('btnStopCampaign').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.STOP_CAMPAIGN);
    if (res?.state) renderCampaignState(res.state);
  });
  $('btnNewCampaignAfterDone').addEventListener('click', async () => {
    await sendBg(MESSAGE_TYPES.CLEAR_PREVIEW);
    manualWizardStep = 1;
    await refreshDatabaseUi();
    renderCampaignState(await getCampaignState());
  });

  // Database Tab
  document.querySelectorAll('[data-db-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      activeDbTab = btn.dataset.dbTab;
      document.querySelectorAll('[data-db-tab]').forEach((b) => {
        b.classList.toggle('active', b === btn);
      });
      renderDatabaseList();
    });
  });

  $('inputDbSearch').addEventListener('input', (e) => {
    dbSearchQuery = e.target.value || '';
    renderDatabaseList();
  });

  $('btnDbSelectAll').addEventListener('click', async () => {
    creatorDatabase = creatorDatabase.map((c) =>
      c.status === activeDbTab ? { ...c, selected: true } : c
    );
    await saveCreatorDatabase(creatorDatabase);
    renderDatabaseList();
  });

  $('btnDbDeselectAll').addEventListener('click', async () => {
    creatorDatabase = creatorDatabase.map((c) =>
      c.status === activeDbTab ? { ...c, selected: false } : c
    );
    await saveCreatorDatabase(creatorDatabase);
    renderDatabaseList();
  });

  $('btnResetDatabase').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.RESET_DATABASE);
    await refreshDatabaseUi();
    step2Targets = [];
    if (res?.state) renderCampaignState(res.state);
    showToast('Database affiliator dibersihkan.', 'success');
  });

  $('btnUseSelectedInStep2').addEventListener('click', async () => {
    const chosen = creatorDatabase.filter(
      (c) => c.status === activeDbTab && c.selected !== false
    );
    if (chosen.length === 0) {
      showToast('Pilih minimal 1 affiliator terlebih dahulu.');
      return;
    }
    step2Targets = chosen.map((c) => ({ ...c, selected: true }));
    manualWizardStep = 2;
    switchToTab('kampanye');
    renderCampaignState(await getCampaignState());
  });

  // Template Tab
  $('btnNewTemplate').addEventListener('click', () => loadTemplateIntoEditor(null));

  document.querySelectorAll('.var-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      const ta = $('inputTemplateContent');
      const v = chip.dataset.var;
      const start = ta.selectionStart ?? ta.value.length;
      const end = ta.selectionEnd ?? ta.value.length;
      ta.value = ta.value.slice(0, start) + v + ta.value.slice(end);
      ta.focus();
    });
  });

  $('btnSaveTemplate').addEventListener('click', async () => {
    const name = $('inputTemplateName').value.trim();
    const content = $('inputTemplateContent').value.trim();
    const check = validateTemplate({ name, content });
    if (!check.valid) {
      showToast(check.error);
      return;
    }
    const now = Date.now();
    if (editingTemplateId) {
      templates = templates.map((t) =>
        t.id === editingTemplateId ? { ...t, name, content, updatedAt: now } : t
      );
      activeTemplateId = editingTemplateId;
    } else {
      const newTpl = { id: `tpl_${now}`, name, content, createdAt: now, updatedAt: now };
      templates.push(newTpl);
      activeTemplateId = newTpl.id;
      editingTemplateId = newTpl.id;
    }
    await saveTemplates(templates);
    await setActiveTemplateId(activeTemplateId);
    renderTemplateControls();
    showToast('Template disimpan.', 'success');
  });

  $('btnDeleteTemplate').addEventListener('click', async () => {
    if (templates.length <= 1 || !editingTemplateId) return;
    templates = templates.filter((t) => t.id !== editingTemplateId);
    activeTemplateId = templates[0].id;
    await saveTemplates(templates);
    await setActiveTemplateId(activeTemplateId);
    loadTemplateIntoEditor(templates[0]);
    renderTemplateControls();
    showToast('Template dihapus.', 'success');
  });

  // Config Tab (Unified Master Config)
  $('inputMinDelay').addEventListener('blur', validateDelayInputs);
  $('inputMaxDelay').addEventListener('blur', validateDelayInputs);

  let previewAudio = null;
  const playSoundPreview = async (soundId) => {
    const sound = NOTIFICATION_SOUNDS.find((s) => s.id === soundId) || NOTIFICATION_SOUNDS[0];
    try {
      if (previewAudio) {
        previewAudio.pause();
        previewAudio.currentTime = 0;
      }
      previewAudio = new Audio(chrome.runtime.getURL(sound.file));
      previewAudio.volume = 0.9;
      await previewAudio.play();
    } catch {
      showToast('Gagal memutar preview suara.');
    }
  };
  $('btnTestCrawlSound').addEventListener('click', () =>
    playSoundPreview($('selectCrawlSound').value)
  );
  $('btnTestSound').addEventListener('click', () =>
    playSoundPreview($('selectNotificationSound').value)
  );
  $('selectCrawlSound').addEventListener('change', async (e) => {
    await saveSettings({ crawlNotificationSound: e.target.value });
    showToast('Suara Step 2 (Crawling) disimpan.', 'success');
  });
  $('selectNotificationSound').addEventListener('change', async (e) => {
    await saveSettings({ notificationSound: e.target.value });
    showToast('Suara Step 3 (Broadcast) disimpan.', 'success');
  });

  $('btnSaveMasterConfig').addEventListener('click', async () => {
    if (!validateDelayInputs()) return;
    const minDelayMs = Math.max(500, Number($('inputMinDelay').value) * 1000);
    const maxDelayMs = Math.max(minDelayMs, Number($('inputMaxDelay').value) * 1000);
    const batchSize = Math.max(5, Number($('inputBatchSize').value) || 20);
    const batchCooldownMs = Math.max(5, Number($('inputBatchCooldown').value) || 35) * 1000;
    const windowLimit = Math.max(1, Number($('inputWindowLimit').value) || 100);
    const windowCooldownMinutes = Math.max(
      1,
      Number($('inputWindowCooldownMinutes').value) || 120
    );
    const windowCooldownHours = windowCooldownMinutes / 60;
    const consecutiveFailLimit = Math.max(1, Number($('inputConsecutiveFailLimit').value) || 5);
    const skipAlreadySent = $('chkSkipAlreadySent').checked;
    const useProfileFallback = $('chkUseProfileFallback').checked;
    const crawlNotificationSound = $('selectCrawlSound').value || 'anime-wow';
    const notificationSound = $('selectNotificationSound').value || 'tamatlah-sudah';

    const updated = await saveSettings({
      minDelayMs,
      maxDelayMs,
      batchSize,
      batchCooldownMinMs: batchCooldownMs,
      batchCooldownMaxMs: batchCooldownMs + 10000,
      windowLimit,
      windowCooldownMinutes,
      windowCooldownHours,
      consecutiveFailLimit,
      skipAlreadySent,
      useProfileFallback,
      crawlNotificationSound,
      notificationSound,
    });
    updateStep2ConfigSummary(updated);
    showToast('Master Config disimpan.', 'success');
  });

  $('btnResetAllData').addEventListener('click', async () => {
    const res = await sendBg(MESSAGE_TYPES.RESET_DATA);
    step2Targets = [];
    manualWizardStep = 1;
    await refreshDatabaseUi();
    await renderHistory();
    if (res?.state) renderCampaignState(res.state);
    const limit = Number($('inputWindowLimit').value) || 100;
    $('windowQuotaText').textContent = `0 / ${limit}`;
    showToast('Semua data, database & riwayat direset.', 'success');
  });
}

/* ==================== INIT ==================== */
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

  const settings = { ...DEFAULT_SETTINGS, ...(await getSettings()) };
  $('inputMaxLimit').value = settings.maxLimit;
  $('inputMinDelay').value = (settings.minDelayMs / 1000).toFixed(1);
  $('inputMaxDelay').value = (settings.maxDelayMs / 1000).toFixed(1);
  $('inputBatchSize').value = settings.batchSize ?? 20;
  $('inputBatchCooldown').value = Math.round((settings.batchCooldownMinMs ?? 35000) / 1000);
  $('inputWindowLimit').value = settings.windowLimit ?? 100;
  $('inputWindowCooldownMinutes').value = Math.round(
    settings.windowCooldownMinutes ?? (settings.windowCooldownHours ?? 2) * 60
  );
  $('inputConsecutiveFailLimit').value = settings.consecutiveFailLimit ?? 5;
  $('chkSkipAlreadySent').checked = settings.skipAlreadySent !== false;
  $('chkUseProfileFallback').checked = settings.useProfileFallback !== false;

  const populateSoundSelect = (selectEl, activeId) => {
    selectEl.innerHTML = '';
    NOTIFICATION_SOUNDS.forEach((s) => {
      const opt = document.createElement('option');
      opt.value = s.id;
      opt.textContent = s.label;
      if (s.id === activeId) opt.selected = true;
      selectEl.appendChild(opt);
    });
  };
  populateSoundSelect($('selectCrawlSound'), settings.crawlNotificationSound || 'anime-wow');
  populateSoundSelect($('selectNotificationSound'), settings.notificationSound || 'tamatlah-sudah');

  updateStep2ConfigSummary(settings);

  const refreshQuotaUi = async () => {
    const cooldownMins =
      Number($('inputWindowCooldownMinutes').value) ||
      settings.windowCooldownMinutes ||
      (settings.windowCooldownHours || 2) * 60;
    const cooldownHours = cooldownMins / 60;
    const limit = Number($('inputWindowLimit').value) || settings.windowLimit || 100;
    const quota = await getWindowQuota(cooldownHours);
    $('windowQuotaText').textContent = `${quota.sent} / ${limit}`;
  };
  await refreshQuotaUi();

  await refreshSession();
  await refreshDatabaseUi();
  renderCampaignState(await getCampaignState());

  setInterval(async () => {
    const state = await getCampaignState();
    renderCampaignState(state);
    await refreshQuotaUi();
    if (state.status === CAMPAIGN_STATUS.SENDING || state.status === CAMPAIGN_STATUS.SCRAPING) {
      await refreshDatabaseUi();
    }
  }, 1000);
}

init();
