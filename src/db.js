'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DATA_DIR, DB_FILE } = require('./config');

let state = null;
let saveTimer = null;

function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function nowIso() {
  return new Date().toISOString();
}

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function writeAtomic(data) {
  ensureDir();
  const tmpFile = `${DB_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

function loadDb(createSeedData) {
  ensureDir();
  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      state = JSON.parse(raw);
      ensureCollections(state);
      return state;
    } catch (err) {
      console.error('[db] Failed to parse existing db.json, creating fresh seed:', err.message);
      const backup = `${DB_FILE}.corrupt.${Date.now()}.bak`;
      try {
        fs.copyFileSync(DB_FILE, backup);
      } catch {}
    }
  }
  state = createSeedData();
  ensureCollections(state);
  writeAtomic(state);
  return state;
}

function ensureCollections(db) {
  const keys = [
    'users',
    'connections',
    'projects',
    'threads',
    'channels',
    'messages',
    'notifications',
    'mentorshipSlots',
    'referrals',
    'referralRequests',
    'studyRooms',
    'endorsements',
    'announcements',
    'events',
    'activities',
    'auditLogs',
  ];
  for (const k of keys) {
    if (!Array.isArray(db[k])) db[k] = [];
  }
}

function getDb() {
  if (!state) throw new Error('Database not initialized. Call loadDb() first.');
  return state;
}

function saveDb(immediate = false) {
  if (!state) return;
  if (immediate || process.env.VERCEL) {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    writeAtomic(state);
    return;
  }
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      writeAtomic(state);
    } catch (err) {
      console.error('[db] Error saving db.json:', err.message);
    }
  }, 80);
}

function flushDb() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (state) {
    try {
      writeAtomic(state);
    } catch (err) {
      console.error('[db] Error flushing db.json:', err.message);
    }
  }
}

function findUser(db, userId) {
  return db.users.find((u) => u.id === userId) || null;
}

function pushActivity(db, payload) {
  const item = {
    id: uid('act'),
    createdAt: nowIso(),
    ...payload,
  };
  db.activities.unshift(item);
  if (db.activities.length > 80) db.activities.length = 80;
  return item;
}

function pushAuditLog(db, actorId, action, target, details = '') {
  const actor = findUser(db, actorId);
  const entry = {
    id: uid('log'),
    actorId,
    actorName: actor ? actor.name : 'System',
    actorRole: actor ? actor.role : 'system',
    action,
    target,
    details,
    createdAt: nowIso(),
  };
  db.auditLogs.unshift(entry);
  if (db.auditLogs.length > 200) db.auditLogs.length = 200;
  return entry;
}

function awardXp(db, userId, amount) {
  const user = findUser(db, userId);
  if (!user) return 0;
  user.xp = Math.max(0, Number(user.xp || 0) + Number(amount || 0));
  return user.xp;
}

module.exports = {
  uid,
  nowIso,
  loadDb,
  getDb,
  saveDb,
  flushDb,
  findUser,
  pushActivity,
  pushAuditLog,
  awardXp,
};
