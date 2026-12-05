/**
 * Nagar Sahayak — AI complaint assistant widget.
 *
 * Talks to /api/chat/* (SSE for replies), keeps the session id in
 * localStorage so a conversation survives page loads and the login detour,
 * and renders bubbles, tool cards, the summary card and quick-reply chips.
 * All server/user text is inserted via textContent or CPR.escape.
 */
(function () {
  'use strict';

  var root = document.getElementById('chat-widget');
  if (!root || !window.CPR || root.dataset.ready) return;
  root.dataset.ready = '1';

  var CPR = window.CPR;
  var t = CPR.t;
  var icon = CPR.icon;
  var esc = CPR.escape;

  // ── Elements ──
  var fab = root.querySelector('[data-chat-open]');
  var teaser = root.querySelector('[data-chat-teaser]');
  var panel = root.querySelector('#chat-panel');
  var log = root.querySelector('[data-chat-log]');
  var chipsEl = root.querySelector('[data-chat-chips]');
  var form = root.querySelector('[data-chat-form]');
  var input = root.querySelector('[data-chat-input]');
  var sendBtn = root.querySelector('[data-chat-send]');
  var attachBtn = root.querySelector('[data-chat-attach]');
  var fileInput = root.querySelector('[data-chat-file]');
  var micBtn = root.querySelector('[data-chat-mic]');
  var remainingEl = root.querySelector('[data-chat-remaining]');

  // ── State ──
  var LOGGED_IN = root.dataset.loggedIn === '1';
  var USER_ID = root.dataset.user || 'guest';
  var STORE_KEY = 'cpr.chat.session';
  var PENDING_KEY = 'cpr.chat.pendingConfirm';
  var IDLE_MS = 20000;
  var MAX_FILE = 5 * 1024 * 1024;
  var CATEGORY_ICONS = { POTHOLE: 'construction', GARBAGE: 'trash-2', WATERLOGGING: 'waves', STREETLIGHT: 'lamp', SEWAGE: 'droplets', OTHER: 'map-pin' };

  var sessionId = null;
  var loaded = false;
  var busy = false;
  var locked = false; // message limit reached / complaint done
  var pendingPhoto = false; // photo uploaded but not yet mentioned to the assistant
  var controller = null;
  var idleTimer = null;
  var lastFocus = null;
  var scrollLocked = false;
  var mobileQuery = window.matchMedia('(max-width: 639px)');

  // ── Storage helpers (per user, so a shared device never mixes accounts) ──
  function readStore() {
    try {
      var all = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
      return all && typeof all === 'object' ? all : {};
    } catch (e) {
      return {};
    }
  }
  function getStoredSession() {
    var all = readStore();
    // A guest who just logged in continues the guest conversation.
    return all[USER_ID] || (LOGGED_IN && localStorage.getItem(PENDING_KEY) ? all.guest : null) || null;
  }
  function storeSession(id) {
    var all = readStore();
    if (id) all[USER_ID] = id;
    else delete all[USER_ID];
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(all));
    } catch (e) {
      /* storage full / disabled — the chat still works for this page */
    }
  }
  function setPending(id) {
    try {
      if (id) localStorage.setItem(PENDING_KEY, id);
      else localStorage.removeItem(PENDING_KEY);
    } catch (e) {
      /* ignore */
    }
  }

  // ── Small DOM helpers ──
  function el(tag, cls, html) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (html != null) node.innerHTML = html;
    return node;
  }
  function scrollToEnd(force) {
    var nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 160;
    if (force || nearBottom) log.scrollTop = log.scrollHeight;
  }
  function append(node) {
    log.appendChild(node);
    scrollToEnd(true);
    return node;
  }

  /** Escape, then allow **bold**, line breaks and links to in-app complaint pages. */
  function formatText(text) {
    var html = esc(String(text || ''));
    html = html.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/(^|\s)(\/complaint\/[0-9a-f-]{36})/gi, '$1<a href="$2" class="chat-link">$2</a>');
    return html.replace(/\n/g, '<br>');
  }

  // ── Message rendering ──
  function botRow(extraCls) {
    var row = el('div', 'chat-row chat-row-bot' + (extraCls ? ' ' + extraCls : ''));
    row.appendChild(el('div', 'chat-mini-avatar', icon('bot', 'h-4 w-4')));
    return row;
  }

  function renderBot(text) {
    var row = botRow();
    var bubble = el('div', 'chat-bubble chat-bubble-bot', formatText(text));
    row.appendChild(bubble);
    return append(row);
  }

  function renderUser(msg) {
    var row = el('div', 'chat-row chat-row-user');
    var bubble = el('div', 'chat-bubble chat-bubble-user');
    if (msg.image) {
      var img = el('img', 'chat-inline-img');
      img.src = msg.image;
      img.alt = t('chat.attachmentAlt');
      img.loading = 'lazy';
      img.addEventListener('load', function () { scrollToEnd(); });
      bubble.appendChild(img);
    }
    if (msg.location) {
      var loc = el('div', 'chat-user-loc', icon('map-pin', 'h-4 w-4 shrink-0') + '<span></span>');
      loc.querySelector('span').textContent = msg.location.address || msg.location.latitude.toFixed(5) + ', ' + msg.location.longitude.toFixed(5);
      bubble.appendChild(loc);
    }
    if (msg.text) {
      var p = el('div', 'chat-user-text');
      p.textContent = msg.text;
      bubble.appendChild(p);
    }
    row.appendChild(bubble);
    append(row);
    // GPS share → confirmation card ("📍 Location captured") under the bubble.
    if (msg.location) renderToolCard('location', msg.location);
    return row;
  }

  /** Small inline status card, e.g. "📍 Location captured". */
  function renderToolCard(kind, data) {
    var row = el('div', 'chat-row chat-row-tool');
    var card = el('div', 'chat-tool-card');
    if (kind === 'location' || kind === 'geocode') {
      card.innerHTML = '<span class="chat-tool-ico chat-tool-ok">' + icon(kind === 'geocode' ? 'map-pinned' : 'map-pin', 'h-4 w-4') + '</span>' +
        '<div class="min-w-0"><p class="font-semibold">📍 ' + esc(kind === 'geocode' ? t('chat.locationFound') : t('chat.locationCaptured')) + '</p>' +
        '<p class="chat-tool-sub"></p></div>';
      card.querySelector('.chat-tool-sub').textContent = data.address || (Number(data.latitude).toFixed(5) + ', ' + Number(data.longitude).toFixed(5));
    } else if (kind === 'photo') {
      card.innerHTML = '<span class="chat-tool-ico chat-tool-ok">' + icon('camera', 'h-4 w-4') + '</span><p class="font-semibold">📸 ' + esc(t('chat.photoAttached')) + '</p>';
    }
    row.appendChild(card);
    return append(row);
  }

  function renderSummary(data, opts) {
    opts = opts || {};
    var row = botRow('chat-row-card');
    var card = el('div', 'chat-summary');
    var cat = String(data.category || 'OTHER');
    var where = data.address || (Number(data.latitude).toFixed(5) + ', ' + Number(data.longitude).toFixed(5));
    card.innerHTML =
      '<div class="chat-summary-head">📋 ' + esc(t('chat.summaryTitle')) + '</div>' +
      '<div class="chat-summary-body">' +
        (data.imageUrl ? '<img class="chat-summary-thumb" alt="" loading="lazy">' : '') +
        '<dl class="chat-summary-list">' +
          '<div><dt>' + esc(t('chat.field.title')) + '</dt><dd class="font-semibold" data-f="title"></dd></div>' +
          '<div><dt>' + esc(t('chat.field.category')) + '</dt><dd><span class="chat-cat">' + icon(CATEGORY_ICONS[cat] || 'map-pin', 'h-3.5 w-3.5') + '<span data-f="cat"></span></span></dd></div>' +
          '<div><dt>' + esc(t('chat.field.location')) + '</dt><dd data-f="where"></dd></div>' +
          (data.imageUrl ? '' : '<div><dt>' + esc(t('chat.field.photo')) + '</dt><dd class="text-muted">' + esc(t('chat.noPhoto')) + '</dd></div>') +
        '</dl>' +
      '</div>' +
      '<details class="chat-summary-desc"><summary>' + esc(t('chat.field.description')) + '</summary><p data-f="desc"></p></details>' +
      '<div class="chat-summary-actions">' +
        '<button type="button" class="btn btn-primary chat-confirm" data-confirm>' + icon('circle-check', 'h-4 w-4') + '<span>' + esc(t('chat.confirm')) + '</span></button>' +
        '<button type="button" class="btn btn-secondary" data-edit>' + icon('pencil', 'h-4 w-4') + '<span>' + esc(t('chat.edit')) + '</span></button>' +
      '</div>';
    card.querySelector('[data-f="title"]').textContent = data.title || '';
    card.querySelector('[data-f="cat"]').textContent = t('category.' + cat, null, cat);
    card.querySelector('[data-f="where"]').textContent = where;
    card.querySelector('[data-f="desc"]').textContent = data.description || '';
    if (data.imageUrl) {
      var thumb = card.querySelector('.chat-summary-thumb');
      thumb.src = data.imageUrl;
      thumb.addEventListener('load', function () { scrollToEnd(); });
    }
    card.querySelector('[data-confirm]').addEventListener('click', function () { confirmSubmit(card); });
    card.querySelector('[data-edit]').addEventListener('click', function () {
      input.value = t('chat.editPrompt') + ': ';
      input.focus();
      autoGrow();
      updateSend();
    });
    row.appendChild(card);
    append(row);
    if (opts.stale) markSummaryStale(card);
    return card;
  }

  function markSummaryStale(card) {
    card.classList.add('is-stale');
    var actions = card.querySelector('.chat-summary-actions');
    if (actions) actions.innerHTML = '<span class="chat-stale">' + esc(t('chat.outdated')) + '</span>';
  }
  function staleOtherSummaries(except) {
    log.querySelectorAll('.chat-summary:not(.is-stale)').forEach(function (c) {
      if (c !== except) markSummaryStale(c);
    });
  }

  function renderSuccess(data) {
    var row = botRow('chat-row-card');
    var card = el('div', 'chat-success');
    var id = String(data.complaintId || '');
    card.innerHTML =
      '<div class="chat-success-icon">' + icon('circle-check', 'h-7 w-7') + '</div>' +
      '<p class="text-base font-semibold">' + esc(t('chat.successTitle')) + '</p>' +
      '<p class="chat-success-label">' + esc(t('chat.trackingId')) + '</p>' +
      '<code class="chat-success-id"></code>' +
      '<div class="chat-summary-actions">' +
        '<a class="btn btn-primary" href="/complaint/' + encodeURIComponent(id) + '">' + icon('arrow-up-right', 'h-4 w-4') + '<span>' + esc(t('chat.viewComplaint')) + '</span></a>' +
        '<button type="button" class="btn btn-secondary" data-copy>' + icon('copy', 'h-4 w-4') + '<span>' + esc(t('chat.copyId')) + '</span></button>' +
      '</div>';
    card.querySelector('.chat-success-id').textContent = id;
    card.querySelector('[data-copy]').addEventListener('click', function () {
      if (navigator.clipboard) {
        navigator.clipboard.writeText(id).then(function () { CPR.toast(t('js.copied', null, 'Copied'), 'success'); });
      }
    });
    row.appendChild(card);
    return append(row);
  }

  function renderLoginCard() {
    var row = botRow('chat-row-card');
    var card = el('div', 'chat-login');
    var next = encodeURIComponent(window.location.pathname + window.location.search);
    card.innerHTML =
      '<p class="font-semibold">' + icon('log-in', 'h-4 w-4') + ' ' + esc(t('chat.needLoginTitle')) + '</p>' +
      '<p class="text-sm text-muted">' + esc(t('chat.needLoginText')) + '</p>' +
      '<div class="chat-summary-actions">' +
        '<a class="btn btn-primary" href="/login?next=' + next + '">' + icon('log-in', 'h-4 w-4') + '<span>' + esc(t('chat.login')) + '</span></a>' +
        '<a class="btn btn-secondary" href="/register?next=' + next + '">' + icon('user-plus', 'h-4 w-4') + '<span>' + esc(t('chat.register')) + '</span></a>' +
      '</div>';
    row.appendChild(card);
    return append(row);
  }

  function renderNotice(text, withFormLink) {
    var row = botRow();
    var bubble = el('div', 'chat-bubble chat-bubble-bot chat-bubble-warn');
    var p = el('p');
    p.textContent = text;
    bubble.appendChild(p);
    if (withFormLink) {
      var a = el('a', 'chat-fallback-link', icon('file-text', 'h-4 w-4') + '<span></span>');
      a.href = '/complaints/new';
      a.querySelector('span').textContent = t('chat.fallbackLink');
      bubble.appendChild(a);
    }
    row.appendChild(bubble);
    return append(row);
  }

  function renderMessage(msg) {
    if (msg.role === 'user') return renderUser(msg);
    if (msg.role === 'assistant') return renderBot(msg.text);
    if (msg.role === 'card') {
      if (msg.card === 'summary') return renderSummary(msg.data, { stale: true });
      if (msg.card === 'success') return renderSuccess(msg.data);
      return renderToolCard(msg.card, msg.data);
    }
    return null;
  }

  // ── Typing indicator / tool status ──
  var typingRow = null;
  function showTyping(label) {
    if (!typingRow) {
      typingRow = botRow('chat-typing-row');
      typingRow.appendChild(el('div', 'chat-bubble chat-bubble-bot chat-typing',
        '<span class="chat-dot"></span><span class="chat-dot"></span><span class="chat-dot"></span><span class="chat-typing-label sr-only"></span>'));
    }
    var lbl = typingRow.querySelector('.chat-typing-label');
    lbl.textContent = label || t('chat.typing');
    lbl.classList.toggle('sr-only', !label);
    log.appendChild(typingRow);
    scrollToEnd(true);
  }
  function hideTyping() {
    if (typingRow && typingRow.parentNode) typingRow.parentNode.removeChild(typingRow);
  }

  // ── Chips ──
  var CHIP_DEF = {
    location: { emoji: '📍', key: 'chat.chip.location', run: shareLocation },
    photo: { emoji: '📸', key: 'chat.chip.photo', run: function () { fileInput.click(); } },
    submit: { emoji: '✅', key: 'chat.chip.submit', run: submitFromChip },
    new_chat: { emoji: '📝', key: 'chat.chip.new_chat', run: newChat },
  };
  function renderChips(list) {
    chipsEl.innerHTML = '';
    (list || []).forEach(function (name) {
      var def = CHIP_DEF[name];
      if (!def) return;
      var b = el('button', 'chat-chip');
      b.type = 'button';
      b.dataset.chip = name;
      b.textContent = def.emoji + ' ' + t(def.key);
      b.addEventListener('click', function () {
        if (!busy) def.run();
      });
      chipsEl.appendChild(b);
    });
    chipsEl.hidden = !chipsEl.children.length;
  }
  function highlightChip(name) {
    var chip = chipsEl.querySelector('[data-chip="' + name + '"]');
    if (!chip) {
      renderChips([name].concat(Array.prototype.map.call(chipsEl.children, function (c) { return c.dataset.chip; }).filter(function (n) { return n !== name; })));
      chip = chipsEl.querySelector('[data-chip="' + name + '"]');
    }
    if (chip) chip.classList.add('is-hint');
  }

  function setRemaining(n) {
    if (typeof n !== 'number') return;
    remainingEl.textContent = n <= 5 ? '· ' + t('chat.remaining', { n: n }) : '';
    if (n <= 0) lockInput(t('chat.limitReached'));
  }

  function lockInput(placeholder) {
    locked = true;
    input.disabled = true;
    attachBtn.disabled = true;
    if (micBtn) micBtn.disabled = true;
    input.placeholder = placeholder || '';
    updateSend();
  }
  function unlockInput() {
    locked = false;
    input.disabled = false;
    attachBtn.disabled = false;
    if (micBtn) micBtn.disabled = false;
    input.placeholder = t('chat.placeholder');
    updateSend();
  }

  function setBusy(on) {
    busy = on;
    root.classList.toggle('is-busy', on);
    chipsEl.querySelectorAll('button').forEach(function (b) { b.disabled = on; });
    updateSend();
  }
  function updateSend() {
    sendBtn.disabled = busy || locked || !input.value.trim();
  }
  function autoGrow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 128) + 'px';
  }

  // ── Session ──
  function startSession() {
    log.innerHTML = '';
    showTyping();
    return CPR.api('/api/chat/start', { method: 'POST', body: {} }).then(function (res) {
      hideTyping();
      sessionId = res.data.sessionId;
      storeSession(sessionId);
      pendingPhoto = false;
      unlockInput();
      res.data.messages.forEach(renderMessage);
      renderChips(res.data.chips);
      setRemaining(res.data.remaining);
    }).catch(function (err) {
      hideTyping();
      renderNotice(err && err.status === 429 ? err.message : t('chat.fallback'), true);
      lockInput();
    });
  }

  function loadSession() {
    var stored = getStoredSession();
    if (!stored) return startSession();
    log.innerHTML = '';
    showTyping();
    return CPR.api('/api/chat/history/' + encodeURIComponent(stored)).then(function (res) {
      hideTyping();
      var d = res.data;
      sessionId = d.sessionId;
      storeSession(sessionId);
      d.messages.forEach(renderMessage);
      // The newest summary is still actionable while a draft is pending.
      if (d.state.hasDraft) {
        var cards = log.querySelectorAll('.chat-summary');
        var last = cards[cards.length - 1];
        if (last) reviveSummary(last);
      }
      renderChips(d.chips);
      if (d.state.complaintId) lockInput();
      else unlockInput();
      setRemaining(d.remaining);
      if (LOGGED_IN && localStorage.getItem(PENDING_KEY) === sessionId) {
        setPending(null);
        var live = log.querySelector('.chat-summary:not(.is-stale) [data-confirm]');
        if (live) live.focus();
      }
      scrollToEnd(true);
    }).catch(function (err) {
      hideTyping();
      if (err && (err.status === 404 || err.status === 422)) {
        storeSession(null);
        return startSession();
      }
      renderNotice(t('chat.fallback'), true);
    });
  }

  /** Re-enable the buttons of a summary rendered from history. */
  function reviveSummary(card) {
    card.classList.remove('is-stale');
    var actions = card.querySelector('.chat-summary-actions');
    actions.innerHTML =
      '<button type="button" class="btn btn-primary chat-confirm" data-confirm>' + icon('circle-check', 'h-4 w-4') + '<span>' + esc(t('chat.confirm')) + '</span></button>' +
      '<button type="button" class="btn btn-secondary" data-edit>' + icon('pencil', 'h-4 w-4') + '<span>' + esc(t('chat.edit')) + '</span></button>';
    actions.querySelector('[data-confirm]').addEventListener('click', function () { confirmSubmit(card); });
    actions.querySelector('[data-edit]').addEventListener('click', function () {
      input.value = t('chat.editPrompt') + ': ';
      input.focus();
      autoGrow();
      updateSend();
    });
  }

  function newChat() {
    if (controller) controller.abort();
    storeSession(null);
    setPending(null);
    setBusy(false);
    startSession().then(function () { input.focus(); });
  }

  // ── Sending (SSE over fetch) ──
  function send(payload) {
    if (busy || !sessionId) return;
    payload.sessionId = sessionId;
    if (pendingPhoto && !payload.photo) {
      payload.photo = true;
      pendingPhoto = false;
    }
    setBusy(true);
    showTyping();

    controller = window.AbortController ? new AbortController() : null;
    var botBubble = null;
    var botText = '';
    var gotDone = false;
    var hadError = false;

    function handle(event, data) {
      if (event === 'meta') {
        hideTyping();
        if (data.userMessage) renderUser(data.userMessage);
        setRemaining(data.remaining);
        showTyping();
      } else if (event === 'token') {
        if (!botBubble) {
          hideTyping();
          var row = botRow();
          botBubble = el('div', 'chat-bubble chat-bubble-bot');
          row.appendChild(botBubble);
          append(row);
        }
        botText += data.text;
        botBubble.innerHTML = formatText(botText);
        scrollToEnd();
      } else if (event === 'tool') {
        if (data.status === 'start') {
          botBubble = null;
          botText = '';
          showTyping(t('chat.tool.' + data.name, null, ''));
        } else if (data.card) {
          hideTyping();
          renderMessage(data.card);
          showTyping();
        }
      } else if (event === 'summary') {
        hideTyping();
        var card = renderSummary(data.card.data);
        staleOtherSummaries(card);
        showTyping();
      } else if (event === 'action' && data.request === 'location') {
        highlightChip('location');
      } else if (event === 'done') {
        gotDone = true;
        renderChips(data.chips);
        setRemaining(data.remaining);
      } else if (event === 'error') {
        hadError = true;
        hideTyping();
        renderNotice(data.message || t('chat.fallback'), true);
      }
    }

    fetch('/api/chat/message', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream', 'X-CSRF-Token': CPR.csrfToken(), 'X-Requested-With': 'fetch' },
      body: JSON.stringify(payload),
      signal: controller ? controller.signal : undefined,
    }).then(function (res) {
      var type = res.headers.get('content-type') || '';
      if (type.indexOf('text/event-stream') === -1) {
        // Error before streaming → regular JSON envelope.
        return res.json().catch(function () { return null; }).then(function (json) {
          hideTyping();
          hadError = true;
          if (res.status === 404) {
            renderNotice(t('chat.restartNeeded'));
            storeSession(null);
            return startSession();
          }
          if (res.status === 429 && json && json.errors && json.errors.limitReached) {
            renderNotice((json && json.message) || t('chat.limitReached'), true);
            lockInput(t('chat.limitReached'));
            renderChips(['new_chat']);
            return;
          }
          if (res.status === 422 || res.status === 400) {
            CPR.toast((json && json.message) || t('chat.sendError'), 'error');
            return;
          }
          renderNotice((json && json.message) || t('chat.fallback'), true);
        });
      }
      if (!res.body || !res.body.getReader) {
        return res.text().then(function (txt) { parseChunk(txt + '\n\n'); });
      }
      var reader = res.body.getReader();
      var decoder = new TextDecoder();
      var buffer = '';
      function parseChunk(chunk) {
        buffer += chunk;
        var parts = buffer.split('\n\n');
        buffer = parts.pop();
        parts.forEach(function (block) {
          var event = 'message';
          var data = '';
          block.split('\n').forEach(function (line) {
            if (line.indexOf('event:') === 0) event = line.slice(6).trim();
            else if (line.indexOf('data:') === 0) data += line.slice(5).trim();
          });
          if (!data) return;
          try {
            handle(event, JSON.parse(data));
          } catch (e) {
            /* malformed event — ignore it */
          }
        });
      }
      function pump() {
        return reader.read().then(function (r) {
          if (r.done) {
            parseChunk(decoder.decode() + '\n\n');
            return;
          }
          parseChunk(decoder.decode(r.value, { stream: true }));
          return pump();
        });
      }
      return pump();
    }).catch(function (err) {
      if (err && err.name === 'AbortError') return;
      hadError = true;
      hideTyping();
      renderNotice(t('chat.fallback'), true);
    }).then(function () {
      hideTyping();
      controller = null;
      setBusy(false);
      if (!gotDone && !hadError && !locked) renderNotice(t('chat.fallback'), true);
      if (!locked && !mobileQuery.matches) input.focus();
    });
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var text = input.value.trim().slice(0, 500);
    if (!text || busy || locked) return;
    input.value = '';
    autoGrow();
    updateSend();
    stopListening();
    send({ message: text });
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      if (typeof form.requestSubmit === 'function') form.requestSubmit();
      else form.dispatchEvent(new Event('submit', { cancelable: true }));
    }
  });
  input.addEventListener('input', function () {
    autoGrow();
    updateSend();
  });

  // ── Location ──
  function shareLocation() {
    if (!navigator.geolocation) {
      CPR.toast(t('chat.locationUnavailable'), 'error');
      return;
    }
    var chip = chipsEl.querySelector('[data-chip="location"]');
    if (chip) {
      chip.disabled = true;
      chip.textContent = '⏳ ' + t('chat.locating');
    }
    navigator.geolocation.getCurrentPosition(function (pos) {
      send({ message: '', location: { latitude: pos.coords.latitude, longitude: pos.coords.longitude } });
    }, function (err) {
      CPR.toast(err && err.code === 1 ? t('chat.locationDenied') : t('chat.locationUnavailable'), 'warning', 6000);
      if (chip) {
        chip.disabled = false;
        chip.textContent = CHIP_DEF.location.emoji + ' ' + t(CHIP_DEF.location.key);
      }
      input.focus();
    }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
  }

  // ── Photo upload ──
  attachBtn.addEventListener('click', function () {
    if (!busy && !locked) fileInput.click();
  });
  fileInput.addEventListener('change', function () {
    var file = fileInput.files && fileInput.files[0];
    fileInput.value = '';
    if (!file || !sessionId) return;
    if (['image/jpeg', 'image/png', 'image/webp'].indexOf(file.type) === -1 || file.size > MAX_FILE) {
      CPR.toast(t('chat.photoInvalid'), 'error');
      return;
    }
    var row = el('div', 'chat-row chat-row-user');
    var bubble = el('div', 'chat-bubble chat-bubble-user chat-uploading');
    var preview = el('img', 'chat-inline-img');
    preview.alt = t('chat.attachmentAlt');
    preview.src = URL.createObjectURL(file);
    var bar = el('div', 'chat-progress', '<span></span>');
    var label = el('p', 'chat-upload-label');
    label.textContent = t('chat.photoUploading');
    bubble.appendChild(preview);
    bubble.appendChild(bar);
    bubble.appendChild(label);
    row.appendChild(bubble);
    append(row);
    setBusy(true);

    var fd = new FormData();
    fd.append('sessionId', sessionId);
    fd.append('image', file);
    CPR.upload('/api/chat/upload', {
      method: 'POST',
      body: fd,
      onProgress: function (p) { bar.firstChild.style.width = p + '%'; },
    }).then(function () {
      row.parentNode.removeChild(row);
      URL.revokeObjectURL(preview.src);
      pendingPhoto = true;
      setBusy(false);
      // Tell the assistant right away (with any text the user typed).
      var text = input.value.trim().slice(0, 500);
      input.value = '';
      autoGrow();
      send({ message: text, photo: true });
    }).catch(function (err) {
      row.parentNode.removeChild(row);
      URL.revokeObjectURL(preview.src);
      setBusy(false);
      CPR.toast((err && err.message) || t('chat.sendError'), 'error');
    });
  });

  // ── Confirm & Submit ──
  function submitFromChip() {
    var live = log.querySelector('.chat-summary:not(.is-stale)');
    if (live) {
      confirmSubmit(live);
    } else {
      send({ message: t('chat.chip.submit') });
    }
  }

  function confirmSubmit(card) {
    if (busy) return;
    var btn = card.querySelector('[data-confirm]');
    setBusy(true);
    if (btn) CPR.setLoading(btn, true, t('chat.submitting'));
    CPR.api('/api/chat/confirm', { method: 'POST', body: { sessionId: sessionId } }).then(function (res) {
      markSummaryStale(card);
      card.classList.add('is-done');
      setPending(null);
      if (res.data.message) renderMessage(res.data.message);
      else renderSuccess({ complaintId: res.data.complaintId });
      renderChips(['new_chat']);
      lockInput();
      CPR.toast(t('chat.successTitle'), 'success');
      document.dispatchEvent(new CustomEvent('cpr:success', { detail: { complaintId: res.data.complaintId } }));
    }).catch(function (err) {
      if (btn) CPR.setLoading(btn, false);
      if (err && err.status === 401) {
        // Keep the guest session for after login/registration.
        var all = readStore();
        all.guest = sessionId;
        try { localStorage.setItem(STORE_KEY, JSON.stringify(all)); } catch (e) { /* ignore */ }
        setPending(sessionId);
        renderLoginCard();
      } else if (err && err.status === 400) {
        markSummaryStale(card);
        CPR.toast(err.message, 'warning');
      } else {
        CPR.toast((err && err.message) || t('chat.sendError'), 'error');
      }
    }).then(function () {
      setBusy(false);
    });
  }

  // ── Voice input (Web Speech API, optional) ──
  var Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  var recognizer = null;
  var listening = false;
  if (Recognition && micBtn) {
    micBtn.hidden = false;
    micBtn.addEventListener('click', function () {
      if (listening) stopListening();
      else startListening();
    });
  }
  function startListening() {
    if (!Recognition || busy || locked) return;
    recognizer = new Recognition();
    recognizer.lang = (CPR.lang === 'en') ? 'en-US' : 'bn-BD';
    recognizer.interimResults = true;
    recognizer.continuous = false;
    var base = input.value ? input.value.replace(/\s*$/, ' ') : '';
    recognizer.onresult = function (e) {
      var text = '';
      for (var i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      input.value = (base + text).slice(0, 500);
      autoGrow();
      updateSend();
    };
    recognizer.onerror = function (e) {
      CPR.toast(e.error === 'not-allowed' || e.error === 'service-not-allowed' ? t('chat.micDenied') : t('chat.micError'), 'warning');
    };
    recognizer.onend = function () { setListening(false); };
    try {
      recognizer.start();
      setListening(true);
    } catch (e) {
      setListening(false);
    }
  }
  function stopListening() {
    if (recognizer && listening) {
      try { recognizer.stop(); } catch (e) { /* already stopped */ }
    }
    setListening(false);
  }
  function setListening(on) {
    listening = on;
    if (!micBtn) return;
    micBtn.classList.toggle('is-listening', on);
    micBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
    micBtn.setAttribute('aria-label', on ? t('chat.micStop') : t('chat.mic'));
    input.placeholder = on ? t('chat.micListening') : (locked ? input.placeholder : t('chat.placeholder'));
  }

  // ── Open / close ──
  function isOpen() {
    return !panel.hidden;
  }
  function open() {
    if (isOpen()) return;
    lastFocus = document.activeElement;
    panel.hidden = false;
    root.classList.add('is-open');
    fab.setAttribute('aria-expanded', 'true');
    fab.setAttribute('aria-label', t('chat.close'));
    hideTeaser();
    stopIdle();
    if (mobileQuery.matches) {
      CPR.lockScroll(true);
      scrollLocked = true;
      panel.setAttribute('aria-modal', 'true');
    }
    var ready = loaded ? Promise.resolve() : loadSession();
    loaded = true;
    ready.then(function () {
      scrollToEnd(true);
      if (!locked) input.focus();
    });
  }
  function close() {
    if (!isOpen()) return;
    stopListening();
    panel.classList.add('is-closing');
    root.classList.remove('is-open');
    fab.setAttribute('aria-expanded', 'false');
    fab.setAttribute('aria-label', t('chat.open'));
    var done = function () {
      panel.classList.remove('is-closing');
      panel.hidden = true;
    };
    if (CPR.reduceMotion === true) done();
    else setTimeout(done, 180);
    if (scrollLocked) CPR.lockScroll(false);
    scrollLocked = false;
    panel.setAttribute('aria-modal', 'false');
    resetIdle();
    if (lastFocus && typeof lastFocus.focus === 'function') lastFocus.focus();
    else fab.focus();
  }

  fab.addEventListener('click', function () {
    if (isOpen()) close();
    else open();
  });
  root.querySelector('[data-chat-close]').addEventListener('click', close);
  root.querySelector('[data-chat-new]').addEventListener('click', function () {
    if (!busy) newChat();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && isOpen() && !document.querySelector('#modal-root [role=alertdialog]')) close();
  });
  // Any in-app link inside the panel → close it first on mobile (pjax or full nav).
  log.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[href^="/"]');
    if (a && mobileQuery.matches) close();
  });

  // ── Idle pulse ring + teaser (after 20s without interaction) ──
  function stopIdle() {
    clearTimeout(idleTimer);
    root.classList.remove('is-idle');
  }
  function resetIdle() {
    stopIdle();
    if (isOpen()) return;
    idleTimer = setTimeout(function () {
      if (isOpen()) return;
      root.classList.add('is-idle');
      showTeaser();
    }, IDLE_MS);
  }
  var teaserShown = false;
  function showTeaser() {
    if (teaserShown || !teaser) return;
    try {
      if (sessionStorage.getItem('cpr.chat.teaser')) return;
      sessionStorage.setItem('cpr.chat.teaser', '1');
    } catch (e) { /* ignore */ }
    teaserShown = true;
    teaser.hidden = false;
    setTimeout(hideTeaser, 8000);
  }
  function hideTeaser() {
    if (teaser) teaser.hidden = true;
  }
  ['pointerdown', 'keydown', 'scroll', 'touchstart'].forEach(function (evt) {
    window.addEventListener(evt, function () {
      if (root.classList.contains('is-idle')) root.classList.remove('is-idle');
      resetIdle();
    }, { passive: true });
  });
  resetIdle();

  // ── Returning from login with a pending confirmation → reopen the chat ──
  try {
    if (LOGGED_IN && localStorage.getItem(PENDING_KEY)) open();
  } catch (e) {
    /* ignore */
  }

  // Expose a tiny API for other pages (e.g. a "Report with AI" button).
  window.CPRChat = { open: open, close: close, newChat: newChat };
  document.addEventListener('click', function (e) {
    var trigger = e.target.closest && e.target.closest('[data-chat-launch]');
    if (trigger) {
      e.preventDefault();
      open();
    }
  });
})();
