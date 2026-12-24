'use strict';

const path = require('node:path');
const crypto = require('node:crypto');

const ROOT_DIR = path.resolve(__dirname, '..');
const DATA_DIR = process.env.DATA_DIR || (process.env.VERCEL ? '/tmp/cse-networking-portal-data' : path.join(ROOT_DIR, 'data'));
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(ROOT_DIR, 'public');

const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

// Use env secret in production; fall back to deterministic per-machine dev secret persisted in db metadata if needed
const DEFAULT_SECRET = process.env.JWT_SECRET || crypto.createHash('sha256').update(`cse-networking-portal-${ROOT_DIR}`).digest('hex');
const TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const ALLOWED_CATEGORIES = [
  'AI/ML',
  'Systems',
  'Web/App',
  'Cybersecurity',
  'IoT/Embedded',
  'Research',
  'Cloud/DevOps',
];

const FORUM_CATEGORIES = [
  'Academics',
  'Career & Interviews',
  'AI & Research',
  'Systems & CP',
  'Campus Life',
  'Announcements',
];

const XP_RULES = {
  createProject: 40,
  createThread: 15,
  createReply: 8,
  acceptedAnswer: 50,
  receiveUpvote: 5,
  receiveEndorsement: 10,
  offerMentorship: 25,
  completeMentorship: 35,
  postReferral: 30,
  referStudent: 40,
  connectAccepted: 10,
};

module.exports = {
  ROOT_DIR,
  DATA_DIR,
  DB_FILE,
  PUBLIC_DIR,
  PORT,
  HOST,
  DEFAULT_SECRET,
  TOKEN_TTL_SECONDS,
  ALLOWED_CATEGORIES,
  FORUM_CATEGORIES,
  XP_RULES,
};
