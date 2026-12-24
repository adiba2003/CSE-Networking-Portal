(function () {
  const App = {
    state: {
      user: null,
      view: 'dashboard',
      counters: { unreadNotifications: 0, unreadMessages: 0, pendingIncoming: 0, pendingAlumni: 0 },
      onlineUserIds: [],
      meta: {},
      wsConnected: false,
      authMode: 'login',
    },

    async init() {
      this.bindGlobalShortcuts();
      this.bindWsEvents();

      if (API.getToken()) {
        try {
          await this.refreshMe();
          this.renderShell();
          WSClient.connect();
          this.navigate('dashboard');
          return;
        } catch {
          API.setToken('');
        }
      }
      this.renderAuth();
    },

    async refreshMe() {
      const data = await API.get('/api/auth/me');
      this.state.user = data.user;
      this.state.counters = data.counters || this.state.counters;
      this.state.onlineUserIds = data.onlineUserIds || [];
      this.state.meta = data.meta || this.state.meta;
      this.updateBadges();
      this.updateSidebarUser();
    },

    bindWsEvents() {
      WSClient.on('status', ({ connected, mode }) => {
        this.state.wsConnected = connected;
        const pill = document.getElementById('ws-status-pill');
        if (pill) {
          pill.className = `live-pill ${connected ? '' : 'offline'}`;
          pill.innerHTML = `<span class="pulse-dot"></span>${connected ? (mode === 'poll' ? 'Live · Sync' : `${this.state.onlineUserIds.length || 1} Online · Live`) : 'Reconnecting…'}`;
        }
      });

      WSClient.on('poll:tick', () => {
        if (this.state.view === 'notifications') this.renderCurrentView();
      });

      WSClient.on('connected', (d) => {
        this.state.onlineUserIds = d.onlineUserIds || [];
        this.updateOnlinePill();
      });

      WSClient.on('presence:update', (d) => {
        this.state.onlineUserIds = d.onlineUserIds || [];
        this.updateOnlinePill();
        if (this.state.view === 'dashboard') this.renderCurrentView();
      });

      WSClient.on('notification:new', (ntf) => {
        this.state.counters.unreadNotifications += 1;
        this.updateBadges();
        playChime();
        toast(ntf.title, ntf.body, ntf.type === 'announcement' ? 'warning' : 'info');
        if (this.state.view === 'notifications') this.renderCurrentView();
      });

      WSClient.on('message:new', (msg) => {
        window.Views.handleIncomingMessage?.(msg);
        if (this.state.view !== 'messages' && msg.recipientId === this.state.user?.id) {
          this.state.counters.unreadMessages += 1;
          this.updateBadges();
        }
      });

      WSClient.on('message:reaction', (d) => window.Views.handleReactionUpdate?.(d));
      WSClient.on('typing', (d) => window.Views.handleTyping?.(d));
      WSClient.on('message:read', (d) => window.Views.handleReadReceipt?.(d));
      WSClient.on('study_rooms:updated', (d) => window.Views.handleStudyRoomsUpdate?.(d.rooms || []));

      WSClient.on('announcement:new', (ann) => {
        playChime();
        toast(`📢 ${ann.title}`, ann.body, ann.severity || 'warning');
        if (this.state.view === 'dashboard') this.renderCurrentView();
      });

      WSClient.on('activity:new', () => {
        if (this.state.view === 'dashboard') this.renderCurrentView();
      });

      WSClient.on('project:created', () => {
        if (this.state.view === 'projects') this.renderCurrentView();
      });

      WSClient.on('forum:updated', () => {
        if (this.state.view === 'forums') this.renderCurrentView();
      });

      WSClient.on('mentorship:updated', () => {
        if (this.state.view === 'mentorship') this.renderCurrentView();
      });

      WSClient.on('referrals:updated', () => {
        if (this.state.view === 'referrals') this.renderCurrentView();
      });

      WSClient.on('connection:updated', () => {
        this.refreshMe();
        if (this.state.view === 'network') this.renderCurrentView();
      });

      WSClient.on('admin:queue_updated', () => {
        this.refreshMe();
        if (this.state.view === 'admin') this.renderCurrentView();
      });
    },

    updateOnlinePill() {
      const pill = document.getElementById('ws-status-pill');
      if (pill && this.state.wsConnected) {
        pill.innerHTML = `<span class="pulse-dot"></span>${this.state.onlineUserIds.length || 1} Online · Live`;
      }
    },

    updateBadges() {
      const setB = (id, count) => {
        const el = document.getElementById(id);
        if (!el) return;
        if (count > 0) { el.style.display = 'inline-grid'; el.textContent = count > 99 ? '99+' : count; }
        else el.style.display = 'none';
      };
      setB('badge-messages', this.state.counters.unreadMessages);
      setB('badge-network', this.state.counters.pendingIncoming);
      setB('badge-notifications', this.state.counters.unreadNotifications);
      setB('badge-top-bell', this.state.counters.unreadNotifications);
      setB('badge-admin', this.state.counters.pendingAlumni);
    },

    updateSidebarUser() {
      const box = document.getElementById('sidebar-user-card');
      if (!box || !this.state.user) return;
      const u = this.state.user;
      box.innerHTML = `
        ${renderAvatar(u, 'sm', true)}
        <div class="user-mini-info">
          <strong>${esc(u.name)}</strong>
          <span>${esc(u.role.toUpperCase())} · ${u.xp || 0} XP</span>
        </div>`;
    },

    renderAuth() {
      WSClient.disconnect();
      const root = document.getElementById('app');
      const isLogin = this.state.authMode === 'login';
      const isDark = API.getTheme() === 'dark';

      root.innerHTML = `
        <button class="btn btn-secondary btn-sm auth-theme-toggle" id="auth-theme-toggle" title="Switch Light / Dark Theme">
          ${icon(isDark ? 'sun' : 'moon', 15)} <span>${isDark ? 'Light Mode' : 'Dark Mode'}</span>
        </button>
        <div class="auth-shell">
          <div class="auth-hero">
            <div class="brand-mark">
              <div class="brand-logo">${icon('zap', 20)}</div>
              <span>CSE <span class="gradient-text">Networking Portal</span></span>
              <span class="badge badge-emerald" style="font-size:.66rem">Live WebSocket</span>
            </div>
            <h1>Where <span class="gradient-text">CSE Students &amp; Alumni</span> Build Together.</h1>
            <p class="lead">A real-time campus networking portal combining project showcases, instant messaging, technical Q&amp;A forums, alumni mentorship office hours, referral boards, an interactive skill graph, and synced Pomodoro study rooms.</p>
            <div class="feature-pills">
              <div class="feature-pill">
                <div class="feature-pill-ico" style="background:var(--accent-soft);color:var(--accent-hover)">${icon('message', 17)}</div>
                <div><strong>Real-Time WebSocket Chat</strong><span>Instant DMs, channels, typing indicators, code snippets &amp; read receipts.</span></div>
              </div>
              <div class="feature-pill">
                <div class="feature-pill-ico" style="background:var(--teal-soft);color:var(--teal)">${icon('network', 17)}</div>
                <div><strong>Interactive Skill Graph</strong><span>Explore students, verified alumni &amp; shared tech stacks visually.</span></div>
              </div>
              <div class="feature-pill">
                <div class="feature-pill-ico" style="background:var(--sky-soft);color:var(--sky)">${icon('briefcase', 17)}</div>
                <div><strong>Referrals &amp; Office Hours</strong><span>Book 1-on-1 alumni slots &amp; track live referral quota in real time.</span></div>
              </div>
              <div class="feature-pill">
                <div class="feature-pill-ico" style="background:var(--amber-soft);color:var(--amber)">${icon('timer', 17)}</div>
                <div><strong>Synced Study Rooms</strong><span>Shared live Pomodoro focus rooms with campus sprint chat.</span></div>
              </div>
            </div>
          </div>

          <div class="auth-card">
            <div class="auth-tabs">
              <button class="auth-tab ${isLogin ? 'active' : ''}" id="tab-login">Sign In</button>
              <button class="auth-tab ${!isLogin ? 'active' : ''}" id="tab-register">Create Account</button>
            </div>
            <div id="auth-error" class="form-error" style="display:none"></div>

            ${isLogin ? `
              <form id="login-form">
                <div class="field"><label>Campus Email</label><input class="input" type="email" name="email" placeholder="you@cse.campus.edu" required /></div>
                <div class="field"><label>Password</label><input class="input" type="password" name="password" placeholder="••••••••" required /></div>
                <button class="btn btn-primary" style="width:100%;padding:11px" type="submit">Sign In to Portal</button>
              </form>
            ` : `
              <form id="register-form">
                <div class="field"><label>Full Name</label><input class="input" name="name" placeholder="Your Name" required /></div>
                <div class="form-row">
                  <div class="field"><label>Role</label><select class="select" name="role"><option value="student">Student</option><option value="alumni">Alumni (Verified Queue)</option></select></div>
                  <div class="field"><label>Batch</label><input class="input" name="batch" placeholder="Batch 2024" /></div>
                </div>
                <div class="field"><label>Email</label><input class="input" type="email" name="email" placeholder="you@cse.campus.edu" required /></div>
                <div class="field"><label>Password</label><input class="input" type="password" name="password" placeholder="Min 6 characters" minlength="6" required /></div>
                <div class="field"><label>Top Skills (comma-separated)</label><input class="input" name="skills" placeholder="Python, React, C++, Docker" /></div>
                <button class="btn btn-primary" style="width:100%;padding:11px" type="submit">Join Campus Portal</button>
              </form>
            `}
          </div>
        </div>
      `;

      document.getElementById('auth-theme-toggle')?.addEventListener('click', (e) => {
        const next = API.getTheme() === 'dark' ? 'light' : 'dark';
        API.setTheme(next);
        e.currentTarget.innerHTML = `${icon(next === 'dark' ? 'sun' : 'moon', 15)} <span>${next === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>`;
      });
      document.getElementById('tab-login').addEventListener('click', () => { this.state.authMode = 'login'; this.renderAuth(); });
      document.getElementById('tab-register').addEventListener('click', () => { this.state.authMode = 'register'; this.renderAuth(); });

      const showErr = (msg) => {
        const el = document.getElementById('auth-error');
        if (el) { el.textContent = msg; el.style.display = 'block'; }
      };

      const finishAuth = async (res) => {
        API.setToken(res.token);
        await this.refreshMe();
        this.renderShell();
        WSClient.connect();
        this.navigate('dashboard');
        toast(`Welcome, ${res.user.name.split(' ')[0]}!`, 'Connected to real-time campus stream.', 'success');
      };

      document.getElementById('login-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await API.post('/api/auth/login', Object.fromEntries(new FormData(e.target).entries()));
          await finishAuth(res);
        } catch (err) { showErr(err.message); }
      });

      document.getElementById('register-form')?.addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          const res = await API.post('/api/auth/register', Object.fromEntries(new FormData(e.target).entries()));
          await finishAuth(res);
        } catch (err) { showErr(err.message); }
      });
    },

    renderShell() {
      const root = document.getElementById('app');
      const u = this.state.user;
      const isAdmin = u.role === 'admin';

      const navGroup = (label, items) => `
        <div class="nav-group">
          <div class="nav-group-label">${label}</div>
          ${items.map((it) => `
            <button class="nav-item" data-nav="${it.id}">
              <span class="nav-item-left">${icon(it.icon, 17)} <span>${it.label}</span></span>
              ${it.badgeId ? `<span class="nav-badge ${it.badgeCls || ''}" id="${it.badgeId}" style="display:none">0</span>` : ''}
            </button>`).join('')}
        </div>`;

      root.innerHTML = `
        <div class="app-shell">
          <aside class="sidebar" id="app-sidebar">
            <div class="sidebar-header">
              <div class="brand-mark" style="cursor:pointer" onclick="App.navigate('dashboard')">
                <div class="brand-logo" style="width:32px;height:32px;border-radius:9px">${icon('zap', 17)}</div>
                <span>CSE <span class="gradient-text">Portal</span></span>
              </div>
              <button class="btn btn-ghost btn-icon sm mobile-menu-btn" id="close-sidebar-btn">${icon('x', 18)}</button>
            </div>

            ${navGroup('Core Portal', [
              { id: 'dashboard', label: 'Dashboard', icon: 'layout' },
              { id: 'projects', label: 'Projects Hub', icon: 'code' },
              { id: 'network', label: 'Network', icon: 'users', badgeId: 'badge-network', badgeCls: 'teal' },
            ])}

            ${navGroup('Community', [
              { id: 'messages', label: 'Messages', icon: 'message', badgeId: 'badge-messages' },
              { id: 'forums', label: 'Forums & Q&A', icon: 'forum' },
              { id: 'notifications', label: 'Notifications', icon: 'bell', badgeId: 'badge-notifications' },
            ])}

            ${navGroup('Unique Campus Labs', [
              { id: 'mentorship', label: 'Office Hours', icon: 'calendar' },
              { id: 'referrals', label: 'Referral Board', icon: 'briefcase' },
              { id: 'graph', label: 'Skill Graph', icon: 'network' },
              { id: 'studyRooms', label: 'Study Rooms', icon: 'timer' },
              { id: 'leaderboard', label: 'Leaderboard', icon: 'trophy' },
            ])}

            ${isAdmin ? navGroup('Administration', [
              { id: 'admin', label: 'Admin Console', icon: 'shield', badgeId: 'badge-admin', badgeCls: 'amber' },
            ]) : ''}

            <div class="sidebar-footer">
              <div class="user-mini" id="sidebar-user-card" onclick="openUserProfile('${u.id}')"></div>
              <div style="display:flex;gap:6px;margin-top:8px">
                <button class="btn btn-secondary btn-sm" style="flex:1" onclick="openEditProfileModal()">Profile</button>
                <button class="btn btn-ghost btn-icon sm" id="logout-btn" title="Sign Out">${icon('logout', 16)}</button>
              </div>
            </div>
          </aside>

          <div class="main-area">
            <header class="topbar">
              <div class="topbar-left">
                <button class="btn btn-ghost btn-icon sm mobile-menu-btn" id="open-sidebar-btn">${icon('menu', 19)}</button>
                <button class="cmd-trigger" id="cmd-palette-btn">
                  <span style="display:flex;align-items:center;gap:8px">${icon('search', 15)} Quick search people, projects, referrals…</span>
                  <span class="kbd">Ctrl K</span>
                </button>
              </div>
              <div class="topbar-right">
                <div class="live-pill ${this.state.wsConnected ? '' : 'offline'}" id="ws-status-pill">
                  <span class="pulse-dot"></span>${this.state.wsConnected ? `${this.state.onlineUserIds.length || 1} Online · Live` : 'Connecting…'}
                </div>
                <button class="btn btn-ghost btn-icon" id="theme-toggle-btn" title="Toggle Dark/Light Theme">${icon(API.getTheme() === 'dark' ? 'sun' : 'moon', 18)}</button>
                <button class="btn btn-ghost btn-icon" onclick="App.navigate('notifications')" title="Notifications">
                  ${icon('bell', 18)}
                  <span class="icon-badge" id="badge-top-bell" style="display:none">0</span>
                </button>
              </div>
            </header>
            <main class="content" id="view-root"></main>
          </div>
        </div>
      `;

      this.updateSidebarUser();
      this.updateBadges();

      document.querySelectorAll('[data-nav]').forEach((btn) => {
        btn.addEventListener('click', () => {
          document.getElementById('app-sidebar')?.classList.remove('open');
          this.navigate(btn.dataset.nav);
        });
      });
      document.getElementById('open-sidebar-btn')?.addEventListener('click', () => document.getElementById('app-sidebar')?.classList.add('open'));
      document.getElementById('close-sidebar-btn')?.addEventListener('click', () => document.getElementById('app-sidebar')?.classList.remove('open'));
      document.getElementById('logout-btn')?.addEventListener('click', () => {
        API.setToken('');
        this.state.user = null;
        this.renderAuth();
      });
      document.getElementById('theme-toggle-btn')?.addEventListener('click', (e) => {
        const next = API.getTheme() === 'dark' ? 'light' : 'dark';
        API.setTheme(next);
        e.currentTarget.innerHTML = icon(next === 'dark' ? 'sun' : 'moon', 18);
      });
      document.getElementById('cmd-palette-btn')?.addEventListener('click', () => this.openCommandPalette());
    },

    navigate(view) {
      if (this.state.view === 'graph' && view !== 'graph') window.Views.stopGraph?.();
      this.state.view = view;
      document.querySelectorAll('[data-nav]').forEach((b) => b.classList.toggle('active', b.dataset.nav === view));
      this.renderCurrentView();
    },

    openDm(userId) {
      window.Views.setActiveChat('dm', userId);
      this.navigate('messages');
    },

    async renderCurrentView() {
      const el = document.getElementById('view-root');
      if (!el) return;
      const fn = window.Views[this.state.view] || window.Views.dashboard;
      try {
        await fn(el);
      } catch (err) {
        if (err.status === 401) {
          API.setToken('');
          this.renderAuth();
          return;
        }
        el.innerHTML = `<div class="card empty-state">${icon('x', 32)}<h3>Unable to load view</h3><p>${esc(err.message)}</p><button class="btn btn-primary btn-sm" onclick="App.renderCurrentView()">Retry</button></div>`;
      }
    },

    bindGlobalShortcuts() {
      document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
          if (!this.state.user) return;
          e.preventDefault();
          this.openCommandPalette();
        }
        if (e.key === 'Escape') closeModal();
      });
    },

    openCommandPalette() {
      openModal('Quick Search & Jump', `
        <input class="input" id="cmd-input" placeholder="Search members, projects, forum threads, referrals…" autofocus />
        <div id="cmd-results" style="margin-top:14px;display:flex;flex-direction:column;gap:10px">
          <div style="font-size:.78rem;color:var(--text-muted)">Type a keyword like <code>PyTorch</code>, <code>Google</code>, <code>WebSocket</code>, or a classmate's name.</div>
        </div>
      `);
      const input = document.getElementById('cmd-input');
      const resBox = document.getElementById('cmd-results');
      let timer;
      input?.addEventListener('input', () => {
        clearTimeout(timer);
        timer = setTimeout(async () => {
          const q = input.value.trim();
          if (!q) { resBox.innerHTML = '<div style="font-size:.78rem;color:var(--text-muted)">Start typing to search across the entire portal.</div>'; return; }
          const d = await API.get(`/api/search?q=${encodeURIComponent(q)}`);
          const sections = [];
          if (d.users.length) sections.push(`<div><div style="font-size:.7rem;color:var(--text-muted);font-weight:700;margin-bottom:5px">MEMBERS</div>${d.users.map((u) => `<div class="demo-btn" onclick="closeModal();openUserProfile('${u.id}')"><strong>${esc(u.name)}</strong><small>${esc(u.company || u.role)}</small></div>`).join('')}</div>`);
          if (d.projects.length) sections.push(`<div><div style="font-size:.7rem;color:var(--text-muted);font-weight:700;margin-bottom:5px">PROJECTS</div>${d.projects.map((p) => `<div class="demo-btn" onclick="closeModal();App.navigate('projects')"><strong>${esc(p.title)}</strong><small>${esc(p.category)}</small></div>`).join('')}</div>`);
          if (d.threads.length) sections.push(`<div><div style="font-size:.7rem;color:var(--text-muted);font-weight:700;margin-bottom:5px">FORUMS</div>${d.threads.map((t) => `<div class="demo-btn" onclick="closeModal();App.navigate('forums')"><strong>${esc(t.title)}</strong><small>${esc(t.category)}</small></div>`).join('')}</div>`);
          if (d.referrals.length) sections.push(`<div><div style="font-size:.7rem;color:var(--text-muted);font-weight:700;margin-bottom:5px">REFERRALS</div>${d.referrals.map((r) => `<div class="demo-btn" onclick="closeModal();App.navigate('referrals')"><strong>${esc(r.company)} — ${esc(r.role)}</strong><small>Referral</small></div>`).join('')}</div>`);
          resBox.innerHTML = sections.join('') || '<div style="font-size:.82rem;color:var(--text-muted)">No matching items found.</div>';
        }, 180);
      });
    },
  };

  window.App = App;
  document.addEventListener('DOMContentLoaded', () => App.init());
})();
