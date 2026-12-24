'use strict';

/**
 * Pure Node.js RFC 6455 WebSocket Server (Zero External Dependencies)
 * Supports:
 * - Handshake upgrade with JWT authentication via query param ?token=...
 * - Text frames (single + fragmented continuation), ping/pong, close frames
 * - Real-time presence tracking (multi-tab aware per user)
 * - Broadcast to all users, specific user(s), or role/room groups
 * - Live study room presence & synced Pomodoro timer broadcasts
 */

const crypto = require('node:crypto');
const { verifyToken } = require('./auth');

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';

function encodeFrame(text, opcode = 0x1) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;

  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

function encodeControlFrame(opcode, payload = Buffer.alloc(0)) {
  const len = Math.min(payload.length, 125);
  const header = Buffer.alloc(2);
  header[0] = 0x80 | opcode;
  header[1] = len;
  return Buffer.concat([header, payload.subarray(0, len)]);
}

function createWebSocketHub(server, { onClientMessage, onPresenceChange } = {}) {
  // Set of client objects: { id, socket, userId, role, rooms: Set, isAlive }
  const clients = new Set();
  // Map userId -> Set<client>
  const userSockets = new Map();

  function addClient(client) {
    clients.add(client);
    const wasOnline = userSockets.has(client.userId) && userSockets.get(client.userId).size > 0;
    if (!userSockets.has(client.userId)) userSockets.set(client.userId, new Set());
    userSockets.get(client.userId).add(client);
    if (!wasOnline && typeof onPresenceChange === 'function') {
      onPresenceChange(client.userId, true, getOnlineUserIds());
    }
  }

  function removeClient(client) {
    if (!clients.has(client)) return;
    clients.delete(client);
    const set = userSockets.get(client.userId);
    if (set) {
      set.delete(client);
      if (set.size === 0) {
        userSockets.delete(client.userId);
        if (typeof onPresenceChange === 'function') {
          onPresenceChange(client.userId, false, getOnlineUserIds());
        }
      }
    }
  }

  function sendRaw(client, buffer) {
    try {
      if (!client.socket.destroyed && client.socket.writable) {
        client.socket.write(buffer);
      }
    } catch {
      removeClient(client);
    }
  }

  function sendJson(client, type, data = {}) {
    const frame = encodeFrame(JSON.stringify({ type, data, ts: Date.now() }));
    sendRaw(client, frame);
  }

  function sendToUser(userId, type, data = {}) {
    const set = userSockets.get(userId);
    if (!set || set.size === 0) return false;
    const frame = encodeFrame(JSON.stringify({ type, data, ts: Date.now() }));
    for (const c of set) sendRaw(c, frame);
    return true;
  }

  function sendToUsers(userIds, type, data = {}) {
    const unique = new Set(userIds);
    const frame = encodeFrame(JSON.stringify({ type, data, ts: Date.now() }));
    for (const uid of unique) {
      const set = userSockets.get(uid);
      if (!set) continue;
      for (const c of set) sendRaw(c, frame);
    }
  }

  function broadcast(type, data = {}, excludeUserId = null) {
    const frame = encodeFrame(JSON.stringify({ type, data, ts: Date.now() }));
    for (const c of clients) {
      if (excludeUserId && c.userId === excludeUserId) continue;
      sendRaw(c, frame);
    }
  }

  function broadcastToAdmins(type, data = {}) {
    const frame = encodeFrame(JSON.stringify({ type, data, ts: Date.now() }));
    for (const c of clients) {
      if (c.role === 'admin') sendRaw(c, frame);
    }
  }

  function getOnlineUserIds() {
    return Array.from(userSockets.keys());
  }

  function isUserOnline(userId) {
    const set = userSockets.get(userId);
    return Boolean(set && set.size > 0);
  }

  function getConnectionCount() {
    return clients.size;
  }

  function parseFrames(client, chunk) {
    client.buffer = Buffer.concat([client.buffer, chunk]);

    while (client.buffer.length >= 2) {
      const firstByte = client.buffer[0];
      const secondByte = client.buffer[1];
      const fin = (firstByte & 0x80) !== 0;
      const opcode = firstByte & 0x0f;
      const masked = (secondByte & 0x80) !== 0;
      let payloadLen = secondByte & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (client.buffer.length < 4) return;
        payloadLen = client.buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (client.buffer.length < 10) return;
        const bigLen = client.buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(2 * 1024 * 1024)) {
          // Guard against oversized payloads (2 MB max)
          sendRaw(client, encodeControlFrame(0x8));
          client.socket.destroy();
          removeClient(client);
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      const totalLen = offset + maskLen + payloadLen;
      if (client.buffer.length < totalLen) return;

      let payload = client.buffer.subarray(offset + maskLen, totalLen);
      if (masked) {
        const maskKey = client.buffer.subarray(offset, offset + 4);
        const unmasked = Buffer.alloc(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          unmasked[i] = payload[i] ^ maskKey[i & 3];
        }
        payload = unmasked;
      }

      client.buffer = client.buffer.subarray(totalLen);

      if (opcode === 0x8) {
        // Close frame
        sendRaw(client, encodeControlFrame(0x8));
        client.socket.end();
        removeClient(client);
        return;
      }
      if (opcode === 0x9) {
        // Ping -> Pong
        client.isAlive = true;
        sendRaw(client, encodeControlFrame(0xA, payload));
        continue;
      }
      if (opcode === 0xA) {
        // Pong
        client.isAlive = true;
        continue;
      }
      if (opcode === 0x1 || opcode === 0x0) {
        if (opcode === 0x1) {
          client.fragments = [payload];
        } else if (client.fragments) {
          client.fragments.push(payload);
        }
        if (fin && client.fragments) {
          const full = Buffer.concat(client.fragments).toString('utf8');
          client.fragments = null;
          try {
            const parsed = JSON.parse(full);
            if (typeof onClientMessage === 'function') {
              onClientMessage(client, parsed);
            }
          } catch {
            sendJson(client, 'error', { message: 'Invalid JSON frame' });
          }
        }
      }
    }
  }

  server.on('upgrade', (req, socket) => {
    try {
      const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
      if (url.pathname !== '/ws') {
        socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
        socket.destroy();
        return;
      }

      const token = url.searchParams.get('token');
      const payload = verifyToken(token);
      if (!payload || !payload.sub) {
        socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
        socket.destroy();
        return;
      }

      const key = req.headers['sec-websocket-key'];
      if (!key) {
        socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
        socket.destroy();
        return;
      }

      const accept = crypto
        .createHash('sha1')
        .update(`${key}${WS_GUID}`)
        .digest('base64');

      const responseHeaders = [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ];
      socket.write(responseHeaders.join('\r\n'));

      socket.setNoDelay(true);

      const client = {
        id: crypto.randomBytes(6).toString('hex'),
        socket,
        userId: payload.sub,
        role: payload.role,
        name: payload.name,
        isAlive: true,
        buffer: Buffer.alloc(0),
        fragments: null,
      };

      addClient(client);

      sendJson(client, 'connected', {
        clientId: client.id,
        onlineUserIds: getOnlineUserIds(),
        serverTime: Date.now(),
      });

      socket.on('data', (chunk) => parseFrames(client, chunk));
      socket.on('close', () => removeClient(client));
      socket.on('end', () => removeClient(client));
      socket.on('error', () => removeClient(client));
    } catch {
      try {
        socket.destroy();
      } catch {}
    }
  });

  // Heartbeat every 25 seconds to clean dead sockets
  const heartbeat = setInterval(() => {
    for (const c of clients) {
      if (!c.isAlive) {
        try {
          c.socket.destroy();
        } catch {}
        removeClient(c);
        continue;
      }
      c.isAlive = false;
      sendRaw(c, encodeControlFrame(0x9));
    }
  }, 25000);
  if (heartbeat.unref) heartbeat.unref();

  return {
    sendJson,
    sendToUser,
    sendToUsers,
    broadcast,
    broadcastToAdmins,
    getOnlineUserIds,
    isUserOnline,
    getConnectionCount,
    closeAll() {
      clearInterval(heartbeat);
      for (const c of clients) {
        try {
          sendRaw(c, encodeControlFrame(0x8));
          c.socket.destroy();
        } catch {}
      }
      clients.clear();
      userSockets.clear();
    },
  };
}

module.exports = { createWebSocketHub };
