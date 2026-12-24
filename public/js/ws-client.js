(function () {
  const listeners = new Map();
  let ws = null;
  let reconnectTimer = null;
  let pollTimer = null;
  let retryMs = 1200;
  let failCount = 0;
  let manualClose = false;
  let usingFallback = false;

  function emit(event, payload) {
    const set = listeners.get(event);
    if (!set) return;
    for (const fn of set) {
      try {
        fn(payload);
      } catch (err) {
        console.error('[ws handler]', event, err);
      }
    }
  }

  function startPollingFallback() {
    if (usingFallback || manualClose) return;
    usingFallback = true;
    WSClient.connected = true;
    emit('status', { connected: true, mode: 'poll' });
    clearInterval(pollTimer);
    pollTimer = setInterval(async () => {
      if (manualClose || !window.API.getToken()) return;
      try {
        if (window.App && typeof window.App.refreshMe === 'function') {
          await window.App.refreshMe();
        }
        emit('poll:tick', {});
      } catch {}
    }, 5000);
  }

  const WSClient = {
    connected: false,
    isFallback() { return usingFallback; },
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event)?.delete(fn);
    },
    connect() {
      const token = window.API.getToken();
      if (!token) return;
      manualClose = false;
      usingFallback = false;
      clearInterval(pollTimer);
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${location.host}/ws?token=${encodeURIComponent(token)}`;
      try {
        ws = new WebSocket(url);
      } catch {
        startPollingFallback();
        return;
      }

      let opened = false;

      ws.addEventListener('open', () => {
        opened = true;
        failCount = 0;
        WSClient.connected = true;
        retryMs = 1200;
        emit('status', { connected: true, mode: 'ws' });
      });

      ws.addEventListener('message', (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg && msg.type) emit(msg.type, msg.data);
        } catch {}
      });

      ws.addEventListener('close', () => {
        WSClient.connected = false;
        if (manualClose || !window.API.getToken()) {
          emit('status', { connected: false });
          return;
        }
        if (!opened) failCount += 1;
        // On serverless hosts without WebSocket support (e.g. Vercel), switch cleanly to HTTP sync
        if (failCount >= 2) {
          startPollingFallback();
          return;
        }
        emit('status', { connected: false });
        clearTimeout(reconnectTimer);
        reconnectTimer = setTimeout(() => WSClient.connect(), retryMs);
        retryMs = Math.min(10000, retryMs * 1.5);
      });

      ws.addEventListener('error', () => {
        try { ws.close(); } catch {}
      });
    },
    send(type, payload = {}) {
      if (!ws || ws.readyState !== WebSocket.OPEN) return false;
      ws.send(JSON.stringify({ type, ...payload }));
      return true;
    },
    disconnect() {
      manualClose = true;
      usingFallback = false;
      failCount = 0;
      clearTimeout(reconnectTimer);
      clearInterval(pollTimer);
      if (ws) {
        try { ws.close(); } catch {}
        ws = null;
      }
      WSClient.connected = false;
      emit('status', { connected: false });
    },
  };

  window.WSClient = WSClient;
})();
