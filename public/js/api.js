(function () {
  const TOKEN_KEY = 'cse_portal_token';
  const THEME_KEY = 'cse_portal_theme_v2';
  const SOUND_KEY = 'cse_portal_sound';

  const API = {
    getToken() {
      return localStorage.getItem(TOKEN_KEY) || '';
    },
    setToken(token) {
      if (token) localStorage.setItem(TOKEN_KEY, token);
      else localStorage.removeItem(TOKEN_KEY);
    },
    getTheme() {
      return localStorage.getItem(THEME_KEY) || 'light';
    },
    setTheme(theme) {
      localStorage.setItem(THEME_KEY, theme);
      document.documentElement.setAttribute('data-theme', theme);
    },
    isSoundEnabled() {
      return localStorage.getItem(SOUND_KEY) !== 'false';
    },
    setSoundEnabled(on) {
      localStorage.setItem(SOUND_KEY, on ? 'true' : 'false');
    },
    async request(path, options = {}) {
      const headers = { ...(options.headers || {}) };
      if (typeof path === 'string' && path.startsWith('/api/')) {
        headers['X-API-Path'] = path;
      }
      const token = API.getToken();
      if (token) headers.Authorization = `Bearer ${token}`;
      let body = options.body;
      if (body && typeof body === 'object' && !(body instanceof FormData)) {
        headers['Content-Type'] = 'application/json';
        body = JSON.stringify(body);
      }
      const res = await fetch(path, { ...options, headers, body });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data.error || `Request failed (${res.status})`);
        err.status = res.status;
        throw err;
      }
      return data;
    },
    get: (p) => API.request(p, { method: 'GET' }),
    post: (p, b) => API.request(p, { method: 'POST', body: b }),
    put: (p, b) => API.request(p, { method: 'PUT', body: b }),
    del: (p) => API.request(p, { method: 'DELETE' }),
  };

  window.API = API;

  window.esc = function (str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  window.initials = function (name) {
    const parts = String(name || '?').trim().split(/\s+/);
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  window.timeAgo = function (iso) {
    if (!iso) return '';
    const diff = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    if (diff < 45) return 'just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}d ago`;
    return new Date(iso).toLocaleDateString();
  };

  window.fmtDateTime = function (iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString(undefined, {
      month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit',
    });
  };

  window.roleBadge = function (role, verified = false) {
    if (role === 'admin') return `<span class="badge badge-amber">Admin</span>`;
    if (role === 'alumni') {
      return verified
        ? `<span class="badge badge-teal">${window.icon('verified', 12)} Alumni</span>`
        : `<span class="badge badge-neutral">Alumni · Pending</span>`;
    }
    return `<span class="badge badge-accent">Student</span>`;
  };

  window.renderAvatar = function (user, size = '', showPresence = false) {
    const bg = user?.avatarColor || 'linear-gradient(135deg, #6366f1, #14b8a6)';
    const online = user?.online;
    return `<div class="avatar ${size}" style="background:${window.esc(bg)}">${window.esc(window.initials(user?.name || '?'))}${showPresence ? `<span class="presence-dot ${online ? '' : 'offline'}"></span>` : ''}</div>`;
  };

  window.renderCodeBlock = function (code, label = 'code') {
    if (!code) return '';
    const id = 'cb_' + Math.random().toString(36).slice(2, 9);
    return `<div class="code-block">
      <div class="code-head">
        <span>${window.esc(label)}</span>
        <button class="btn btn-ghost btn-sm" style="padding:2px 7px;font-size:.68rem" onclick="window.copyCode('${id}')">${window.icon('copy', 12)} Copy</button>
      </div>
      <pre id="${id}">${window.esc(code)}</pre>
    </div>`;
  };

  window.copyCode = function (id) {
    const el = document.getElementById(id);
    if (!el) return;
    navigator.clipboard?.writeText(el.textContent).then(() => window.toast('Copied!', 'Code snippet copied to clipboard.', 'success'));
  };

  window.toast = function (title, body = '', kind = 'info') {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    const icoName = kind === 'success' ? 'check' : kind === 'error' ? 'x' : kind === 'warning' ? 'bell' : 'zap';
    el.innerHTML = `${window.icon(icoName, 17)}<div style="min-width:0"><strong>${window.esc(title)}</strong>${body ? `<span>${window.esc(body)}</span>` : ''}</div>`;
    root.appendChild(el);
    setTimeout(() => {
      el.style.opacity = '0';
      el.style.transform = 'translateY(8px)';
      el.style.transition = 'all .2s';
      setTimeout(() => el.remove(), 220);
    }, 3800);
  };

  window.playChime = function () {
    if (!API.isSoundEnabled()) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.09);
      gain.gain.setValueAtTime(0.05, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.24);
    } catch {}
  };

  // Modal helpers
  window.openModal = function (title, contentHtml, opts = {}) {
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.innerHTML = `
      <div class="modal-backdrop" id="active-modal-bg">
        <div class="modal ${opts.large ? 'lg' : ''}" role="dialog" aria-modal="true">
          <div class="modal-head">
            <h2>${title}</h2>
            <button class="btn btn-ghost btn-icon sm" id="modal-close-btn" aria-label="Close">${window.icon('x', 18)}</button>
          </div>
          <div class="modal-body">${contentHtml}</div>
        </div>
      </div>`;
    const bg = document.getElementById('active-modal-bg');
    document.getElementById('modal-close-btn')?.addEventListener('click', window.closeModal);
    bg?.addEventListener('click', (e) => {
      if (e.target === bg) window.closeModal();
    });
  };

  window.closeModal = function () {
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
  };

  // Apply stored theme immediately
  API.setTheme(API.getTheme());
})();
