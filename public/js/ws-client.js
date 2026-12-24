(function () {
  const listeners = new Map();
  let ws = null;
  let reconnectTimer = null;
  let retryMs = 1200;
  let manualClose = false;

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

  const WSClient = {
    connected: false,
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return () => listeners.get(event)?.delete(fn);
    },
    connect() {
      const token = window.API.getToken();
      if (!token) return;
      manualClose = false;
      if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${location.host}/ws?token=${encodeURIComponent(token)}`;
      ws = new WebSocket(url);

      ws.addEventListener('open', () => {
        WSClient.connected = true;
        retryMs = 1200;
        emit('status', { connected: true });
      });

      ws.addEventListener('message', (evt) => {
        try {
          const msg = JSON.parse(evt.data);
          if (msg && msg.type) emit(msg.type, msg.data);
        } catch {}
      });

      ws.addEventListener('close', () => {
        WSClient.connected = false;
        emit('status', { connected: false });
        if (!manualClose && window.API.getToken()) {
          clearTimeout(reconnectTimer);
          reconnectTimer = setTimeout(() => WSClient.connect(), retryMs);
          retryMs = Math.min(10000, retryMs * 1.5);
        }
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
      clearTimeout(reconnectTimer);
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
