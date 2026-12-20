(function () {
  if (window.__AFFSCALER_JSON_INTERCEPTOR__) return;
  window.__AFFSCALER_JSON_INTERCEPTOR__ = true;

  const MESSAGE_SOURCE = 'AFFSCALER_JSON_INTERCEPTOR';
  const REQUEST_BUFFER_SOURCE = 'AFFSCALER_REQUEST_INTERCEPTED';
  const CLEAR_BUFFER_SOURCE = 'AFFSCALER_CLEAR_INTERCEPTED';

  const buffer = [];
  let lastFindRequest = null;
  let lastNextPagination = null;
  let isFetchingNextPage = false;

  function cleanStr(val) {
    if (typeof val === 'string') return val.trim();
    if (typeof val === 'number') return String(val);
    if (val && typeof val === 'object' && !Array.isArray(val)) {
      if (typeof val.value === 'string' || typeof val.value === 'number') {
        return String(val.value).trim();
      }
      if (typeof val.text === 'string') return val.text.trim();
    }
    return '';
  }

  function pickFirst(obj, keys) {
    if (!obj || typeof obj !== 'object') return '';
    for (const k of keys) {
      const val = cleanStr(obj[k]);
      if (val) return val;
    }
    return '';
  }

  function extractCreatorFromItem(item) {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return null;

    const sources = [
      item,
      item.creator_info,
      item.creator_base_info,
      item.base_info,
      item.basic_info,
      item.profile,
      item.creator_profile,
      item.creator,
      item.user_info,
      item.user,
      item.author,
      item.author_info,
      item.account_info,
      item.partner_info,
      item.tiktok_info,
    ].filter((s) => s && typeof s === 'object' && !Array.isArray(s));

    const idKeys = [
      'creator_oecuid',
      'creator_oec_id',
      'oec_uid',
      'oec_id',
      'creator_id',
      'cid',
      'creator_uid',
      'author_id',
      'user_id',
      'uid',
      'partner_id',
      'id',
      'sec_uid',
    ];
    const usernameKeys = [
      'handle',
      'unique_id',
      'username',
      'creator_username',
      'creator_handle',
      'tiktok_handle',
      'tiktok_id',
      'user_name',
      'account_name',
    ];
    const nameKeys = [
      'nickname',
      'nick_name',
      'display_name',
      'creator_name',
      'creator_nickname',
      'author_name',
      'name',
    ];
    const urlKeys = ['profile_url', 'detail_url', 'url'];

    let creatorId = '';
    let username = '';
    let displayName = '';
    let profileUrl = '';

    for (const src of sources) {
      if (!creatorId) creatorId = pickFirst(src, idKeys);
      if (!username) username = pickFirst(src, usernameKeys).replace(/^@/, '');
      if (!displayName) displayName = pickFirst(src, nameKeys);
      if (!profileUrl) profileUrl = pickFirst(src, urlKeys);
    }

    if (!creatorId) {
      for (const src of sources) {
        for (const [k, rawVal] of Object.entries(src)) {
          if (!/(creator.*id|oec.*id|cid|uid)/i.test(k)) continue;
          const v = cleanStr(rawVal);
          if (/^\d{10,25}$/.test(v)) {
            creatorId = v;
            break;
          }
        }
        if (creatorId) break;
      }
    }

    // Require a valid numeric creator_id (e.g. creator_oecuid) AND a searchable username/display name
    if (!creatorId || !/^\d{10,25}$/.test(creatorId)) return null;
    const combinedLower = `${username} ${displayName}`.toLowerCase();
    if (combinedLower.includes('seller_chatbot') || combinedLower.startsWith('_seller_')) {
      return null;
    }
    const hasValidName = Boolean(displayName) && !/^\d{10,}$/.test(displayName);
    if (!username && !hasValidName) return null;

    return {
      username: username || '',
      display_name: displayName || username,
      creator_id: creatorId || '',
      profile_url: profileUrl && profileUrl.startsWith('http') ? profileUrl : '',
    };
  }

  function findCreatorsInPayload(node, depth = 0, results = []) {
    if (!node || typeof node !== 'object' || depth > 5) return results;

    if (Array.isArray(node)) {
      if (node.length > 0 && typeof node[0] === 'object' && node[0] !== null) {
        const extracted = [];
        for (const item of node) {
          const c = extractCreatorFromItem(item);
          if (c) extracted.push(c);
        }
        if (extracted.length > 0) {
          results.push(...extracted);
          return results;
        }
      }
      return results;
    }

    const priorityKeys = [
      'creator_profile_list',
      'creators',
      'creator_list',
      'list',
      'items',
      'records',
      'data',
      'result',
    ];
    const keys = Object.keys(node);
    const orderedKeys = [
      ...priorityKeys.filter((k) => k in node),
      ...keys.filter((k) => !priorityKeys.includes(k)),
    ];

    const skipKeys = new Set([
      'filters',
      'filter_list',
      'options',
      'categories',
      'products',
      'product_list',
      'videos',
      'video_list',
      'samples',
      'sample_list',
      'orders',
      'tags',
      'badges',
    ]);

    for (const k of orderedKeys) {
      if (skipKeys.has(k)) continue;
      findCreatorsInPayload(node[k], depth + 1, results);
    }
    return results;
  }

  function isCandidateUrl(url) {
    if (!url || typeof url !== 'string') return false;
    const lower = url.toLowerCase();
    if (/\.(js|css|png|jpg|jpeg|svg|woff2?|ico)(\?|$)/.test(lower)) return false;
    return (
      lower.includes('/api/') ||
      lower.includes('creator') ||
      lower.includes('affiliate') ||
      lower.includes('search')
    );
  }

  function handleJsonData(url, json) {
    try {
      const creators = findCreatorsInPayload(json);
      if (creators.length === 0) return;

      const hasMore =
        typeof json?.next_pagination?.has_more === 'boolean'
          ? json.next_pagination.has_more
          : typeof json?.has_more === 'boolean'
          ? json.has_more
          : null;

      if (
        url &&
        url.includes('marketplace/find') &&
        json?.code === 0 &&
        json?.next_pagination
      ) {
        lastNextPagination = json.next_pagination;
      }

      const entry = { url, creators, hasMore, timestamp: Date.now() };
      buffer.push(entry);
      if (buffer.length > 50) buffer.shift();

      window.postMessage(
        {
          source: MESSAGE_SOURCE,
          url,
          creators,
          hasMore,
        },
        window.location.origin
      );
    } catch {
      // Never break host page execution
    }
  }

  // Listen for buffer flush/clear requests from isolated content script
  window.addEventListener('message', (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    const data = event.data;
    if (!data || typeof data !== 'object') return;

    if (data.source === REQUEST_BUFFER_SOURCE) {
      for (const entry of buffer) {
        window.postMessage(
          {
            source: MESSAGE_SOURCE,
            url: entry.url,
            creators: entry.creators,
            hasMore: entry.hasMore ?? null,
          },
          window.location.origin
        );
      }
      // Allow chat-sender.js to trigger Kirim click directly in MAIN world if isolated click didn't fire React
    } else if (data.source === 'AFFSCALER_MAIN_CLICK_SEND') {
      const btn =
        document.querySelector('#im_sdk_chat_input button.core-btn-primary') ||
        Array.from(document.querySelectorAll('#im_sdk_chat_input button')).find(
          (b) => (b.textContent || '').trim().toLowerCase() === 'kirim'
        );
      if (btn && !btn.disabled) {
        btn.click();
        // If textarea still has value synchronously after DOM click, invoke React __reactProps$.onClick
        const ta = document.getElementById('imTextarea');
        if (ta && ta.value && ta.value.trim().length > 0) {
          const reactPropsKey = Object.keys(btn).find((k) => k.startsWith('__reactProps$'));
          if (reactPropsKey && typeof btn[reactPropsKey]?.onClick === 'function') {
            btn[reactPropsKey].onClick({
              preventDefault() {},
              stopPropagation() {},
              target: btn,
              currentTarget: btn,
            });
          }
        }
      }
    } else if (data.source === 'AFFSCALER_FETCH_NEXT_PAGE') {
      if (
        isFetchingNextPage ||
        !lastFindRequest ||
        !lastNextPagination ||
        lastNextPagination.has_more === false
      ) {
        return;
      }
      isFetchingNextPage = true;
      (async () => {
        try {
          const parsedBody = JSON.parse(lastFindRequest.body || '{}');
          const prevPag = parsedBody.pagination || { page: 0, size: 12 };
          const nextPage =
            typeof lastNextPagination.next_page === 'number'
              ? lastNextPagination.next_page
              : (prevPag.page || 0) + 1;
          parsedBody.pagination = {
            ...prevPag,
            page: nextPage,
          };
          if (lastNextPagination.search_key && !parsedBody.pagination.search_key) {
            parsedBody.pagination.search_key = lastNextPagination.search_key;
          }
          if (typeof lastNextPagination.next_item_cursor === 'number') {
            parsedBody.pagination.next_item_cursor = lastNextPagination.next_item_cursor;
          }

          await window.fetch(lastFindRequest.url, {
            method: lastFindRequest.method || 'POST',
            headers: lastFindRequest.headers || { 'content-type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(parsedBody),
          });
        } catch {
          // Ignore replay error; scroll fallback continues
        } finally {
          isFetchingNextPage = false;
        }
      })();
    } else if (data.source === CLEAR_BUFFER_SOURCE) {
      buffer.length = 0;
      lastNextPagination = null;
    }
  });

  // Hook window.fetch
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = async function (...args) {
      try {
        const reqUrl = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
        const reqInit = args[1] || {};
        if (
          reqUrl.includes('marketplace/find') &&
          typeof reqInit.body === 'string' &&
          (reqInit.method || 'GET').toUpperCase() === 'POST'
        ) {
          const cleanHeaders = {};
          if (reqInit.headers && typeof reqInit.headers === 'object') {
            if (typeof reqInit.headers.forEach === 'function') {
              reqInit.headers.forEach((v, k) => {
                cleanHeaders[k] = v;
              });
            } else {
              Object.assign(cleanHeaders, reqInit.headers);
            }
          }
          lastFindRequest = {
            url: reqUrl,
            method: 'POST',
            headers: cleanHeaders,
            body: reqInit.body,
          };
        }
      } catch {
        // Ignore capture error
      }

      const response = await origFetch.apply(this, args);
      try {
        const reqUrl = typeof args[0] === 'string' ? args[0] : args[0]?.url || response.url;
        if (isCandidateUrl(reqUrl)) {
          const contentType = response.headers?.get('content-type') || '';
          if (contentType.includes('application/json') || contentType === '') {
            response
              .clone()
              .json()
              .then((json) => handleJsonData(reqUrl, json))
              .catch(() => {});
          }
        }
      } catch {
        // Ignore
      }
      return response;
    };
  }

  // Hook XMLHttpRequest (used by axios / ByteDance SDKs)
  const origOpen = XMLHttpRequest.prototype.open;
  const origSetHeader = XMLHttpRequest.prototype.setRequestHeader;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__affscalerMethod = (method || 'GET').toUpperCase();
    this.__affscalerUrl = typeof url === 'string' ? url : String(url || '');
    this.__affscalerHeaders = {};
    return origOpen.apply(this, [method, url, ...rest]);
  };

  XMLHttpRequest.prototype.setRequestHeader = function (name, value) {
    if (this.__affscalerHeaders && name) {
      this.__affscalerHeaders[name] = value;
    }
    return origSetHeader.apply(this, [name, value]);
  };

  XMLHttpRequest.prototype.send = function (...args) {
    try {
      const body = args[0];
      if (
        this.__affscalerUrl &&
        this.__affscalerUrl.includes('marketplace/find') &&
        this.__affscalerMethod === 'POST' &&
        typeof body === 'string'
      ) {
        lastFindRequest = {
          url: this.__affscalerUrl,
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(this.__affscalerHeaders || {}) },
          body,
        };
      }
    } catch {
      // Ignore
    }

    this.addEventListener('load', function () {
      try {
        const reqUrl = this.responseURL || this.__affscalerUrl;
        if (!isCandidateUrl(reqUrl)) return;
        if (this.responseType === 'json' && this.response) {
          handleJsonData(reqUrl, this.response);
        } else if (
          (!this.responseType || this.responseType === 'text') &&
          typeof this.responseText === 'string' &&
          this.responseText.trim().startsWith('{')
        ) {
          const json = JSON.parse(this.responseText);
          handleJsonData(reqUrl, json);
        }
      } catch {
        // Ignore
      }
    });
    return origSend.apply(this, args);
  };
})();
