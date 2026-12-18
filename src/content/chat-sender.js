(function () {
  if (window.__AFFSCALER_CHAT_SENDER_LOADED__) return;
  window.__AFFSCALER_CHAT_SENDER_LOADED__ = true;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const randomBetween = (min, max) => Math.floor(Math.random() * (max - min + 1)) + min;

  function isLoginPage() {
    const href = window.location.href;
    return href.includes('/account/login') || href.includes('/login');
  }

  function captureVisibleToastText() {
    const toastEls = Array.from(
      document.querySelectorAll(
        '.arco-message, [class*="pulse-message"], [class*="byte-message"], [class*="core-message"], [role="alert"], [class*="toast"], [class*="message-notice"]'
      )
    ).filter(isElementVisible);
    return normalizeText(toastEls.map((e) => e.textContent || '').join(' '));
  }

  function detectRateLimitOrCaptcha() {
    const captchaEl = document.querySelector(
      '[id*="captcha"], [class*="captcha"], iframe[src*="captcha"], [class*="verify-bar"], [class*="secsdk"]'
    );
    if (captchaEl && isElementVisible(captchaEl)) {
      return 'Verifikasi / CAPTCHA terdeteksi. Proses dijeda agar pengguna dapat menyelesaikannya secara manual.';
    }
    const toastText = captureVisibleToastText().toLowerCase();
    const limitPhrases = [
      'terlalu sering',
      'too many',
      'rate limit',
      'batasan harian',
      'batas harian',
      'batas pengiriman',
      'limit reached',
      'coba lagi nanti',
      'tidak dapat mengirim',
      'hingga 5 pesan',
      '30 hari',
    ];
    const hit = limitPhrases.find((p) => toastText.includes(p));
    if (hit) {
      return `Pembatasan pengiriman terdeteksi ("${captureVisibleToastText()}").`;
    }
    return null;
  }

  function normalizeText(str) {
    return (str || '').replace(/\s+/g, ' ').trim();
  }

  function isElementVisible(el) {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  }

  async function waitForElement(selectors, timeoutMs = 8000, excludeEl = null) {
    const start = Date.now();
    const selectorList = Array.isArray(selectors) ? selectors : [selectors];

    while (Date.now() - start < timeoutMs) {
      for (const sel of selectorList) {
        const matches = document.querySelectorAll(sel);
        for (const el of matches) {
          if (el !== excludeEl && isElementVisible(el)) {
            return el;
          }
        }
      }
      await sleep(randomBetween(220, 380));
    }
    return null;
  }

  function setNativeInputValue(el, value) {
    if (el.isContentEditable) {
      el.focus();
      el.textContent = value;
      el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }));
      return;
    }

    const proto =
      el.tagName === 'TEXTAREA' ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
    const descriptor = Object.getOwnPropertyDescriptor(proto, 'value');
    if (descriptor && descriptor.set) {
      descriptor.set.call(el, value);
    } else {
      el.value = value;
    }

    el.dispatchEvent(
      new InputEvent('input', {
        bubbles: true,
        cancelable: true,
        inputType: value ? 'insertText' : 'deleteContentBackward',
        data: value || null,
      })
    );
    el.dispatchEvent(new Event('change', { bubbles: true }));
  }

  /**
   * Types message in 2-4 natural bursts so Chrome background-tab timer throttling (1s/timer)
   * never stalls a single message past the 30s MV3 service-worker idle timeout.
   */
  async function typeHumanized(el, text) {
    el.focus();
    setNativeInputValue(el, '');
    await sleep(randomBetween(80, 160));

    if (!text) return;
    const bursts = Math.min(3, Math.max(1, Math.ceil(text.length / 220)));
    const step = Math.ceil(text.length / bursts);
    for (let b = 1; b <= bursts; b++) {
      const slice = text.slice(0, Math.min(text.length, b * step));
      setNativeInputValue(el, slice);
      await sleep(randomBetween(90, 180));
    }
  }

  function isExactCreatorMatch(candidateText, creator) {
    const normCandidate = normalizeText(candidateText).toLowerCase();
    const cleanUsername = (creator.username || '').replace(/^@/, '').trim().toLowerCase();
    const cleanDisplay = (creator.display_name || '').trim().toLowerCase();

    if (cleanUsername) {
      const words = normCandidate.split(/[\s\n()@]+/).filter(Boolean);
      if (words.includes(cleanUsername) || normCandidate.includes(`@${cleanUsername}`)) {
        return true;
      }
    }
    if (cleanDisplay && normCandidate === cleanDisplay) {
      return true;
    }
    return false;
  }

  function findComposerSendButton(msgInput) {
    const primaryInSdk = document.querySelector('#im_sdk_chat_input button.core-btn-primary');
    if (primaryInSdk && isElementVisible(primaryInSdk)) {
      return primaryInSdk;
    }

    const scope =
      msgInput?.closest('#im_sdk_chat_input, [class*="inputWrapper"], [class*="chatRoom"]') ||
      document;
    const scopedButtons = Array.from(scope.querySelectorAll('button, [role="button"]'));
    const allButtons =
      scope === document
        ? scopedButtons
        : [...scopedButtons, ...Array.from(document.querySelectorAll('button, [role="button"]'))];

    return allButtons.find((btn) => {
      if (!isElementVisible(btn)) return false;
      if (btn.classList?.contains('core-btn-icon-only')) return false;
      const txt = normalizeText(btn.textContent).toLowerCase();
      const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
      return txt === 'kirim' || txt === 'send' || aria.includes('send') || aria.includes('kirim');
    });
  }

  async function submitComposerMessage(msgInput) {
    let capturedToast = '';
    const sendBtn = findComposerSendButton(msgInput);
    const clickButton = (btn) => {
      btn.scrollIntoView({ block: 'nearest' });
      btn.focus();
      btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true }));
      btn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
      btn.click();
    };
    const pressEnter = () => {
      msgInput.focus();
      const eventInit = {
        key: 'Enter',
        code: 'Enter',
        keyCode: 13,
        which: 13,
        shiftKey: false,
        bubbles: true,
        cancelable: true,
      };
      msgInput.dispatchEvent(new KeyboardEvent('keydown', eventInit));
      msgInput.dispatchEvent(new KeyboardEvent('keypress', eventInit));
      msgInput.dispatchEvent(new KeyboardEvent('keyup', eventInit));
    };
    const waitUntilCleared = async (ms) => {
      const start = Date.now();
      while (Date.now() - start < ms) {
        const toastNow = captureVisibleToastText();
        if (toastNow) capturedToast = toastNow;
        const currentVal = msgInput.isContentEditable ? msgInput.textContent : msgInput.value;
        if (!normalizeText(currentVal)) return true;
        await sleep(200);
      }
      return false;
    };

    if (sendBtn && !sendBtn.disabled && sendBtn.getAttribute('aria-disabled') !== 'true') {
      clickButton(sendBtn);
    } else {
      pressEnter();
    }

    if (await waitUntilCleared(1200)) return { sent: true, toast: capturedToast };

    // Fallback 1: Trigger click & React __reactProps$.onClick directly in MAIN world
    window.postMessage({ source: 'AFFSCALER_MAIN_CLICK_SEND' }, window.location.origin);
    if (await waitUntilCleared(1500)) return { sent: true, toast: capturedToast };

    // Fallback 2: Enter key on textarea
    pressEnter();
    if (await waitUntilCleared(1000)) return { sent: true, toast: capturedToast };

    const finalVal = msgInput.isContentEditable ? msgInput.textContent : msgInput.value;
    return { sent: !normalizeText(finalVal), toast: capturedToast };
  }

  async function sendDirectInCurrentChat(messageText, maxRetries = 2) {
    if (isLoginPage()) {
      return { success: false, authExpired: true, reason: 'Sesi login terputus.' };
    }

    const blockedReason = detectRateLimitOrCaptcha();
    if (blockedReason) {
      return { success: false, rateLimited: true, reason: blockedReason };
    }

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (isLoginPage()) {
        return { success: false, authExpired: true, reason: 'Sesi login terputus.' };
      }

      const preLimit = detectRateLimitOrCaptcha();
      if (preLimit) {
        return { success: false, rateLimited: true, reason: preLimit };
      }

      const msgInput = await waitForElement(
        [
          '#imTextarea',
          '#im_sdk_chat_input textarea',
          'textarea[placeholder*="pesan" i]',
          'textarea[placeholder*="message" i]',
          '[contenteditable="true"][data-placeholder*="pesan" i]',
          '[contenteditable="true"][placeholder*="pesan" i]',
          '[contenteditable="true"][role="textbox"]',
          '[role="textbox"][contenteditable="true"]',
          '[contenteditable="true"]',
          'textarea',
        ],
        10000
      );

      if (!msgInput) {
        if (attempt < maxRetries) {
          await sleep(randomBetween(900, 1500));
          continue;
        }
        return { success: false, reason: 'Kolom input pesan tidak tersedia pada halaman Chat IM.' };
      }

      await typeHumanized(msgInput, messageText);
      await sleep(randomBetween(450, 950));

      const submitRes = await submitComposerMessage(msgInput);

      const postLimit = detectRateLimitOrCaptcha();
      if (postLimit) {
        return { success: false, rateLimited: true, reason: postLimit };
      }

      if (!submitRes.sent) {
        if (submitRes.toast) {
          return {
            success: false,
            reason: `Ditolak Seller Center: "${submitRes.toast}"`,
          };
        }
        if (attempt < maxRetries) {
          await sleep(randomBetween(700, 1200));
          continue;
        }
        return { success: false, reason: 'Pesan tertulis di #imTextarea namun tombol Kirim tidak merespons.' };
      }

      return { success: true, reason: 'Terkirim via Chat IM (creator_id)' };
    }

    return { success: false, reason: 'Gagal mengirim setelah beberapa percobaan.' };
  }

  async function sendViaChatIm(creator, messageText, maxRetries = 2) {
    if (isLoginPage()) {
      return { success: false, authExpired: true, reason: 'Sesi login terputus.' };
    }

    const blockedReason = detectRateLimitOrCaptcha();
    if (blockedReason) {
      return { success: false, rateLimited: true, reason: blockedReason };
    }

    const searchTerm = (creator.username || '').replace(/^@/, '').trim() || creator.display_name;
    if (!searchTerm) {
      return { success: false, reason: 'Username/nama kreator kosong.' };
    }

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      if (isLoginPage()) {
        return { success: false, authExpired: true, reason: 'Sesi login terputus.' };
      }

      const preLimit = detectRateLimitOrCaptcha();
      if (preLimit) {
        return { success: false, rateLimited: true, reason: preLimit };
      }

      const searchInput = await waitForElement([
        'input[placeholder*="Cari"]',
        'input[placeholder*="Search"]',
        'input[placeholder*="kreator"]',
        'input[placeholder*="creator"]',
        '[class*="search"] input',
      ]);

      if (!searchInput) {
        if (attempt < maxRetries) {
          await sleep(randomBetween(900, 1500));
          continue;
        }
        return { success: false, reason: 'Kolom pencarian Chat IM tidak ditemukan.' };
      }

      await typeHumanized(searchInput, searchTerm);
      await sleep(randomBetween(180, 380));
      searchInput.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true }));
      await sleep(randomBetween(1200, 2100));

      const listItems = Array.from(
        document.querySelectorAll(
          '[class*="conversation-item"], [class*="chat-item"], [class*="search-result"] li, [role="listitem"]'
        )
      );

      const exactMatch = listItems.find((item) => isExactCreatorMatch(item.textContent, creator));
      if (!exactMatch) {
        if (attempt < maxRetries) {
          await sleep(randomBetween(900, 1500));
          continue;
        }
        return { success: false, reason: `Username @${searchTerm} tidak ditemukan (exact match) di Chat IM.` };
      }

      exactMatch.scrollIntoView({ block: 'nearest' });
      exactMatch.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      exactMatch.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
      exactMatch.click();
      await sleep(randomBetween(900, 1500));

      const msgInput = await waitForElement(
        [
          'textarea[placeholder*="pesan" i]',
          'textarea[placeholder*="message" i]',
          '[contenteditable="true"][data-placeholder*="pesan" i]',
          '[contenteditable="true"][placeholder*="pesan" i]',
          '[contenteditable="true"][role="textbox"]',
          '[role="textbox"][contenteditable="true"]',
          '[contenteditable="true"]',
          'textarea',
        ],
        9000,
        searchInput
      );

      if (!msgInput) {
        if (attempt < maxRetries) {
          await sleep(randomBetween(700, 1200));
          continue;
        }
        return { success: false, reason: 'Kolom input pesan tidak tersedia.' };
      }

      await typeHumanized(msgInput, messageText);
      await sleep(randomBetween(450, 950));

      const submitRes = await submitComposerMessage(msgInput);

      const postLimit = detectRateLimitOrCaptcha();
      if (postLimit) {
        return { success: false, rateLimited: true, reason: postLimit };
      }

      if (!submitRes.sent) {
        if (submitRes.toast) {
          return { success: false, reason: `Ditolak Seller Center: "${submitRes.toast}"` };
        }
        if (attempt < maxRetries) {
          await sleep(randomBetween(700, 1200));
          continue;
        }
        return { success: false, reason: 'Tombol Kirim tidak merespons di Chat IM.' };
      }

      return { success: true, reason: 'Terkirim via Chat IM' };
    }

    return { success: false, reason: 'Gagal mengirim setelah beberapa percobaan.' };
  }

  async function findProfileChatButton(timeoutMs = 7000) {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const buttons = Array.from(document.querySelectorAll('button, a, [role="button"]')).filter(
        isElementVisible
      );

      // 1. Direct text / aria-label / title match
      const byLabel = buttons.find((el) => {
        const txt = normalizeText(el.textContent).toLowerCase();
        const aria = (el.getAttribute('aria-label') || '').toLowerCase();
        const title = (el.getAttribute('title') || '').toLowerCase();
        return (
          txt.includes('chat') ||
          txt.includes('kirim pesan') ||
          txt.includes('hubungi') ||
          aria.includes('chat') ||
          aria.includes('message') ||
          aria.includes('pesan') ||
          title.includes('chat') ||
          title.includes('pesan')
        );
      });
      if (byLabel) return byLabel;

      // 2. Icon-only chat button next to the "Undang" / "Invite" button on /affiliate/creator/detail
      const inviteBtn = buttons.find((el) => {
        const txt = normalizeText(el.textContent).toLowerCase();
        return txt === 'undang' || txt === 'diundang' || txt === 'invite' || txt === 'invited';
      });
      if (inviteBtn && inviteBtn.parentElement) {
        const siblings = Array.from(
          inviteBtn.parentElement.querySelectorAll('button, a, [role="button"]')
        ).filter(isElementVisible);
        const inviteIdx = siblings.indexOf(inviteBtn);
        if (inviteIdx !== -1) {
          const nextIconBtn = siblings
            .slice(inviteIdx + 1)
            .find((el) => normalizeText(el.textContent) === '' && el.querySelector('svg'));
          if (nextIconBtn) return nextIconBtn;
        }
      }

      await sleep(300);
    }
    return null;
  }

  async function sendViaCreatorProfile(creator, messageText) {
    if (isLoginPage()) {
      return { success: false, authExpired: true, reason: 'Sesi login terputus.' };
    }

    const blockedReason = detectRateLimitOrCaptcha();
    if (blockedReason) {
      return { success: false, rateLimited: true, reason: blockedReason };
    }

    const chatBtn = await findProfileChatButton(7000);
    if (!chatBtn) {
      return { success: false, reason: 'Tombol icon chat tidak tersedia di profil kreator.' };
    }

    chatBtn.scrollIntoView({ block: 'nearest' });
    chatBtn.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    chatBtn.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
    chatBtn.click();
    await sleep(randomBetween(1100, 1800));

    const msgInput = await waitForElement(
      [
        'textarea[placeholder*="pesan" i]',
        'textarea[placeholder*="message" i]',
        '[contenteditable="true"][data-placeholder*="pesan" i]',
        '[contenteditable="true"][placeholder*="pesan" i]',
        '[contenteditable="true"][role="textbox"]',
        '[role="textbox"][contenteditable="true"]',
        '[contenteditable="true"]',
        'textarea',
      ],
      8000
    );

    if (!msgInput) {
      return { success: false, reason: 'Panel chat di profil kreator tidak terbuka.' };
    }

    await typeHumanized(msgInput, messageText);
    await sleep(randomBetween(450, 950));

    const submitRes = await submitComposerMessage(msgInput);
    if (!submitRes.sent) {
      return {
        success: false,
        reason: submitRes.toast
          ? `Ditolak Seller Center: "${submitRes.toast}"`
          : 'Tombol Kirim tidak merespons di Profil Kreator.',
      };
    }
    return { success: true, reason: 'Terkirim via Profil Kreator (Fallback)' };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    const { type, payload } = message || {};

    if (type === 'SEND_IM_MESSAGE') {
      (async () => {
        try {
          const res = payload?.directByCreatorId
            ? await sendDirectInCurrentChat(payload?.message || '', payload?.maxRetries ?? 2)
            : await sendViaChatIm(
                payload?.creator || {},
                payload?.message || '',
                payload?.maxRetries ?? 2
              );
          sendResponse(res);
        } catch (err) {
          sendResponse({ success: false, reason: err.message });
        }
      })();
      return true;
    }

    if (type === 'SEND_PROFILE_MESSAGE') {
      (async () => {
        try {
          const res = await sendViaCreatorProfile(payload?.creator || {}, payload?.message || '');
          sendResponse(res);
        } catch (err) {
          sendResponse({ success: false, reason: err.message });
        }
      })();
      return true;
    }
  });
})();
