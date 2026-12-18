(function () {
  if (window.__AFFSCALER_OVERLAY_LOADED__) return;
  window.__AFFSCALER_OVERLAY_LOADED__ = true;

  const OVERLAY_ID = 'affscaler-worker-overlay';
  let isLocked = false;

  function blockEvent(e) {
    // Only block real manual user events (e.isTrusted === true); allow extension's own synthetic clicks/keys
    if (!isLocked || !e.isTrusted) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();
    return false;
  }

  ['click', 'mousedown', 'mouseup', 'dblclick', 'contextmenu', 'keydown', 'keyup', 'keypress', 'wheel', 'touchstart'].forEach(
    (evt) => {
      window.addEventListener(evt, blockEvent, { capture: true, passive: false });
    }
  );

  function ensureOverlayElement() {
    let el = document.getElementById(OVERLAY_ID);
    if (el) return el;

    el = document.createElement('div');
    el.id = OVERLAY_ID;
    el.style.cssText = `
      position: fixed;
      inset: 0;
      z-index: 2147483647;
      background: rgba(238, 241, 246, 0.78);
      backdrop-filter: blur(5px);
      display: flex;
      align-items: center;
      justify-content: center;
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, sans-serif;
      pointer-events: all;
      user-select: none;
    `;

    el.innerHTML = `
      <div style="
        background: #ffffff;
        color: #111827;
        border: 1px solid #e5e7eb;
        border-radius: 24px;
        padding: 24px 26px;
        width: 430px;
        max-width: 90vw;
        box-shadow: 0 20px 50px rgba(15, 23, 42, 0.14);
      ">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px;">
          <span style="
            background: rgba(0, 102, 255, 0.1);
            color: #0066ff;
            border: 1px solid rgba(0, 102, 255, 0.2);
            font-size: 11px;
            font-weight: 700;
            padding: 4px 11px;
            border-radius: 999px;
            letter-spacing: 0.3px;
            display: inline-flex;
            align-items: center;
            gap: 6px;
          "><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>TAB KERJA TERKUNCI</span>
          <span id="affscaler-ov-status" style="font-size:11px;color:#6b7280;font-weight:700;">BERJALAN</span>
        </div>

        <div id="affscaler-ov-phase" style="font-size:16px;font-weight:700;margin-bottom:4px;color:#111827;">
          Memproses Broadcast...
        </div>
        <div id="affscaler-ov-activity" style="font-size:13px;color:#6b7280;margin-bottom:16px;min-height:18px;">
          Menyiapkan halaman...
        </div>

        <div style="background:#e5e7eb;border-radius:999px;height:6px;overflow:hidden;margin-bottom:14px;">
          <div id="affscaler-ov-bar" style="
            height: 100%;
            width: 0%;
            background: #0066ff;
            border-radius: 999px;
            transition: width 0.3s ease;
          "></div>
        </div>

        <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;text-align:center;">
          <div style="background:#f8fafc;border:1px solid #e5e7eb;padding:10px;border-radius:14px;">
            <div style="font-size:11px;color:#6b7280;">Progres</div>
            <div id="affscaler-ov-progress" style="font-size:15px;font-weight:700;color:#111827;">0 / 0</div>
          </div>
          <div style="background:#f8fafc;border:1px solid #e5e7eb;padding:10px;border-radius:14px;">
            <div style="font-size:11px;color:#6b7280;">Berhasil</div>
            <div id="affscaler-ov-sent" style="font-size:15px;font-weight:700;color:#059669;">0</div>
          </div>
          <div style="background:#f8fafc;border:1px solid #e5e7eb;padding:10px;border-radius:14px;">
            <div style="font-size:11px;color:#6b7280;">Gagal</div>
            <div id="affscaler-ov-failed" style="font-size:15px;font-weight:700;color:#dc2626;">0</div>
          </div>
        </div>

        <div style="margin-top:14px;font-size:11px;color:#6b7280;text-align:center;">
          Anda dapat bekerja normal di tab lain. Kontrol kampanye tersedia di popup ekstensi.
        </div>
      </div>
    `;

    (document.body || document.documentElement).appendChild(el);
    return el;
  }

  function updateOverlay(data) {
    isLocked = true;
    const el = ensureOverlayElement();
    el.style.display = 'flex';

    const total = data.totalTarget || 0;
    const current = data.currentIndex || 0;
    const pct = total > 0 ? Math.min(100, Math.round((current / total) * 100)) : 0;

    const statusEl = document.getElementById('affscaler-ov-status');
    const phaseEl = document.getElementById('affscaler-ov-phase');
    const activityEl = document.getElementById('affscaler-ov-activity');
    const barEl = document.getElementById('affscaler-ov-bar');
    const progEl = document.getElementById('affscaler-ov-progress');
    const sentEl = document.getElementById('affscaler-ov-sent');
    const failedEl = document.getElementById('affscaler-ov-failed');

    if (statusEl) statusEl.textContent = data.status || 'BERJALAN';
    if (phaseEl) phaseEl.textContent = data.phase || 'Memproses Broadcast...';
    if (activityEl) activityEl.textContent = data.activity || '';
    if (barEl) barEl.style.width = `${pct}%`;
    if (progEl) progEl.textContent = `${current} / ${total}`;
    if (sentEl) sentEl.textContent = String(data.sentCount || 0);
    if (failedEl) failedEl.textContent = String(data.failedCount || 0);
  }

  function hideOverlay() {
    isLocked = false;
    const el = document.getElementById(OVERLAY_ID);
    if (el) el.remove();
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'UPDATE_OVERLAY') {
      updateOverlay(message.payload || {});
      sendResponse({ ok: true });
    } else if (message?.type === 'HIDE_OVERLAY') {
      hideOverlay();
      sendResponse({ ok: true });
    }
  });
})();
