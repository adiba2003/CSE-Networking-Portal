(function () {
  const V = (window.Views = window.Views || {});

  // ---------- REAL-TIME MESSAGING ----------
  const chatState = {
    type: 'channel',
    targetId: 'chn_general',
    conversations: { channels: [], directMessages: [] },
    messages: [],
    typingText: '',
    showCode: false,
  };
  let typingTimeout = null;
  let lastTypingSent = 0;

  V.setActiveChat = function (type, targetId) {
    chatState.type = type;
    chatState.targetId = targetId;
  };

  V.handleIncomingMessage = function (msg) {
    if (App.state.view !== 'messages') return;
    const isSameChannel = chatState.type === 'channel' && msg.channelId === chatState.targetId;
    const isSameDm = chatState.type === 'dm' && msg.dmKey && (msg.senderId === chatState.targetId || msg.recipientId === chatState.targetId);
    if (isSameChannel || isSameDm) {
      if (!chatState.messages.some((m) => m.id === msg.id)) {
        chatState.messages.push(msg);
        renderMessageList();
      }
      if (msg.senderId !== App.state.user.id) {
        API.get(`/api/messages/history?type=${chatState.type}&targetId=${encodeURIComponent(chatState.targetId)}`).catch(() => {});
      }
    }
    refreshConversationList();
  };

  V.handleReactionUpdate = function ({ id, reactions }) {
    const m = chatState.messages.find((x) => x.id === id);
    if (m) {
      m.reactions = reactions;
      renderMessageList();
    }
  };

  V.handleTyping = function (payload) {
    if (App.state.view !== 'messages') return;
    const matches = (chatState.type === 'channel' && payload.chatType === 'channel' && payload.targetId === chatState.targetId) ||
      (chatState.type === 'dm' && payload.chatType === 'dm' && payload.fromUserId === chatState.targetId);
    if (!matches) return;
    const bar = document.getElementById('typing-indicator');
    if (!bar) return;
    if (payload.isTyping) {
      bar.textContent = `${payload.fromName} is typing…`;
      clearTimeout(typingTimeout);
      typingTimeout = setTimeout(() => { if (bar) bar.textContent = ''; }, 3000);
    } else {
      bar.textContent = '';
    }
  };

  V.handleReadReceipt = function ({ byUserId }) {
    if (App.state.view !== 'messages' || chatState.type !== 'dm' || byUserId !== chatState.targetId) return;
    chatState.messages.forEach((m) => {
      if (!Array.isArray(m.readBy)) m.readBy = [];
      if (!m.readBy.includes(byUserId)) m.readBy.push(byUserId);
    });
    renderMessageList();
  };

  async function refreshConversationList() {
    try {
      chatState.conversations = await API.get('/api/messages/conversations');
      const box = document.getElementById('chat-conv-list');
      if (!box) return;
      const { channels, directMessages } = chatState.conversations;
      box.innerHTML = `
        <div class="chat-section-label">Campus Channels</div>
        ${channels.map((ch) => `
          <button class="chat-item ${chatState.type === 'channel' && chatState.targetId === ch.id ? 'active' : ''}" data-chat-type="channel" data-chat-id="${ch.id}">
            <div class="avatar sm" style="background:var(--bg-surface-3);color:var(--accent-hover)">${icon(ch.icon || 'hash', 15)}</div>
            <div class="chat-item-body">
              <div class="chat-item-top"><strong>#${esc(ch.name)}</strong>${ch.unreadCount ? `<span class="nav-badge">${ch.unreadCount}</span>` : ''}</div>
              <div class="chat-item-preview">${esc(ch.lastMessage?.text || ch.description)}</div>
            </div>
          </button>`).join('')}
        <div class="chat-section-label">Direct Messages</div>
        ${directMessages.length ? directMessages.map((dm) => `
          <button class="chat-item ${chatState.type === 'dm' && chatState.targetId === dm.id ? 'active' : ''}" data-chat-type="dm" data-chat-id="${dm.id}">
            ${renderAvatar(dm.peer, 'sm', true)}
            <div class="chat-item-body">
              <div class="chat-item-top"><strong>${esc(dm.peer.name)}</strong>${dm.unreadCount ? `<span class="nav-badge">${dm.unreadCount}</span>` : ''}</div>
              <div class="chat-item-preview">${esc(dm.lastMessage?.text || 'Start a conversation…')}</div>
            </div>
          </button>`).join('') : '<div style="padding:8px 14px;font-size:.78rem;color:var(--text-muted)">Connect with peers to unlock direct messages.</div>'}
      `;
      box.querySelectorAll('[data-chat-id]').forEach((b) => {
        b.addEventListener('click', () => {
          chatState.type = b.dataset.chatType;
          chatState.targetId = b.dataset.chatId;
          loadChatHistory();
          refreshConversationList();
        });
      });
    } catch {}
  }

  function renderMessageList() {
    const list = document.getElementById('chat-messages-box');
    if (!list) return;
    const me = App.state.user;
    if (!chatState.messages.length) {
      list.innerHTML = `<div class="empty-state">${icon('message', 32)}<h3>No messages yet</h3><p>Send the first message or share a code snippet in real time.</p></div>`;
      return;
    }
    list.innerHTML = chatState.messages.map((m) => {
      const mine = m.senderId === me.id;
      const seenByOther = mine && chatState.type === 'dm' && (m.readBy || []).includes(chatState.targetId);
      const reactionsHtml = Object.entries(m.reactions || {}).map(([emoji, uids]) => `
        <button class="react-pill ${uids.includes(me.id) ? 'active' : ''}" data-react-msg="${m.id}" data-react-emoji="${esc(emoji)}">${esc(emoji)} ${uids.length}</button>
      `).join('');

      return `
        <div class="msg-row ${mine ? 'mine' : ''}">
          ${mine ? '' : renderAvatar(m.sender, 'sm')}
          <div style="min-width:0">
            <div class="msg-meta">
              <strong>${mine ? 'You' : esc(m.sender?.name || 'Member')}</strong>
              <span>${timeAgo(m.createdAt)}</span>
              ${mine && chatState.type === 'dm' ? `<span style="color:${seenByOther ? 'var(--teal)' : 'var(--text-muted)'}">${icon(seenByOther ? 'checkDouble' : 'check', 12)}</span>` : ''}
            </div>
            <div class="msg-bubble">
              ${m.text ? `<div>${esc(m.text)}</div>` : ''}
              ${m.code ? renderCodeBlock(m.code, 'snippet') : ''}
            </div>
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;${mine ? 'justify-content:flex-end' : ''}">
              <div class="msg-reactions">${reactionsHtml}</div>
              <div class="quick-react">
                ${['👍', '🔥', '💡', '🙏'].map((em) => `<button data-react-msg="${m.id}" data-react-emoji="${em}">${em}</button>`).join('')}
              </div>
            </div>
          </div>
        </div>`;
    }).join('');
    list.scrollTop = list.scrollHeight;
    list.querySelectorAll('[data-react-msg]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await API.post(`/api/messages/${btn.dataset.reactMsg}/react`, { emoji: btn.dataset.reactEmoji });
      });
    });
  }

  async function loadChatHistory() {
    const header = document.getElementById('chat-header-box');
    if (chatState.type === 'channel') {
      const ch = chatState.conversations.channels.find((c) => c.id === chatState.targetId);
      if (header && ch) {
        header.innerHTML = `<div style="display:flex;align-items:center;gap:10px">
          <div class="avatar sm" style="background:var(--accent-soft);color:var(--accent-hover)">${icon(ch.icon || 'hash', 15)}</div>
          <div><strong style="font-size:.94rem">#${esc(ch.name)}</strong><div style="font-size:.75rem;color:var(--text-secondary)">${esc(ch.description)}</div></div>
        </div><span class="badge badge-emerald">WebSocket Live</span>`;
      }
    } else {
      const dm = chatState.conversations.directMessages.find((d) => d.id === chatState.targetId);
      if (header && dm) {
        header.innerHTML = `<div style="display:flex;align-items:center;gap:10px;cursor:pointer" onclick="openUserProfile('${dm.peer.id}')">
          ${renderAvatar(dm.peer, 'sm', true)}
          <div><strong style="font-size:.94rem">${esc(dm.peer.name)}</strong><div style="font-size:.75rem;color:${dm.peer.online ? 'var(--emerald)' : 'var(--text-muted)'}">${dm.peer.online ? 'Online now' : 'Offline'} · ${esc(dm.peer.company || dm.peer.batch)}</div></div>
        </div><button class="btn btn-secondary btn-sm" onclick="openUserProfile('${dm.peer.id}')">Profile</button>`;
      }
    }
    const res = await API.get(`/api/messages/history?type=${chatState.type}&targetId=${encodeURIComponent(chatState.targetId)}`);
    chatState.messages = res.messages;
    renderMessageList();
    App.refreshMe();
  }

  V.messages = async function (el) {
    el.innerHTML = `
      <div class="page-head" style="margin-bottom:14px">
        <div>
          <h1>Real-Time Messaging</h1>
          <p>Instant WebSocket DMs & campus channels with typing indicators, read receipts, and code snippets.</p>
        </div>
      </div>
      <div class="chat-layout">
        <aside class="chat-sidebar" id="chat-conv-list"></aside>
        <section class="chat-main">
          <div class="chat-header" id="chat-header-box"></div>
          <div class="chat-messages" id="chat-messages-box"></div>
          <div class="typing-bar" id="typing-indicator"></div>
          <form class="chat-composer" id="chat-form">
            <div id="code-composer-wrap" style="display:${chatState.showCode ? 'block' : 'none'};margin-bottom:8px">
              <textarea class="textarea mono" id="chat-code-input" placeholder="// Paste a code snippet to share…" style="min-height:76px"></textarea>
            </div>
            <div class="composer-row">
              <button type="button" class="btn btn-secondary btn-icon" id="toggle-code-btn" title="Attach code snippet">${icon('code', 16)}</button>
              <input class="input" id="chat-text-input" placeholder="Write a message… (Enter to send)" autocomplete="off" />
              <button type="submit" class="btn btn-primary">${icon('send', 15)} Send</button>
            </div>
          </form>
        </section>
      </div>
    `;

    await refreshConversationList();
    await loadChatHistory();

    document.getElementById('toggle-code-btn')?.addEventListener('click', () => {
      chatState.showCode = !chatState.showCode;
      document.getElementById('code-composer-wrap').style.display = chatState.showCode ? 'block' : 'none';
    });

    const input = document.getElementById('chat-text-input');
    input?.addEventListener('input', () => {
      const now = Date.now();
      if (now - lastTypingSent > 1200) {
        lastTypingSent = now;
        WSClient.send('typing', { chatType: chatState.type, targetId: chatState.targetId, isTyping: input.value.length > 0 });
      }
    });

    document.getElementById('chat-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const text = input.value.trim();
      const codeEl = document.getElementById('chat-code-input');
      const code = codeEl ? codeEl.value.trim() : '';
      if (!text && !code) return;
      input.value = '';
      if (codeEl) codeEl.value = '';
      chatState.showCode = false;
      document.getElementById('code-composer-wrap').style.display = 'none';
      WSClient.send('typing', { chatType: chatState.type, targetId: chatState.targetId, isTyping: false });
      try {
        const res = await API.post('/api/messages', { type: chatState.type, targetId: chatState.targetId, text, code });
        if (WSClient.isFallback() && res.message) V.handleIncomingMessage(res.message);
      } catch (err) { toast('Send Failed', err.message, 'error'); }
    });
  };

  // ---------- FORUMS ----------
  const forumState = { category: 'all', filter: 'all', sort: 'recent', q: '' };

  V.forums = async function (el) {
    const params = new URLSearchParams();
    if (forumState.category !== 'all') params.set('category', forumState.category);
    if (forumState.filter !== 'all') params.set('filter', forumState.filter);
    if (forumState.sort) params.set('sort', forumState.sort);
    if (forumState.q) params.set('q', forumState.q);
    const data = await API.get(`/api/forums?${params.toString()}`);
    const cats = App.state.meta.forumCategories || ['Academics', 'Career & Interviews', 'AI & Research', 'Systems & CP', 'Campus Life', 'Announcements'];

    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Technical Forums & Q&A</h1>
          <p>Ask coursework, systems, research, or interview questions. Earn +50 XP for accepted answers.</p>
        </div>
        <button class="btn btn-primary" id="btn-new-thread">${icon('plus', 16)} New Thread</button>
      </div>
      <div class="filter-bar">
        <input class="input" id="frm-q" placeholder="Search threads, tags…" value="${esc(forumState.q)}" />
        <select class="select" id="frm-cat">
          <option value="all">All Topics</option>
          ${cats.map((c) => `<option value="${esc(c)}" ${forumState.category === c ? 'selected' : ''}>${esc(c)}</option>`).join('')}
        </select>
        <select class="select" id="frm-filter">
          <option value="all" ${forumState.filter === 'all' ? 'selected' : ''}>All Threads</option>
          <option value="solved" ${forumState.filter === 'solved' ? 'selected' : ''}>Solved</option>
          <option value="unanswered" ${forumState.filter === 'unanswered' ? 'selected' : ''}>Unanswered</option>
          <option value="pinned" ${forumState.filter === 'pinned' ? 'selected' : ''}>Pinned</option>
        </select>
        <select class="select" id="frm-sort">
          <option value="recent" ${forumState.sort === 'recent' ? 'selected' : ''}>Most Recent</option>
          <option value="votes" ${forumState.sort === 'votes' ? 'selected' : ''}>Top Voted</option>
          <option value="discussed" ${forumState.sort === 'discussed' ? 'selected' : ''}>Most Discussed</option>
        </select>
      </div>
      <div>
        ${data.threads.length ? data.threads.map((t) => `
          <div class="forum-card" data-open-thr="${t.id}">
            <div class="vote-col">
              <button class="vote-btn ${t.upvotedByMe ? 'active' : ''}" data-vote-thr="${t.id}">${icon('up', 15)}<span>${t.upvoteCount}</span></button>
              <span style="font-size:.7rem;color:var(--text-muted)">${t.replyCount} rep</span>
            </div>
            <div style="min-width:0">
              <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:5px;align-items:center">
                ${t.pinned ? `<span class="badge badge-amber">${icon('pin', 11)} Pinned</span>` : ''}
                ${t.locked ? `<span class="badge badge-rose">${icon('lock', 11)} Locked</span>` : ''}
                ${t.acceptedReplyId ? `<span class="badge badge-emerald">${icon('check', 11)} Solved</span>` : ''}
                <span class="badge badge-accent">${esc(t.category)}</span>
                <span class="badge badge-neutral">${esc(t.mode)}</span>
              </div>
              <h3 style="margin:0 0 6px;font-size:1.02rem">${esc(t.title)}</h3>
              <p style="margin:0 0 9px;font-size:.83rem;color:var(--text-secondary);line-height:1.45">${esc(t.body.slice(0, 175))}${t.body.length > 175 ? '…' : ''}</p>
              <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap">
                <div class="chip-list">${(t.tags || []).map((tag) => `<span class="chip">#${esc(tag)}</span>`).join('')}</div>
                <div style="font-size:.75rem;color:var(--text-muted)">${esc(t.author?.name || 'Member')} · ${timeAgo(t.createdAt)}</div>
              </div>
            </div>
          </div>`).join('') : `<div class="card empty-state">${icon('forum', 34)}<h3>No threads found</h3><p>Start a new discussion with the CSE community.</p></div>`}
      </div>
    `;

    document.getElementById('btn-new-thread')?.addEventListener('click', openNewThreadModal);
    document.getElementById('frm-cat')?.addEventListener('change', (e) => { forumState.category = e.target.value; V.forums(el); });
    document.getElementById('frm-filter')?.addEventListener('change', (e) => { forumState.filter = e.target.value; V.forums(el); });
    document.getElementById('frm-sort')?.addEventListener('change', (e) => { forumState.sort = e.target.value; V.forums(el); });
    let t;
    document.getElementById('frm-q')?.addEventListener('input', (e) => { clearTimeout(t); t = setTimeout(() => { forumState.q = e.target.value; V.forums(el); }, 250); });
    el.querySelectorAll('[data-vote-thr]').forEach((b) => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      await API.post(`/api/forums/${b.dataset.voteThr}/upvote`);
      V.forums(el);
    }));
    el.querySelectorAll('[data-open-thr]').forEach((card) => card.addEventListener('click', () => {
      const thr = data.threads.find((x) => x.id === card.dataset.openThr);
      if (thr) openThreadModal(thr, () => V.forums(el));
    }));
  };

  function openNewThreadModal() {
    const cats = App.state.meta.forumCategories || ['Academics', 'Career & Interviews', 'AI & Research', 'Systems & CP', 'Campus Life', 'Announcements'];
    openModal('Start a Forum Thread', `
      <form id="new-thr-form">
        <div class="field"><label>Title *</label><input class="input" name="title" placeholder="Ask a clear question or share a technical topic" required /></div>
        <div class="form-row">
          <div class="field"><label>Category</label><select class="select" name="category">${cats.map((c) => `<option>${esc(c)}</option>`).join('')}</select></div>
          <div class="field"><label>Mode</label><select class="select" name="mode"><option value="question">Question (Q&A)</option><option value="discussion">Discussion</option></select></div>
        </div>
        <div class="field"><label>Details *</label><textarea class="textarea" name="body" placeholder="Provide context, what you tried, or discussion prompts…" required></textarea></div>
        <div class="field"><label>Optional Code Snippet</label><textarea class="textarea mono" name="code" placeholder="// optional code block"></textarea></div>
        <div class="field"><label>Tags (comma-separated)</label><input class="input" name="tags" placeholder="algorithms, nodejs, thesis" /></div>
        <div class="modal-foot">
          <button type="button" class="btn btn-secondary" onclick="closeModal()">Cancel</button>
          <button type="submit" class="btn btn-primary">Post Thread (+15 XP)</button>
        </div>
      </form>
    `, { large: true });
    document.getElementById('new-thr-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await API.post('/api/forums', Object.fromEntries(new FormData(e.target).entries()));
        closeModal();
        toast('Thread Posted!', 'Earned +15 Reputation XP.', 'success');
        App.renderCurrentView();
      } catch (err) { toast('Error', err.message, 'error'); }
    });
  }

  function openThreadModal(t, refresh) {
    const me = App.state.user;
    const canMark = t.authorId === me.id || me.role === 'admin';
    const isAdmin = me.role === 'admin';

    openModal(esc(t.title), `
      <div style="display:flex;gap:7px;flex-wrap:wrap;margin-bottom:10px;align-items:center">
        <span class="badge badge-accent">${esc(t.category)}</span>
        ${t.pinned ? '<span class="badge badge-amber">Pinned</span>' : ''}
        ${t.locked ? '<span class="badge badge-rose">Locked</span>' : ''}
        ${t.acceptedReplyId ? '<span class="badge badge-emerald">Solved</span>' : ''}
        <span style="font-size:.76rem;color:var(--text-muted);margin-left:auto">by <strong>${esc(t.author?.name || 'Member')}</strong> · ${timeAgo(t.createdAt)}</span>
      </div>
      <p style="font-size:.89rem;line-height:1.6;white-space:pre-wrap">${esc(t.body)}</p>
      ${t.code ? renderCodeBlock(t.code, 'attached code') : ''}
      ${isAdmin ? `<div style="display:flex;gap:8px;margin-top:12px">
        <button class="btn btn-secondary btn-sm" id="thr-pin-btn">${t.pinned ? 'Unpin' : 'Pin Thread'}</button>
        <button class="btn btn-secondary btn-sm" id="thr-lock-btn">${t.locked ? 'Unlock' : 'Lock Thread'}</button>
        <button class="btn btn-danger btn-sm" id="thr-del-btn">Delete</button>
      </div>` : ''}
      <div style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border)">
        <h4 style="margin:0 0 12px;font-size:.88rem">${t.replyCount} Repl${t.replyCount === 1 ? 'y' : 'ies'}</h4>
        ${t.replies.map((r) => `
          <div style="padding:12px 14px;border-radius:12px;background:var(--bg-surface-2);border:1px solid ${r.isAccepted ? 'rgba(16,185,129,.45)' : 'var(--border)'};margin-bottom:10px">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:6px;flex-wrap:wrap">
              <div style="display:flex;align-items:center;gap:8px">
                ${renderAvatar(r.author, 'sm')}
                <strong style="font-size:.83rem">${esc(r.author?.name || 'Member')}</strong>
                ${roleBadge(r.author?.role, r.author?.verified)}
                ${r.isAccepted ? `<span class="badge badge-emerald">${icon('check', 11)} Accepted Solution</span>` : ''}
              </div>
              <div style="display:flex;align-items:center;gap:8px">
                <span style="font-size:.72rem;color:var(--text-muted)">${timeAgo(r.createdAt)}</span>
                ${canMark ? `<button class="btn btn-ghost btn-sm" data-acc-rep="${r.id}">${r.isAccepted ? 'Unmark' : 'Mark Solution'}</button>` : ''}
              </div>
            </div>
            <div style="font-size:.86rem;line-height:1.55;white-space:pre-wrap">${esc(r.text)}</div>
            ${r.code ? renderCodeBlock(r.code, 'reply snippet') : ''}
          </div>`).join('')}
        ${(!t.locked || isAdmin) ? `
          <form id="thr-reply-form" style="margin-top:14px">
            <div class="field"><label>Add Reply (+8 XP)</label><textarea class="textarea" name="text" placeholder="Share a clear answer, reference, or suggestion…" required></textarea></div>
            <div class="field"><textarea class="textarea mono" name="code" placeholder="// optional code snippet" style="min-height:60px"></textarea></div>
            <button type="submit" class="btn btn-primary btn-sm">${icon('send', 14)} Post Reply</button>
          </form>` : '<div class="badge badge-rose">This thread is locked by an administrator.</div>'}
      </div>
    `, { large: true });

    document.getElementById('thr-reply-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await API.post(`/api/forums/${t.id}/replies`, Object.fromEntries(new FormData(e.target).entries()));
        toast('Reply Posted!', 'Earned +8 Reputation XP.', 'success');
        openThreadModal(res.thread, refresh);
        refresh();
      } catch (err) { toast('Error', err.message, 'error'); }
    });
    document.querySelectorAll('[data-acc-rep]').forEach((b) => b.addEventListener('click', async () => {
      const res = await API.post(`/api/forums/${t.id}/accept`, { replyId: b.dataset.accRep });
      toast('Updated', 'Accepted solution updated.', 'success');
      openThreadModal(res.thread, refresh);
      refresh();
    }));
    document.getElementById('thr-pin-btn')?.addEventListener('click', async () => {
      await API.post(`/api/admin/forums/${t.id}/moderate`, { toggle: 'pin' });
      closeModal(); refresh();
    });
    document.getElementById('thr-lock-btn')?.addEventListener('click', async () => {
      await API.post(`/api/admin/forums/${t.id}/moderate`, { toggle: 'lock' });
      closeModal(); refresh();
    });
    document.getElementById('thr-del-btn')?.addEventListener('click', async () => {
      if (!confirm('Delete this thread?')) return;
      await API.del(`/api/forums/${t.id}`);
      closeModal(); refresh();
    });
  }

  // ---------- NOTIFICATIONS ----------
  V.notifications = async function (el) {
    const data = await API.get('/api/notifications');
    el.innerHTML = `
      <div class="page-head">
        <div>
          <h1>Notifications Center</h1>
          <p>Real-time alerts for messages, connections, projects, forums, mentorship, and referrals.</p>
        </div>
        <div class="head-actions">
          <button class="btn btn-secondary btn-sm" id="ntf-sound-btn">${icon(API.isSoundEnabled() ? 'volume' : 'volumeX', 14)} Sound: ${API.isSoundEnabled() ? 'On' : 'Off'}</button>
          <button class="btn btn-primary btn-sm" id="ntf-read-all">${icon('checkDouble', 14)} Mark All Read</button>
        </div>
      </div>
      <div class="card">
        ${data.notifications.length ? data.notifications.map((n) => `
          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding:13px 10px;border-bottom:1px solid var(--border);background:${n.read ? 'transparent' : 'var(--accent-soft)'};border-radius:10px;margin-bottom:4px;cursor:pointer" data-ntf-id="${n.id}" data-ntf-link="${esc(n.link || 'dashboard')}">
            <div style="display:flex;gap:12px;align-items:flex-start">
              <div class="kpi-ico" style="width:36px;height:36px;border-radius:10px;background:var(--bg-surface-2);color:var(--accent-hover)">${icon(n.type === 'message' ? 'message' : n.type === 'referral' ? 'briefcase' : n.type === 'announcement' ? 'megaphone' : 'bell', 16)}</div>
              <div>
                <strong style="font-size:.88rem">${esc(n.title)} ${n.read ? '' : '<span class="badge badge-rose">New</span>'}</strong>
                <div style="font-size:.82rem;color:var(--text-secondary);margin-top:2px">${esc(n.body)}</div>
                <div style="font-size:.72rem;color:var(--text-muted);margin-top:4px">${timeAgo(n.createdAt)}</div>
              </div>
            </div>
          </div>`).join('') : `<div class="empty-state">${icon('bell', 34)}<h3>You're all caught up!</h3><p>Live notifications will appear here instantly.</p></div>`}
      </div>
    `;

    document.getElementById('ntf-sound-btn')?.addEventListener('click', () => {
      API.setSoundEnabled(!API.isSoundEnabled());
      V.notifications(el);
    });
    document.getElementById('ntf-read-all')?.addEventListener('click', async () => {
      await API.post('/api/notifications/read-all');
      await App.refreshMe();
      V.notifications(el);
      toast('Done', 'All notifications marked as read.', 'success');
    });
    el.querySelectorAll('[data-ntf-id]').forEach((row) => row.addEventListener('click', async () => {
      await API.post(`/api/notifications/${row.dataset.ntfId}/read`);
      await App.refreshMe();
      App.navigate(row.dataset.ntfLink);
    }));
  };
})();
