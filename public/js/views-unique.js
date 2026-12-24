(function () {
  const V = (window.Views = window.Views || {});

  // ---------- 1. ALUMNI MENTORSHIP OFFICE HOURS ----------
  V.mentorship = async function (el) {
    const data = await API.get('/api/mentorship/slots');
    const me = App.state.user;
    const canHost = me.role === 'alumni' || me.role === 'admin';

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Mentorship & Live Office Hours</h1>
          <p>Book 1-on-1 mock interviews, resume reviews, and thesis/grad-school sessions with verified CSE alumni.</p>
        </div>
        ${canHost ? `<button class="btn btn-primary" id="btn-new-slot">${icon('plus', 16)} Host Office Hour</button>` : ''}
      </div>
      <div class="grid-2">
        ${data.slots.length ? data.slots.map((s) => {
          const isHost = s.mentorId === me.id;
          const isBookedByMe = s.bookedBy === me.id;
          const statusCls = s.status === 'available' ? 'badge-emerald' : s.status === 'completed' ? 'badge-neutral' : 'badge-amber';
          return `
            <div class="card card-hover" style="display:flex;flex-direction:column;gap:12px">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
                <div style="display:flex;gap:11px;align-items:center;cursor:pointer" onclick="openUserProfile('${s.mentorId}')">
                  ${renderAvatar(s.mentor, '', true)}
                  <div>
                    <strong style="font-size:.94rem">${esc(s.mentor?.name || 'Mentor')}</strong>
                    <div style="font-size:.75rem;color:var(--text-secondary)">${esc(s.mentor?.company || '')}</div>
                  </div>
                </div>
                <span class="badge ${statusCls}">${esc(s.status)}</span>
              </div>
              <div>
                <span class="badge badge-accent" style="margin-bottom:6px">${esc(s.topic)}</span>
                <h3 style="margin:4px 0 6px;font-size:1.02rem">${esc(s.title)}</h3>
                <p style="margin:0;font-size:.82rem;color:var(--text-secondary);line-height:1.45">${esc(s.description)}</p>
              </div>
              <div style="font-size:.8rem;color:var(--text-primary);display:flex;align-items:center;gap:8px">
                ${icon('calendar', 14)} <strong>${fmtDateTime(s.dateTime)}</strong> · ${s.durationMinutes} min
              </div>
              ${s.status === 'booked' && (isHost || isBookedByMe) ? `
                <div style="padding:10px 12px;border-radius:10px;background:var(--bg-surface-2);border:1px solid var(--border);font-size:.78rem">
                  <div><strong>Booked by:</strong> ${esc(s.student?.name || 'Student')} ${s.studentNote ? `— "${esc(s.studentNote)}"` : ''}</div>
                  ${s.meetingLink ? `<div style="margin-top:4px"><a href="${esc(s.meetingLink)}" target="_blank" rel="noopener">${icon('external', 12)} Join Meeting Room</a></div>` : ''}
                </div>` : ''}
              <div style="margin-top:auto;display:flex;gap:8px;justify-content:flex-end;padding-top:10px;border-top:1px solid var(--border)">
                ${s.status === 'available' && !isHost ? `<button class="btn btn-teal btn-sm" data-book-slot="${s.id}" data-slot-title="${esc(s.title)}">Book 1-on-1 Slot</button>` : ''}
                ${s.status === 'booked' && isHost ? `<button class="btn btn-primary btn-sm" data-complete-slot="${s.id}">Mark Completed (+35 XP)</button>` : ''}
                ${s.status === 'booked' && (isHost || isBookedByMe) ? `<button class="btn btn-danger btn-sm" data-cancel-slot="${s.id}">Release</button>` : ''}
              </div>
            </div>`;
        }).join('') : `<div class="card empty-state">${icon('calendar', 34)}<h3>No office hour slots yet</h3><p>Check back soon or host one if you're an alumnus.</p></div>`}
      </div>
    `;

    document.getElementById('btn-new-slot')?.addEventListener('click', () => {
      const defDate = new Date(Date.now() + 86400000 * 3).toISOString().slice(0, 16);
      openModal('Host Mentorship Office Hour', `
        <form id="new-slot-form">
          <div class="field"><label>Session Title *</label><input class="input" name="title" placeholder="e.g., System Design & Resume Review" required /></div>
          <div class="form-row">
            <div class="field"><label>Topic</label><select class="select" name="topic"><option>System Design</option><option>Career Prep</option><option>Graduate School</option><option>AI & Research</option><option>Cybersecurity</option><option>Frontend/Full-Stack</option></select></div>
            <div class="field"><label>Duration (min)</label><input class="input" type="number" name="durationMinutes" value="30" min="15" max="90" /></div>
          </div>
          <div class="field"><label>Date & Time</label><input class="input" type="datetime-local" name="dateTime" value="${defDate}" required /></div>
          <div class="field"><label>Description</label><textarea class="textarea" name="description" placeholder="What students should prepare beforehand…"></textarea></div>
          <div class="field"><label>Meeting Link (optional)</label><input class="input" name="meetingLink" placeholder="https://meet.google.com/..." /></div>
          <div class="modal-foot">
            <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button type="submit" class="btn btn-primary">Publish Slot (+25 XP)</button>
          </div>
        </form>
      `);
      document.getElementById('new-slot-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await API.post('/api/mentorship/slots', Object.fromEntries(new FormData(e.target).entries()));
          closeModal();
          toast('Slot Published!', 'Students can now book your office hour.', 'success');
          V.mentorship(el);
        } catch (err) { toast('Error', err.message, 'error'); }
      });
    });

    el.querySelectorAll('[data-book-slot]').forEach((b) => b.addEventListener('click', () => {
      openModal(`Book: ${esc(b.dataset.slotTitle)}`, `
        <form id="book-slot-form">
          <div class="field"><label>What would you like to discuss?</label><textarea class="textarea" name="note" placeholder="Share your goal, resume link, or specific question for the mentor…" required></textarea></div>
          <div class="modal-foot">
            <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button type="submit" class="btn btn-teal">Confirm Booking</button>
          </div>
        </form>
      `);
      document.getElementById('book-slot-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await API.post(`/api/mentorship/slots/${b.dataset.bookSlot}/book`, Object.fromEntries(new FormData(e.target).entries()));
          closeModal();
          toast('Booked!', 'Your mentor has been notified.', 'success');
          V.mentorship(el);
        } catch (err) { toast('Error', err.message, 'error'); }
      });
    }));
    el.querySelectorAll('[data-cancel-slot]').forEach((b) => b.addEventListener('click', async () => {
      await API.post(`/api/mentorship/slots/${b.dataset.cancelSlot}/cancel`);
      toast('Released', 'Office hour slot is available again.', 'info');
      V.mentorship(el);
    }));
    el.querySelectorAll('[data-complete-slot]').forEach((b) => b.addEventListener('click', async () => {
      await API.post(`/api/mentorship/slots/${b.dataset.completeSlot}/complete`);
      toast('Completed!', 'Earned +35 Mentor XP.', 'success');
      V.mentorship(el);
    }));
  };

  // ---------- 2. JOB & INTERNSHIP REFERRAL BOARD ----------
  V.referrals = async function (el) {
    const data = await API.get('/api/referrals');
    const me = App.state.user;
    const canPost = me.role === 'alumni' || me.role === 'admin';

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Job & Internship Referral Board</h1>
          <p>Exclusive referral openings posted by verified alumni with live slot tracking and status updates.</p>
        </div>
        ${canPost ? `<button class="btn btn-primary" id="btn-new-ref">${icon('plus', 16)} Post Referral</button>` : ''}
      </div>
      <div class="grid-2">
        ${data.referrals.map((r) => {
          const left = Math.max(0, r.totalSlots - r.usedSlots);
          const pct = r.totalSlots ? Math.round((r.usedSlots / r.totalSlots) * 100) : 0;
          const isPoster = r.posterId === me.id;
          return `
            <div class="card card-hover" style="display:flex;flex-direction:column;gap:12px">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px">
                <div>
                  <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:5px">
                    <span class="badge badge-sky">${esc(r.company)}</span>
                    <span class="badge badge-neutral">${esc(r.type)}</span>
                    <span class="badge ${left > 0 ? 'badge-emerald' : 'badge-rose'}">${left > 0 ? `${left}/${r.totalSlots} slots left` : 'Filled'}</span>
                  </div>
                  <h3 style="margin:2px 0;font-size:1.05rem">${esc(r.role)}</h3>
                  <div style="font-size:.76rem;color:var(--text-secondary)">${esc(r.location)} · Posted by ${esc(r.poster?.name || 'Alumni')}</div>
                </div>
              </div>
              <p style="margin:0;font-size:.82rem;color:var(--text-secondary);line-height:1.45">${esc(r.description)}</p>
              <div class="chip-list">${(r.techStack || []).map((t) => `<span class="chip">${esc(t)}</span>`).join('')}</div>
              <div>
                <div style="display:flex;justify-content:space-between;font-size:.72rem;color:var(--text-muted);margin-bottom:4px">
                  <span>Referral quota used</span><span>${r.usedSlots} / ${r.totalSlots}</span>
                </div>
                <div class="progress"><span style="width:${pct}%"></span></div>
              </div>
              ${r.requests?.length ? `
                <div style="margin-top:4px;padding-top:10px;border-top:1px solid var(--border)">
                  <div style="font-size:.76rem;font-weight:700;color:var(--text-secondary);margin-bottom:6px">Requests (${r.requests.length})</div>
                  ${r.requests.map((rq) => `
                    <div style="padding:9px 10px;border-radius:9px;background:var(--bg-surface-2);border:1px solid var(--border);margin-bottom:6px">
                      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
                        <strong style="font-size:.82rem">${esc(rq.student?.name || 'Student')}</strong>
                        <span class="badge ${rq.status === 'referred' ? 'badge-emerald' : rq.status === 'closed' ? 'badge-neutral' : 'badge-amber'}">${esc(rq.status)}</span>
                      </div>
                      <div style="font-size:.76rem;color:var(--text-secondary);margin:4px 0">${esc(rq.pitch)}</div>
                      ${rq.resumeUrl ? `<a href="${esc(rq.resumeUrl)}" target="_blank" rel="noopener" style="font-size:.74rem">${icon('external', 11)} Portfolio / Resume</a>` : ''}
                      ${(isPoster || me.role === 'admin') ? `<div style="display:flex;gap:6px;margin-top:6px">
                        <button class="btn btn-teal btn-sm" data-rq-id="${rq.id}" data-rq-st="referred">Mark Referred</button>
                        <button class="btn btn-secondary btn-sm" data-rq-id="${rq.id}" data-rq-st="closed">Close</button>
                      </div>` : ''}
                    </div>`).join('')}
                </div>` : ''}
              <div style="margin-top:auto;display:flex;justify-content:space-between;align-items:center;padding-top:10px;border-top:1px solid var(--border)">
                <span style="font-size:.73rem;color:var(--text-muted)">Deadline: ${new Date(r.deadline).toLocaleDateString()}</span>
                ${r.myRequest ? `<span class="badge ${r.myRequest.status === 'referred' ? 'badge-emerald' : 'badge-amber'}">Your status: ${esc(r.myRequest.status)}</span>`
                  : (!isPoster && left > 0 ? `<button class="btn btn-primary btn-sm" data-req-ref="${r.id}" data-ref-label="${esc(r.company + ' — ' + r.role)}">Request Referral</button>` : '')}
              </div>
            </div>`;
        }).join('')}
      </div>
    `;

    document.getElementById('btn-new-ref')?.addEventListener('click', () => {
      openModal('Post Alumni Referral Opening', `
        <form id="new-ref-form">
          <div class="form-row">
            <div class="field"><label>Company *</label><input class="input" name="company" placeholder="e.g., Cloudflare" required /></div>
            <div class="field"><label>Type</label><select class="select" name="type"><option>Internship</option><option>Research Intern</option><option>Full-Time</option><option>New Grad</option></select></div>
          </div>
          <div class="field"><label>Role Title *</label><input class="input" name="role" placeholder="e.g., Systems Engineering Intern" required /></div>
          <div class="form-row">
            <div class="field"><label>Location</label><input class="input" name="location" placeholder="Remote / Hybrid" /></div>
            <div class="field"><label>Referral Slots</label><input class="input" type="number" name="totalSlots" value="3" min="1" max="20" /></div>
          </div>
          <div class="field"><label>Tech Stack (comma-separated)</label><input class="input" name="techStack" placeholder="Rust, Go, Networking, Linux" /></div>
          <div class="field"><label>Description</label><textarea class="textarea" name="description" placeholder="What makes a strong referral candidate…"></textarea></div>
          <div class="modal-foot">
            <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button type="submit" class="btn btn-primary">Publish Referral (+30 XP)</button>
          </div>
        </form>
      `);
      document.getElementById('new-ref-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await API.post('/api/referrals', Object.fromEntries(new FormData(e.target).entries()));
          closeModal();
          toast('Referral Published!', 'Earned +30 Mentor XP.', 'success');
          V.referrals(el);
        } catch (err) { toast('Error', err.message, 'error'); }
      });
    });

    el.querySelectorAll('[data-req-ref]').forEach((b) => b.addEventListener('click', () => {
      openModal(`Request Referral`, `
        <p style="font-size:.86rem;color:var(--text-secondary);margin-top:0"><strong>${esc(b.dataset.refLabel)}</strong></p>
        <form id="apply-ref-form">
          <div class="field"><label>Short Pitch *</label><textarea class="textarea" name="pitch" placeholder="Highlight your best relevant projects, coursework, or contest results…" required></textarea></div>
          <div class="field"><label>Resume / GitHub / Portfolio URL</label><input class="input" name="resumeUrl" value="${esc(me.github || '')}" placeholder="https://github.com/..." /></div>
          <div class="modal-foot">
            <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
            <button type="submit" class="btn btn-primary">Submit Request</button>
          </div>
        </form>
      `);
      document.getElementById('apply-ref-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        try {
          await API.post(`/api/referrals/${b.dataset.reqRef}/request`, Object.fromEntries(new FormData(e.target).entries()));
          closeModal();
          toast('Request Sent!', 'The alumni engineer has been notified.', 'success');
          V.referrals(el);
        } catch (err) { toast('Error', err.message, 'error'); }
      });
    }));

    el.querySelectorAll('[data-rq-id]').forEach((b) => b.addEventListener('click', async () => {
      await API.post(`/api/referrals/requests/${b.dataset.rqId}`, { status: b.dataset.rqSt });
      toast('Updated!', `Candidate marked as ${b.dataset.rqSt}.`, 'success');
      V.referrals(el);
    }));
  };

  // ---------- 3. INTERACTIVE CAMPUS SKILL GRAPH (CANVAS FORCE LAYOUT) ----------
  let graphAnimId = null;
  V.stopGraph = function () {
    if (graphAnimId) { cancelAnimationFrame(graphAnimId); graphAnimId = null; }
  };

  V.graph = async function (el) {
    V.stopGraph();
    const data = await API.get('/api/network/graph');
    let showSkills = true;

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Interactive Campus Skill Graph</h1>
          <p>Live force-directed topology of students, verified alumni, connections, and shared CSE skills. Drag nodes or click any member.</p>
        </div>
        <div class="head-actions">
          <button class="btn btn-secondary btn-sm" id="graph-toggle-skills">Toggle Skill Nodes</button>
          <button class="btn btn-secondary btn-sm" id="graph-reheat">${icon('refresh', 14)} Re-layout</button>
        </div>
      </div>
      <div class="graph-wrap" id="graph-wrap">
        <canvas id="skill-graph-canvas"></canvas>
        <div class="graph-hud">
          <span class="badge badge-neutral" id="graph-hover-info">Hover a node to inspect connections · Click member for profile</span>
        </div>
        <div class="graph-legend">
          <span><i class="dot-swatch" style="background:#6366f1"></i> Student</span>
          <span><i class="dot-swatch" style="background:#14b8a6"></i> Alumni</span>
          <span><i class="dot-swatch" style="background:#f59e0b"></i> Admin</span>
          <span><i class="dot-swatch" style="background:#38bdf8"></i> Shared Skill</span>
        </div>
      </div>
    `;

    const wrap = document.getElementById('graph-wrap');
    const canvas = document.getElementById('skill-graph-canvas');
    const hoverInfo = document.getElementById('graph-hover-info');
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      const r = wrap.getBoundingClientRect();
      canvas.width = r.width * dpr;
      canvas.height = r.height * dpr;
      canvas.style.width = `${r.width}px`;
      canvas.style.height = `${r.height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      return { W: r.width, H: r.height };
    };
    let { W, H } = resize();

    const nodes = data.nodes.map((n, i) => {
      const angle = (i / Math.max(1, data.nodes.length)) * Math.PI * 2;
      const rad = n.type === 'skill' ? Math.min(W, H) * 0.22 : Math.min(W, H) * 0.34;
      return {
        ...n,
        x: W / 2 + Math.cos(angle) * rad + (Math.random() - 0.5) * 30,
        y: H / 2 + Math.sin(angle) * rad + (Math.random() - 0.5) * 30,
        vx: 0,
        vy: 0,
        r: n.type === 'skill' ? 12 + (n.count || 2) * 1.4 : 20,
      };
    });
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const links = data.links
      .map((l) => ({ source: nodeMap.get(l.source), target: nodeMap.get(l.target), type: l.type }))
      .filter((l) => l.source && l.target);

    let hovered = null;
    let dragging = null;
    let dragMoved = false;

    const getPointer = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const hitNode = (px, py) => {
      for (let i = nodes.length - 1; i >= 0; i--) {
        const n = nodes[i];
        if (!showSkills && n.type === 'skill') continue;
        if (Math.hypot(n.x - px, n.y - py) <= n.r + 5) return n;
      }
      return null;
    };

    canvas.addEventListener('pointerdown', (e) => {
      const p = getPointer(e);
      dragging = hitNode(p.x, p.y);
      dragMoved = false;
    });
    canvas.addEventListener('pointermove', (e) => {
      const p = getPointer(e);
      if (dragging) {
        dragging.x = p.x; dragging.y = p.y; dragging.vx = 0; dragging.vy = 0;
        dragMoved = true;
      } else {
        hovered = hitNode(p.x, p.y);
        canvas.style.cursor = hovered ? 'pointer' : 'grab';
        hoverInfo.textContent = hovered
          ? hovered.type === 'user'
            ? `${hovered.label} (${hovered.role}) · ${hovered.company || hovered.batch} · ${hovered.xp} XP`
            : `Skill: ${hovered.label} · ${hovered.count} members`
          : 'Hover a node to inspect connections · Click member for profile';
      }
    });
    canvas.addEventListener('pointerup', () => {
      if (dragging && !dragMoved && dragging.type === 'user') {
        openUserProfile(dragging.id);
      }
      dragging = null;
    });

    document.getElementById('graph-toggle-skills')?.addEventListener('click', () => { showSkills = !showSkills; });
    document.getElementById('graph-reheat')?.addEventListener('click', () => {
      for (const n of nodes) {
        n.vx += (Math.random() - 0.5) * 14;
        n.vy += (Math.random() - 0.5) * 14;
      }
    });

    const tick = () => {
      if (!document.getElementById('skill-graph-canvas')) { V.stopGraph(); return; }
      const visible = nodes.filter((n) => showSkills || n.type !== 'skill');

      // Forces
      for (let i = 0; i < visible.length; i++) {
        const a = visible[i];
        // Center pull
        a.vx += (W / 2 - a.x) * 0.0022;
        a.vy += (H / 2 - a.y) * 0.0022;
        for (let j = i + 1; j < visible.length; j++) {
          const b = visible[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let dist = Math.hypot(dx, dy) || 1;
          const minDist = a.r + b.r + 58;
          if (dist < 220) {
            const rep = 420 / (dist * dist);
            const fx = (dx / dist) * rep;
            const fy = (dy / dist) * rep;
            a.vx -= fx; a.vy -= fy;
            b.vx += fx; b.vy += fy;
          }
          if (dist < minDist) {
            const push = (minDist - dist) * 0.025;
            const fx = (dx / dist) * push;
            const fy = (dy / dist) * push;
            a.vx -= fx; a.vy -= fy;
            b.vx += fx; b.vy += fy;
          }
        }
      }

      for (const l of links) {
        if (!showSkills && l.type === 'skill') continue;
        const dx = l.target.x - l.source.x;
        const dy = l.target.y - l.source.y;
        const dist = Math.hypot(dx, dy) || 1;
        const targetDist = l.type === 'connection' ? 140 : 108;
        const k = l.type === 'connection' ? 0.009 : 0.004;
        const force = (dist - targetDist) * k;
        const fx = (dx / dist) * force;
        const fy = (dy / dist) * force;
        l.source.vx += fx; l.source.vy += fy;
        l.target.vx -= fx; l.target.vy -= fy;
      }

      for (const n of visible) {
        if (n === dragging) continue;
        n.vx *= 0.85; n.vy *= 0.85;
        n.x = Math.max(40, Math.min(W - 40, n.x + n.vx));
        n.y = Math.max(54, Math.min(H - 54, n.y + n.vy));
      }

      // Draw
      ctx.clearRect(0, 0, W, H);
      for (const l of links) {
        if (!showSkills && l.type === 'skill') continue;
        const active = hovered && (l.source === hovered || l.target === hovered);
        ctx.beginPath();
        ctx.moveTo(l.source.x, l.source.y);
        ctx.lineTo(l.target.x, l.target.y);
        if (l.type === 'connection') {
          ctx.strokeStyle = active ? 'rgba(99,102,241,0.95)' : hovered ? 'rgba(148,163,184,0.12)' : 'rgba(129,140,248,0.42)';
          ctx.lineWidth = active ? 2.6 : 1.5;
        } else {
          ctx.strokeStyle = active ? 'rgba(56,189,248,0.85)' : hovered ? 'rgba(148,163,184,0.08)' : 'rgba(56,189,248,0.18)';
          ctx.lineWidth = active ? 1.8 : 1;
        }
        ctx.stroke();
      }

      const isLight = document.documentElement.getAttribute('data-theme') === 'light';
      for (const n of visible) {
        const isHov = hovered === n;
        const connectedToHov = hovered && links.some((l) => (l.source === hovered && l.target === n) || (l.target === hovered && l.source === n));
        ctx.globalAlpha = !hovered || isHov || connectedToHov ? 1 : 0.28;

        if (n.type === 'skill') {
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fillStyle = isLight ? 'rgba(2,132,199,0.14)' : 'rgba(56,189,248,0.2)';
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = isHov ? 2.5 : 1.4;
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = isLight ? '#0f172a' : '#e0f2fe';
          ctx.font = '600 10.5px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(n.label, n.x, n.y);
        } else {
          const color = n.role === 'admin' ? '#f59e0b' : n.role === 'alumni' ? '#14b8a6' : '#6366f1';
          if (n.online || isHov) {
            ctx.beginPath();
            ctx.arc(n.x, n.y, n.r + 5, 0, Math.PI * 2);
            ctx.fillStyle = n.online ? 'rgba(16,185,129,0.22)' : 'rgba(99,102,241,0.25)';
            ctx.fill();
          }
          ctx.beginPath();
          ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
          ctx.fillStyle = color;
          ctx.fill();
          ctx.lineWidth = isHov ? 3 : 2;
          ctx.strokeStyle = n.online ? '#10b981' : (isLight ? '#fff' : '#0f1523');
          ctx.stroke();

          ctx.fillStyle = '#fff';
          ctx.font = '700 11px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(initials(n.label), n.x, n.y);

          ctx.fillStyle = isLight ? '#0f172a' : '#f1f5f9';
          ctx.font = '600 11px Inter, sans-serif';
          ctx.fillText(n.label.split(' ')[0], n.x, n.y + n.r + 12);
        }
      }
      ctx.globalAlpha = 1;
      graphAnimId = requestAnimationFrame(tick);
    };
    tick();
  };

  // ---------- 4. LIVE COLLABORATIVE STUDY / POMODORO ROOMS ----------
  let studyTickInterval = null;
  let cachedRooms = [];

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = String(Math.floor(s / 60)).padStart(2, '0');
    const r = String(s % 60).padStart(2, '0');
    return `${m}:${r}`;
  }

  V.handleStudyRoomsUpdate = function (rooms) {
    cachedRooms = rooms;
    if (App.state.view === 'studyRooms') {
      const container = document.getElementById('study-rooms-container');
      if (container) renderStudyRoomsGrid(container);
    }
  };

  function renderStudyRoomsGrid(container) {
    const me = App.state.user;
    container.innerHTML = cachedRooms.map((r) => {
      const inRoom = (r.participants || []).includes(me.id);
      return `
        <div class="card" style="display:flex;flex-direction:column;gap:12px;border-top:3px solid ${esc(r.accent || '#6366f1')}">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px">
            <div>
              <h3 style="margin:0;font-size:1.06rem">${esc(r.name)}</h3>
              <div style="font-size:.78rem;color:var(--text-secondary)">${esc(r.topic)}</div>
            </div>
            <span class="badge ${r.timer.running ? 'badge-emerald' : 'badge-neutral'}">${r.timer.mode === 'break' ? 'Break' : 'Focus'} ${r.timer.running ? '· Live' : ''}</span>
          </div>

          <div style="background:var(--bg-surface-2);border:1px solid var(--border);border-radius:14px;padding:8px 12px">
            <div class="timer-display" data-room-timer="${r.id}">${formatMMSS(r.timer.remainingSec)}</div>
            <div style="display:flex;justify-content:center;gap:8px;padding-bottom:8px">
              <button class="btn ${r.timer.running ? 'btn-secondary' : 'btn-primary'} btn-sm" data-timer-act="${r.timer.running ? 'pause' : 'start'}" data-room-id="${r.id}">${icon(r.timer.running ? 'pause' : 'play', 13)} ${r.timer.running ? 'Pause' : 'Start'}</button>
              <button class="btn btn-secondary btn-sm" data-timer-act="reset" data-timer-mode="focus" data-room-id="${r.id}">25m</button>
              <button class="btn btn-secondary btn-sm" data-timer-act="reset" data-timer-mode="break" data-room-id="${r.id}">5m</button>
            </div>
          </div>

          <div>
            <div style="font-size:.75rem;color:var(--text-muted);font-weight:600;margin-bottom:6px">Studying Now (${r.participantProfiles.length})</div>
            <div class="chip-list">
              ${r.participantProfiles.length ? r.participantProfiles.map((p) => `<span class="chip clickable" onclick="openUserProfile('${p.id}')" style="display:inline-flex;align-items:center;gap:5px"><span style="width:7px;height:7px;border-radius:50%;background:var(--emerald)"></span>${esc(p.name.split(' ')[0])}</span>`).join('') : '<span style="font-size:.77rem;color:var(--text-muted)">Room empty — jump in!</span>'}
            </div>
          </div>

          <div style="max-height:130px;overflow-y:auto;background:var(--bg-base);border:1px solid var(--border);border-radius:10px;padding:8px 10px;display:flex;flex-direction:column;gap:5px">
            ${(r.messages || []).slice(-6).map((m) => `<div style="font-size:.77rem"><strong>${esc(m.senderName.split(' ')[0])}:</strong> <span style="color:var(--text-secondary)">${esc(m.text)}</span></div>`).join('') || '<span style="font-size:.75rem;color:var(--text-muted)">Share your sprint goal here…</span>'}
          </div>

          <form data-room-msg-form="${r.id}" style="display:flex;gap:6px">
            <input class="input" name="text" placeholder="Sprint check-in…" style="padding:7px 10px;font-size:.8rem" required />
            <button class="btn btn-secondary btn-sm" type="submit">${icon('send', 13)}</button>
          </form>

          <button class="btn ${inRoom ? 'btn-danger' : 'btn-teal'} btn-sm" data-room-toggle="${r.id}" data-in-room="${inRoom}">
            ${inRoom ? 'Leave Room' : 'Join Focus Room'}
          </button>
        </div>`;
    }).join('');

    container.querySelectorAll('[data-timer-act]').forEach((b) => b.addEventListener('click', async () => {
      const res = await API.post(`/api/study-rooms/${b.dataset.roomId}/timer`, { action: b.dataset.timerAct, mode: b.dataset.timerMode || 'focus' });
      if (WSClient.isFallback() && res.room) {
        cachedRooms = cachedRooms.map((x) => (x.id === res.room.id ? res.room : x));
        renderStudyRoomsGrid(container);
      }
    }));
    container.querySelectorAll('[data-room-toggle]').forEach((b) => b.addEventListener('click', async () => {
      const act = b.dataset.inRoom === 'true' ? 'leave' : 'join';
      await API.post(`/api/study-rooms/${b.dataset.roomToggle}/${act}`);
      toast(act === 'join' ? 'Joined Focus Room!' : 'Left Room', 'Timer and presence synced.', 'info');
      if (WSClient.isFallback()) {
        const d = await API.get('/api/study-rooms');
        V.handleStudyRoomsUpdate(d.rooms);
      }
    }));
    container.querySelectorAll('[data-room-msg-form]').forEach((f) => f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const input = f.querySelector('input');
      const text = input.value.trim();
      if (!text) return;
      input.value = '';
      const res = await API.post(`/api/study-rooms/${f.dataset.roomMsgForm}/messages`, { text });
      if (WSClient.isFallback() && res.room) {
        cachedRooms = cachedRooms.map((x) => (x.id === res.room.id ? res.room : x));
        renderStudyRoomsGrid(container);
      }
    }));
  }

  V.studyRooms = async function (el) {
    clearInterval(studyTickInterval);
    const data = await API.get('/api/study-rooms');
    cachedRooms = data.rooms;

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Live Study & Pomodoro Rooms</h1>
          <p>Synchronized focus timers & real-time check-ins shared across everyone in the room via WebSocket.</p>
        </div>
        <span class="badge badge-emerald">Synced Timer Live</span>
      </div>
      <div class="grid-3" id="study-rooms-container"></div>
    `;
    renderStudyRoomsGrid(document.getElementById('study-rooms-container'));

    studyTickInterval = setInterval(() => {
      if (App.state.view !== 'studyRooms') { clearInterval(studyTickInterval); return; }
      for (const r of cachedRooms) {
        if (r.timer.running && r.timer.remainingSec > 0) {
          r.timer.remainingSec -= 1;
          const node = document.querySelector(`[data-room-timer="${r.id}"]`);
          if (node) node.textContent = formatMMSS(r.timer.remainingSec);
        }
      }
    }, 1000);
  };

  // ---------- 5. REPUTATION LEADERBOARD ----------
  V.leaderboard = async function (el) {
    const data = await API.get('/api/leaderboard');
    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Campus Contributors Leaderboard</h1>
          <p>Reputation XP earned through shipped projects, accepted forum answers, mentorship, referrals, and endorsements.</p>
        </div>
      </div>
      <div class="card">
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr><th>Rank</th><th>Member</th><th>Role</th><th>Projects</th><th>Solutions</th><th>Referrals</th><th>Mentorships</th><th>Endorsements</th><th>Total XP</th></tr>
            </thead>
            <tbody>
              ${data.leaderboard.map((u, idx) => `
                <tr style="cursor:pointer" onclick="openUserProfile('${u.id}')">
                  <td><strong>${idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`}</strong></td>
                  <td><div style="display:flex;align-items:center;gap:10px">${renderAvatar(u, 'sm', true)}<div><strong>${esc(u.name)}</strong><div style="font-size:.73rem;color:var(--text-muted)">${esc(u.company || u.batch)}</div></div></div></td>
                  <td>${roleBadge(u.role, u.verified)}</td>
                  <td>${u.metrics.projectsBuilt}</td>
                  <td>${u.metrics.acceptedAnswers}</td>
                  <td>${u.metrics.referralsGiven}</td>
                  <td>${u.metrics.mentorshipCount}</td>
                  <td>${u.metrics.endorsementsReceived}</td>
                  <td><span class="badge badge-accent" style="font-size:.82rem">${u.xp || 0} XP</span></td>
                </tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  };
})();
