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
  const pathname = decodeURIComponent(url.pathname);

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
