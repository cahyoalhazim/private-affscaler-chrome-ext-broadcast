(function () {
  if (window.__AFFSCALER_JSON_INTERCEPTOR__) return;
  window.__AFFSCALER_JSON_INTERCEPTOR__ = true;

  const MESSAGE_SOURCE = 'AFFSCALER_JSON_INTERCEPTOR';
  const REQUEST_BUFFER_SOURCE = 'AFFSCALER_REQUEST_INTERCEPTED';
  const CLEAR_BUFFER_SOURCE = 'AFFSCALER_CLEAR_INTERCEPTED';

  const buffer = [];

  function cleanStr(val) {
    return typeof val === 'string' ? val.trim() : typeof val === 'number' ? String(val) : '';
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
      item.base_info,
      item.basic_info,
      item.profile,
      item.creator,
      item.user_info,
      item.user,
      item.author,
      item.tiktok_info,
    ].filter((s) => s && typeof s === 'object' && !Array.isArray(s));

    const idKeys = [
      'creator_oecuid',
      'oec_uid',
      'creator_id',
      'cid',
      'creator_uid',
      'uid',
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

    // Require a searchable username or non-numeric display name (never emit raw numeric IDs like 7495041634325006813)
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

      const entry = { url, creators, timestamp: Date.now() };
      buffer.push(entry);
      if (buffer.length > 50) buffer.shift();

      window.postMessage(
        {
          source: MESSAGE_SOURCE,
          url,
          creators,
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
          },
          window.location.origin
        );
      }
    } else if (data.source === CLEAR_BUFFER_SOURCE) {
      buffer.length = 0;
    }
  });

  // Hook window.fetch
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = async function (...args) {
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

  // Hook XMLHttpRequest
  const origOpen = XMLHttpRequest.prototype.open;
  const origSend = XMLHttpRequest.prototype.send;

  XMLHttpRequest.prototype.open = function (method, url, ...rest) {
    this.__affscalerUrl = typeof url === 'string' ? url : String(url || '');
    return origOpen.apply(this, [method, url, ...rest]);
  };

  XMLHttpRequest.prototype.send = function (...args) {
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
