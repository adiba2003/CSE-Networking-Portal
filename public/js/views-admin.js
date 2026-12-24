(function () {
  const V = (window.Views = window.Views || {});

  function renderWeeklyBarSvg(data) {
    const max = Math.max(...data.map((d) => d.count), 10);
    const W = 420;
    const H = 175;
    const barW = 34;
    const gap = 22;
    const bars = data.map((d, i) => {
      const h = Math.round((d.count / max) * 120);
      const x = 24 + i * (barW + gap);
      const y = 140 - h;
      return `
        <rect x="${x}" y="${y}" width="${barW}" height="${h}" rx="7" fill="url(#barGrad)" />
        <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" fill="var(--text-secondary)" font-size="11" font-weight="600">${d.count}</text>
        <text x="${x + barW / 2}" y="160" text-anchor="middle" fill="var(--text-muted)" font-size="11">${d.day}</text>
      `;
    }).join('');
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto">
      <defs>
        <linearGradient id="barGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#6366f1"/>
          <stop offset="100%" stop-color="#14b8a6"/>
        </linearGradient>
      </defs>
      ${bars}
    </svg>`;
  }

  function renderRoleDonutSvg(roleCounts) {
    const entries = [
      { label: 'Students', count: roleCounts.student || 0, color: '#6366f1' },
      { label: 'Alumni', count: roleCounts.alumni || 0, color: '#14b8a6' },
      { label: 'Admins', count: roleCounts.admin || 0, color: '#f59e0b' },
    ];
    const total = Math.max(1, entries.reduce((s, e) => s + e.count, 0));
    const r = 52;
    const circ = 2 * Math.PI * r;
    let offset = 0;
    const arcs = entries.map((e) => {
      const len = (e.count / total) * circ;
      const svg = `<circle cx="75" cy="75" r="${r}" fill="none" stroke="${e.color}" stroke-width="18" stroke-dasharray="${len} ${circ - len}" stroke-dashoffset="${-offset}" transform="rotate(-90 75 75)" />`;
      offset += len;
      return svg;
    }).join('');
    return `<div style="display:flex;align-items:center;gap:22px;flex-wrap:wrap">
      <svg viewBox="0 0 150 150" style="width:146px;height:146px;flex-shrink:0">
        ${arcs}
        <text x="75" y="72" text-anchor="middle" fill="var(--text-primary)" font-size="22" font-weight="800">${total}</text>
        <text x="75" y="90" text-anchor="middle" fill="var(--text-muted)" font-size="11">Members</text>
      </svg>
      <div style="display:flex;flex-direction:column;gap:9px;flex:1">
        ${entries.map((e) => `<div style="display:flex;justify-content:space-between;align-items:center;font-size:.84rem">
          <span style="display:inline-flex;align-items:center;gap:8px"><i class="dot-swatch" style="background:${e.color}"></i>${e.label}</span>
          <strong>${e.count}</strong>
        </div>`).join('')}
      </div>
    </div>`;
  }

  V.admin = async function (el) {
    if (App.state.user.role !== 'admin') {
      el.innerHTML = `<div class="card empty-state">${icon('shield', 38)}<h3>Admin Access Required</h3><p>Only department administrators can access the command center.</p></div>`;
      return;
    }
    const data = await API.get('/api/admin/overview');
    const m = data.metrics;
    const catEntries = Object.entries(data.categoryCounts).sort((a, b) => b[1] - a[1]);
    const maxCat = Math.max(1, ...catEntries.map(([, c]) => c));

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Admin Command Center</h1>
          <p>Platform telemetry, alumni verification queue, role controls, live broadcasts, and security audit logs.</p>
        </div>
        <button class="btn btn-primary" id="btn-broadcast">${icon('megaphone', 16)} Live Broadcast</button>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div><div class="kpi-label">Total Users</div><div class="kpi-value">${m.totalUsers}</div><div class="kpi-sub">${m.onlineUsers} online · ${m.wsConnections} WS sockets</div></div>
          <div class="kpi-ico" style="background:var(--accent-soft);color:var(--accent-hover)">${icon('users', 20)}</div>
        </div>
        <div class="kpi-card">
          <div><div class="kpi-label">Pending Verifications</div><div class="kpi-value">${m.pendingAlumniCount}</div><div class="kpi-sub">Alumni awaiting badge</div></div>
          <div class="kpi-ico" style="background:var(--amber-soft);color:var(--amber)">${icon('verified', 20)}</div>
        </div>
        <div class="kpi-card">
          <div><div class="kpi-label">Projects & Forums</div><div class="kpi-value">${m.totalProjects} / ${m.totalThreads}</div><div class="kpi-sub">${m.totalMessages} real-time messages</div></div>
          <div class="kpi-ico" style="background:var(--teal-soft);color:var(--teal)">${icon('code', 20)}</div>
        </div>
        <div class="kpi-card">
          <div><div class="kpi-label">Career Ecosystem</div><div class="kpi-value">${m.totalReferrals} / ${m.totalMentorship}</div><div class="kpi-sub">Referrals / Office hours</div></div>
          <div class="kpi-ico" style="background:var(--emerald-soft);color:var(--emerald)">${icon('briefcase', 20)}</div>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:18px">
        <div class="card">
          <div class="card-head"><h3 class="card-title">Weekly Portal Engagement</h3></div>
          ${renderWeeklyBarSvg(data.weeklyActivity)}
        </div>
        <div class="card">
          <div class="card-head"><h3 class="card-title">Member Role Distribution</h3></div>
          ${renderRoleDonutSvg(data.roleCounts)}
          <div style="margin-top:16px;padding-top:12px;border-top:1px solid var(--border)">
            <div style="font-size:.76rem;color:var(--text-muted);font-weight:700;margin-bottom:8px">PROJECTS BY CATEGORY</div>
            ${catEntries.map(([cat, cnt]) => `<div style="margin-bottom:7px">
              <div style="display:flex;justify-content:space-between;font-size:.76rem;margin-bottom:3px"><span>${esc(cat)}</span><strong>${cnt}</strong></div>
              <div class="progress"><span style="width:${Math.round((cnt / maxCat) * 100)}%"></span></div>
            </div>`).join('')}
          </div>
        </div>
      </div>

      <div class="card" style="margin-bottom:18px">
        <div class="card-head">
          <h3 class="card-title">${icon('verified', 16)} Alumni Verification Queue (${data.pendingAlumni.length})</h3>
        </div>
        ${data.pendingAlumni.length ? data.pendingAlumni.map((u) => `
          <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px;border-radius:12px;background:var(--bg-surface-2);border:1px solid var(--border);margin-bottom:8px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:12px">
              ${renderAvatar(u)}
              <div>
                <strong>${esc(u.name)}</strong> <span class="badge badge-neutral">${esc(u.batch)}</span>
                <div style="font-size:.79rem;color:var(--text-secondary)">${esc(u.company)} · ID: ${esc(u.campusId)}</div>
                <div style="font-size:.74rem;color:var(--text-muted)">${esc(u.email)}</div>
              </div>
            </div>
            <div style="display:flex;gap:8px">
              <button class="btn btn-teal btn-sm" data-ver-uid="${u.id}" data-ver-act="approve">${icon('check', 14)} Approve Badge</button>
              <button class="btn btn-danger btn-sm" data-ver-uid="${u.id}" data-ver-act="reject">Reject</button>
            </div>
          </div>`).join('') : '<p style="font-size:.84rem;color:var(--text-muted);margin:0">All alumni accounts have been reviewed!</p>'}
      </div>

      <div class="card" style="margin-bottom:18px">
        <div class="card-head"><h3 class="card-title">${icon('users', 16)} User Management</h3></div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>User</th><th>Email</th><th>Role</th><th>Status</th><th>XP</th><th>Actions</th></tr></thead>
            <tbody>
              ${data.users.map((u) => `
                <tr>
                  <td><div style="display:flex;align-items:center;gap:9px;cursor:pointer" onclick="openUserProfile('${u.id}')">${renderAvatar(u, 'sm', true)}<strong>${esc(u.name)}</strong></div></td>
                  <td style="color:var(--text-secondary)">${esc(u.email)}</td>
                  <td>
                    <select class="select" data-role-uid="${u.id}" style="padding:5px 8px;font-size:.78rem;width:auto" ${u.id === App.state.user.id ? 'disabled' : ''}>
                      <option value="student" ${u.role === 'student' ? 'selected' : ''}>student</option>
                      <option value="alumni" ${u.role === 'alumni' ? 'selected' : ''}>alumni</option>
                      <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>admin</option>
                    </select>
                  </td>
                  <td>${u.suspended ? '<span class="badge badge-rose">Suspended</span>' : u.verified ? '<span class="badge badge-emerald">Verified</span>' : '<span class="badge badge-amber">Pending</span>'}</td>
                  <td>${u.xp || 0}</td>
                  <td>
                    ${u.id !== App.state.user.id ? `<button class="btn ${u.suspended ? 'btn-teal' : 'btn-danger'} btn-sm" data-sus-uid="${u.id}">${u.suspended ? 'Restore' : 'Suspend'}</button>` : '<span style="font-size:.75rem;color:var(--text-muted)">You</span>'}
                  </td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-head"><h3 class="card-title">${icon('shield', 16)} System Audit Log</h3></div>
        <div class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th><th>Details</th></tr></thead>
            <tbody>
              ${data.auditLogs.slice(0, 15).map((l) => `
                <tr>
                  <td style="color:var(--text-muted);white-space:nowrap">${timeAgo(l.createdAt)}</td>
                  <td><strong>${esc(l.actorName)}</strong></td>
                  <td><span class="badge badge-accent">${esc(l.action)}</span></td>
                  <td>${esc(l.target)}</td>
                  <td style="color:var(--text-secondary)">${esc(l.details)}</td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById('btn-broadcast')?.addEventListener('click', () => {
      openModal('Broadcast Real-Time Announcement', `
        <form id="broadcast-form">
          <div class="field"><label>Title *</label><input class="input" name="title" placeholder="e.g., Hackathon Demo Submissions Close Tonight!" required /></div>
          <div class="field"><label>Severity</label><select class="select" name="severity"><option value="info">Info (Indigo)</option><option value="success">Success (Emerald)</option><option value="warning">Urgent Alert (Amber)</option></select></div>
          <div class="field"><label>Announcement Message *</label><textarea class="textarea" name="body" placeholder="This will push live via WebSocket to every online user…" required></textarea></div>
          <div class="modal-foot">
            <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button type="submit" class="btn btn-primary">${icon('megaphone', 15)} Send Live Broadcast</button>
          </div>
        </form>
      `);
      document.getElementById('broadcast-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await API.post('/api/admin/broadcast', Object.fromEntries(new FormData(e.target).entries()));
          closeModal();
          toast('Broadcast Sent!', 'Delivered live to all online members.', 'success');
          V.admin(el);
        } catch (err) { toast('Error', err.message, 'error'); }
      });
    });

    el.querySelectorAll('[data-ver-uid]').forEach((b) => b.addEventListener('click', async () => {
      await API.post(`/api/admin/users/${b.dataset.verUid}/verify`, { action: b.dataset.verAct });
      toast('Updated', `Alumni verification ${b.dataset.verAct}d.`, 'success');
      await App.refreshMe();
      V.admin(el);
    }));
    el.querySelectorAll('[data-sus-uid]').forEach((b) => b.addEventListener('click', async () => {
      await API.post(`/api/admin/users/${b.dataset.susUid}/suspend`);
      toast('Updated', 'Account suspension status changed.', 'info');
      V.admin(el);
    }));
    el.querySelectorAll('[data-role-uid]').forEach((sel) => sel.addEventListener('change', async () => {
      await API.post(`/api/admin/users/${sel.dataset.roleUid}/role`, { role: sel.value });
      toast('Role Updated', `Changed role to ${sel.value}.`, 'success');
      V.admin(el);
    }));
  };
})();
