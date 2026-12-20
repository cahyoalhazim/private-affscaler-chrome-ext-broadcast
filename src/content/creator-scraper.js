(function () {
  const currentExtId = typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome.runtime.id : 'affscaler';
  if (window.__AFFSCALER_SCRAPER_LOADED__ && window.__AFFSCALER_SCRAPER_EXT_ID__ === currentExtId) {
    return;
  }
  window.__AFFSCALER_SCRAPER_LOADED__ = true;
  window.__AFFSCALER_SCRAPER_EXT_ID__ = currentExtId;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const yieldFast = () =>
    new Promise((resolve) => {
      if (typeof MessageChannel !== 'undefined') {
        const mc = new MessageChannel();
        mc.port1.onmessage = () => resolve();
        mc.port2.postMessage(null);
      } else {
        setTimeout(resolve, 0);
      }
    });
  const randomBetween = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

  const interceptedCreators = [];
  const interceptedUrls = new Set();
  let lastApiHasMore = null;

  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || data.source !== 'AFFSCALER_JSON_INTERCEPTOR') return;
    if (data.url) interceptedUrls.add(data.url);
    if (typeof data.hasMore === 'boolean') lastApiHasMore = data.hasMore;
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

  function isVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  function stripCountSuffix(label) {
    return normalizeText(label).replace(/\s*\(\d+\)\s*$/, '').trim();
  }

  function findFilterForm() {
    const forms = Array.from(document.querySelectorAll('main form, form'));
    return (
      forms.find((f) => {
        const txt = normalizeText(f.textContent);
        return txt.includes('Kategori produk') || txt.includes('Umur pengikut') || txt.includes('GMV');
      }) || document.querySelector('main') || document.body
    );
  }

  function isInsideSidebar(el) {
    return Boolean(
      el?.closest(
        'aside, nav, [role="complementary"], [aria-label*="Sidebar" i], [class*="sidebar" i]'
      )
    );
  }

  function getVisiblePopovers(selector = '[role="menu"], [role="listbox"]') {
    return Array.from(document.querySelectorAll(selector)).filter(
      (el) => !isInsideSidebar(el) && isVisible(el)
    );
  }

  function closeOpenPopovers(triggerBtn = null, openedEl = null) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    if (triggerBtn && openedEl && isVisible(openedEl)) {
      triggerBtn.click();
    } else if (triggerBtn && getVisiblePopovers().length > 0) {
      triggerBtn.click();
    }
    const form = findFilterForm();
    form?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    form?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  }

  async function waitForNewPopover(beforeSet, timeoutMs = 450) {
    const findNew = () => getVisiblePopovers().find((el) => !beforeSet.has(el)) || null;
    const immediate = findNew();
    if (immediate) return immediate;

    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      await sleep(50);
      const found = findNew();
      if (found) return found;
    }
    return null;
  }

  async function extractCascaderFromMenu(level1Menu) {
    if (!level1Menu || isInsideSidebar(level1Menu)) return null;

    const level1Items = Array.from(level1Menu.querySelectorAll('[role="menuitem"]'));
    if (level1Items.length === 0) return null;

    const options = [];
    for (const item of level1Items) {
      const parentLabel = stripCountSuffix(item.textContent);
      if (!parentLabel) continue;
      item.scrollIntoView({ block: 'nearest' });
      item.click();
      await yieldFast();

      let allMenus = getVisiblePopovers('[role="menu"]');
      let level2Menu = allMenus.find((m) => m !== level1Menu) || null;
      if (!level2Menu) {
        await sleep(60);
        allMenus = getVisiblePopovers('[role="menu"]');
        level2Menu = allMenus.find((m) => m !== level1Menu) || null;
      }

      const children = level2Menu
        ? Array.from(level2Menu.querySelectorAll('[role="menuitem"]'))
            .map((ch) => stripCountSuffix(ch.textContent))
            .filter(Boolean)
        : [];

      options.push({
        label: parentLabel,
        children: Array.from(new Set(children)),
      });
    }

    return options.length > 0 ? options : null;
  }

  /**
   * Dynamically extracts filter tabs, dropdowns, and cascading options from Seller Center.
   */
  async function extractDynamicFilters() {
    // Wait up to 6s for filter tabs (Kreator, Pengikut, Performa) to mount
    let tabCandidates = [];
    const waitStart = Date.now();
    while (Date.now() - waitStart < 6000) {
      tabCandidates = Array.from(
        document.querySelectorAll('[role="radio"], [role="tab"], button')
      ).filter((el) => {
        const txt = normalizeText(el.textContent);
        return ['Kreator', 'Pengikut', 'Performa'].includes(txt);
      });
      if (tabCandidates.length >= 3) break;
      await sleep(300);
    }

    const tabs = [];

    const seenTabLabels = new Set();
    let tabStep = 0;
    for (const tabEl of tabCandidates) {
      const tabLabel = normalizeText(tabEl.textContent);
      if (seenTabLabels.has(tabLabel)) continue;
      seenTabLabels.add(tabLabel);
      tabStep += 1;

      try {
        await chrome.runtime.sendMessage({
          type: 'FILTER_SYNC_PROGRESS',
          payload: { currentIndex: tabStep, totalTarget: 3, tabLabel },
        });
      } catch {
        // Ignore transient messaging error
      }

      tabEl.click();
      await yieldFast();
      await sleep(150);

      const form = findFilterForm();
      const groups = [];
      const triggers = Array.from(form.querySelectorAll('button')).filter((btn) => {
        if (!isVisible(btn)) return false;
        const txt = normalizeText(btn.textContent);
        return txt && txt !== 'Reset' && !['Kreator', 'Pengikut', 'Performa'].includes(txt);
      });

      for (const trigger of triggers) {
        const label = normalizeText(trigger.textContent);
        if (!label || label.length > 60) continue;

        let openedEl = null;
        try {
          const beforePopovers = new Set(getVisiblePopovers());
          trigger.click();
          openedEl = await waitForNewPopover(beforePopovers, 450);

          if (!openedEl) {
            closeOpenPopovers(trigger);
            continue;
          }

          if (openedEl.getAttribute('role') === 'menu') {
            const cascaderOpts = await extractCascaderFromMenu(openedEl);
            if (cascaderOpts) {
              groups.push({
                id: slugify(label),
                label,
                type: 'cascader',
                options: cascaderOpts,
              });
            }
            closeOpenPopovers(trigger, openedEl);
            await yieldFast();
            continue;
          }

          if (openedEl.getAttribute('role') === 'listbox') {
            const isRadio = Boolean(openedEl.querySelector('[role="radio"]'));
            const optEls = Array.from(
              openedEl.querySelectorAll('[role="radio"], [role="option"], [role="checkbox"], label')
            );
            const options = Array.from(
              new Set(
                optEls.map((o) => normalizeText(o.textContent)).filter((t) => t && t.length < 60)
              )
            );
            if (options.length > 0) {
              groups.push({
                id: slugify(label),
                label,
                type: isRadio ? 'single' : 'multi',
                options,
              });
            }
          }

          closeOpenPopovers(trigger, openedEl);
          await yieldFast();
        } catch {
          closeOpenPopovers(trigger, openedEl);
        }
      }

      // Inline quick checkboxes (e.g., Star Creator, Tidak diundang dalam 90 hari terakhir)
      const inlineChecks = Array.from(form.querySelectorAll('label, [role="checkbox"]')).filter(
        (el) => {
          const txt = normalizeText(el.textContent);
          return txt === 'Star Creator' || txt.includes('90 hari');
        }
      );
      if (inlineChecks.length > 0) {
        groups.push({
          id: 'quick_filters',
          label: 'Filter Cepat',
          type: 'toggle',
          options: Array.from(new Set(inlineChecks.map((el) => normalizeText(el.textContent)))),
        });
      }

      if (groups.length > 0) {
        tabs.push({
          id: slugify(tabLabel),
          label: tabLabel,
          groups,
        });
      }
    }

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

  async function applyCascaderValues(triggerLabel, values) {
    const form = findFilterForm();
    const triggerBtn = Array.from(form.querySelectorAll('button')).find(
      (b) => normalizeText(b.textContent) === triggerLabel
    );
    if (!triggerBtn) return false;

    triggerBtn.click();
    await sleep(350);

    let applied = false;
    for (const rawVal of values) {
      const parts = String(rawVal).split('>').map((p) => p.trim()).filter(Boolean);
      if (parts.length === 0) continue;
      const parentName = parts[0];
      const childName = parts[1] || null;

      const menus = getVisiblePopovers('[role="menu"]');
      if (menus.length === 0) break;

      const parentItem = Array.from(menus[0].querySelectorAll('[role="menuitem"]')).find(
        (item) => stripCountSuffix(item.textContent).toLowerCase() === parentName.toLowerCase()
      );
      if (!parentItem) continue;

      if (!childName) {
        const cb = parentItem.querySelector('input[type="checkbox"], [role="checkbox"]') || parentItem;
        cb.click();
        applied = true;
        await sleep(220);
      } else {
        parentItem.click();
        await sleep(260);
        const updatedMenus = getVisiblePopovers('[role="menu"]');
        const childMenu = updatedMenus[1];
        if (childMenu) {
          const childItem = Array.from(childMenu.querySelectorAll('[role="menuitem"]')).find(
            (item) => stripCountSuffix(item.textContent).toLowerCase() === childName.toLowerCase()
          );
          if (childItem) {
            const cb = childItem.querySelector('input[type="checkbox"], [role="checkbox"]') || childItem;
            cb.click();
            applied = true;
            await sleep(220);
          }
        }
      }
    }

    closeOpenPopovers();
    await sleep(300);
    return applied;
  }

  async function applyFiltersToDom(selectedFilters, filterSchema = null) {
    if (!selectedFilters || typeof selectedFilters !== 'object') return false;

    const entries = Object.entries(selectedFilters).filter(([, val]) => {
      if (Array.isArray(val)) return val.length > 0;
      return Boolean(val) && val !== 'Semua' && val !== 'Relevansi';
    });

    if (entries.length === 0) return false;

    // Clear pre-filter JSON buffer so post-filter API results are captured cleanly
    interceptedCreators.length = 0;
    lastApiHasMore = null;
    window.postMessage({ source: 'AFFSCALER_CLEAR_INTERCEPTED' }, window.location.origin);

    const groupTabMap = {
      kategori_produk: 'Kreator',
      rata_persentase_komisi: 'Kreator',
      jenis_konten: 'Kreator',
      agensi_kreator: 'Kreator',
      level_kreator: 'Kreator',
      bahasa_konten: 'Kreator',
      quick_filters: 'Kreator',
      umur_pengikut: 'Pengikut',
      gender_pengikut: 'Pengikut',
      jumlah_pengikut: 'Pengikut',
      gmv: 'Performa',
      produk_terjual: 'Performa',
      rata_tayangan_per_video: 'Performa',
      rata_penonton_per_live: 'Performa',
      tingkat_interaksi: 'Performa',
      perkiraan_kemungkinan_memosting: 'Performa',
      kolaborasi_merek: 'Performa',
    };

    const groupLabelMap = {
      kategori_produk: 'Kategori produk',
      rata_persentase_komisi: 'Rata-rata persentase komisi',
      jenis_konten: 'Jenis konten',
      agensi_kreator: 'Agensi kreator',
      level_kreator: 'Level kreator',
      bahasa_konten: 'Bahasa konten',
      umur_pengikut: 'Umur pengikut',
      gender_pengikut: 'Gender pengikut',
      jumlah_pengikut: 'Jumlah pengikut',
      gmv: 'GMV',
      produk_terjual: 'Produk terjual',
      rata_tayangan_per_video: 'Rata-rata tayangan per video',
      rata_penonton_per_live: 'Rata-rata penonton per LIVE',
      tingkat_interaksi: 'Tingkat interaksi',
      perkiraan_kemungkinan_memosting: 'Perkiraan kemungkinan memosting',
      kolaborasi_merek: 'Kolaborasi merek',
    };

    const cascaderIds = new Set(['kategori_produk']);

    // Merge dynamically synced filterSchema so any new/renamed Seller Center filters also apply
    if (filterSchema?.tabs) {
      for (const tab of filterSchema.tabs) {
        for (const group of tab.groups || []) {
          if (tab.label && tab.label !== 'Umum') groupTabMap[group.id] = tab.label;
          if (group.label) groupLabelMap[group.id] = group.label;
          if (group.type === 'cascader') cascaderIds.add(group.id);
        }
      }
    }

    let clickedAny = false;

    for (const [groupId, value] of entries) {
      const targetLabels = Array.isArray(value) ? value : [value];

      if (cascaderIds.has(groupId)) {
        const tabBtn = Array.from(document.querySelectorAll('[role="radio"], button')).find(
          (el) => normalizeText(el.textContent) === (groupTabMap[groupId] || 'Kreator')
        );
        if (tabBtn) {
          tabBtn.click();
          await sleep(250);
        }
        if (await applyCascaderValues(groupLabelMap[groupId] || 'Kategori produk', targetLabels)) {
          clickedAny = true;
        }
        continue;
      }

      if (groupId === 'urutkan_berdasarkan') {
        const combo = document.querySelector('[role="combobox"]');
        if (combo) {
          combo.click();
          await sleep(250);
          const opt = Array.from(
            document.querySelectorAll('[role="listbox"] [role="radio"], [role="listbox"] [role="option"]')
          ).find((el) => normalizeText(el.textContent) === targetLabels[0]);
          if (opt) {
            opt.click();
            clickedAny = true;
            await sleep(300);
          }
          closeOpenPopovers();
        }
        continue;
      }

      const tabName = groupTabMap[groupId];
      if (tabName) {
        const tabBtn = Array.from(document.querySelectorAll('[role="radio"], button')).find(
          (el) => normalizeText(el.textContent) === tabName
        );
        if (tabBtn) {
          tabBtn.click();
          await sleep(250);
        }
      }

      if (groupId === 'quick_filters') {
        const form = findFilterForm();
        for (const lbl of targetLabels) {
          const cb = Array.from(form.querySelectorAll('label, [role="checkbox"]')).find(
            (el) => normalizeText(el.textContent) === lbl
          );
          if (cb) {
            cb.click();
            clickedAny = true;
            await sleep(220);
          }
        }
        continue;
      }

      const triggerLabel = groupLabelMap[groupId];
      if (triggerLabel) {
        const form = findFilterForm();
        const triggerBtn = Array.from(form.querySelectorAll('button')).find(
          (b) => normalizeText(b.textContent) === triggerLabel
        );
        if (triggerBtn) {
          triggerBtn.click();
          await sleep(300);
          const listbox = getVisiblePopovers('[role="listbox"]')[0];
          if (listbox) {
            for (const targetLabel of targetLabels) {
              const opt = Array.from(
                listbox.querySelectorAll('[role="radio"], [role="option"], [role="checkbox"], label')
              ).find((el) => normalizeText(el.textContent) === targetLabel);
              if (opt) {
                opt.click();
                clickedAny = true;
                await sleep(200);
              }
            }
          }
          closeOpenPopovers();
          await sleep(200);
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
    const known = document.querySelector('#scroll-container');
    if (known && known.scrollHeight > known.clientHeight + 5) {
      return known;
    }

    const firstRow = getCreatorRowElements()[0];
    if (firstRow) {
      let parent = firstRow.parentElement;
      while (parent && parent !== document.body) {
        const style = window.getComputedStyle(parent);
        if (
          /(auto|scroll|overlay)/.test(style.overflowY) &&
          parent.scrollHeight > parent.clientHeight + 5
        ) {
          return parent;
        }
        parent = parent.parentElement;
      }
    }

    const candidates = [
      document.querySelector('[class*="scrollContainer"]'),
      document.querySelector('[class*="creator-list"]'),
      document.querySelector('.arco-table-body'),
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

  async function scrapeCreatorsWithAutoScroll(selectedFilters, maxLimit, filterSchema = null) {
    if (isLoginPage()) {
      return { success: false, authExpired: true, error: 'Sesi login terputus.' };
    }

    const blockedReason = detectRateLimitOrCaptcha();
    if (blockedReason) {
      return { success: false, rateLimited: true, error: blockedReason };
    }

    window.postMessage({ source: 'AFFSCALER_REQUEST_INTERCEPTED' }, window.location.origin);
    await waitForCreatorList(10000);
    const filtersApplied = await applyFiltersToDom(selectedFilters, filterSchema);
    if (filtersApplied) {
      await waitForCreatorList(6000);
    }

    const seen = new Set();
    const collected = [];
    let staleScrolls = 0;
    const maxStaleScrolls = 10;

    while (collected.length < maxLimit && staleScrolls < maxStaleScrolls) {
      if (isLoginPage()) {
        return { success: false, authExpired: true, creators: collected };
      }

      const loopBlock = detectRateLimitOrCaptcha();
      if (loopBlock) {
        return { success: false, rateLimited: true, error: loopBlock, creators: collected };
      }

      // Use pure AJAX JSON whenever interceptor has captured API responses; fallback to DOM only if no API seen
      const jsonBatch = interceptedCreators.splice(0, interceptedCreators.length);
      const batch =
        jsonBatch.length > 0
          ? jsonBatch
          : interceptedUrls.size > 0
          ? []
          : parseCreatorsFromDom();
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

      const scroller = findScrollContainer();
      const maxScrollTop = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const step = randomBetween(500, 800);

      try {
        await chrome.runtime.sendMessage({
          type: 'SCRAPE_PROGRESS',
          payload: {
            count: collected.length,
            scrollTop: Math.round(scroller.scrollTop || 0),
            maxScrollTop: Math.round(maxScrollTop),
            scrollerId: scroller.id || scroller.tagName,
            hidden: Boolean(document.hidden),
          },
        });
      } catch {
        // Ignore transient messaging errors
      }

      if (collected.length >= maxLimit) break;
      if (lastApiHasMore === false && interceptedCreators.length === 0) break;

      const isTableLoading = Array.from(
        document.querySelectorAll(
          'main [class*="spin"], main [class*="loading"], .arco-spin-dot, .core-spin'
        )
      ).some(isVisible);

      if (addedInPass === 0) {
        if (!isTableLoading) {
          staleScrolls += 1;
        }
      } else {
        staleScrolls = 0;
      }

      // Primary: request next page via intercepted AJAX fetch (works even when tab is occluded/bg)
      if (lastApiHasMore === true && interceptedCreators.length === 0) {
        window.postMessage({ source: 'AFFSCALER_FETCH_NEXT_PAGE' }, window.location.origin);
        await sleep(randomBetween(1300, 2200));
        continue;
      }

      // Fallback: natural scrolling inside #scroll-container
      if (scroller.scrollTop < maxScrollTop - 80) {
        const nextTop = Math.min(maxScrollTop - 40, scroller.scrollTop + step);
        scroller.scrollTo(0, nextTop);
        scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: step, bubbles: true, cancelable: true }));
        scroller.dispatchEvent(new Event('scroll', { bubbles: false }));
        await sleep(randomBetween(600, 1000));
      } else {
        if (addedInPass === 0) {
          if (lastApiHasMore !== false) {
            window.postMessage({ source: 'AFFSCALER_FETCH_NEXT_PAGE' }, window.location.origin);
          }
          scroller.scrollTo(0, Math.max(0, maxScrollTop - 260));
          scroller.dispatchEvent(new Event('scroll', { bubbles: false }));
          await sleep(200);
        }
        scroller.scrollTo(0, maxScrollTop);
        scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: 400, bubbles: true, cancelable: true }));
        scroller.dispatchEvent(new Event('scroll', { bubbles: false }));
        await sleep(randomBetween(1800, 2800));
      }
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
            payload?.maxLimit || 100,
            payload?.filterSchema || null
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
