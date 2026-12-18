(function () {
  if (window.__AFFSCALER_SCRAPER_LOADED__) return;
  window.__AFFSCALER_SCRAPER_LOADED__ = true;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const randomBetween = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

  const interceptedCreators = [];
  const interceptedUrls = new Set();

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== 'AFFSCALER_JSON_INTERCEPTOR') return;
    if (data.url) interceptedUrls.add(data.url);
    if (Array.isArray(data.creators)) {
      interceptedCreators.push(...data.creators);
    }
  });

  // Flush any API responses captured before document_idle
  window.postMessage({ source: 'AFFSCALER_REQUEST_INTERCEPTED' }, window.location.origin);

  function isLoginPage() {
    const href = window.location.href;
    if (href.includes('/account/login') || href.includes('/login')) return true;
    const loginForm = document.querySelector('input[type="password"], [data-testid="login-form"]');
    return Boolean(loginForm);
  }

  function detectRateLimitOrCaptcha() {
    const captchaEl = document.querySelector(
      '[id*="captcha"], [class*="captcha"], iframe[src*="captcha"], [class*="verify-bar"], [class*="secsdk"]'
    );
    if (captchaEl && captchaEl.offsetParent !== null) {
      return 'Verifikasi / CAPTCHA terdeteksi di Seller Center. Proses dijeda demi keamanan akun.';
    }
    const bodyText = (document.body?.innerText || '').toLowerCase();
    const limitPhrases = [
      'terlalu sering',
      'too many requests',
      'rate limit',
      'coba lagi nanti',
      'aktivitas tidak biasa',
      'unusual activity',
    ];
    const hit = limitPhrases.find((p) => bodyText.includes(p));
    if (hit) {
      return `Peringatan pembatasan sistem terdeteksi ("${hit}"). Proses dijeda otomatis.`;
    }
    return null;
  }

  function detectSessionInfo() {
    if (isLoginPage()) {
      return { loggedIn: false, reason: 'Halaman login terdeteksi.' };
    }

    const urlParams = new URLSearchParams(window.location.search);
    const shopId = urlParams.get('shop_id') || null;
    const shopRegion = urlParams.get('shop_region') || 'ID';
    const shopEl = document.querySelector('[class*="shop-name"], [data-testid="shop-name"]');

    return {
      loggedIn: true,
      shopId,
      shopRegion,
      shopName: shopEl ? shopEl.textContent.trim() : null,
    };
  }

  function normalizeText(str) {
    return (str || '').replace(/\s+/g, ' ').trim();
  }

  function slugify(str) {
    return normalizeText(str)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '');
  }

  /**
   * Dynamically extracts filter tabs, groups, and options from the "Temukan Kreator" DOM.
   * Falls back gracefully if Seller Center UI structure varies.
   */
  async function extractDynamicFilters() {
    await sleep(600);

    const tabs = [];
    const tabCandidates = Array.from(
      document.querySelectorAll('[role="tab"], .arco-tabs-tab, .theme-arco-tabs-tab, [class*="filter-tab"]')
    ).filter((el) => {
      const txt = normalizeText(el.textContent);
      return ['Kreator', 'Pengikut', 'Performa'].some((k) => txt.includes(k));
    });

    const extractGroupsFromContainer = (container) => {
      const groups = [];
      const groupEls = container.querySelectorAll(
        '[class*="filter-item"], [class*="filter-group"], .arco-form-item, [data-testid*="filter"]'
      );

      groupEls.forEach((groupEl) => {
        const labelEl = groupEl.querySelector('label, [class*="label"], [class*="title"]');
        const label = normalizeText(labelEl?.textContent);
        if (!label || label.length > 60) return;

        const optionEls = Array.from(
          groupEl.querySelectorAll(
            'button, [role="option"], [role="checkbox"], [role="radio"], .arco-checkbox, .arco-radio, .arco-tag, .arco-select-option'
          )
        );
        const options = Array.from(
          new Set(
            optionEls
              .map((o) => normalizeText(o.textContent))
              .filter((t) => t && t !== label && t.length < 60)
          )
        );

        if (options.length > 0) {
          groups.push({
            id: slugify(label),
            label,
            type: groupEl.querySelector('[type="checkbox"], .arco-checkbox') ? 'multi' : 'single',
            options,
          });
        }
      });

      return groups;
    };

    if (tabCandidates.length > 0) {
      for (const tabEl of tabCandidates) {
        const tabLabel = normalizeText(tabEl.textContent);
        tabEl.click();
        await sleep(350);

        const panel =
          document.querySelector('[role="tabpanel"]:not([hidden]), .arco-tabs-content-item-active') ||
          document.body;
        const groups = extractGroupsFromContainer(panel);

        if (groups.length > 0) {
          tabs.push({
            id: slugify(tabLabel),
            label: tabLabel,
            groups,
          });
        }
      }
    }

    // If live DOM didn't yield structured tabs (e.g., collapsed filter drawer), return null so caller keeps/merges default
    if (tabs.length === 0) {
      return {
        syncedAt: Date.now(),
        source: 'dom_partial',
        tabs: null,
      };
    }

    return {
      syncedAt: Date.now(),
      source: 'dom_live',
      tabs,
    };
  }

  async function applyFiltersToDom(selectedFilters) {
    if (!selectedFilters || typeof selectedFilters !== 'object') return false;

    const entries = Object.entries(selectedFilters).filter(([, val]) => {
      if (Array.isArray(val)) return val.length > 0;
      return Boolean(val) && val !== 'Semua';
    });

    if (entries.length === 0) return false;

    // Clear pre-filter JSON buffer so post-filter API results are captured cleanly
    interceptedCreators.length = 0;
    window.postMessage({ source: 'AFFSCALER_CLEAR_INTERCEPTED' }, window.location.origin);

    let clickedAny = false;
    for (const [, value] of entries) {
      const targetLabels = Array.isArray(value) ? value : [value];
      for (const targetLabel of targetLabels) {
        const candidates = Array.from(
          document.querySelectorAll(
            'button, [role="option"], [role="checkbox"], [role="radio"], .arco-checkbox, .arco-tag, .arco-select-option, label'
          )
        );
        const match = candidates.find((el) => normalizeText(el.textContent) === targetLabel);
        if (match) {
          match.click();
          clickedAny = true;
          await sleep(250);
        }
      }
    }

    if (clickedAny) {
      await sleep(1000);
    }
    return clickedAny;
  }

  const CREATOR_ROW_SELECTOR =
    'table tbody tr, tr.arco-table-tr, [role="row"]:not([class*="header"]), [class*="creator-card"], [class*="creator-row"], [data-testid*="creator-item"]';

  function getCreatorRowElements() {
    return Array.from(document.querySelectorAll(CREATOR_ROW_SELECTOR)).filter((row) => {
      if (row.closest('thead')) return false;
      if (row.closest('[id*="chatbot"], [class*="chatbot"], [class*="assistant"], [class*="im-"]')) {
        return false;
      }
      if (row.querySelector('th') && !row.querySelector('td')) return false;
      return true;
    });
  }

  function parseCreatorsFromDom() {
    const creators = [];
    const rows = getCreatorRowElements();

    rows.forEach((row) => {
      const rawText = row.innerText || row.textContent || '';
      const text = normalizeText(rawText);
      if (!text) return;

      // Extract profile link & cid
      const linkEl = row.querySelector(
        'a[href*="cid="], a[href*="creator_id="], a[href*="/affiliate/creator/detail"]'
      );
      const idCarrier = row.querySelector('[data-cid], [data-creator-id], [data-row-key]');
      const checkboxVal = row.querySelector('input[type="checkbox"][value]')?.value || '';
      let creatorId =
        row.getAttribute('data-cid') ||
        row.getAttribute('data-creator-id') ||
        row.getAttribute('data-row-key') ||
        row.getAttribute('data-uid') ||
        row.getAttribute('data-id') ||
        idCarrier?.getAttribute('data-cid') ||
        idCarrier?.getAttribute('data-creator-id') ||
        idCarrier?.getAttribute('data-row-key') ||
        (/^\d{10,25}$/.test(checkboxVal) ? checkboxVal : '') ||
        '';
      let profileUrl = '';
      if (linkEl) {
        profileUrl = linkEl.href;
        try {
          const parsedUrl = new URL(linkEl.href);
          creatorId =
            parsedUrl.searchParams.get('cid') ||
            parsedUrl.searchParams.get('creator_id') ||
            creatorId;
        } catch {
          // Ignore
        }
      }

      // Extract @username
      const handleMatch = rawText.match(/@([a-zA-Z0-9_.]+)/);
      const usernameEl = row.querySelector(
        '[class*="username"], [class*="handle"], [data-testid*="username"]'
      );
      const usernameFromEl = normalizeText(usernameEl?.textContent).replace(/^@/, '');
      const username = handleMatch ? handleMatch[1] : usernameFromEl;

      // Extract display name
      const nameEl = row.querySelector(
        '[class*="nickname"], [class*="creator-name"], [class*="name"], strong, a'
      );
      const firstLine = rawText
        .split('\n')
        .map((line) => normalizeText(line))
        .find((line) => line && !line.startsWith('@'));
      const displayName = normalizeText(nameEl?.textContent) || firstLine || username;

      if (!username && !creatorId && !displayName) return;

      creators.push({
        username: username || '',
        display_name: displayName || username || '',
        creator_id: creatorId,
        profile_url: profileUrl,
      });
    });

    return creators;
  }

  function findScrollContainer() {
    const firstRow = getCreatorRowElements()[0];
    if (firstRow) {
      let parent = firstRow.parentElement;
      while (parent && parent !== document.body) {
        const style = window.getComputedStyle(parent);
        const overflowY = style.overflowY;
        if (
          (overflowY === 'auto' || overflowY === 'scroll') &&
          parent.scrollHeight > parent.clientHeight + 20
        ) {
          return parent;
        }
        parent = parent.parentElement;
      }
    }

    const candidates = [
      document.querySelector('[class*="creator-list"]'),
      document.querySelector('.arco-table-body'),
      document.querySelector('.arco-table-content-scroll'),
      document.querySelector('main'),
      document.scrollingElement || document.documentElement,
    ].filter(Boolean);

    return candidates.find((el) => el.scrollHeight > el.clientHeight) || document.documentElement;
  }

  async function waitForCreatorList(timeoutMs = 10000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      if (isLoginPage() || detectRateLimitOrCaptcha()) return;
      if (interceptedCreators.length > 0 || getCreatorRowElements().length > 0) return;
      const emptyEl = document.querySelector('.arco-empty, [class*="empty-state"], [class*="no-data"]');
      if (emptyEl && emptyEl.offsetParent !== null) return;
      await sleep(500);
    }
  }

  async function scrapeCreatorsWithAutoScroll(selectedFilters, maxLimit) {
    if (isLoginPage()) {
      return { success: false, authExpired: true, error: 'Sesi login terputus.' };
    }

    const blockedReason = detectRateLimitOrCaptcha();
    if (blockedReason) {
      return { success: false, rateLimited: true, error: blockedReason };
    }

    window.postMessage({ source: 'AFFSCALER_REQUEST_INTERCEPTED' }, window.location.origin);
    await waitForCreatorList(10000);
    const filtersApplied = await applyFiltersToDom(selectedFilters);
    if (filtersApplied) {
      await waitForCreatorList(6000);
    }

    const seen = new Set();
    const collected = [];
    let staleScrolls = 0;
    const maxStaleScrolls = 5;

    while (collected.length < maxLimit && staleScrolls < maxStaleScrolls) {
      if (isLoginPage()) {
        return { success: false, authExpired: true, creators: collected };
      }

      const loopBlock = detectRateLimitOrCaptcha();
      if (loopBlock) {
        return { success: false, rateLimited: true, error: loopBlock, creators: collected };
      }

      // Prefer JSON-intercepted creators (richer & exact username/creator_id), fallback to DOM
      const jsonBatch = interceptedCreators.splice(0, interceptedCreators.length);
      const batch = jsonBatch.length > 0 ? jsonBatch : parseCreatorsFromDom();
      let addedInPass = 0;

      for (const c of batch) {
        const cleanName = (c.display_name || '').trim();
        const combinedLower = `${c.username || ''} ${cleanName}`.toLowerCase();
        if (combinedLower.includes('seller_chatbot') || combinedLower.startsWith('_seller_')) {
          continue;
        }
        if (!c.creator_id || !/^\d{10,25}$/.test(String(c.creator_id).trim())) continue;
        if (!c.username && (!cleanName || /^\d{10,}$/.test(cleanName))) continue;
        const key = c.username
          ? `u:${c.username.toLowerCase()}`
          : c.creator_id
          ? `c:${c.creator_id}`
          : cleanName
          ? `n:${cleanName.toLowerCase()}`
          : '';
        if (!key || seen.has(key)) continue;
        seen.add(key);
        collected.push(c);
        addedInPass += 1;
        if (collected.length >= maxLimit) break;
      }

      try {
        await chrome.runtime.sendMessage({
          type: 'SCRAPE_PROGRESS',
          payload: { count: collected.length },
        });
      } catch {
        // Ignore transient messaging errors
      }

      if (collected.length >= maxLimit) break;

      if (addedInPass === 0) {
        staleScrolls += 1;
      } else {
        staleScrolls = 0;
      }

      const scroller = findScrollContainer();
      const scrollStep = randomBetween(540, 920);
      scroller.scrollBy({ top: scrollStep, behavior: 'smooth' });
      window.scrollBy({ top: scrollStep, behavior: 'smooth' });
      await sleep(randomBetween(1100, 2200));
    }

    const debugInfo =
      collected.length === 0
        ? `URL: ${window.location.pathname}, baris terdeteksi: ${getCreatorRowElements().length}`
        : undefined;

    return {
      success: true,
      creators: collected.slice(0, maxLimit),
      debugInfo,
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const { type, payload } = message || {};

    if (type === 'CHECK_PAGE_SESSION') {
      sendResponse(detectSessionInfo());
      return false;
    }

    if (type === 'EXTRACT_FILTERS') {
      (async () => {
        try {
          const result = await extractDynamicFilters();
          if (!result.tabs) {
            sendResponse({
              success: false,
              error: 'Struktur filter belum termuat di halaman. Pastikan halaman Temukan Kreator terbuka penuh.',
            });
          } else {
            sendResponse({ success: true, schema: result });
          }
        } catch (err) {
          sendResponse({ success: false, error: err.message });
        }
      })();
      return true;
    }

    if (type === 'APPLY_FILTERS_AND_SCRAPE') {
      (async () => {
        try {
          const res = await scrapeCreatorsWithAutoScroll(
            payload?.selectedFilters || {},
            payload?.maxLimit || 100
          );
          sendResponse(res);
        } catch (err) {
          sendResponse({ success: false, error: err.message });
        }
      })();
      return true;
    }
  });
})();
