'use strict';

const { loadDb, flushDb } = require('../src/db');
const { createSeedData } = require('../src/seed');
const { createApiHandler } = require('../src/routes');

// Initialize persistent /tmp store on cold start
loadDb(createSeedData);

// Lightweight no-op WebSocket hub for stateless serverless environments (Vercel)
const serverlessWsHub = {
  sendJson() {},
  sendToUser() { return false; },
  sendToUsers() {},
  broadcast() {},
  broadcastToAdmins() {},
  getOnlineUserIds() { return []; },
  isUserOnline() { return false; },
  getConnectionCount() { return 0; },
  closeAll() {},
};

const apiHandler = createApiHandler(serverlessWsHub);

module.exports = async function handler(req, res) {
  const host = req.headers.host || 'localhost';
  const url = new URL(req.url, `https://${host}`);
  let pathname = decodeURIComponent(url.pathname);

  // Restore original API path across all Vercel rewrite variations
  const headerPath = req.headers['x-api-path'];
  const queryPath = url.searchParams.get('__path') ?? (req.query && req.query.__path);

  if (typeof headerPath === 'string' && headerPath.startsWith('/api/')) {
    const parsed = new URL(headerPath, `https://${host}`);
    pathname = decodeURIComponent(parsed.pathname);
    for (const [k, v] of parsed.searchParams.entries()) {
      if (!url.searchParams.has(k)) url.searchParams.set(k, v);
    }
  } else if (queryPath !== null && queryPath !== undefined) {
    const seg = Array.isArray(queryPath) ? queryPath.join('/') : String(queryPath);
    url.searchParams.delete('__path');
    pathname = `/api/${seg.replace(/^\/+/, '')}`;
  } else if (pathname === '/api/index.js' || pathname === '/api/index') {
    const origHeader =
      req.headers['x-vercel-original-url'] ||
      req.headers['x-forwarded-uri'] ||
      req.headers['x-invoke-path'];
    if (origHeader) {
      const orig = new URL(origHeader, `https://${host}`);
      pathname = decodeURIComponent(orig.pathname);
      for (const [k, v] of orig.searchParams.entries()) {
        if (!url.searchParams.has(k)) url.searchParams.set(k, v);
      }
    }
  }

  url.searchParams.delete('__path');

  // If still unresolved, return helpful routing info instead of opaque 404
  if (pathname === '/api/index.js' || pathname === '/api/index') {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({
      error: 'API route could not be resolved. Please hard-refresh (Ctrl+Shift+R) and ensure the latest deployment is active.',
      debug: {
        method: req.method,
        url: req.url,
        hasApiPathHeader: Boolean(req.headers['x-api-path']),
        hasQueryPath: Boolean(req.query && req.query.__path),
        matchedPath: req.headers['x-matched-path'] || null,
      },
    }));
    return;
  }

  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  try {
    await apiHandler(req, res, pathname, url);
  } finally {
    // Flush debounced writes before serverless invocation freezes
    flushDb();
  }
};
