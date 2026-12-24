'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { PORT, HOST, PUBLIC_DIR } = require('./src/config');
const { loadDb, flushDb, getDb, findUser, saveDb, nowIso } = require('./src/db');
const { createSeedData } = require('./src/seed');
const { createWebSocketHub } = require('./src/ws');
const { createApiHandler } = require('./src/routes');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

// Initialize persistent database with rich seed data on first run
loadDb(createSeedData);

let wsHub = null;

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || `${HOST}:${PORT}`}`);
  const pathname = decodeURIComponent(url.pathname);

  // Basic security headers
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');

  if (pathname.startsWith('/api/')) {
    return apiHandler(req, res, pathname, url);
  }

  // Static files serving with safe path resolution
  let filePath = pathname === '/' ? path.join(PUBLIC_DIR, 'index.html') : path.join(PUBLIC_DIR, pathname);
  const resolved = path.resolve(filePath);
  if (!resolved.startsWith(path.resolve(PUBLIC_DIR))) {
    res.writeHead(403, { 'Content-Type': 'text/plain' });
    return res.end('Forbidden');
  }

  if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
    const ext = path.extname(resolved).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=60',
    });
    return fs.createReadStream(resolved).pipe(res);
  }

  // SPA fallback to index.html for client routes
  const indexFile = path.join(PUBLIC_DIR, 'index.html');
  if (fs.existsSync(indexFile)) {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
    return fs.createReadStream(indexFile).pipe(res);
  }

  res.writeHead(404, { 'Content-Type': 'text/plain' });
  res.end('Not found');
});

wsHub = createWebSocketHub(server, {
  onPresenceChange(userId, online, onlineUserIds) {
    const db = getDb();
    const user = findUser(db, userId);
    if (user && !online) {
      user.lastSeen = nowIso();
      saveDb();
    }
    wsHub.broadcast('presence:update', {
      userId,
      online,
      onlineUserIds,
    });
  },
  onClientMessage(client, msg) {
    if (!msg || !msg.type) return;
    if (msg.type === 'typing') {
      const payload = {
        fromUserId: client.userId,
        fromName: client.name,
        chatType: msg.chatType === 'channel' ? 'channel' : 'dm',
        targetId: String(msg.targetId || ''),
        isTyping: Boolean(msg.isTyping),
      };
      if (payload.chatType === 'channel') {
        wsHub.broadcast('typing', payload, client.userId);
      } else if (payload.targetId) {
        wsHub.sendToUser(payload.targetId, 'typing', payload);
      }
    } else if (msg.type === 'ping') {
      wsHub.sendJson(client, 'pong', { ts: Date.now() });
    }
  },
});

const apiHandler = createApiHandler(wsHub);

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  ╔══════════════════════════════════════════════════════╗');
  console.log('  ║   CSE Networking Portal — Real-Time Campus Hub      ║');
  console.log('  ╚══════════════════════════════════════════════════════╝');
  console.log(`  🌐  Web App:      http://${HOST}:${PORT}`);
  console.log(`  ⚡  WebSocket:    ws://${HOST}:${PORT}/ws`);
  console.log('');
});

function shutdown() {
  console.log('\n[server] Shutting down cleanly...');
  flushDb();
  wsHub.closeAll();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
