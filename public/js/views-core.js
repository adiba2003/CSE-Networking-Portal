(function () {
  const V = (window.Views = window.Views || {});

  // ---------- User Profile Modal ----------
  window.openUserProfile = async function (userId) {
    try {
      const data = await API.get(`/api/users/${userId}`);
      const u = data.user;
      const app = window.App;
      const me = app.state.user;

      const skillsHtml = (u.skills || []).map((s) => {
        const end = u.endorsements?.[s] || { count: 0, endorsedByMe: false };
        const canEndorse = u.id !== me.id;
        return `<span class="chip ${end.endorsedByMe ? 'match' : ''} ${canEndorse ? 'clickable' : ''}" data-endorse-skill="${esc(s)}" title="${canEndorse ? 'Click to endorse skill' : ''}">
          ${esc(s)} <strong>${end.count > 0 ? end.count : ''}</strong>
        </span>`;
      }).join('');

      let actionBtn = '';
      if (u.id === me.id) {
        actionBtn = `<button class="btn btn-secondary btn-sm" id="prof-edit-btn">Edit My Profile</button>`;
      } else {
        if (u.connectionStatus === 'connected') {
          actionBtn = `<button class="btn btn-primary btn-sm" id="prof-msg-btn">${icon('message', 14)} Message</button>
                       <button class="btn btn-secondary btn-sm" id="prof-rm-conn">Connected ✓</button>`;
        } else if (u.connectionStatus === 'outgoing') {
          actionBtn = `<button class="btn btn-secondary btn-sm" disabled>Request Pending</button>`;
        } else if (u.connectionStatus === 'incoming') {
          actionBtn = `<button class="btn btn-teal btn-sm" id="prof-accept-btn">${icon('check', 14)} Accept Request</button>`;
        } else {
          actionBtn = `<button class="btn btn-primary btn-sm" id="prof-connect-btn">${icon('userPlus', 14)} Connect</button>`;
        }
      }

      const slotsHtml = data.mentorshipSlots.length
        ? `<div style="margin-top:14px"><h4 style="margin:0 0 8px;font-size:.82rem;color:var(--text-secondary)">Available Mentorship Office Hours</h4>
           ${data.mentorshipSlots.map((s) => `<div style="padding:9px 11px;border-radius:10px;background:var(--bg-surface-2);border:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
             <div><strong style="font-size:.83rem">${esc(s.title)}</strong><div style="font-size:.73rem;color:var(--text-muted)">${fmtDateTime(s.dateTime)} · ${s.durationMinutes} min</div></div>
             <button class="btn btn-teal btn-sm" onclick="closeModal();App.navigate('mentorship')">Book</button>
           </div>`).join('')}</div>`
        : '';

      const projHtml = data.projects.length
        ? `<div style="margin-top:14px"><h4 style="margin:0 0 8px;font-size:.82rem;color:var(--text-secondary)">Projects (${data.projects.length})</h4>
           ${data.projects.slice(0, 3).map((p) => `<div style="padding:9px 11px;border-radius:10px;background:var(--bg-surface-2);border:1px solid var(--border);margin-bottom:6px">
             <strong style="font-size:.83rem">${esc(p.title)}</strong>
             <div style="font-size:.73rem;color:var(--text-muted)">${esc(p.category)} · ${esc(p.status)} · ▲ ${p.upvoteCount}</div>
           </div>`).join('')}</div>`
        : '';

      openModal('Member Profile', `
        <div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">
          ${renderAvatar(u, 'xl', true)}
          <div style="flex:1;min-width:200px">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <h3 style="margin:0;font-size:1.25rem">${esc(u.name)}</h3>
              ${roleBadge(u.role, u.verified)}
              ${u.online ? '<span class="badge badge-emerald">Online Now</span>' : ''}
            </div>
            <div style="color:var(--text-secondary);font-size:.85rem;margin-top:4px">${esc(u.company || '')} · ${esc(u.batch || '')}</div>
            <div style="color:var(--text-muted);font-size:.79rem;margin-top:2px">ID: ${esc(u.campusId || '—')} · ${esc(u.track || '')}</div>
            <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap">${actionBtn}</div>
          </div>
        </div>
        ${u.headline ? `<p style="margin:16px 0 8px;font-weight:600;font-size:.9rem">${esc(u.headline)}</p>` : ''}
        ${u.bio ? `<p style="margin:0 0 14px;font-size:.84rem;color:var(--text-secondary);line-height:1.55">${esc(u.bio)}</p>` : ''}
        <div class="grid-3" style="margin-bottom:14px;gap:10px">
          <div style="padding:10px;border-radius:10px;background:var(--bg-surface-2);border:1px solid var(--border);text-align:center">
            <strong style="font-size:1.1rem">${u.xp || 0}</strong><div style="font-size:.72rem;color:var(--text-muted)">Reputation XP</div>
          </div>
          <div style="padding:10px;border-radius:10px;background:var(--bg-surface-2);border:1px solid var(--border);text-align:center">
            <strong style="font-size:1.1rem">${u.connectionCount}</strong><div style="font-size:.72rem;color:var(--text-muted)">Connections</div>
          </div>
          <div style="padding:10px;border-radius:10px;background:var(--bg-surface-2);border:1px solid var(--border);text-align:center">
            <strong style="font-size:1.1rem">${u.totalEndorsements}</strong><div style="font-size:.72rem;color:var(--text-muted)">Endorsements</div>
          </div>
        </div>
        ${u.badges?.length ? `<div class="chip-list" style="margin-bottom:12px">${u.badges.map((b) => `<span class="badge badge-amber">${icon('award', 11)} ${esc(b)}</span>`).join('')}</div>` : ''}
        <div style="margin-top:10px">
          <h4 style="margin:0 0 8px;font-size:.82rem;color:var(--text-secondary)">Skills ${u.id !== me.id ? '<span style="font-weight:400">(click to endorse)</span>' : ''}</h4>
          <div class="chip-list" id="prof-skills">${skillsHtml}</div>
        </div>
        ${u.github || u.linkedin ? `<div style="display:flex;gap:10px;margin-top:14px;font-size:.82rem">
          ${u.github ? `<a href="${esc(u.github)}" target="_blank" rel="noopener">${icon('external', 13)} GitHub</a>` : ''}
          ${u.linkedin ? `<a href="${esc(u.linkedin)}" target="_blank" rel="noopener">${icon('external', 13)} LinkedIn</a>` : ''}
        </div>` : ''}
        ${slotsHtml}
        ${projHtml}
      `, { large: true });

      document.getElementById('prof-edit-btn')?.addEventListener('click', () => { closeModal(); openEditProfileModal(); });
      document.getElementById('prof-msg-btn')?.addEventListener('click', () => { closeModal(); App.openDm(u.id); });
      document.getElementById('prof-connect-btn')?.addEventListener('click', async () => {
        try {
          await API.post('/api/connections/request', { toId: u.id });
          toast('Request Sent', `Connection request sent to ${u.name}.`, 'success');
          openUserProfile(u.id);
          if (App.state.view === 'network') App.renderCurrentView();
        } catch (e) { toast('Error', e.message, 'error'); }
      });
      document.getElementById('prof-accept-btn')?.addEventListener('click', async () => {
        try {
          await API.post(`/api/connections/${u.connectionId}/respond`, { action: 'accept' });
          toast('Connected!', `You and ${u.name} are now connected.`, 'success');
          await App.refreshMe();
          openUserProfile(u.id);
          if (App.state.view === 'network') App.renderCurrentView();
        } catch (e) { toast('Error', e.message, 'error'); }
      });
      document.getElementById('prof-rm-conn')?.addEventListener('click', async () => {
        if (!confirm(`Remove ${u.name} from your connections?`)) return;
        await API.del(`/api/connections/${u.connectionId}`);
        toast('Removed', 'Connection removed.', 'info');
        openUserProfile(u.id);
      });
      document.querySelectorAll('#prof-skills [data-endorse-skill]').forEach((el) => {
        if (u.id === me.id) return;
        el.addEventListener('click', async () => {
          const skill = el.getAttribute('data-endorse-skill');
          try {
            const res = await API.post(`/api/users/${u.id}/endorse`, { skill });
            toast(res.endorsed ? 'Endorsed!' : 'Endorsement removed', `${skill} for ${u.name}`, 'success');
            openUserProfile(u.id);
          } catch (e) { toast('Error', e.message, 'error'); }
        });
      });
    } catch (e) {
      toast('Error', e.message, 'error');
    }
  };

  window.openEditProfileModal = function () {
    const u = App.state.user;
    openModal('Edit Profile & Settings', `
      <form id="edit-profile-form">
        <div class="form-row">
          <div class="field"><label>Full Name</label><input class="input" name="name" value="${esc(u.name)}" required /></div>
          <div class="field"><label>Batch / Cohort</label><input class="input" name="batch" value="${esc(u.batch || '')}" /></div>
        </div>
        <div class="form-row">
          <div class="field"><label>Track / Specialization</label><input class="input" name="track" value="${esc(u.track || '')}" /></div>
          <div class="field"><label>Affiliation / Company</label><input class="input" name="company" value="${esc(u.company || '')}" /></div>
        </div>
        <div class="field"><label>Headline</label><input class="input" name="headline" value="${esc(u.headline || '')}" /></div>
        <div class="field"><label>Bio</label><textarea class="textarea" name="bio">${esc(u.bio || '')}</textarea></div>
        <div class="field"><label>Skills (comma-separated)</label><input class="input" name="skills" value="${esc((u.skills || []).join(', '))}" placeholder="Python, React, PyTorch, Docker" /></div>
        <div class="form-row">
          <div class="field"><label>GitHub URL</label><input class="input" name="github" value="${esc(u.github || '')}" /></div>
          <div class="field"><label>LinkedIn URL</label><input class="input" name="linkedin" value="${esc(u.linkedin || '')}" /></div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Save Changes</button>
        </div>
      </form>
    `);
    document.getElementById('edit-profile-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = Object.fromEntries(fd.entries());
      try {
        const res = await API.put('/api/auth/profile', payload);
        App.state.user = res.user;
        App.updateSidebarUser();
        closeModal();
        toast('Profile Updated', 'Your changes are live across the portal.', 'success');
        App.renderCurrentView();
      } catch (err) { toast('Error', err.message, 'error'); }
    });
  };

  // ---------- DASHBOARD ----------
  V.dashboard = async function (el) {
    const data = await API.get('/api/dashboard');
    const u = App.state.user;
    const s = data.stats;

    const annBanner = data.latestAnnouncement ? `
      <div class="broadcast-banner ${esc(data.latestAnnouncement.severity)}">
        <div style="display:flex;align-items:center;gap:11px;min-width:0">
          ${icon('megaphone', 19)}
          <div style="min-width:0">
            <strong style="font-size:.86rem">${esc(data.latestAnnouncement.title)}</strong>
            <div style="font-size:.79rem;color:var(--text-secondary)">${esc(data.latestAnnouncement.body)}</div>
          </div>
        </div>
        <span class="badge badge-accent">Live Broadcast</span>
      </div>` : '';

    el.innerHTML = `
      ${annBanner}
      <div class="welcome-banner">
        <div>
          <h1>Welcome back, <span class="gradient-text">${esc(u.name.split(' ')[0])}</span></h1>
          <p>${u.role === 'alumni' ? 'Mentor the next wave of CSE builders, post referrals, and collaborate on research.' : 'Connect with alumni mentors, join live coding sprints, ship capstone projects, and discover referrals.'}</p>
          <div style="display:flex;gap:8px;margin-top:14px;flex-wrap:wrap">
            <button class="btn btn-primary btn-sm" onclick="App.navigate('projects')">${icon('plus', 14)} Showcase Project</button>
            <button class="btn btn-secondary btn-sm" onclick="App.navigate('graph')">${icon('network', 14)} Skill Graph</button>
            <button class="btn btn-secondary btn-sm" onclick="App.navigate('studyRooms')">${icon('timer', 14)} Join Study Room</button>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <div style="text-align:right">
            <div style="font-size:.73rem;color:var(--text-muted);font-weight:600">REPUTATION XP</div>
            <div style="font-size:1.7rem;font-weight:800;line-height:1.1" class="gradient-text">${s.myXp}</div>
            <div style="font-size:.74rem;color:var(--text-secondary)">${esc(u.batch || '')} · ${roleBadge(u.role, u.verified)}</div>
          </div>
        </div>
      </div>

      <div class="kpi-grid">
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Online Right Now</div>
            <div class="kpi-value">${s.onlineCount}</div>
            <div class="kpi-sub">of ${s.totalMembers} campus members</div>
          </div>
          <div class="kpi-ico" style="background:var(--emerald-soft);color:var(--emerald)">${icon('zap', 20)}</div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Active Projects</div>
            <div class="kpi-value">${s.totalProjects}</div>
            <div class="kpi-sub">${s.openReferrals} open referral boards</div>
          </div>
          <div class="kpi-ico" style="background:var(--accent-soft);color:var(--accent-hover)">${icon('code', 20)}</div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">My Network</div>
            <div class="kpi-value">${s.myConnections}</div>
            <div class="kpi-sub">${s.unreadMessages} unread direct messages</div>
          </div>
          <div class="kpi-ico" style="background:var(--teal-soft);color:var(--teal)">${icon('users', 20)}</div>
        </div>
        <div class="kpi-card">
          <div>
            <div class="kpi-label">Study Rooms Live</div>
            <div class="kpi-value">${s.activeStudyUsers}</div>
            <div class="kpi-sub">students focusing right now</div>
          </div>
          <div class="kpi-ico" style="background:var(--amber-soft);color:var(--amber)">${icon('timer', 20)}</div>
        </div>
      </div>

      <div class="dash-grid">
        <div style="display:flex;flex-direction:column;gap:18px">
          <div class="card">
            <div class="card-head">
              <h3 class="card-title">${icon('star', 16)} Featured Campus Projects</h3>
              <button class="btn btn-ghost btn-sm" onclick="App.navigate('projects')">View all</button>
            </div>
            <div style="display:flex;flex-direction:column;gap:11px">
              ${data.featuredProjects.map((p) => `
                <div style="padding:13px 15px;border-radius:12px;background:var(--bg-surface-2);border:1px solid var(--border);display:flex;justify-content:space-between;gap:12px;align-items:flex-start;cursor:pointer" onclick="App.navigate('projects')">
                  <div style="min-width:0">
                    <div style="display:flex;gap:7px;align-items:center;flex-wrap:wrap;margin-bottom:4px">
                      <strong style="font-size:.9rem">${esc(p.title)}</strong>
                      <span class="badge badge-accent">${esc(p.category)}</span>
                      ${p.status === 'Seeking Team' ? '<span class="badge badge-teal">Seeking Team</span>' : ''}
                    </div>
                    <p style="margin:0 0 8px;font-size:.8rem;color:var(--text-secondary);line-height:1.45">${esc(p.summary.slice(0, 130))}${p.summary.length > 130 ? '…' : ''}</p>
                    <div class="chip-list">${(p.techStack || []).slice(0, 4).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>
                  </div>
                  <div style="text-align:center;min-width:44px">
                    <div class="badge badge-neutral">▲ ${p.upvoteCount}</div>
                  </div>
                </div>`).join('')}
            </div>
          </div>

          <div class="card">
            <div class="card-head">
              <h3 class="card-title">${icon('zap', 16)} Live Campus Pulse</h3>
              <span class="badge badge-emerald">Real-Time WS</span>
            </div>
            <div id="dash-activity-list">
              ${data.activities.slice(0, 8).map((a) => `
                <div class="activity-item" onclick="App.navigate('${esc(a.target || 'dashboard')}')">
                  ${renderAvatar({ name: a.actorName, avatarColor: a.actorAvatarColor }, 'sm')}
                  <div style="min-width:0">
                    <div class="activity-text"><strong>${esc(a.actorName)}</strong> ${esc(a.text)}</div>
                    <div class="activity-time">${timeAgo(a.createdAt)}</div>
                  </div>
                </div>`).join('')}
            </div>
          </div>
        </div>

        <div style="display:flex;flex-direction:column;gap:18px">
          <div class="card">
            <div class="card-head">
              <h3 class="card-title">${icon('sparkles', 16)} Smart Skill Matches</h3>
              <button class="btn btn-ghost btn-sm" onclick="App.navigate('network')">Explore</button>
            </div>
            ${data.topMatches.length ? data.topMatches.map((m) => `
              <div style="display:flex;align-items:center;gap:11px;padding:10px 0;border-bottom:1px solid var(--border)">
                <div style="cursor:pointer" onclick="openUserProfile('${m.id}')">${renderAvatar(m, '', true)}</div>
                <div style="min-width:0;flex:1">
                  <strong style="font-size:.85rem;cursor:pointer" onclick="openUserProfile('${m.id}')">${esc(m.name)}</strong>
                  <div style="font-size:.73rem;color:var(--text-secondary)">${esc(m.company || m.batch)}</div>
                  <div style="font-size:.71rem;color:var(--teal);font-weight:600;margin-top:2px">${m.matchScore}% match · ${esc((m.sharedSkills || []).slice(0, 2).join(', ') || 'Cross-batch mentor')}</div>
                </div>
                <button class="btn btn-secondary btn-sm" data-quick-connect="${m.id}">${icon('userPlus', 13)}</button>
              </div>`).join('') : '<p style="font-size:.82rem;color:var(--text-muted)">You are already connected with top matches!</p>'}
          </div>

          <div class="card">
            <div class="card-head">
              <h3 class="card-title">${icon('calendar', 16)} Upcoming Events</h3>
              <button class="btn btn-ghost btn-sm" onclick="App.navigate('mentorship')">Office Hours</button>
            </div>
            ${data.events.map((ev) => `
              <div style="padding:10px 0;border-bottom:1px solid var(--border)">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px">
                  <strong style="font-size:.84rem">${esc(ev.title)}</strong>
                  <span class="badge badge-sky">${esc(ev.tag)}</span>
                </div>
                <div style="font-size:.74rem;color:var(--text-muted);margin-top:3px">${fmtDateTime(ev.date)} · ${esc(ev.host)}</div>
              </div>`).join('')}
          </div>

          <div class="card">
            <div class="card-head">
              <h3 class="card-title">${icon('users', 16)} Online Now (${data.onlineUsers.length})</h3>
            </div>
            <div class="chip-list">
              ${data.onlineUsers.map((ou) => `
                <button class="chip clickable" style="display:inline-flex;align-items:center;gap:6px" onclick="openUserProfile('${ou.id}')">
                  <span style="width:7px;height:7px;border-radius:50%;background:var(--emerald)"></span>
                  ${esc(ou.name.split(' ')[0])}
                </button>`).join('')}
            </div>
          </div>
        </div>
      </div>
    `;

    el.querySelectorAll('[data-quick-connect]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await API.post('/api/connections/request', { toId: btn.dataset.quickConnect });
          toast('Request Sent', 'Connection request sent!', 'success');
          btn.disabled = true;
          btn.textContent = 'Sent';
        } catch (e) { toast('Error', e.message, 'error'); }
      });
    });
  };

  // ---------- PROJECTS ----------
  const projState = { q: '', category: 'all', status: 'all', mine: false };

  V.projects = async function (el) {
    const params = new URLSearchParams();
    if (projState.q) params.set('q', projState.q);
    if (projState.category !== 'all') params.set('category', projState.category);
    if (projState.status !== 'all') params.set('status', projState.status);
    if (projState.mine) params.set('mine', 'true');
    const data = await API.get(`/api/projects?${params.toString()}`);
    const cats = App.state.meta.projectCategories || ['AI/ML', 'Systems', 'Web/App', 'Cybersecurity', 'IoT/Embedded', 'Research', 'Cloud/DevOps'];

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Projects & Team Finder</h1>
          <p>Showcase campus builds, get alumni code reviews, and recruit teammates in real time.</p>
        </div>
        <div class="head-actions">
          <button class="btn btn-primary" id="btn-new-project">${icon('plus', 16)} Publish Project</button>
        </div>
      </div>

      <div class="filter-bar">
        <input class="input" id="prj-search" placeholder="Search projects, tech stack, roles…" value="${esc(projState.q)}" />
        <select class="select" id="prj-cat">
          <option value="all">All Categories</option>
          ${cats.map((c) => `<option value="${esc(c)}" ${projState.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
        </select>
        <select class="select" id="prj-status">
          <option value="all" ${projState.status === 'all' ? 'selected' : ''}>All Statuses</option>
          <option value="Seeking Team" ${projState.status === 'Seeking Team' ? 'selected' : ''}>Seeking Team</option>
          <option value="Active" ${projState.status === 'Active' ? 'selected' : ''}>Active</option>
          <option value="Completed" ${projState.status === 'Completed' ? 'selected' : ''}>Completed</option>
        </select>
        <button class="btn ${projState.mine ? 'btn-primary' : 'btn-secondary'} btn-sm" id="prj-mine-btn">My Projects</button>
      </div>

      ${data.projects.length ? `<div class="grid-2">${data.projects.map((p) => {
        const isOwner = p.ownerId === App.state.user.id;
        const pendingApps = (p.applicants || []).filter((a) => a.status === 'pending').length;
        return `
        <div class="card card-hover" style="display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
            <div style="min-width:0">
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:6px">
                ${p.featured ? `<span class="badge badge-amber">${icon('star', 11)} Featured</span>` : ''}
                <span class="badge badge-accent">${esc(p.category)}</span>
                <span class="badge ${p.status === 'Seeking Team' ? 'badge-teal' : p.status === 'Completed' ? 'badge-emerald' : 'badge-sky'}">${esc(p.status)}</span>
              </div>
              <h3 style="margin:0;font-size:1.05rem;cursor:pointer" data-open-prj="${p.id}">${esc(p.title)}</h3>
            </div>
            <button class="vote-btn ${p.upvotedByMe ? 'active' : ''}" data-upvote-prj="${p.id}" style="min-width:44px;padding:6px 0">
              ${icon('up', 14)}<span>${p.upvoteCount}</span>
            </button>
          </div>
          <p style="margin:0;font-size:.84rem;color:var(--text-secondary);line-height:1.5">${esc(p.summary)}</p>
          <div class="chip-list">${(p.techStack || []).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>
          ${p.openRoles?.length ? `<div style="font-size:.77rem;color:var(--teal)"><strong>Open roles:</strong> ${esc(p.openRoles.join(' · '))}</div>` : ''}
          <div style="margin-top:auto;padding-top:12px;border-top:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
            <div style="display:flex;align-items:center;gap:8px;cursor:pointer" onclick="openUserProfile('${p.ownerId}')">
              ${renderAvatar(p.owner, 'sm')}
              <div><strong style="font-size:.8rem">${esc(p.owner?.name || 'Unknown')}</strong><div style="font-size:.7rem;color:var(--text-muted)">${p.memberProfiles.length} member${p.memberProfiles.length === 1 ? '' : 's'} · ${p.comments.length} comments</div></div>
            </div>
            <div style="display:flex;gap:6px;align-items:center">
              ${isOwner && pendingApps > 0 ? `<span class="badge badge-rose">${pendingApps} applicant${pendingApps > 1 ? 's' : ''}</span>` : ''}
              <button class="btn btn-ghost btn-icon sm" data-bm-prj="${p.id}" title="Bookmark">${icon('bookmark', 15)}</button>
              <button class="btn btn-secondary btn-sm" data-open-prj="${p.id}">Details</button>
            </div>
          </div>
        </div>`;
      }).join('')}</div>` : `<div class="card empty-state">${icon('code', 36)}<h3>No matching projects</h3><p>Try clearing your filters or publish a new campus project.</p></div>`}
    `;

    const bindProj = () => {
      document.getElementById('btn-new-project')?.addEventListener('click', openCreateProjectModal);
      document.getElementById('prj-cat')?.addEventListener('change', (e) => { projState.category = e.target.value; V.projects(el); });
      document.getElementById('prj-status')?.addEventListener('change', (e) => { projState.status = e.target.value; V.projects(el); });
      document.getElementById('prj-mine-btn')?.addEventListener('click', () => { projState.mine = !projState.mine; V.projects(el); });
      let sTimer;
      document.getElementById('prj-search')?.addEventListener('input', (e) => {
        clearTimeout(sTimer);
        sTimer = setTimeout(() => { projState.q = e.target.value; V.projects(el); }, 250);
      });
      el.querySelectorAll('[data-upvote-prj]').forEach((b) => b.addEventListener('click', async () => {
        await API.post(`/api/projects/${b.dataset.upvotePrj}/upvote`);
        V.projects(el);
      }));
      el.querySelectorAll('[data-bm-prj]').forEach((b) => b.addEventListener('click', async () => {
        const res = await API.post(`/api/projects/${b.dataset.bmPrj}/bookmark`);
        toast(res.bookmarked ? 'Bookmarked' : 'Removed', res.bookmarked ? 'Saved to your bookmarks.' : 'Removed from bookmarks.', 'info');
      }));
      el.querySelectorAll('[data-open-prj]').forEach((b) => b.addEventListener('click', () => {
        const prj = data.projects.find((x) => x.id === b.dataset.openPrj);
        if (prj) openProjectDetailModal(prj, () => V.projects(el));
      }));
    };
    bindProj();
  };

  function openCreateProjectModal() {
    const cats = App.state.meta.projectCategories || ['AI/ML', 'Systems', 'Web/App', 'Cybersecurity', 'IoT/Embedded', 'Research', 'Cloud/DevOps'];
    openModal('Publish New Project', `
      <form id="new-prj-form">
        <div class="field"><label>Project Title *</label><input class="input" name="title" placeholder="e.g., CampusGPT — Course Assistant RAG Engine" required /></div>
        <div class="form-row">
          <div class="field"><label>Category</label><select class="select" name="category">${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
          <div class="field"><label>Status</label><select class="select" name="status"><option>Seeking Team</option><option>Active</option><option>Completed</option></select></div>
        </div>
        <div class="field"><label>Summary *</label><textarea class="textarea" name="summary" placeholder="Describe the problem, architecture, and impact…" required></textarea></div>
        <div class="field"><label>Tech Stack (comma-separated)</label><input class="input" name="techStack" placeholder="Python, PyTorch, React, Docker" /></div>
        <div class="field"><label>Open Roles (comma-separated)</label><input class="input" name="openRoles" placeholder="Frontend Developer, ML Engineer" /></div>
        <div class="form-row">
          <div class="field"><label>GitHub Repository URL</label><input class="input" name="repoUrl" placeholder="https://github.com/..." /></div>
          <div class="field"><label>Live Demo URL</label><input class="input" name="demoUrl" placeholder="https://..." /></div>
        </div>
        <div class="modal-foot">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Publish (+40 XP)</button>
        </div>
      </form>
    `);
    document.getElementById('new-prj-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await API.post('/api/projects', Object.fromEntries(new FormData(e.target).entries()));
        closeModal();
        toast('Project Published!', 'Earned +40 Reputation XP.', 'success');
        App.renderCurrentView();
      } catch (err) { toast('Error', err.message, 'error'); }
    });
  }

  function openProjectDetailModal(p, refresh) {
    const me = App.state.user;
    const isOwner = p.ownerId === me.id;
    const isMember = (p.members || []).includes(me.id);
    const myPending = (p.applicants || []).some((a) => a.userId === me.id && a.status === 'pending');

    const appsHtml = (isOwner || me.role === 'admin') && p.applicants.length ? `
      <div style="margin-top:16px">
        <h4 style="margin:0 0 8px;font-size:.84rem">Team Applications</h4>
        ${p.applicants.map((a) => `
          <div style="padding:10px 12px;border-radius:10px;background:var(--bg-surface-2);border:1px solid var(--border);margin-bottom:8px;display:flex;justify-content:space-between;gap:10px;align-items:center;flex-wrap:wrap">
            <div>
              <strong>${esc(a.user?.name || 'Student')}</strong> <span class="badge badge-neutral">${esc(a.role)}</span>
              <div style="font-size:.78rem;color:var(--text-secondary);margin-top:3px">${esc(a.note || 'No note provided.')}</div>
            </div>
            ${a.status === 'pending' ? `<div style="display:flex;gap:6px">
              <button class="btn btn-teal btn-sm" data-app-act="accept" data-app-uid="${a.userId}">Accept</button>
              <button class="btn btn-danger btn-sm" data-app-act="decline" data-app-uid="${a.userId}">Decline</button>
            </div>` : `<span class="badge ${a.status === 'accepted' ? 'badge-emerald' : 'badge-neutral'}">${esc(a.status)}</span>`}
          </div>`).join('')}
      </div>` : '';

    const applyHtml = !isMember && !myPending && p.status !== 'Completed' ? `
      <form id="prj-apply-form" style="margin-top:16px;padding:13px;border-radius:12px;background:var(--bg-surface-2);border:1px solid var(--border)">
        <h4 style="margin:0 0 8px;font-size:.84rem">Apply to Join This Team</h4>
        <div class="form-row">
          <div class="field" style="margin-bottom:8px"><input class="input" name="role" value="${esc(p.openRoles[0] || 'Collaborator')}" placeholder="Target Role" /></div>
          <div class="field" style="margin-bottom:8px"><input class="input" name="note" placeholder="Brief note about your skills…" /></div>
        </div>
        <button class="btn btn-teal btn-sm" type="submit">Send Application</button>
      </form>` : myPending ? `<div style="margin-top:14px"><span class="badge badge-amber">Your application is pending review</span></div>` : '';

    openModal(esc(p.title), `
      <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:10px">
        <span class="badge badge-accent">${esc(p.category)}</span>
        <span class="badge badge-teal">${esc(p.status)}</span>
        ${p.repoUrl ? `<a class="badge badge-neutral" href="${esc(p.repoUrl)}" target="_blank" rel="noopener">${icon('external', 11)} GitHub Repo</a>` : ''}
        ${p.demoUrl ? `<a class="badge badge-sky" href="${esc(p.demoUrl)}" target="_blank" rel="noopener">${icon('external', 11)} Live Demo</a>` : ''}
      </div>
      <p style="font-size:.88rem;line-height:1.6;color:var(--text-secondary)">${esc(p.summary)}</p>
      <div class="chip-list" style="margin:12px 0">${(p.techStack || []).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0">
        <span style="font-size:.78rem;color:var(--text-muted);font-weight:600">Team:</span>
        ${p.memberProfiles.map((m) => `<span class="chip clickable" onclick="closeModal();openUserProfile('${m.id}')">${esc(m.name)}</span>`).join('')}
      </div>
      ${appsHtml}
      ${applyHtml}
      <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border)">
        <h4 style="margin:0 0 10px;font-size:.86rem">Feedback & Comments (${p.comments.length})</h4>
        <div style="display:flex;flex-direction:column;gap:8px;margin-bottom:12px">
          ${p.comments.map((c) => `
            <div style="padding:10px 12px;border-radius:10px;background:var(--bg-surface-2);border:1px solid var(--border)">
              <div style="display:flex;justify-content:space-between;font-size:.76rem;margin-bottom:3px">
                <strong>${esc(c.author?.name || 'Member')}</strong><span style="color:var(--text-muted)">${timeAgo(c.createdAt)}</span>
              </div>
              <div style="font-size:.83rem;color:var(--text-secondary)">${esc(c.text)}</div>
            </div>`).join('') || '<span style="font-size:.8rem;color:var(--text-muted)">No feedback yet. Be the first to review!</span>'}
        </div>
        <form id="prj-comment-form" style="display:flex;gap:8px">
          <input class="input" name="text" placeholder="Leave technical feedback or a question…" required />
          <button class="btn btn-primary btn-sm" type="submit">Post</button>
        </form>
      </div>
      ${(isOwner || me.role === 'admin') ? `<div class="modal-foot"><button class="btn btn-danger btn-sm" id="prj-del-btn">${icon('trash', 13)} Delete Project</button></div>` : ''}
    `, { large: true });

    document.getElementById('prj-apply-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await API.post(`/api/projects/${p.id}/apply`, Object.fromEntries(new FormData(e.target).entries()));
        toast('Applied!', 'The project owner has been notified.', 'success');
        openProjectDetailModal(res.project, refresh);
        refresh();
      } catch (err) { toast('Error', err.message, 'error'); }
    });
    document.querySelectorAll('[data-app-act]').forEach((b) => b.addEventListener('click', async () => {
      const res = await API.post(`/api/projects/${p.id}/applicants/${b.dataset.appUid}`, { action: b.dataset.appAct });
      toast('Updated', `Application ${b.dataset.appAct}ed.`, 'success');
      openProjectDetailModal(res.project, refresh);
      refresh();
    }));
    document.getElementById('prj-comment-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const res = await API.post(`/api/projects/${p.id}/comments`, Object.fromEntries(new FormData(e.target).entries()));
      openProjectDetailModal(res.project, refresh);
      refresh();
    });
    document.getElementById('prj-del-btn')?.addEventListener('click', async () => {
      if (!confirm('Delete this project permanently?')) return;
      await API.del(`/api/projects/${p.id}`);
      closeModal();
      toast('Deleted', 'Project removed.', 'info');
      refresh();
    });
  }

  // ---------- NETWORK & CONNECTIONS ----------
  const netState = { tab: 'discover', role: 'all', q: '' };

  V.network = async function (el) {
    const [usersRes, connRes] = await Promise.all([
      API.get(`/api/users?role=${encodeURIComponent(netState.role)}&q=${encodeURIComponent(netState.q)}`),
      API.get('/api/connections'),
    ]);

    const me = App.state.user;
    const discover = usersRes.users.filter((u) => u.id !== me.id);
    const pendingIn = connRes.incoming;
    const pendingOut = connRes.outgoing;
    const accepted = connRes.accepted;

    let bodyHtml = '';
    if (netState.tab === 'discover' || netState.tab === 'matches') {
      const list = netState.tab === 'matches'
        ? [...discover].sort((a, b) => b.matchScore - a.matchScore)
        : discover;
      bodyHtml = `
        <div class="filter-bar">
          <input class="input" id="net-q" placeholder="Search by name, skill, company, batch…" value="${esc(netState.q)}" />
          <select class="select" id="net-role">
            <option value="all" ${netState.role === 'all' ? 'selected' : ''}>All Roles</option>
            <option value="student" ${netState.role === 'student' ? 'selected' : ''}>Students</option>
            <option value="alumni" ${netState.role === 'alumni' ? 'selected' : ''}>Alumni</option>
            <option value="admin" ${netState.role === 'admin' ? 'selected' : ''}>Faculty / Admin</option>
          </select>
        </div>
        <div class="grid-3">
          ${list.map((u) => `
            <div class="card card-hover" style="display:flex;flex-direction:column;gap:11px">
              <div style="display:flex;gap:12px;align-items:center;cursor:pointer" onclick="openUserProfile('${u.id}')">
                ${renderAvatar(u, 'lg', true)}
                <div style="min-width:0">
                  <strong style="font-size:.94rem;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(u.name)}</strong>
                  <div style="margin:3px 0">${roleBadge(u.role, u.verified)}</div>
                  <div style="font-size:.75rem;color:var(--text-secondary)">${esc(u.company || u.batch)}</div>
                </div>
              </div>
              <div style="font-size:.8rem;color:var(--text-secondary);line-height:1.45">${esc(u.headline || '')}</div>
              <div class="chip-list">${(u.skills || []).slice(0, 4).map((s) => `<span class="chip ${(u.sharedSkills || []).includes(s) ? 'match' : ''}">${esc(s)}</span>`).join('')}</div>
              <div style="margin-top:auto;display:flex;justify-content:space-between;align-items:center;gap:8px;padding-top:10px;border-top:1px solid var(--border)">
                <span style="font-size:.74rem;color:var(--teal);font-weight:600">${u.matchScore}% match</span>
                <div style="display:flex;gap:6px">
                  ${u.connectionStatus === 'connected' ? `<button class="btn btn-primary btn-sm" onclick="App.openDm('${u.id}')">${icon('message', 13)} Chat</button>`
                    : u.connectionStatus === 'outgoing' ? `<button class="btn btn-secondary btn-sm" disabled>Pending</button>`
                    : u.connectionStatus === 'incoming' ? `<button class="btn btn-teal btn-sm" data-acc-conn="${u.connectionId}">Accept</button>`
                    : `<button class="btn btn-secondary btn-sm" data-req-conn="${u.id}">${icon('userPlus', 13)} Connect</button>`}
                </div>
              </div>
            </div>`).join('')}
        </div>`;
    } else if (netState.tab === 'connections') {
      bodyHtml = accepted.length ? `<div class="grid-3">${accepted.map((c) => `
        <div class="card card-hover">
          <div style="display:flex;gap:12px;align-items:center;margin-bottom:10px;cursor:pointer" onclick="openUserProfile('${c.user.id}')">
            ${renderAvatar(c.user, 'lg', true)}
            <div style="min-width:0"><strong>${esc(c.user.name)}</strong><div style="margin:3px 0">${roleBadge(c.user.role, c.user.verified)}</div><div style="font-size:.74rem;color:var(--text-secondary)">${esc(c.user.company || c.user.batch)}</div></div>
          </div>
          <div style="display:flex;gap:8px">
            <button class="btn btn-primary btn-sm" style="flex:1" onclick="App.openDm('${c.user.id}')">${icon('message', 13)} Message</button>
            <button class="btn btn-secondary btn-sm" onclick="openUserProfile('${c.user.id}')">Profile</button>
          </div>
        </div>`).join('')}</div>` : `<div class="card empty-state">${icon('users', 34)}<h3>No connections yet</h3><p>Head to Discover to connect with CSE peers and alumni mentors.</p></div>`;
    } else {
      bodyHtml = `
        <div class="grid-2">
          <div class="card">
            <h3 class="card-title" style="margin-bottom:12px">Incoming Requests (${pendingIn.length})</h3>
            ${pendingIn.length ? pendingIn.map((c) => `
              <div style="display:flex;align-items:center;gap:11px;padding:10px 0;border-bottom:1px solid var(--border)">
                ${renderAvatar(c.user, '', true)}
                <div style="flex:1;min-width:0"><strong>${esc(c.user.name)}</strong><div style="font-size:.75rem;color:var(--text-secondary)">${esc(c.user.batch)} · ${esc(c.user.track)}</div></div>
                <button class="btn btn-teal btn-sm" data-acc-conn="${c.id}">Accept</button>
                <button class="btn btn-danger btn-sm" data-dec-conn="${c.id}">Decline</button>
              </div>`).join('') : '<p style="font-size:.83rem;color:var(--text-muted)">All caught up! No incoming requests.</p>'}
          </div>
          <div class="card">
            <h3 class="card-title" style="margin-bottom:12px">Sent Requests (${pendingOut.length})</h3>
            ${pendingOut.length ? pendingOut.map((c) => `
              <div style="display:flex;align-items:center;gap:11px;padding:10px 0;border-bottom:1px solid var(--border)">
                ${renderAvatar(c.user, '', true)}
                <div style="flex:1;min-width:0"><strong>${esc(c.user.name)}</strong><div style="font-size:.75rem;color:var(--text-secondary)">${esc(c.user.company || c.user.batch)}</div></div>
                <span class="badge badge-amber">Pending</span>
              </div>`).join('') : '<p style="font-size:.83rem;color:var(--text-muted)">No outgoing requests waiting.</p>'}
          </div>
        </div>`;
    }

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Campus Network & Directory</h1>
          <p>Discover students, verified alumni, and faculty with live presence and skill-match scoring.</p>
        </div>
        <button class="btn btn-secondary" onclick="App.navigate('graph')">${icon('network', 15)} Open Visual Skill Graph</button>
      </div>
      <div class="seg-tabs">
        <button class="seg-tab ${netState.tab === 'discover' ? 'active' : ''}" data-ntab="discover">Discover</button>
        <button class="seg-tab ${netState.tab === 'matches' ? 'active' : ''}" data-ntab="matches">${icon('sparkles', 13)} Best Skill Matches</button>
        <button class="seg-tab ${netState.tab === 'connections' ? 'active' : ''}" data-ntab="connections">My Network (${accepted.length})</button>
        <button class="seg-tab ${netState.tab === 'requests' ? 'active' : ''}" data-ntab="requests">Requests ${pendingIn.length ? `<span class="nav-badge">${pendingIn.length}</span>` : ''}</button>
      </div>
      ${bodyHtml}
    `;

    el.querySelectorAll('[data-ntab]').forEach((b) => b.addEventListener('click', () => { netState.tab = b.dataset.ntab; V.network(el); }));
    document.getElementById('net-role')?.addEventListener('change', (e) => { netState.role = e.target.value; V.network(el); });
    let t;
    document.getElementById('net-q')?.addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { netState.q = e.target.value; V.network(el); }, 250); });
    el.querySelectorAll('[data-req-conn]').forEach((b) => b.addEventListener('click', async () => {
      await API.post('/api/connections/request', { toId: b.dataset.reqConn });
      toast('Request Sent', 'Connection request sent!', 'success');
      V.network(el);
    }));
    el.querySelectorAll('[data-acc-conn]').forEach((b) => b.addEventListener('click', async () => {
      await API.post(`/api/connections/${b.dataset.accConn}/respond`, { action: 'accept' });
      toast('Connected!', 'Added to your network (+10 XP).', 'success');
      await App.refreshMe();
      V.network(el);
    }));
    el.querySelectorAll('[data-dec-conn]').forEach((b) => b.addEventListener('click', async () => {
      await API.post(`/api/connections/${b.dataset.decConn}/respond`, { action: 'decline' });
      V.network(el);
    }));
  };
})();
