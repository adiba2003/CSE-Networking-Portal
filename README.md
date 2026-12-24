# CSE Networking Portal — Real-Time Campus Networking Platform

> **Live Demo:** [https://cse-networking-portal.vercel.app/](https://cse-networking-portal.vercel.app/)

A full-stack, **zero-dependency**, real-time **CSE Campus Networking Portal** for Students, Alumni, and Faculty Administrators — powered by a pure Node.js HTTP server, a custom **RFC 6455 WebSocket engine**, salted `scrypt` password hashing, HMAC-SHA256 JWT authentication, and atomic persistent storage.

---

## Core Modules

1. **Authentication & Role-Based Access (`student` / `alumni` / `admin`)**
   - Registration & login with salted `crypto.scryptSync` password hashing and signed JWT sessions
   - Alumni verification queue (granting a Verified Alumni badge across the portal)
   - Profile editing, skill tags, social links, and password updates

2. **Dashboard & Live Campus Pulse**
   - Real-time KPI cards (Online Now, Active Projects, My Network, Live Study Rooms)
   - WebSocket-pushed campus activity stream & live broadcast banner
   - Smart **Skill-Match Recommendations** (Jaccard skill overlap + cross-role mentorship boost)

3. **Projects Hub & Team Finder**
   - Publish, search, filter, upvote, and bookmark campus projects
   - List open roles; students apply directly and owners accept/decline live with notifications
   - Project detail modal with live feedback & code-review comment thread

4. **Connections & Campus Directory**
   - Discover students, verified alumni, and faculty with batch/role/skill filters
   - Real-time online presence dots powered by WebSocket heartbeats
   - Connection requests, accept/decline/remove, and skill endorsements

5. **Real-Time Messaging (WebSocket)**
   - Direct Messages (1-on-1) + topic channels (`#general-cse`, `#placement-prep`, `#ai-research-lab`, `#hackathon-hub`)
   - Instant delivery, **typing indicators**, **read receipts** (✓✓), emoji reactions, and **code snippet sharing** with one-click Copy

6. **Technical Forums & Q&A**
   - Categorized threads with Question/Discussion mode, tags, and code blocks
   - Upvotes, real-time replies, **Accepted Solution (+50 XP)**, plus admin Pin/Lock/Delete controls

7. **Notifications Center**
   - Real-time toast popups, sidebar/header unread badges, optional Web Audio chime toggle, and mark-read actions

8. **Admin Command Center**
   - Inline SVG analytics (Weekly Engagement bar chart, Role Distribution donut, Project Category breakdown)
   - Alumni Verification Queue, User Management (role changes / suspend / restore)
   - **Live Broadcast Announcements** pushed to every online user over WebSocket
   - Full timestamped **System Audit Log**

---

## Unique Standout Features

- **Mentorship & Live Office Hours** — Alumni host weekly 1-on-1 slots (System Design, Resume Review, Grad School, Cybersecurity); students book with discussion notes and meeting links.
- **Job & Internship Referral Board** — Verified alumni post opportunities with live referral quota progress bars; students pitch and track live status (`pending` → `referred` / `closed`).
- **Interactive Campus Skill Graph** — Force-directed HTML5 Canvas network connecting students, alumni, connections, and shared skills. Drag nodes, toggle skill clusters, hover to trace paths, or click any member to inspect their profile.
- **Live Study & Pomodoro Rooms** — Collaborative focus rooms (`DSA Grind Room`, `Thesis Writing Sprint`, `Full-Stack Build Lab`) with WebSocket-synchronized timers and live check-in chat.
- **Reputation XP & Campus Leaderboard** — Automatic XP & badges earned for shipping projects, accepted forum answers, mentorship, referrals, and peer skill endorsements.
- **Global Quick Search (`Ctrl + K`)** — Instant command palette spanning members, projects, forum threads, and referrals.
- **Dark / Light Theme Toggle** — Sleek Obsidian Dark (default) and crisp Light mode persisted in `localStorage`.

---

## Quick Start

No `npm install` or external database required! Just Node.js 18+.

```powershell
cd "c:\Users\Adibau\OneDrive\Desktop\prompt\cse-networking-portal"
node server.js
```

Then open **http://127.0.0.1:3000** in your browser.

### Admin Login & Setup

There is no public demo login UI. Administrators sign in through the normal **Sign In** form with their admin credentials:

- **Default initial admin (first run):** `admin@cse.campus.edu` / `admin123`
- **Custom admin on first run (recommended):** set environment variables before starting the server with a fresh database:

```powershell
$env:ADMIN_EMAIL="you@university.edu"
$env:ADMIN_PASSWORD="your-strong-password"
node server.js
```

Once logged in as Admin, you can promote any registered user to `admin` directly from **Admin Console → User Management**.

### Useful Commands

```powershell
npm start        # Run the server
npm run dev      # Run with auto-reload (Node watch mode)
npm run reset-db # Reset data/db.json back to fresh seed data
```

---

## Project Structure

```text
cse-networking-portal/
├── server.js            # HTTP server, static file handler, WebSocket attach
├── package.json         # Scripts and metadata (zero external dependencies)
├── src/
│   ├── config.js        # Port, paths, categories, XP rules
│   ├── auth.js          # scrypt hashing & HMAC-SHA256 JWT utilities
│   ├── db.js            # Atomic JSON database with activity & audit helpers
│   ├── ws.js            # Pure Node.js RFC 6455 WebSocket hub
│   ├── seed.js          # Realistic CSE campus initial dataset
│   └── routes.js        # Full REST API + real-time WS event broadcasting
└── public/
    ├── index.html       # SPA shell
    ├── css/styles.css   # Design system (dark/light themes, responsive UI)
    └── js/
        ├── icons.js     # Inline SVG icon registry
        ├── api.js       # REST client, toast, sound & modal helpers
        ├── ws-client.js # Auto-reconnecting WebSocket client
        ├── views-core.js
        ├── views-social.js
        ├── views-unique.js
        ├── views-admin.js
        └── app.js       # Shell, auth views, routing, Ctrl+K palette
```
