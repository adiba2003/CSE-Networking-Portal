'use strict';

const {
  getDb,
  saveDb,
  uid,
  nowIso,
  findUser,
  pushActivity,
  pushAuditLog,
  awardXp,
} = require('./db');
const {
  hashPassword,
  verifyPassword,
  signToken,
  verifyToken,
  sanitizeUser,
  extractBearerToken,
} = require('./auth');
const { ALLOWED_CATEGORIES, FORUM_CATEGORIES, XP_RULES } = require('./config');

const AVATAR_GRADIENTS = [
  'linear-gradient(135deg, #6366f1, #14b8a6)',
  'linear-gradient(135deg, #06b6d4, #3b82f6)',
  'linear-gradient(135deg, #ec4899, #8b5cf6)',
  'linear-gradient(135deg, #10b981, #06b6d4)',
  'linear-gradient(135deg, #f59e0b, #ef4444)',
  'linear-gradient(135deg, #a855f7, #ec4899)',
  'linear-gradient(135deg, #3b82f6, #6366f1)',
  'linear-gradient(135deg, #f97316, #ec4899)',
];

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (typeof req.body === 'object' && !Buffer.isBuffer(req.body)) {
      return Promise.resolve(req.body);
    }
    if (Buffer.isBuffer(req.body)) {
      const txt = req.body.toString('utf8');
      return Promise.resolve(txt ? JSON.parse(txt) : {});
    }
    if (typeof req.body === 'string') {
      return Promise.resolve(req.body ? JSON.parse(req.body) : {});
    }
  }
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) {
        reject(new Error('Request body too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function dmKeyFor(a, b) {
  return [String(a), String(b)].sort().join('__');
}

function safeStr(val, max = 500) {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, max);
}

function safeArray(val, maxItems = 12, maxLen = 40) {
  if (Array.isArray(val)) {
    return [...new Set(val.map((v) => safeStr(String(v), maxLen)).filter(Boolean))].slice(0, maxItems);
  }
  if (typeof val === 'string') {
    return [...new Set(val.split(',').map((v) => safeStr(v, maxLen)).filter(Boolean))].slice(0, maxItems);
  }
  return [];
}

function computeSkillMatch(userA, userB) {
  const a = new Set((userA.skills || []).map((s) => s.toLowerCase()));
  const b = new Set((userB.skills || []).map((s) => s.toLowerCase()));
  if (a.size === 0 || b.size === 0) return { score: 0, shared: [] };
  const shared = [];
  for (const s of userA.skills || []) {
    if (b.has(s.toLowerCase())) shared.push(s);
  }
  const union = new Set([...a, ...b]).size;
  const jaccard = union > 0 ? shared.length / union : 0;
  // Boost cross-role mentorship matches (student <-> alumni)
  const crossBonus = userA.role !== userB.role ? 0.14 : 0;
  const score = Math.min(99, Math.round((jaccard + crossBonus) * 100));
  return { score, shared };
}

function createNotification(db, wsHub, userId, type, title, body, link = 'dashboard') {
  if (!userId) return null;
  const ntf = {
    id: uid('ntf'),
    userId,
    type,
    title,
    body,
    link,
    read: false,
    createdAt: nowIso(),
  };
  db.notifications.unshift(ntf);
  if (db.notifications.length > 400) db.notifications.length = 400;
  wsHub.sendToUser(userId, 'notification:new', ntf);
  return ntf;
}

function broadcastActivity(db, wsHub, payload) {
  const act = pushActivity(db, payload);
  const actor = findUser(db, act.actorId);
  const enriched = { ...act, actorName: actor ? actor.name : 'Campus', actorRole: actor ? actor.role : 'system', actorAvatarColor: actor ? actor.avatarColor : AVATAR_GRADIENTS[0] };
  wsHub.broadcast('activity:new', enriched);
  return enriched;
}

function enrichUser(db, wsHub, user, viewerId) {
  const safe = sanitizeUser(user, viewerId);
  const endorsementsMap = {};
  for (const e of db.endorsements) {
    if (e.toId === user.id) {
      if (!endorsementsMap[e.skill]) endorsementsMap[e.skill] = { count: 0, endorsedByMe: false };
      endorsementsMap[e.skill].count += 1;
      if (e.fromId === viewerId) endorsementsMap[e.skill].endorsedByMe = true;
    }
  }
  const connectionCount = db.connections.filter(
    (c) => c.status === 'accepted' && (c.fromId === user.id || c.toId === user.id)
  ).length;
  const projectCount = db.projects.filter(
    (p) => p.ownerId === user.id || (p.members || []).includes(user.id)
  ).length;
  const viewer = viewerId ? findUser(db, viewerId) : null;
  const match = viewer && viewer.id !== user.id ? computeSkillMatch(viewer, user) : { score: 0, shared: [] };

  let connectionStatus = 'none';
  let connectionId = null;
  if (viewerId && viewerId !== user.id) {
    const conn = db.connections.find(
      (c) => (c.fromId === viewerId && c.toId === user.id) || (c.fromId === user.id && c.toId === viewerId)
    );
    if (conn) {
      connectionId = conn.id;
      if (conn.status === 'accepted') connectionStatus = 'connected';
      else if (conn.fromId === viewerId) connectionStatus = 'outgoing';
      else connectionStatus = 'incoming';
    }
  }

  return {
    ...safe,
    online: wsHub.isUserOnline(user.id),
    endorsements: endorsementsMap,
    totalEndorsements: Object.values(endorsementsMap).reduce((s, v) => s + v.count, 0),
    connectionCount,
    projectCount,
    matchScore: match.score,
    sharedSkills: match.shared,
    connectionStatus,
    connectionId,
  };
}

function getEffectiveRemaining(timer) {
  if (!timer) return 1500;
  if (!timer.running || !timer.startedAt) return Math.max(0, Math.round(timer.remainingSec));
  const elapsed = (Date.now() - timer.startedAt) / 1000;
  return Math.max(0, Math.round(timer.remainingSec - elapsed));
}

function enrichRoom(db, room) {
  const remainingSec = getEffectiveRemaining(room.timer);
  const running = room.timer.running && remainingSec > 0;
  return {
    ...room,
    timer: {
      ...room.timer,
      remainingSec,
      running,
    },
    participantProfiles: (room.participants || [])
      .map((id) => findUser(db, id))
      .filter(Boolean)
      .map((u) => ({ id: u.id, name: u.name, role: u.role, avatarColor: u.avatarColor, verified: u.verified })),
    messages: (room.messages || []).slice(-40).map((m) => {
      const u = findUser(db, m.userId);
      return {
        ...m,
        senderName: u ? u.name : 'Unknown',
        senderColor: u ? u.avatarColor : AVATAR_GRADIENTS[0],
        senderRole: u ? u.role : 'student',
      };
    }),
  };
}

function enrichProject(db, p, viewerId) {
  const owner = findUser(db, p.ownerId);
  return {
    ...p,
    owner: owner ? { id: owner.id, name: owner.name, role: owner.role, batch: owner.batch, verified: owner.verified, avatarColor: owner.avatarColor } : null,
    memberProfiles: (p.members || []).map((id) => {
      const u = findUser(db, id);
      return u ? { id: u.id, name: u.name, role: u.role, verified: u.verified, avatarColor: u.avatarColor } : null;
    }).filter(Boolean),
    applicants: (p.applicants || []).map((a) => {
      const u = findUser(db, a.userId);
      return { ...a, user: u ? { id: u.id, name: u.name, batch: u.batch, role: u.role, skills: u.skills, avatarColor: u.avatarColor } : null };
    }),
    comments: (p.comments || []).map((c) => {
      const u = findUser(db, c.userId);
      return { ...c, author: u ? { id: u.id, name: u.name, role: u.role, verified: u.verified, avatarColor: u.avatarColor } : null };
    }),
    upvoteCount: (p.upvotes || []).length,
    upvotedByMe: (p.upvotes || []).includes(viewerId),
    bookmarkedByMe: (p.bookmarks || []).includes(viewerId),
  };
}

function enrichThread(db, t, viewerId) {
  const author = findUser(db, t.authorId);
  return {
    ...t,
    author: author ? { id: author.id, name: author.name, role: author.role, batch: author.batch, verified: author.verified, avatarColor: author.avatarColor } : null,
    upvoteCount: (t.upvotes || []).length,
    upvotedByMe: (t.upvotes || []).includes(viewerId),
    replyCount: (t.replies || []).length,
    replies: (t.replies || []).map((r) => {
      const ru = findUser(db, r.authorId);
      return {
        ...r,
        author: ru ? { id: ru.id, name: ru.name, role: ru.role, batch: ru.batch, verified: ru.verified, avatarColor: ru.avatarColor } : null,
        upvoteCount: (r.upvotes || []).length,
        upvotedByMe: (r.upvotes || []).includes(viewerId),
        isAccepted: t.acceptedReplyId === r.id,
      };
    }),
  };
}

function createApiHandler(wsHub) {
  function requireAuth(req, res) {
    const token = extractBearerToken(req);
    const payload = verifyToken(token);
    if (!payload || !payload.sub) {
      sendJson(res, 401, { error: 'Authentication required' });
      return null;
    }
    const db = getDb();
    const user = findUser(db, payload.sub);
    if (!user) {
      sendJson(res, 401, { error: 'Account not found' });
      return null;
    }
    if (user.suspended) {
      sendJson(res, 403, { error: 'Your account has been suspended by an administrator.' });
      return null;
    }
    return user;
  }

  function requireAdmin(req, res) {
    const user = requireAuth(req, res);
    if (!user) return null;
    if (user.role !== 'admin') {
      sendJson(res, 403, { error: 'Administrator privileges required' });
      return null;
    }
    return user;
  }

  return async function handleApi(req, res, pathname, url) {
    // Normalize rewritten paths defensively (handles both server.js and api/index.js on Vercel)
    if (pathname === '/api/index.js' || pathname === '/api/index') {
      const headerPath = req.headers['x-api-path'];
      const queryPath = url.searchParams.get('__path') ?? (req.query && req.query.__path);
      if (typeof headerPath === 'string' && headerPath.startsWith('/api/')) {
        const parsed = new URL(headerPath, 'http://localhost');
        pathname = decodeURIComponent(parsed.pathname);
        for (const [k, v] of parsed.searchParams.entries()) {
          if (!url.searchParams.has(k)) url.searchParams.set(k, v);
        }
      } else if (queryPath !== null && queryPath !== undefined) {
        const seg = Array.isArray(queryPath) ? queryPath.join('/') : String(queryPath);
        url.searchParams.delete('__path');
        pathname = `/api/${seg.replace(/^\/+/, '')}`;
      }
    }
    const method = req.method.toUpperCase();
    const db = getDb();

    try {
      // ---------- Health ----------
      if (method === 'GET' && pathname === '/api/health') {
        return sendJson(res, 200, {
          ok: true,
          onlineUsers: wsHub.getOnlineUserIds().length,
          wsConnections: wsHub.getConnectionCount(),
          timestamp: nowIso(),
        });
      }

      // ---------- Auth ----------
      if (method === 'POST' && pathname === '/api/auth/register') {
        const body = await readBody(req);
        const name = safeStr(body.name, 80);
        const email = safeStr(body.email, 120).toLowerCase();
        const password = String(body.password || '');
        const role = body.role === 'alumni' ? 'alumni' : 'student';
        const batch = safeStr(body.batch, 30) || (role === 'alumni' ? 'Batch 2020' : 'Batch 2025');
        const campusId = safeStr(body.campusId, 30) || `2025-1-60-${Math.floor(100 + Math.random() * 899)}`;
        const track = safeStr(body.track, 60) || 'General CSE';
        const company = safeStr(body.company, 80) || (role === 'alumni' ? 'Alumni Engineer' : 'CSE Undergraduate');
        const skills = safeArray(body.skills, 12, 32);

        if (!name || name.length < 2) return sendJson(res, 400, { error: 'Please enter your full name.' });
        if (!email || !email.includes('@')) return sendJson(res, 400, { error: 'Please enter a valid email address.' });
        if (password.length < 6) return sendJson(res, 400, { error: 'Password must be at least 6 characters.' });
        if (db.users.some((u) => u.email.toLowerCase() === email)) {
          return sendJson(res, 409, { error: 'An account with this email already exists.' });
        }

        const user = {
          id: uid('usr'),
          name,
          email,
          passwordHash: hashPassword(password),
          role,
          verified: role === 'student',
          verificationStatus: role === 'alumni' ? 'pending' : 'approved',
          suspended: false,
          campusId,
          batch,
          track,
          company,
          headline: safeStr(body.headline, 140) || `${role === 'alumni' ? 'CSE Alumnus' : 'CSE Student'} · ${track}`,
          bio: safeStr(body.bio, 500),
          skills: skills.length ? skills : ['Python', 'JavaScript'],
          github: safeStr(body.github, 200),
          linkedin: safeStr(body.linkedin, 200),
          avatarColor: AVATAR_GRADIENTS[Math.floor(Math.random() * AVATAR_GRADIENTS.length)],
          xp: 50,
          badges: role === 'alumni' ? ['New Alumnus'] : ['New Member'],
          createdAt: nowIso(),
          lastSeen: nowIso(),
        };

        db.users.push(user);
        pushAuditLog(db, user.id, 'REGISTER', user.name, `Registered as ${role} (${email})`);
        broadcastActivity(db, wsHub, {
          type: 'join',
          actorId: user.id,
          text: `joined CSE Networking Portal as a ${role} (${user.batch})`,
          target: 'network',
        });

        if (role === 'alumni') {
          for (const admin of db.users.filter((u) => u.role === 'admin')) {
            createNotification(db, wsHub, admin.id, 'admin_verify', 'New alumni awaiting verification', `${user.name} (${user.batch}) requested Verified Alumni status.`, 'admin');
          }
          wsHub.broadcastToAdmins('admin:queue_updated', {});
        }

        saveDb();
        const token = signToken({ sub: user.id, role: user.role, name: user.name });
        return sendJson(res, 201, { token, user: enrichUser(db, wsHub, user, user.id) });
      }

      if (method === 'POST' && pathname === '/api/auth/login') {
        const body = await readBody(req);
        const email = safeStr(body.email, 120).toLowerCase();
        const password = String(body.password || '');
        const user = db.users.find((u) => u.email.toLowerCase() === email);
        if (!user || !verifyPassword(password, user.passwordHash)) {
          return sendJson(res, 401, { error: 'Invalid email or password.' });
        }
        if (user.suspended) {
          return sendJson(res, 403, { error: 'Your account has been suspended. Contact the CSE administrator.' });
        }
        user.lastSeen = nowIso();
        saveDb();
        const token = signToken({ sub: user.id, role: user.role, name: user.name });
        return sendJson(res, 200, { token, user: enrichUser(db, wsHub, user, user.id) });
      }

      if (method === 'GET' && pathname === '/api/auth/me') {
        const user = requireAuth(req, res);
        if (!user) return;
        const unreadNotifications = db.notifications.filter((n) => n.userId === user.id && !n.read).length;
        const unreadMessages = db.messages.filter(
          (m) => m.recipientId === user.id && !(m.readBy || []).includes(user.id)
        ).length;
        const pendingIncoming = db.connections.filter((c) => c.toId === user.id && c.status === 'pending').length;
        const pendingAlumni = user.role === 'admin' ? db.users.filter((u) => u.role === 'alumni' && u.verificationStatus === 'pending').length : 0;

        return sendJson(res, 200, {
          user: enrichUser(db, wsHub, user, user.id),
          onlineUserIds: wsHub.getOnlineUserIds(),
          counters: { unreadNotifications, unreadMessages, pendingIncoming, pendingAlumni },
          meta: { projectCategories: ALLOWED_CATEGORIES, forumCategories: FORUM_CATEGORIES },
        });
      }

      if (method === 'PUT' && pathname === '/api/auth/profile') {
        const user = requireAuth(req, res);
        if (!user) return;
        const body = await readBody(req);
        if (body.name !== undefined) {
          const n = safeStr(body.name, 80);
          if (n.length >= 2) user.name = n;
        }
        if (body.headline !== undefined) user.headline = safeStr(body.headline, 140);
        if (body.bio !== undefined) user.bio = safeStr(body.bio, 600);
        if (body.track !== undefined) user.track = safeStr(body.track, 60);
        if (body.company !== undefined) user.company = safeStr(body.company, 80);
        if (body.batch !== undefined) user.batch = safeStr(body.batch, 30);
        if (body.github !== undefined) user.github = safeStr(body.github, 200);
        if (body.linkedin !== undefined) user.linkedin = safeStr(body.linkedin, 200);
        if (body.skills !== undefined) user.skills = safeArray(body.skills, 14, 32);
        saveDb();
        const enriched = enrichUser(db, wsHub, user, user.id);
        wsHub.broadcast('user:updated', { id: user.id, name: user.name, headline: user.headline, skills: user.skills, verified: user.verified });
        return sendJson(res, 200, { user: enriched });
      }

      if (method === 'PUT' && pathname === '/api/auth/password') {
        const user = requireAuth(req, res);
        if (!user) return;
        const body = await readBody(req);
        if (!verifyPassword(body.currentPassword || '', user.passwordHash)) {
          return sendJson(res, 400, { error: 'Current password is incorrect.' });
        }
        if (String(body.newPassword || '').length < 6) {
          return sendJson(res, 400, { error: 'New password must be at least 6 characters.' });
        }
        user.passwordHash = hashPassword(body.newPassword);
        pushAuditLog(db, user.id, 'PASSWORD_CHANGE', user.name, 'Updated account password');
        saveDb();
        return sendJson(res, 200, { ok: true });
      }

      // ---------- Dashboard ----------
      if (method === 'GET' && pathname === '/api/dashboard') {
        const user = requireAuth(req, res);
        if (!user) return;
        const onlineIds = wsHub.getOnlineUserIds();
        const myConnections = db.connections.filter(
          (c) => c.status === 'accepted' && (c.fromId === user.id || c.toId === user.id)
        ).length;
        const unreadMessages = db.messages.filter(
          (m) => m.recipientId === user.id && !(m.readBy || []).includes(user.id)
        ).length;
        const activeRoomsCount = db.studyRooms.reduce((s, r) => s + (r.participants || []).length, 0);

        const topMatches = db.users
          .filter((u) => u.id !== user.id && !u.suspended)
          .map((u) => enrichUser(db, wsHub, u, user.id))
          .filter((u) => u.connectionStatus === 'none')
          .sort((a, b) => b.matchScore - a.matchScore)
          .slice(0, 4);

        const activities = db.activities.slice(0, 16).map((a) => {
          const actor = findUser(db, a.actorId);
          return {
            ...a,
            actorName: actor ? actor.name : 'Campus',
            actorRole: actor ? actor.role : 'system',
            actorAvatarColor: actor ? actor.avatarColor : AVATAR_GRADIENTS[0],
            actorVerified: actor ? actor.verified : false,
          };
        });

        const featuredProjects = db.projects
          .slice()
          .sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || b.upvotes.length - a.upvotes.length)
          .slice(0, 3)
          .map((p) => enrichProject(db, p, user.id));

        return sendJson(res, 200, {
          stats: {
            onlineCount: onlineIds.length,
            totalMembers: db.users.filter((u) => !u.suspended).length,
            totalProjects: db.projects.length,
            myConnections,
            unreadMessages,
            openReferrals: db.referrals.filter((r) => r.status === 'open' && r.usedSlots < r.totalSlots).length,
            activeStudyUsers: activeRoomsCount,
            myXp: user.xp || 0,
          },
          activities,
          topMatches,
          featuredProjects,
          events: db.events,
          latestAnnouncement: db.announcements[0] || null,
          onlineUsers: onlineIds.map((id) => findUser(db, id)).filter(Boolean).map((u) => ({
            id: u.id, name: u.name, role: u.role, avatarColor: u.avatarColor, verified: u.verified,
          })),
        });
      }

      // ---------- Users / Directory / Endorsements / Graph ----------
      if (method === 'GET' && pathname === '/api/users') {
        const user = requireAuth(req, res);
        if (!user) return;
        const roleFilter = url.searchParams.get('role') || '';
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const skill = (url.searchParams.get('skill') || '').trim().toLowerCase();

        let list = db.users
          .filter((u) => !u.suspended || user.role === 'admin')
          .map((u) => enrichUser(db, wsHub, u, user.id));

        if (roleFilter && roleFilter !== 'all') {
          list = list.filter((u) => u.role === roleFilter);
        }
        if (skill) {
          list = list.filter((u) => (u.skills || []).some((s) => s.toLowerCase() === skill));
        }
        if (q) {
          list = list.filter((u) =>
            [u.name, u.headline, u.company, u.batch, u.track, ...(u.skills || [])]
              .join(' ')
              .toLowerCase()
              .includes(q)
          );
        }
        list.sort((a, b) => (b.online ? 1 : 0) - (a.online ? 1 : 0) || b.matchScore - a.matchScore || b.xp - a.xp);
        return sendJson(res, 200, { users: list });
      }

      const userMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
      if (method === 'GET' && userMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const target = findUser(db, userMatch[1]);
        if (!target) return sendJson(res, 404, { error: 'User not found' });
        const projects = db.projects
          .filter((p) => p.ownerId === target.id || (p.members || []).includes(target.id))
          .map((p) => enrichProject(db, p, user.id));
        const threads = db.threads
          .filter((t) => t.authorId === target.id)
          .slice(0, 5)
          .map((t) => enrichThread(db, t, user.id));
        const slots = db.mentorshipSlots.filter((s) => s.mentorId === target.id && s.status === 'available');
        return sendJson(res, 200, { user: enrichUser(db, wsHub, target, user.id), projects, threads, mentorshipSlots: slots });
      }

      const endorseMatch = pathname.match(/^\/api\/users\/([^/]+)\/endorse$/);
      if (method === 'POST' && endorseMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const target = findUser(db, endorseMatch[1]);
        if (!target) return sendJson(res, 404, { error: 'User not found' });
        if (target.id === user.id) return sendJson(res, 400, { error: 'You cannot endorse your own skill.' });
        const body = await readBody(req);
        const skill = safeStr(body.skill, 40);
        if (!skill) return sendJson(res, 400, { error: 'Skill name required.' });

        const idx = db.endorsements.findIndex(
          (e) => e.fromId === user.id && e.toId === target.id && e.skill.toLowerCase() === skill.toLowerCase()
        );
        let endorsed = false;
        if (idx >= 0) {
          db.endorsements.splice(idx, 1);
        } else {
          db.endorsements.push({ id: uid('end'), fromId: user.id, toId: target.id, skill, createdAt: nowIso() });
          awardXp(db, target.id, XP_RULES.receiveEndorsement);
          endorsed = true;
          createNotification(db, wsHub, target.id, 'endorsement', 'New skill endorsement', `${user.name} endorsed you for ${skill} (+${XP_RULES.receiveEndorsement} XP)!`, 'network');
        }
        saveDb();
        return sendJson(res, 200, { endorsed, user: enrichUser(db, wsHub, target, user.id) });
      }

      // ---------- Leaderboard ----------
      if (method === 'GET' && pathname === '/api/leaderboard') {
        const user = requireAuth(req, res);
        if (!user) return;
        const ranked = db.users
          .filter((u) => !u.suspended)
          .map((u) => {
            const projectsBuilt = db.projects.filter((p) => p.ownerId === u.id).length;
            const acceptedAnswers = db.threads.filter((t) => {
              const rep = (t.replies || []).find((r) => r.id === t.acceptedReplyId);
              return rep && rep.authorId === u.id;
            }).length;
            const referralsGiven = db.referralRequests.filter((rq) => {
              const ref = db.referrals.find((r) => r.id === rq.referralId);
              return ref && ref.posterId === u.id && rq.status === 'referred';
            }).length;
            const mentorshipCount = db.mentorshipSlots.filter((s) => s.mentorId === u.id && s.status !== 'available').length;
            const endorsementsReceived = db.endorsements.filter((e) => e.toId === u.id).length;
            return {
              ...sanitizeUser(u, user.id),
              online: wsHub.isUserOnline(u.id),
              metrics: { projectsBuilt, acceptedAnswers, referralsGiven, mentorshipCount, endorsementsReceived },
            };
          })
          .sort((a, b) => (b.xp || 0) - (a.xp || 0));
        return sendJson(res, 200, { leaderboard: ranked });
      }

      // ---------- Interactive Skill & Network Graph ----------
      if (method === 'GET' && pathname === '/api/network/graph') {
        const user = requireAuth(req, res);
        if (!user) return;
        const activeUsers = db.users.filter((u) => !u.suspended);
        const nodes = [];
        const links = [];

        const skillCounts = new Map();
        for (const u of activeUsers) {
          for (const s of u.skills || []) {
            skillCounts.set(s, (skillCounts.get(s) || 0) + 1);
          }
        }
        // Include top shared skills (>= 2 members)
        const sharedSkills = [...skillCounts.entries()]
          .filter(([, count]) => count >= 2)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 12)
          .map(([skill]) => skill);

        for (const u of activeUsers) {
          nodes.push({
            id: u.id,
            label: u.name,
            type: 'user',
            role: u.role,
            verified: u.verified,
            online: wsHub.isUserOnline(u.id),
            batch: u.batch,
            company: u.company,
            xp: u.xp || 0,
            avatarColor: u.avatarColor,
          });
          for (const s of u.skills || []) {
            if (sharedSkills.includes(s)) {
              links.push({ source: u.id, target: `sk_${s}`, type: 'skill' });
            }
          }
        }

        for (const s of sharedSkills) {
          nodes.push({
            id: `sk_${s}`,
            label: s,
            type: 'skill',
            count: skillCounts.get(s) || 0,
          });
        }

        for (const c of db.connections) {
          if (c.status === 'accepted') {
            links.push({ source: c.fromId, target: c.toId, type: 'connection' });
          }
        }

        return sendJson(res, 200, { nodes, links });
      }

      // ---------- Connections ----------
      if (method === 'GET' && pathname === '/api/connections') {
        const user = requireAuth(req, res);
        if (!user) return;
        const accepted = [];
        const incoming = [];
        const outgoing = [];
        for (const c of db.connections) {
          if (c.fromId !== user.id && c.toId !== user.id) continue;
          const otherId = c.fromId === user.id ? c.toId : c.fromId;
          const other = findUser(db, otherId);
          if (!other || other.suspended) continue;
          const item = { id: c.id, status: c.status, createdAt: c.createdAt, user: enrichUser(db, wsHub, other, user.id) };
          if (c.status === 'accepted') accepted.push(item);
          else if (c.toId === user.id) incoming.push(item);
          else outgoing.push(item);
        }
        return sendJson(res, 200, { accepted, incoming, outgoing });
      }

      if (method === 'POST' && pathname === '/api/connections/request') {
        const user = requireAuth(req, res);
        if (!user) return;
        const body = await readBody(req);
        const toId = safeStr(body.toId, 60);
        const target = findUser(db, toId);
        if (!target) return sendJson(res, 404, { error: 'User not found' });
        if (target.id === user.id) return sendJson(res, 400, { error: 'Cannot connect with yourself.' });

        const existing = db.connections.find(
          (c) => (c.fromId === user.id && c.toId === target.id) || (c.fromId === target.id && c.toId === user.id)
        );
        if (existing) {
          return sendJson(res, 409, { error: existing.status === 'accepted' ? 'Already connected.' : 'Connection request already pending.' });
        }

        const conn = { id: uid('con'), fromId: user.id, toId: target.id, status: 'pending', createdAt: nowIso(), updatedAt: nowIso() };
        db.connections.unshift(conn);
        createNotification(db, wsHub, target.id, 'connection_request', 'New connection request', `${user.name} (${user.batch}) wants to connect with you.`, 'network');
        wsHub.sendToUser(target.id, 'connection:updated', { connectionId: conn.id, status: 'pending' });
        saveDb();
        return sendJson(res, 201, { connection: conn });
      }

      const connRespondMatch = pathname.match(/^\/api\/connections\/([^/]+)\/respond$/);
      if (method === 'POST' && connRespondMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const conn = db.connections.find((c) => c.id === connRespondMatch[1]);
        if (!conn) return sendJson(res, 404, { error: 'Request not found' });
        if (conn.toId !== user.id) return sendJson(res, 403, { error: 'Not authorized to respond to this request.' });
        const body = await readBody(req);
        if (body.action === 'accept') {
          conn.status = 'accepted';
          conn.updatedAt = nowIso();
          awardXp(db, conn.fromId, XP_RULES.connectAccepted);
          awardXp(db, conn.toId, XP_RULES.connectAccepted);
          const sender = findUser(db, conn.fromId);
          createNotification(db, wsHub, conn.fromId, 'connection_accepted', 'Connection accepted!', `${user.name} accepted your connection request. Say hi!`, 'network');
          broadcastActivity(db, wsHub, {
            type: 'connection',
            actorId: user.id,
            text: `connected with ${sender ? sender.name : 'a campus member'}`,
            target: 'network',
          });
          wsHub.sendToUsers([conn.fromId, conn.toId], 'connection:updated', { connectionId: conn.id, status: 'accepted' });
          saveDb();
          return sendJson(res, 200, { connection: conn });
        } else {
          const idx = db.connections.indexOf(conn);
          if (idx >= 0) db.connections.splice(idx, 1);
          wsHub.sendToUsers([conn.fromId, conn.toId], 'connection:updated', { connectionId: conn.id, status: 'declined' });
          saveDb();
          return sendJson(res, 200, { ok: true, status: 'declined' });
        }
      }

      const connDeleteMatch = pathname.match(/^\/api\/connections\/([^/]+)$/);
      if (method === 'DELETE' && connDeleteMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const idx = db.connections.findIndex((c) => c.id === connDeleteMatch[1]);
        if (idx < 0) return sendJson(res, 404, { error: 'Connection not found' });
        const conn = db.connections[idx];
        if (conn.fromId !== user.id && conn.toId !== user.id && user.role !== 'admin') {
          return sendJson(res, 403, { error: 'Not authorized.' });
        }
        db.connections.splice(idx, 1);
        wsHub.sendToUsers([conn.fromId, conn.toId], 'connection:updated', { connectionId: conn.id, status: 'removed' });
        saveDb();
        return sendJson(res, 200, { ok: true });
      }

      // ---------- Projects ----------
      if (method === 'GET' && pathname === '/api/projects') {
        const user = requireAuth(req, res);
        if (!user) return;
        const category = url.searchParams.get('category') || '';
        const status = url.searchParams.get('status') || '';
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        const mine = url.searchParams.get('mine') === 'true';

        let list = db.projects.map((p) => enrichProject(db, p, user.id));
        if (category && category !== 'all') list = list.filter((p) => p.category === category);
        if (status && status !== 'all') list = list.filter((p) => p.status === status);
        if (mine) list = list.filter((p) => p.ownerId === user.id || (p.members || []).includes(user.id));
        if (q) {
          list = list.filter((p) =>
            [p.title, p.summary, p.category, ...(p.techStack || []), ...(p.openRoles || [])].join(' ').toLowerCase().includes(q)
          );
        }
        list.sort((a, b) => (b.featured ? 1 : 0) - (a.featured ? 1 : 0) || new Date(b.createdAt) - new Date(a.createdAt));
        return sendJson(res, 200, { projects: list });
      }

      if (method === 'POST' && pathname === '/api/projects') {
        const user = requireAuth(req, res);
        if (!user) return;
        const body = await readBody(req);
        const title = safeStr(body.title, 120);
        const summary = safeStr(body.summary, 1000);
        if (!title || !summary) return sendJson(res, 400, { error: 'Project title and summary are required.' });
        const category = ALLOWED_CATEGORIES.includes(body.category) ? body.category : 'Web/App';
        const status = ['Active', 'Seeking Team', 'Completed'].includes(body.status) ? body.status : 'Active';

        const project = {
          id: uid('prj'),
          title,
          summary,
          category,
          status,
          ownerId: user.id,
          techStack: safeArray(body.techStack, 10, 28),
          repoUrl: safeStr(body.repoUrl, 240),
          demoUrl: safeStr(body.demoUrl, 240),
          openRoles: safeArray(body.openRoles, 6, 48),
          members: [user.id],
          applicants: [],
          upvotes: [user.id],
          bookmarks: [],
          featured: false,
          comments: [],
          createdAt: nowIso(),
        };
        db.projects.unshift(project);
        awardXp(db, user.id, XP_RULES.createProject);
        broadcastActivity(db, wsHub, {
          type: 'project',
          actorId: user.id,
          text: `published project "${project.title}"`,
          target: 'projects',
        });
        const enriched = enrichProject(db, project, user.id);
        wsHub.broadcast('project:created', enriched);
        saveDb();
        return sendJson(res, 201, { project: enriched });
      }

      const prjUpvoteMatch = pathname.match(/^\/api\/projects\/([^/]+)\/upvote$/);
      if (method === 'POST' && prjUpvoteMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const project = db.projects.find((p) => p.id === prjUpvoteMatch[1]);
        if (!project) return sendJson(res, 404, { error: 'Project not found' });
        const idx = project.upvotes.indexOf(user.id);
        let upvoted = false;
        if (idx >= 0) project.upvotes.splice(idx, 1);
        else {
          project.upvotes.push(user.id);
          upvoted = true;
          if (project.ownerId !== user.id) awardXp(db, project.ownerId, XP_RULES.receiveUpvote);
        }
        saveDb();
        wsHub.broadcast('project:updated', { id: project.id, upvoteCount: project.upvotes.length });
        return sendJson(res, 200, { upvoted, upvoteCount: project.upvotes.length });
      }

      const prjBookmarkMatch = pathname.match(/^\/api\/projects\/([^/]+)\/bookmark$/);
      if (method === 'POST' && prjBookmarkMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const project = db.projects.find((p) => p.id === prjBookmarkMatch[1]);
        if (!project) return sendJson(res, 404, { error: 'Project not found' });
        const idx = project.bookmarks.indexOf(user.id);
        let bookmarked = false;
        if (idx >= 0) project.bookmarks.splice(idx, 1);
        else {
          project.bookmarks.push(user.id);
          bookmarked = true;
        }
        saveDb();
        return sendJson(res, 200, { bookmarked });
      }

      const prjApplyMatch = pathname.match(/^\/api\/projects\/([^/]+)\/apply$/);
      if (method === 'POST' && prjApplyMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const project = db.projects.find((p) => p.id === prjApplyMatch[1]);
        if (!project) return sendJson(res, 404, { error: 'Project not found' });
        if ((project.members || []).includes(user.id)) return sendJson(res, 400, { error: 'You are already a member of this project.' });
        if ((project.applicants || []).some((a) => a.userId === user.id && a.status === 'pending')) {
          return sendJson(res, 409, { error: 'You already have a pending application.' });
        }
        const body = await readBody(req);
        const role = safeStr(body.role, 60) || (project.openRoles[0] || 'Collaborator');
        const note = safeStr(body.note, 300);
        project.applicants.push({ userId: user.id, role, note, status: 'pending', createdAt: nowIso() });
        createNotification(db, wsHub, project.ownerId, 'project_apply', 'New team application', `${user.name} applied to join "${project.title}" as ${role}.`, 'projects');
        saveDb();
        return sendJson(res, 201, { project: enrichProject(db, project, user.id) });
      }

      const prjApplicantMatch = pathname.match(/^\/api\/projects\/([^/]+)\/applicants\/([^/]+)$/);
      if (method === 'POST' && prjApplicantMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const project = db.projects.find((p) => p.id === prjApplicantMatch[1]);
        if (!project) return sendJson(res, 404, { error: 'Project not found' });
        if (project.ownerId !== user.id && user.role !== 'admin') return sendJson(res, 403, { error: 'Only project owner can review applications.' });
        const applicant = (project.applicants || []).find((a) => a.userId === prjApplicantMatch[2]);
        if (!applicant) return sendJson(res, 404, { error: 'Applicant not found' });
        const body = await readBody(req);
        if (body.action === 'accept') {
          applicant.status = 'accepted';
          if (!project.members.includes(applicant.userId)) project.members.push(applicant.userId);
          createNotification(db, wsHub, applicant.userId, 'project_accepted', 'You joined a project team!', `You were accepted into "${project.title}" as ${applicant.role}.`, 'projects');
        } else {
          applicant.status = 'declined';
          createNotification(db, wsHub, applicant.userId, 'project_declined', 'Project application update', `Your application for "${project.title}" was declined.`, 'projects');
        }
        saveDb();
        return sendJson(res, 200, { project: enrichProject(db, project, user.id) });
      }

      const prjCommentMatch = pathname.match(/^\/api\/projects\/([^/]+)\/comments$/);
      if (method === 'POST' && prjCommentMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const project = db.projects.find((p) => p.id === prjCommentMatch[1]);
        if (!project) return sendJson(res, 404, { error: 'Project not found' });
        const body = await readBody(req);
        const text = safeStr(body.text, 600);
        if (!text) return sendJson(res, 400, { error: 'Comment text required.' });
        project.comments.push({ id: uid('pcm'), userId: user.id, text, createdAt: nowIso() });
        if (project.ownerId !== user.id) {
          createNotification(db, wsHub, project.ownerId, 'project_comment', 'New project feedback', `${user.name} commented on "${project.title}".`, 'projects');
        }
        saveDb();
        return sendJson(res, 201, { project: enrichProject(db, project, user.id) });
      }

      const prjDeleteMatch = pathname.match(/^\/api\/projects\/([^/]+)$/);
      if (method === 'DELETE' && prjDeleteMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const idx = db.projects.findIndex((p) => p.id === prjDeleteMatch[1]);
        if (idx < 0) return sendJson(res, 404, { error: 'Project not found' });
        const project = db.projects[idx];
        if (project.ownerId !== user.id && user.role !== 'admin') return sendJson(res, 403, { error: 'Not authorized.' });
        db.projects.splice(idx, 1);
        if (user.role === 'admin' && project.ownerId !== user.id) {
          pushAuditLog(db, user.id, 'DELETE_PROJECT', project.title, 'Removed during moderation');
        }
        wsHub.broadcast('project:deleted', { id: project.id });
        saveDb();
        return sendJson(res, 200, { ok: true });
      }

      // ---------- Real-Time Messaging ----------
      if (method === 'GET' && pathname === '/api/messages/conversations') {
        const user = requireAuth(req, res);
        if (!user) return;

        const channels = db.channels.map((ch) => {
          const chMsgs = db.messages.filter((m) => m.channelId === ch.id);
          const last = chMsgs[chMsgs.length - 1] || null;
          return {
            ...ch,
            type: 'channel',
            lastMessage: last ? { text: last.text || (last.code ? 'Code snippet' : ''), createdAt: last.createdAt, senderId: last.senderId } : null,
            unreadCount: chMsgs.filter((m) => m.senderId !== user.id && !(m.readBy || []).includes(user.id)).length,
          };
        });

        // Build DM threads for connected users or anyone who has exchanged messages with user
        const peerIds = new Set();
        for (const c of db.connections) {
          if (c.status === 'accepted' && (c.fromId === user.id || c.toId === user.id)) {
            peerIds.add(c.fromId === user.id ? c.toId : c.fromId);
          }
        }
        for (const m of db.messages) {
          if (m.dmKey && (m.senderId === user.id || m.recipientId === user.id)) {
            peerIds.add(m.senderId === user.id ? m.recipientId : m.senderId);
          }
        }

        const directMessages = [...peerIds]
          .map((id) => findUser(db, id))
          .filter((u) => u && !u.suspended)
          .map((peer) => {
            const key = dmKeyFor(user.id, peer.id);
            const thread = db.messages.filter((m) => m.dmKey === key);
            const last = thread[thread.length - 1] || null;
            return {
              id: peer.id,
              type: 'dm',
              peer: {
                id: peer.id,
                name: peer.name,
                role: peer.role,
                company: peer.company,
                batch: peer.batch,
                verified: peer.verified,
                avatarColor: peer.avatarColor,
                online: wsHub.isUserOnline(peer.id),
              },
              lastMessage: last ? { text: last.text || (last.code ? 'Code snippet' : ''), createdAt: last.createdAt, senderId: last.senderId } : null,
              unreadCount: thread.filter((m) => m.recipientId === user.id && !(m.readBy || []).includes(user.id)).length,
            };
          })
          .sort((a, b) => {
            const ta = a.lastMessage ? new Date(a.lastMessage.createdAt).getTime() : 0;
            const tb = b.lastMessage ? new Date(b.lastMessage.createdAt).getTime() : 0;
            return tb - ta || (b.peer.online ? 1 : 0) - (a.peer.online ? 1 : 0);
          });

        return sendJson(res, 200, { channels, directMessages });
      }

      if (method === 'GET' && pathname === '/api/messages/history') {
        const user = requireAuth(req, res);
        if (!user) return;
        const type = url.searchParams.get('type');
        const targetId = url.searchParams.get('targetId');
        if (!type || !targetId) return sendJson(res, 400, { error: 'type and targetId required.' });

        let msgs = [];
        if (type === 'channel') {
          msgs = db.messages.filter((m) => m.channelId === targetId);
        } else {
          const key = dmKeyFor(user.id, targetId);
          msgs = db.messages.filter((m) => m.dmKey === key);
        }

        // Mark as read
        let changed = false;
        for (const m of msgs) {
          if (!Array.isArray(m.readBy)) m.readBy = [];
          if (!m.readBy.includes(user.id)) {
            m.readBy.push(user.id);
            changed = true;
          }
        }
        if (changed) {
          saveDb();
          if (type === 'dm') {
            wsHub.sendToUser(targetId, 'message:read', { byUserId: user.id, peerId: targetId });
          }
        }

        const enriched = msgs.slice(-100).map((m) => {
          const sender = findUser(db, m.senderId);
          return {
            ...m,
            sender: sender ? { id: sender.id, name: sender.name, role: sender.role, verified: sender.verified, avatarColor: sender.avatarColor } : null,
          };
        });
        return sendJson(res, 200, { messages: enriched });
      }

      if (method === 'POST' && pathname === '/api/messages') {
        const user = requireAuth(req, res);
        if (!user) return;
        const body = await readBody(req);
        const type = body.type === 'channel' ? 'channel' : 'dm';
        const targetId = safeStr(body.targetId, 60);
        const text = safeStr(body.text, 2000);
        const code = safeStr(body.code, 4000);
        if (!targetId || (!text && !code)) return sendJson(res, 400, { error: 'Message content required.' });

        if (type === 'channel' && !db.channels.some((c) => c.id === targetId)) {
          return sendJson(res, 404, { error: 'Channel not found.' });
        }
        if (type === 'dm' && !findUser(db, targetId)) {
          return sendJson(res, 404, { error: 'Recipient not found.' });
        }

        const msg = {
          id: uid('msg'),
          channelId: type === 'channel' ? targetId : null,
          dmKey: type === 'dm' ? dmKeyFor(user.id, targetId) : null,
          senderId: user.id,
          recipientId: type === 'dm' ? targetId : null,
          text,
          code,
          reactions: {},
          readBy: [user.id],
          createdAt: nowIso(),
        };
        db.messages.push(msg);
        if (db.messages.length > 2000) db.messages.splice(0, db.messages.length - 2000);

        const enriched = {
          ...msg,
          type,
          targetId,
          sender: { id: user.id, name: user.name, role: user.role, verified: user.verified, avatarColor: user.avatarColor },
        };

        if (type === 'channel') {
          wsHub.broadcast('message:new', enriched);
        } else {
          wsHub.sendToUsers([user.id, targetId], 'message:new', enriched);
          createNotification(db, wsHub, targetId, 'message', `New message from ${user.name}`, text ? text.slice(0, 80) : 'Sent a code snippet', 'messages');
        }
        saveDb();
        return sendJson(res, 201, { message: enriched });
      }

      const msgReactMatch = pathname.match(/^\/api\/messages\/([^/]+)\/react$/);
      if (method === 'POST' && msgReactMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const msg = db.messages.find((m) => m.id === msgReactMatch[1]);
        if (!msg) return sendJson(res, 404, { error: 'Message not found' });
        const body = await readBody(req);
        const emoji = safeStr(body.emoji, 8);
        if (!emoji) return sendJson(res, 400, { error: 'Emoji required' });
        if (!msg.reactions) msg.reactions = {};
        if (!Array.isArray(msg.reactions[emoji])) msg.reactions[emoji] = [];
        const idx = msg.reactions[emoji].indexOf(user.id);
        if (idx >= 0) msg.reactions[emoji].splice(idx, 1);
        else msg.reactions[emoji].push(user.id);
        if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];

        if (msg.channelId) {
          wsHub.broadcast('message:reaction', { id: msg.id, reactions: msg.reactions });
        } else {
          wsHub.sendToUsers([msg.senderId, msg.recipientId], 'message:reaction', { id: msg.id, reactions: msg.reactions });
        }
        saveDb();
        return sendJson(res, 200, { reactions: msg.reactions });
      }

      // ---------- Forums ----------
      if (method === 'GET' && pathname === '/api/forums') {
        const user = requireAuth(req, res);
        if (!user) return;
        const category = url.searchParams.get('category') || '';
        const filter = url.searchParams.get('filter') || 'all';
        const sort = url.searchParams.get('sort') || 'recent';
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();

        let list = db.threads.map((t) => enrichThread(db, t, user.id));
        if (category && category !== 'all') list = list.filter((t) => t.category === category);
        if (filter === 'solved') list = list.filter((t) => Boolean(t.acceptedReplyId));
        if (filter === 'unanswered') list = list.filter((t) => t.replyCount === 0);
        if (filter === 'pinned') list = list.filter((t) => t.pinned);
        if (q) {
          list = list.filter((t) => [t.title, t.body, ...(t.tags || [])].join(' ').toLowerCase().includes(q));
        }

        list.sort((a, b) => {
          if (a.pinned !== b.pinned) return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0);
          if (sort === 'votes') return b.upvoteCount - a.upvoteCount;
          if (sort === 'discussed') return b.replyCount - a.replyCount;
          return new Date(b.createdAt) - new Date(a.createdAt);
        });
        return sendJson(res, 200, { threads: list });
      }

      if (method === 'POST' && pathname === '/api/forums') {
        const user = requireAuth(req, res);
        if (!user) return;
        const body = await readBody(req);
        const title = safeStr(body.title, 150);
        const text = safeStr(body.body, 3000);
        if (!title || !text) return sendJson(res, 400, { error: 'Title and content are required.' });
        const category = FORUM_CATEGORIES.includes(body.category) ? body.category : 'Academics';
        const mode = body.mode === 'discussion' ? 'discussion' : 'question';

        const thread = {
          id: uid('thr'),
          title,
          body: text,
          category,
          mode,
          authorId: user.id,
          tags: safeArray(body.tags, 6, 24),
          code: safeStr(body.code, 4000),
          pinned: false,
          locked: false,
          acceptedReplyId: null,
          upvotes: [user.id],
          replies: [],
          createdAt: nowIso(),
        };
        db.threads.unshift(thread);
        awardXp(db, user.id, XP_RULES.createThread);
        const enriched = enrichThread(db, thread, user.id);
        broadcastActivity(db, wsHub, { type: 'forum', actorId: user.id, text: `started a thread: "${title}"`, target: 'forums' });
        wsHub.broadcast('forum:updated', { threadId: thread.id, action: 'created' });
        saveDb();
        return sendJson(res, 201, { thread: enriched });
      }

      const thrReplyMatch = pathname.match(/^\/api\/forums\/([^/]+)\/replies$/);
      if (method === 'POST' && thrReplyMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const thread = db.threads.find((t) => t.id === thrReplyMatch[1]);
        if (!thread) return sendJson(res, 404, { error: 'Thread not found' });
        if (thread.locked && user.role !== 'admin') return sendJson(res, 403, { error: 'This thread is locked.' });
        const body = await readBody(req);
        const text = safeStr(body.text, 2500);
        const code = safeStr(body.code, 4000);
        if (!text && !code) return sendJson(res, 400, { error: 'Reply content required.' });

        const reply = { id: uid('rep'), authorId: user.id, text, code, upvotes: [], createdAt: nowIso() };
        thread.replies.push(reply);
        awardXp(db, user.id, XP_RULES.createReply);
        if (thread.authorId !== user.id) {
          createNotification(db, wsHub, thread.authorId, 'forum_reply', `${user.name} replied to your thread`, thread.title, 'forums');
        }
        wsHub.broadcast('forum:updated', { threadId: thread.id, action: 'replied' });
        saveDb();
        return sendJson(res, 201, { thread: enrichThread(db, thread, user.id) });
      }

      const thrUpvoteMatch = pathname.match(/^\/api\/forums\/([^/]+)\/upvote$/);
      if (method === 'POST' && thrUpvoteMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const thread = db.threads.find((t) => t.id === thrUpvoteMatch[1]);
        if (!thread) return sendJson(res, 404, { error: 'Thread not found' });
        const idx = thread.upvotes.indexOf(user.id);
        let upvoted = false;
        if (idx >= 0) thread.upvotes.splice(idx, 1);
        else {
          thread.upvotes.push(user.id);
          upvoted = true;
          if (thread.authorId !== user.id) awardXp(db, thread.authorId, XP_RULES.receiveUpvote);
        }
        wsHub.broadcast('forum:updated', { threadId: thread.id, action: 'upvoted' });
        saveDb();
        return sendJson(res, 200, { upvoted, upvoteCount: thread.upvotes.length });
      }

      const thrAcceptMatch = pathname.match(/^\/api\/forums\/([^/]+)\/accept$/);
      if (method === 'POST' && thrAcceptMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const thread = db.threads.find((t) => t.id === thrAcceptMatch[1]);
        if (!thread) return sendJson(res, 404, { error: 'Thread not found' });
        if (thread.authorId !== user.id && user.role !== 'admin') {
          return sendJson(res, 403, { error: 'Only the thread author or admin can mark a solution.' });
        }
        const body = await readBody(req);
        const replyId = safeStr(body.replyId, 60);
        const reply = (thread.replies || []).find((r) => r.id === replyId);
        if (!reply) return sendJson(res, 404, { error: 'Reply not found' });

        if (thread.acceptedReplyId === replyId) {
          thread.acceptedReplyId = null;
        } else {
          thread.acceptedReplyId = replyId;
          if (reply.authorId !== user.id) {
            awardXp(db, reply.authorId, XP_RULES.acceptedAnswer);
            createNotification(db, wsHub, reply.authorId, 'forum_accepted', 'Your answer was accepted! (+50 XP)', thread.title, 'forums');
          }
          broadcastActivity(db, wsHub, { type: 'forum', actorId: reply.authorId, text: `earned an accepted solution on "${thread.title}"`, target: 'forums' });
        }
        wsHub.broadcast('forum:updated', { threadId: thread.id, action: 'accepted' });
        saveDb();
        return sendJson(res, 200, { thread: enrichThread(db, thread, user.id) });
      }

      const thrDeleteMatch = pathname.match(/^\/api\/forums\/([^/]+)$/);
      if (method === 'DELETE' && thrDeleteMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const idx = db.threads.findIndex((t) => t.id === thrDeleteMatch[1]);
        if (idx < 0) return sendJson(res, 404, { error: 'Thread not found' });
        const thread = db.threads[idx];
        if (thread.authorId !== user.id && user.role !== 'admin') return sendJson(res, 403, { error: 'Not authorized.' });
        db.threads.splice(idx, 1);
        if (user.role === 'admin' && thread.authorId !== user.id) {
          pushAuditLog(db, user.id, 'DELETE_THREAD', thread.title, 'Removed by moderator');
        }
        wsHub.broadcast('forum:updated', { threadId: thread.id, action: 'deleted' });
        saveDb();
        return sendJson(res, 200, { ok: true });
      }

      // ---------- Notifications ----------
      if (method === 'GET' && pathname === '/api/notifications') {
        const user = requireAuth(req, res);
        if (!user) return;
        const items = db.notifications.filter((n) => n.userId === user.id).slice(0, 60);
        return sendJson(res, 200, { notifications: items, unreadCount: items.filter((n) => !n.read).length });
      }

      if (method === 'POST' && pathname === '/api/notifications/read-all') {
        const user = requireAuth(req, res);
        if (!user) return;
        for (const n of db.notifications) {
          if (n.userId === user.id) n.read = true;
        }
        saveDb();
        return sendJson(res, 200, { ok: true });
      }

      const ntfReadMatch = pathname.match(/^\/api\/notifications\/([^/]+)\/read$/);
      if (method === 'POST' && ntfReadMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const ntf = db.notifications.find((n) => n.id === ntfReadMatch[1] && n.userId === user.id);
        if (!ntf) return sendJson(res, 404, { error: 'Notification not found' });
        ntf.read = true;
        saveDb();
        return sendJson(res, 200, { ok: true });
      }

      // ---------- Mentorship Office Hours ----------
      if (method === 'GET' && pathname === '/api/mentorship/slots') {
        const user = requireAuth(req, res);
        if (!user) return;
        const slots = db.mentorshipSlots
          .map((s) => {
            const mentor = findUser(db, s.mentorId);
            const student = s.bookedBy ? findUser(db, s.bookedBy) : null;
            return {
              ...s,
              mentor: mentor ? { id: mentor.id, name: mentor.name, company: mentor.company, batch: mentor.batch, verified: mentor.verified, role: mentor.role, avatarColor: mentor.avatarColor, online: wsHub.isUserOnline(mentor.id) } : null,
              student: student ? { id: student.id, name: student.name, batch: student.batch, avatarColor: student.avatarColor } : null,
            };
          })
          .sort((a, b) => new Date(a.dateTime) - new Date(b.dateTime));
        return sendJson(res, 200, { slots });
      }

      if (method === 'POST' && pathname === '/api/mentorship/slots') {
        const user = requireAuth(req, res);
        if (!user) return;
        if (user.role !== 'alumni' && user.role !== 'admin') {
          return sendJson(res, 403, { error: 'Only alumni or faculty can host mentorship office hours.' });
        }
        const body = await readBody(req);
        const title = safeStr(body.title, 100);
        const topic = safeStr(body.topic, 40) || 'Career Prep';
        const description = safeStr(body.description, 400);
        const dateTime = body.dateTime ? new Date(body.dateTime).toISOString() : new Date(Date.now() + 86400000 * 2).toISOString();
        const durationMinutes = Math.min(90, Math.max(15, Number(body.durationMinutes) || 30));
        if (!title) return sendJson(res, 400, { error: 'Slot title is required.' });

        const slot = {
          id: uid('mns'),
          mentorId: user.id,
          title,
          topic,
          description,
          dateTime,
          durationMinutes,
          meetingLink: safeStr(body.meetingLink, 200) || `https://meet.cse-portal.example/${user.id}-${Date.now().toString(36)}`,
          status: 'available',
          bookedBy: null,
          studentNote: '',
          createdAt: nowIso(),
        };
        db.mentorshipSlots.unshift(slot);
        awardXp(db, user.id, XP_RULES.offerMentorship);
        broadcastActivity(db, wsHub, { type: 'mentorship', actorId: user.id, text: `opened office hour slot: "${title}"`, target: 'mentorship' });
        wsHub.broadcast('mentorship:updated', { slotId: slot.id });
        saveDb();
        return sendJson(res, 201, { slot });
      }

      const slotBookMatch = pathname.match(/^\/api\/mentorship\/slots\/([^/]+)\/book$/);
      if (method === 'POST' && slotBookMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const slot = db.mentorshipSlots.find((s) => s.id === slotBookMatch[1]);
        if (!slot) return sendJson(res, 404, { error: 'Slot not found' });
        if (slot.mentorId === user.id) return sendJson(res, 400, { error: 'You cannot book your own office hour.' });
        if (slot.status !== 'available') return sendJson(res, 409, { error: 'This slot is no longer available.' });
        const body = await readBody(req);
        slot.status = 'booked';
        slot.bookedBy = user.id;
        slot.studentNote = safeStr(body.note, 300);
        createNotification(db, wsHub, slot.mentorId, 'mentorship', 'Office hour booked!', `${user.name} booked "${slot.title}".`, 'mentorship');
        wsHub.broadcast('mentorship:updated', { slotId: slot.id });
        saveDb();
        return sendJson(res, 200, { slot });
      }

      const slotCancelMatch = pathname.match(/^\/api\/mentorship\/slots\/([^/]+)\/cancel$/);
      if (method === 'POST' && slotCancelMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const slot = db.mentorshipSlots.find((s) => s.id === slotCancelMatch[1]);
        if (!slot) return sendJson(res, 404, { error: 'Slot not found' });
        if (slot.bookedBy !== user.id && slot.mentorId !== user.id && user.role !== 'admin') {
          return sendJson(res, 403, { error: 'Not authorized.' });
        }
        const prevStudent = slot.bookedBy;
        slot.status = 'available';
        slot.bookedBy = null;
        slot.studentNote = '';
        if (prevStudent && prevStudent !== user.id) {
          createNotification(db, wsHub, prevStudent, 'mentorship', 'Mentorship slot updated', `"${slot.title}" booking was released.`, 'mentorship');
        }
        wsHub.broadcast('mentorship:updated', { slotId: slot.id });
        saveDb();
        return sendJson(res, 200, { slot });
      }

      const slotCompleteMatch = pathname.match(/^\/api\/mentorship\/slots\/([^/]+)\/complete$/);
      if (method === 'POST' && slotCompleteMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const slot = db.mentorshipSlots.find((s) => s.id === slotCompleteMatch[1]);
        if (!slot) return sendJson(res, 404, { error: 'Slot not found' });
        if (slot.mentorId !== user.id && user.role !== 'admin') return sendJson(res, 403, { error: 'Only mentor can mark completed.' });
        slot.status = 'completed';
        awardXp(db, slot.mentorId, XP_RULES.completeMentorship);
        wsHub.broadcast('mentorship:updated', { slotId: slot.id });
        saveDb();
        return sendJson(res, 200, { slot });
      }

      // ---------- Job & Internship Referral Board ----------
      if (method === 'GET' && pathname === '/api/referrals') {
        const user = requireAuth(req, res);
        if (!user) return;
        const list = db.referrals.map((r) => {
          const poster = findUser(db, r.posterId);
          const requests = db.referralRequests
            .filter((rq) => rq.referralId === r.id)
            .map((rq) => {
              const student = findUser(db, rq.studentId);
              return {
                ...rq,
                student: student ? { id: student.id, name: student.name, batch: student.batch, skills: student.skills, avatarColor: student.avatarColor } : null,
              };
            });
          const myRequest = requests.find((rq) => rq.studentId === user.id) || null;
          return {
            ...r,
            poster: poster ? { id: poster.id, name: poster.name, company: poster.company, verified: poster.verified, avatarColor: poster.avatarColor } : null,
            myRequest,
            requests: r.posterId === user.id || user.role === 'admin' ? requests : [],
            requestCount: requests.length,
          };
        });
        return sendJson(res, 200, { referrals: list });
      }

      if (method === 'POST' && pathname === '/api/referrals') {
        const user = requireAuth(req, res);
        if (!user) return;
        if (user.role !== 'alumni' && user.role !== 'admin') {
          return sendJson(res, 403, { error: 'Only alumni or faculty can post referrals.' });
        }
        const body = await readBody(req);
        const company = safeStr(body.company, 80);
        const role = safeStr(body.role, 120);
        if (!company || !role) return sendJson(res, 400, { error: 'Company and role are required.' });
        const ref = {
          id: uid('ref'),
          posterId: user.id,
          company,
          role,
          location: safeStr(body.location, 80) || 'Remote / Hybrid',
          type: safeStr(body.type, 40) || 'Internship',
          techStack: safeArray(body.techStack, 8, 28),
          totalSlots: Math.min(20, Math.max(1, Number(body.totalSlots) || 3)),
          usedSlots: 0,
          description: safeStr(body.description, 600),
          deadline: body.deadline ? new Date(body.deadline).toISOString() : new Date(Date.now() + 86400000 * 14).toISOString(),
          status: 'open',
          createdAt: nowIso(),
        };
        db.referrals.unshift(ref);
        awardXp(db, user.id, XP_RULES.postReferral);
        broadcastActivity(db, wsHub, { type: 'referral', actorId: user.id, text: `posted a referral for ${role} at ${company}`, target: 'referrals' });
        wsHub.broadcast('referrals:updated', { referralId: ref.id });
        saveDb();
        return sendJson(res, 201, { referral: ref });
      }

      const refApplyMatch = pathname.match(/^\/api\/referrals\/([^/]+)\/request$/);
      if (method === 'POST' && refApplyMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const ref = db.referrals.find((r) => r.id === refApplyMatch[1]);
        if (!ref) return sendJson(res, 404, { error: 'Referral not found' });
        if (ref.posterId === user.id) return sendJson(res, 400, { error: 'Cannot request your own referral.' });
        if (ref.status !== 'open' || ref.usedSlots >= ref.totalSlots) {
          return sendJson(res, 409, { error: 'All referral slots are filled.' });
        }
        if (db.referralRequests.some((rq) => rq.referralId === ref.id && rq.studentId === user.id)) {
          return sendJson(res, 409, { error: 'You already requested this referral.' });
        }
        const body = await readBody(req);
        const pitch = safeStr(body.pitch, 500);
        const resumeUrl = safeStr(body.resumeUrl, 240);
        if (!pitch) return sendJson(res, 400, { error: 'Please include a brief pitch.' });
        const rq = { id: uid('rrq'), referralId: ref.id, studentId: user.id, pitch, resumeUrl, status: 'pending', createdAt: nowIso(), updatedAt: nowIso() };
        db.referralRequests.unshift(rq);
        createNotification(db, wsHub, ref.posterId, 'referral', 'New referral request', `${user.name} requested a referral for ${ref.role} at ${ref.company}.`, 'referrals');
        wsHub.broadcast('referrals:updated', { referralId: ref.id });
        saveDb();
        return sendJson(res, 201, { request: rq });
      }

      const refStatusMatch = pathname.match(/^\/api\/referrals\/requests\/([^/]+)$/);
      if (method === 'POST' && refStatusMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const rq = db.referralRequests.find((x) => x.id === refStatusMatch[1]);
        if (!rq) return sendJson(res, 404, { error: 'Referral request not found' });
        const ref = db.referrals.find((r) => r.id === rq.referralId);
        if (!ref) return sendJson(res, 404, { error: 'Referral not found' });
        if (ref.posterId !== user.id && user.role !== 'admin') return sendJson(res, 403, { error: 'Not authorized.' });
        const body = await readBody(req);
        const status = ['pending', 'referred', 'closed'].includes(body.status) ? body.status : 'referred';
        const prev = rq.status;
        rq.status = status;
        rq.updatedAt = nowIso();
        if (prev !== 'referred' && status === 'referred') {
          ref.usedSlots = Math.min(ref.totalSlots, (ref.usedSlots || 0) + 1);
          if (ref.usedSlots >= ref.totalSlots) ref.status = 'filled';
          awardXp(db, ref.posterId, XP_RULES.referStudent);
          createNotification(db, wsHub, rq.studentId, 'referral', `Referred to ${ref.company}! 🎉`, `${user.name} referred you for ${ref.role}. Check your email soon!`, 'referrals');
        } else if (prev === 'referred' && status !== 'referred') {
          ref.usedSlots = Math.max(0, (ref.usedSlots || 1) - 1);
          ref.status = 'open';
        }
        wsHub.broadcast('referrals:updated', { referralId: ref.id });
        saveDb();
        return sendJson(res, 200, { request: rq, referral: ref });
      }

      // ---------- Live Study / Pomodoro Rooms ----------
      if (method === 'GET' && pathname === '/api/study-rooms') {
        const user = requireAuth(req, res);
        if (!user) return;
        return sendJson(res, 200, { rooms: db.studyRooms.map((r) => enrichRoom(db, r)) });
      }

      const roomJoinMatch = pathname.match(/^\/api\/study-rooms\/([^/]+)\/join$/);
      if (method === 'POST' && roomJoinMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const room = db.studyRooms.find((r) => r.id === roomJoinMatch[1]);
        if (!room) return sendJson(res, 404, { error: 'Room not found' });
        for (const r of db.studyRooms) {
          r.participants = (r.participants || []).filter((id) => id !== user.id);
        }
        room.participants.push(user.id);
        wsHub.broadcast('study_rooms:updated', { rooms: db.studyRooms.map((r) => enrichRoom(db, r)) });
        saveDb();
        return sendJson(res, 200, { room: enrichRoom(db, room) });
      }

      const roomLeaveMatch = pathname.match(/^\/api\/study-rooms\/([^/]+)\/leave$/);
      if (method === 'POST' && roomLeaveMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const room = db.studyRooms.find((r) => r.id === roomLeaveMatch[1]);
        if (!room) return sendJson(res, 404, { error: 'Room not found' });
        room.participants = (room.participants || []).filter((id) => id !== user.id);
        wsHub.broadcast('study_rooms:updated', { rooms: db.studyRooms.map((r) => enrichRoom(db, r)) });
        saveDb();
        return sendJson(res, 200, { room: enrichRoom(db, room) });
      }

      const roomTimerMatch = pathname.match(/^\/api\/study-rooms\/([^/]+)\/timer$/);
      if (method === 'POST' && roomTimerMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const room = db.studyRooms.find((r) => r.id === roomTimerMatch[1]);
        if (!room) return sendJson(res, 404, { error: 'Room not found' });
        const body = await readBody(req);
        const action = body.action;
        const remaining = getEffectiveRemaining(room.timer);

        if (action === 'start') {
          room.timer.running = true;
          room.timer.remainingSec = remaining > 0 ? remaining : room.timer.durationSec;
          room.timer.startedAt = Date.now();
          room.timer.updatedBy = user.id;
        } else if (action === 'pause') {
          room.timer.running = false;
          room.timer.remainingSec = remaining;
          room.timer.startedAt = null;
          room.timer.updatedBy = user.id;
        } else if (action === 'reset') {
          const mode = body.mode === 'break' ? 'break' : 'focus';
          const dur = mode === 'break' ? 300 : 1500;
          room.timer = { mode, durationSec: dur, remainingSec: dur, running: false, startedAt: null, updatedBy: user.id };
        }
        wsHub.broadcast('study_rooms:updated', { rooms: db.studyRooms.map((r) => enrichRoom(db, r)) });
        saveDb();
        return sendJson(res, 200, { room: enrichRoom(db, room) });
      }

      const roomMsgMatch = pathname.match(/^\/api\/study-rooms\/([^/]+)\/messages$/);
      if (method === 'POST' && roomMsgMatch) {
        const user = requireAuth(req, res);
        if (!user) return;
        const room = db.studyRooms.find((r) => r.id === roomMsgMatch[1]);
        if (!room) return sendJson(res, 404, { error: 'Room not found' });
        const body = await readBody(req);
        const text = safeStr(body.text, 500);
        if (!text) return sendJson(res, 400, { error: 'Message required.' });
        room.messages.push({ id: uid('sm'), userId: user.id, text, createdAt: nowIso() });
        if (room.messages.length > 60) room.messages.shift();
        wsHub.broadcast('study_rooms:updated', { rooms: db.studyRooms.map((r) => enrichRoom(db, r)) });
        saveDb();
        return sendJson(res, 201, { room: enrichRoom(db, room) });
      }

      // ---------- Global Search (Command Palette) ----------
      if (method === 'GET' && pathname === '/api/search') {
        const user = requireAuth(req, res);
        if (!user) return;
        const q = (url.searchParams.get('q') || '').trim().toLowerCase();
        if (!q) return sendJson(res, 200, { users: [], projects: [], threads: [], referrals: [] });
        return sendJson(res, 200, {
          users: db.users
            .filter((u) => !u.suspended && [u.name, u.company, u.track, ...(u.skills || [])].join(' ').toLowerCase().includes(q))
            .slice(0, 5)
            .map((u) => ({ id: u.id, name: u.name, role: u.role, company: u.company, avatarColor: u.avatarColor, verified: u.verified })),
          projects: db.projects
            .filter((p) => [p.title, p.category, ...(p.techStack || [])].join(' ').toLowerCase().includes(q))
            .slice(0, 5)
            .map((p) => ({ id: p.id, title: p.title, category: p.category, status: p.status })),
          threads: db.threads
            .filter((t) => [t.title, t.category, ...(t.tags || [])].join(' ').toLowerCase().includes(q))
            .slice(0, 5)
            .map((t) => ({ id: t.id, title: t.title, category: t.category })),
          referrals: db.referrals
            .filter((r) => [r.company, r.role, ...(r.techStack || [])].join(' ').toLowerCase().includes(q))
            .slice(0, 4)
            .map((r) => ({ id: r.id, company: r.company, role: r.role })),
        });
      }

      // ---------- Admin Module ----------
      if (method === 'GET' && pathname === '/api/admin/overview') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const roleCounts = { student: 0, alumni: 0, admin: 0 };
        for (const u of db.users) roleCounts[u.role] = (roleCounts[u.role] || 0) + 1;

        const categoryCounts = {};
        for (const p of db.projects) categoryCounts[p.category] = (categoryCounts[p.category] || 0) + 1;

        const pendingAlumni = db.users
          .filter((u) => u.role === 'alumni' && u.verificationStatus === 'pending')
          .map((u) => sanitizeUser(u, admin.id));

        const users = db.users.map((u) => ({
          ...sanitizeUser(u, admin.id),
          online: wsHub.isUserOnline(u.id),
        }));

        const weeklyActivity = [
          { day: 'Mon', count: 14 },
          { day: 'Tue', count: 22 },
          { day: 'Wed', count: 19 },
          { day: 'Thu', count: 29 },
          { day: 'Fri', count: 35 },
          { day: 'Sat', count: 24 },
          { day: 'Sun', count: Math.max(18, db.messages.length + db.projects.length) },
        ];

        return sendJson(res, 200, {
          metrics: {
            totalUsers: db.users.length,
            onlineUsers: wsHub.getOnlineUserIds().length,
            wsConnections: wsHub.getConnectionCount(),
            pendingAlumniCount: pendingAlumni.length,
            totalProjects: db.projects.length,
            totalThreads: db.threads.length,
            totalMessages: db.messages.length,
            totalReferrals: db.referrals.length,
            totalMentorship: db.mentorshipSlots.length,
          },
          roleCounts,
          categoryCounts,
          weeklyActivity,
          pendingAlumni,
          users,
          announcements: db.announcements.slice(0, 10),
          auditLogs: db.auditLogs.slice(0, 60),
        });
      }

      const verifyMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/verify$/);
      if (method === 'POST' && verifyMatch) {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const target = findUser(db, verifyMatch[1]);
        if (!target) return sendJson(res, 404, { error: 'User not found' });
        const body = await readBody(req);
        if (body.action === 'approve') {
          target.verified = true;
          target.verificationStatus = 'approved';
          if (!target.badges.includes('Verified Alumni')) target.badges.push('Verified Alumni');
          awardXp(db, target.id, 50);
          createNotification(db, wsHub, target.id, 'verified', 'You are now a Verified Alumnus! ✓', 'Your alumni badge is active across CSE Networking Portal.', 'dashboard');
          pushAuditLog(db, admin.id, 'VERIFY_ALUMNI', target.name, 'Approved Verified Alumni status');
        } else {
          target.verified = false;
          target.verificationStatus = 'rejected';
          createNotification(db, wsHub, target.id, 'verified', 'Alumni verification update', 'Please update your batch & company info and contact admin.', 'dashboard');
          pushAuditLog(db, admin.id, 'REJECT_ALUMNI', target.name, 'Rejected verification request');
        }
        wsHub.broadcast('user:updated', { id: target.id, verified: target.verified });
        wsHub.broadcastToAdmins('admin:queue_updated', {});
        saveDb();
        return sendJson(res, 200, { user: sanitizeUser(target, admin.id) });
      }

      const suspendMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/suspend$/);
      if (method === 'POST' && suspendMatch) {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const target = findUser(db, suspendMatch[1]);
        if (!target) return sendJson(res, 404, { error: 'User not found' });
        if (target.id === admin.id) return sendJson(res, 400, { error: 'Cannot suspend your own admin account.' });
        target.suspended = !target.suspended;
        pushAuditLog(db, admin.id, target.suspended ? 'SUSPEND_USER' : 'UNSUSPEND_USER', target.name, `Email: ${target.email}`);
        saveDb();
        return sendJson(res, 200, { user: sanitizeUser(target, admin.id) });
      }

      const roleChangeMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/role$/);
      if (method === 'POST' && roleChangeMatch) {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const target = findUser(db, roleChangeMatch[1]);
        if (!target) return sendJson(res, 404, { error: 'User not found' });
        const body = await readBody(req);
        if (!['student', 'alumni', 'admin'].includes(body.role)) return sendJson(res, 400, { error: 'Invalid role.' });
        const prev = target.role;
        target.role = body.role;
        if (body.role === 'admin' || body.role === 'student') target.verified = true;
        pushAuditLog(db, admin.id, 'CHANGE_ROLE', target.name, `${prev} -> ${body.role}`);
        saveDb();
        return sendJson(res, 200, { user: sanitizeUser(target, admin.id) });
      }

      const prjFeatureMatch = pathname.match(/^\/api\/admin\/projects\/([^/]+)\/feature$/);
      if (method === 'POST' && prjFeatureMatch) {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const project = db.projects.find((p) => p.id === prjFeatureMatch[1]);
        if (!project) return sendJson(res, 404, { error: 'Project not found' });
        project.featured = !project.featured;
        pushAuditLog(db, admin.id, project.featured ? 'FEATURE_PROJECT' : 'UNFEATURE_PROJECT', project.title, 'Updated showcase status');
        wsHub.broadcast('project:updated', { id: project.id, featured: project.featured });
        saveDb();
        return sendJson(res, 200, { project });
      }

      const thrModMatch = pathname.match(/^\/api\/admin\/forums\/([^/]+)\/moderate$/);
      if (method === 'POST' && thrModMatch) {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const thread = db.threads.find((t) => t.id === thrModMatch[1]);
        if (!thread) return sendJson(res, 404, { error: 'Thread not found' });
        const body = await readBody(req);
        if (body.toggle === 'pin') {
          thread.pinned = !thread.pinned;
          pushAuditLog(db, admin.id, thread.pinned ? 'PIN_THREAD' : 'UNPIN_THREAD', thread.title, '');
        }
        if (body.toggle === 'lock') {
          thread.locked = !thread.locked;
          pushAuditLog(db, admin.id, thread.locked ? 'LOCK_THREAD' : 'UNLOCK_THREAD', thread.title, '');
        }
        wsHub.broadcast('forum:updated', { threadId: thread.id, action: 'moderated' });
        saveDb();
        return sendJson(res, 200, { thread });
      }

      if (method === 'POST' && pathname === '/api/admin/broadcast') {
        const admin = requireAdmin(req, res);
        if (!admin) return;
        const body = await readBody(req);
        const title = safeStr(body.title, 120);
        const message = safeStr(body.body, 500);
        const severity = ['info', 'success', 'warning'].includes(body.severity) ? body.severity : 'info';
        if (!title || !message) return sendJson(res, 400, { error: 'Title and message are required.' });

        const ann = { id: uid('ann'), authorId: admin.id, title, body: message, severity, createdAt: nowIso() };
        db.announcements.unshift(ann);
        for (const u of db.users) {
          if (!u.suspended) {
            createNotification(db, wsHub, u.id, 'announcement', `📢 ${title}`, message, 'dashboard');
          }
        }
        wsHub.broadcast('announcement:new', ann);
        pushAuditLog(db, admin.id, 'BROADCAST', 'All Users', title);
        saveDb();
        return sendJson(res, 201, { announcement: ann });
      }

      return sendJson(res, 404, { error: `Unknown endpoint: ${method} ${pathname}` });
    } catch (err) {
      console.error('[api]', method, pathname, err);
      return sendJson(res, 500, { error: err.message || 'Internal server error' });
    }
  };
}

module.exports = { createApiHandler };
