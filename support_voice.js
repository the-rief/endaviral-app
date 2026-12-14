/* ═══════════════ SUPPORT CHAT — VOICE NOTES (WhatsApp-style) ═══════════════
 * Staff (admins + CCR agents) AND customers can record a voice note in the
 * support chat — handy when something is easier to explain by talking.
 *   Staff:    mic button in the thread pane composer (next to Send; on
 *             phones it sits beside ⚡ under the text box).
 *   Customer: mic button in the "Support" chat window, next to Send.
 *
 *  1. Tap the mic button next to Send → recording starts (red dot + timer,
 *     live level bars). Cancel (bin) or Stop (■).
 *  2. PREVIEW: after stopping, play it back, scrub through it, then either
 *     delete it or send it. Nothing reaches the customer until Send.
 *  3. The other side sees a player in the chat (play / pause, scrub, speed
 *     1× → 1.5× → 2×). Only one voice note plays at a time.
 *  4. The server DELETES every voice note 7 days after it was sent (same
 *     table + same purge as customer screenshots — see
 *     services/support_attachments.py). The chat then shows
 *     "Voice note deleted after 7 days" in its place.
 *
 *  • Recorded small: AAC (MP4) where the browser can, else Opus (WebM/Ogg),
 *    at ~32 kbps — roughly 240 KB a minute. Max 3 minutes (auto-stops).
 *  • Recordings are fetched with the login token (never public URLs), and
 *    only downloaded when someone presses play.
 *
 * How it hooks in (same approach as ccr_support.js — admin.js untouched
 * except for hiding the "🎤 Voice note" placeholder text):
 *   • support_screenshots.js's evShotHtml() hands audio attachments to
 *     evVoiceHtml() here, so every chat renderer shows the player for free.
 *   • window.openSupportThread is wrapped to add the mic button to the
 *     staff composer after every re-render (a re-render while recording
 *     keeps the recording going and redraws the recorder).
 * Depends on: API, token, api(), toast(), esc(), activeSupportThreadId,
 *             _supReplyTo (admin.js)
 * ═════════════════════════════════════════════════════════════════════════════ */
(function () {
  const MAX_SECONDS = 180;
  const BITRATE = 32000;
  const BARS = 28;
  const _blobCache = new Map();          // attachment id → object URL

  const ICON = {
    mic:   '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"></rect><path d="M5 11a7 7 0 0 0 14 0"></path><path d="M12 18v4"></path></svg>',
    play:  '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"></path></svg>',
    pause: '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4" height="16" rx="1"></rect><rect x="14" y="4" width="4" height="16" rx="1"></rect></svg>',
    stop:  '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2"></rect></svg>',
    bin:   '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18"></path><path d="M8 6V4h8v2"></path><path d="M19 6l-1 14H6L5 6"></path></svg>',
    lock:  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>',
    up:    '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 15l6-6 6 6"></path></svg>',
    send:  '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" aria-hidden="true"><path d="M4 12l16-8-6 16-3-6-7-2z"></path></svg>',
  };

  const fmt = (s) => { s = Math.max(0, Math.round(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  // Same id → same bar shape every time (a real waveform would mean
  // downloading every recording just to draw the chat).
  function _bars(seed) {
    let h = 2166136261;
    for (const c of String(seed || 'x')) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    const out = [];
    for (let i = 0; i < BARS; i++) {
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      const r = ((h >>> 0) % 1000) / 1000;
      const env = 0.55 + 0.45 * Math.sin((i / BARS) * Math.PI);
      out.push(Math.round(18 + 82 * r * env));
    }
    return out.map(p => `<i style="height:${p}%"></i>`).join('');
  }

  function _playerHtml(attrs, seconds, seed) {
    return `<div class="ev-voice" ${attrs} data-secs="${Number(seconds) || 0}">
      <button type="button" class="ev-voice-play" aria-label="Play voice note">${ICON.play}</button>
      <div class="ev-voice-track" role="slider" aria-label="Voice note position" tabindex="0"><div class="ev-voice-bars">${_bars(seed)}</div></div>
      <button type="button" class="ev-voice-speed" aria-label="Playback speed">1×</button>
      <span class="ev-voice-time">${fmt(seconds)}</span>
    </div>`;
  }

  /* ── Showing voice notes in a chat ─────────────────────────────────── */
  const GONE = `<div class="ev-shot-gone ev-voice-gone">${ICON.mic} Voice note deleted after 7 days</div>`;

  // "12:42" today, "14 Dec" on earlier days — short enough to stay on one line.
  const _hm = (iso) => {
    const d = new Date(iso); if (isNaN(d)) return '';
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString('en-KE', { hour: '2-digit', minute: '2-digit' })
      : d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' });
  };

  // WhatsApp-style "played" mark. The wrapper carries who recorded the note
  // (data-from) and whether the other side has played it (data-played); CSS
  // shows the mark only to the sender's side — staff see it on staff notes in
  // the staff pane, customers on their own notes in their chat.
  window.evVoiceHtml = function (att) {
    if (!att || !att.id) return '';
    if (att.expired) return GONE;
    let until = '';
    if (att.expires_at) {
      const d = new Date(att.expires_at);
      if (!isNaN(d)) until = `Available until ${esc(d.toLocaleDateString('en-KE', { day: 'numeric', month: 'short' }))}`;
    }
    const played = !!att.played_at;
    const heardTxt = played ? `Played ${esc(_hm(att.played_at))}` : 'Not played yet';
    return `<div class="ev-voice-wrap" data-att-id="${esc(att.id)}" data-from="${esc(att.from || '')}" data-played="${played ? 1 : 0}">
      ${_playerHtml(`data-vatt="${esc(att.id)}"`, att.seconds, att.id)}
      <span class="ev-voice-heard" title="${heardTxt}">${ICON.mic}</span>
      <div class="ev-voice-exp">${until}<span class="ev-voice-heard-txt">${until ? ' · ' : ''}<b>${heardTxt}</b></span></div>
    </div>`;
  };

  // SSE "voice_played" (auth.js) → turn the mark blue without reloading the chat.
  window.evVoiceOnPlayed = function (evt) {
    if (!evt || !evt.attachment_id) return;
    document.querySelectorAll(`.ev-voice-wrap[data-att-id="${CSS.escape(evt.attachment_id)}"]`).forEach(w => {
      w.dataset.played = '1';
      const t = `Played ${_hm(evt.played_at || new Date().toISOString())}`;
      const h = w.querySelector('.ev-voice-heard'); if (h) h.title = t;
      const b = w.querySelector('.ev-voice-heard-txt b'); if (b) b.textContent = t;
    });
  };

  // Tell the server the OTHER side played it (it ignores everything else).
  const _playedSent = new Set();
  function _markPlayed(el) {
    const w = el.closest('.ev-voice-wrap');
    if (!w || w.dataset.played === '1' || _playedSent.has(w.dataset.attId)) return;
    const staffView = !!el.closest('#supportChatPane');
    const otherSide = (staffView && w.dataset.from === 'user') || (!staffView && w.dataset.from === 'admin');
    if (!otherSide) return;
    _playedSent.add(w.dataset.attId);
    api(`/support/attachments/${encodeURIComponent(w.dataset.attId)}/played`, { method: 'POST', body: '{}' })
      .catch(() => _playedSent.delete(w.dataset.attId));
  }

  /* ── One shared player (only one voice note plays at a time) ───────── */
  const audio = new Audio();
  audio.preload = 'auto';
  let _cur = null;          // the .ev-voice element currently loaded
  let _raf = 0;

  function _secs(el) {
    const d = audio.duration;
    return (isFinite(d) && d > 0) ? d : (Number(el.dataset.secs) || 1);  // MediaRecorder WebM often reports Infinity
  }

  function _paint(el, pos) {
    if (!el) return;
    const total = _secs(el);
    const frac = Math.min(1, Math.max(0, pos / total));
    const bars = el.querySelectorAll('.ev-voice-bars i');
    const lit = Math.round(frac * bars.length);
    bars.forEach((b, i) => b.classList.toggle('on', i < lit));
    el.querySelector('.ev-voice-time').textContent = (pos > 0 && pos < total) ? fmt(pos) : fmt(total);
  }

  function _setPlaying(el, on) {
    if (!el) return;
    const btn = el.querySelector('.ev-voice-play');
    btn.innerHTML = on ? ICON.pause : ICON.play;
    btn.setAttribute('aria-label', on ? 'Pause voice note' : 'Play voice note');
  }

  function _tick() {
    cancelAnimationFrame(_raf);
    if (_cur && !audio.paused) {
      if (!document.contains(_cur)) {                    // chat re-rendered: follow the new copy of this note
        const key = _cur.dataset.vatt ? `[data-vatt="${CSS.escape(_cur.dataset.vatt)}"]` : null;
        const again = key && document.querySelector('.ev-voice' + key);
        if (again) { _cur = again; _setPlaying(_cur, true); _cur.querySelector('.ev-voice-speed').textContent = audio.playbackRate + '×'; }
      }
      _paint(_cur, audio.currentTime);
      _raf = requestAnimationFrame(_tick);
    }
  }

  audio.addEventListener('ended', () => { _setPlaying(_cur, false); _paint(_cur, 0); audio.currentTime = 0; });
  audio.addEventListener('pause', () => _setPlaying(_cur, false));
  audio.addEventListener('play',  () => { _setPlaying(_cur, true); _tick(); });
  audio.addEventListener('error', () => {
    if (!_cur || !audio.src) return;
    _setPlaying(_cur, false);
    toast("This voice note can't play in this browser. Please update your browser or try another one.", 'error');
  });

  async function _srcFor(el) {
    if (el.dataset.src) return el.dataset.src;          // local preview (not sent yet)
    const id = el.dataset.vatt;
    let url = _blobCache.get(id);
    if (url) return url;
    const r = await fetch(`${API}/support/attachments/${encodeURIComponent(id)}`, {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
    });
    if (r.status === 410) { (el.closest('.ev-voice-wrap') || el).outerHTML = GONE; return null; }
    if (!r.ok) throw new Error('load failed');
    url = URL.createObjectURL(await r.blob());
    _blobCache.set(id, url);
    return url;
  }

  async function _toggle(el) {
    if (_cur === el && audio.src) {
      if (audio.paused) audio.play().catch(() => {}); else audio.pause();
      return;
    }
    if (_cur && _cur !== el) { audio.pause(); _paint(_cur, 0); _setPlaying(_cur, false); }
    _cur = el;
    const btn = el.querySelector('.ev-voice-play');
    btn.classList.add('loading');
    try {
      const url = await _srcFor(el);
      if (!url || _cur !== el) return;
      audio.src = url;
      audio.playbackRate = parseFloat(el.querySelector('.ev-voice-speed').textContent) || 1;
      await audio.play();
      _markPlayed(el);
    } catch (_) {
      toast("Couldn't load the voice note — check your connection and try again", 'error');
      _cur = null;
    } finally {
      btn.classList.remove('loading');
    }
  }

  function _seek(el, clientX) {
    if (_cur !== el || !audio.src) return;              // seek after it has started playing
    const r = el.querySelector('.ev-voice-track').getBoundingClientRect();
    const frac = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    try { audio.currentTime = frac * _secs(el); } catch (_) {}
    _paint(el, frac * _secs(el));
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest && e.target.closest('.ev-voice');
    if (!el) return;
    e.stopPropagation();
    if (e.target.closest('.ev-voice-play')) return _toggle(el);
    if (e.target.closest('.ev-voice-speed')) {
      const sb = e.target.closest('.ev-voice-speed');
      const next = { '1×': 1.5, '1.5×': 2, '2×': 1 }[sb.textContent] || 1;
      sb.textContent = next + '×';
      if (_cur === el) audio.playbackRate = next;
      return;
    }
    if (e.target.closest('.ev-voice-track')) _seek(el, e.clientX);
  }, true);

  function _stopPlayerFor(el) {
    if (_cur && el && el.contains(_cur)) { audio.pause(); audio.removeAttribute('src'); audio.load(); _cur = null; }
  }

  /* ── Recorder (staff composer AND customer chat) ─────────────────── */
  // Two places can record; each says where its reply box is, which
  // conversation is open, and how to send.
  const CTX = {
    staff: {
      row:    () => document.querySelector('#supportChatPane .sup-composer-row'),
      before: (row) => row.querySelector('.sup-send'),
      thread: () => (typeof activeSupportThreadId !== 'undefined' ? activeSupportThreadId : null),
      btnClass: 'sup-voice-btn',
      async send(threadId, audio_data, audio_seconds) {
        const order_id = document.getElementById('adminReplyOrder')?.value || null;
        const rt = (typeof _supReplyTo !== 'undefined' && _supReplyTo && _supReplyTo.threadId === threadId) ? _supReplyTo.id : null;
        await api(`/support/admin/threads/${threadId}/reply`, {
          method: 'POST', body: JSON.stringify({ body: '', audio_data, audio_seconds, order_id, reply_to_id: rt }),
        });
        if (rt) { try { _supReplyTo = null; } catch (_) {} }
      },
      async after(threadId) {
        if (typeof openSupportThread === 'function') await openSupportThread(threadId, { keepEarlier: true, keepScroll: true });
      },
      note: "Preview — listen, then send. The customer can play it for 7 days, then it's deleted.",
    },
    customer: {
      row:    () => document.getElementById('ttReplyRow'),
      before: (row) => row.querySelector('button[onclick^="sendTicketReply"]'),
      thread: () => (typeof _activeTicketId !== 'undefined' ? _activeTicketId : null),
      btnClass: 'tt-attach-btn tt-voice-btn',
      async send(threadId, audio_data, audio_seconds) {
        const rt = (typeof _ttReplyTo !== 'undefined' && _ttReplyTo && _ttReplyTo.threadId === threadId) ? _ttReplyTo.id : null;
        await api(`/support/threads/${threadId}/messages`, {
          method: 'POST', body: JSON.stringify({ body: '', audio_data, audio_seconds, reply_to_id: rt }),
        });
        if (rt) { try { _ttReplyTo = null; if (typeof _ttRenderReplyPreview === 'function') _ttRenderReplyPreview(); } catch (_) {} }
      },
      async after(threadId) {
        if (typeof _loadTicketThread === 'function') await _loadTicketThread(threadId, { keepEarlier: true });
        if (typeof loadTickets === 'function') { try { await loadTickets(); } catch (_) {} }
      },
      note: 'Listen to it, then tap send. Voice notes are deleted after 7 days.',
    },
  };

  // state: idle → recording → preview → (sending) → idle
  // hold: true while the finger/mouse is held on the mic (WhatsApp style) —
  //   release → preview, slide left → cancel, slide up → lock (hands-free).
  //   A quick tap starts a hands-free recording straight away.
  const R = { state: 'idle', hold: false, ctx: null, threadId: null, rec: null, stream: null, chunks: [], startedAt: 0, seconds: 0,
              blob: null, url: null, timer: 0, actx: null, analyser: null, levels: [] };

  function _pickMime() {
    if (typeof MediaRecorder === 'undefined') return null;
    // AAC first (plays everywhere, incl. older iPhones). Plain 'audio/mp4' goes
    // AFTER WebM: on Chrome it means Opus-in-MP4, which older Safari can't play.
    for (const t of ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']) {
      try { if (MediaRecorder.isTypeSupported(t)) return t; } catch (_) {}
    }
    return '';
  }

  function _releaseMic() {
    clearInterval(R.timer); R.timer = 0;
    if (R.stream) R.stream.getTracks().forEach(t => t.stop());
    if (R.actx) R.actx.close().catch(() => {});
    R.stream = null; R.actx = null; R.analyser = null;
  }

  function _reset() {
    const ctx = R.ctx;
    _releaseMic();
    const panel = document.getElementById('supVoicePanel');
    if (panel) _stopPlayerFor(panel);
    if (R.url && audio.src === R.url) { audio.pause(); audio.removeAttribute('src'); audio.load(); _cur = null; }
    if (R.url) URL.revokeObjectURL(R.url);
    _endHold();
    Object.assign(R, { state: 'idle', hold: false, ctx: null, threadId: null, rec: null, chunks: [], seconds: 0, blob: null, url: null, levels: [] });
    _render(ctx);
  }

  async function _start(ctxName, hold) {
    if (R.state !== 'idle') return;
    const ctx = CTX[ctxName];
    if (!ctx.thread()) return;
    if (!window.isSecureContext || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return toast('Voice notes need a secure (https) page and a browser that can record audio.', 'error');
    }
    const mime = _pickMime();
    if (mime === null) return toast("This browser can't record audio. Try Chrome, Edge or Safari.", 'error');
    if (!audio.paused) audio.pause();             // don't record a voice note that's still playing
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      return toast(e && e.name === 'NotAllowedError'
        ? 'Microphone blocked. Allow the microphone for this site in your browser settings, then try again.'
        : "Couldn't find a microphone.", 'error');
    }
    let rec;
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: BITRATE } : { audioBitsPerSecond: BITRATE });
    } catch (_) {
      try { rec = new MediaRecorder(stream); } catch (e) {
        stream.getTracks().forEach(t => t.stop());
        return toast("This browser can't record audio. Try Chrome, Edge or Safari.", 'error');
      }
    }
    // Finger already lifted (e.g. while the browser asked for the mic) → hands-free.
    const stillHeld = !!(hold && _H && !_H.released);
    Object.assign(R, { state: 'recording', hold: stillHeld, ctx: ctxName, threadId: ctx.thread(), rec, stream, chunks: [], startedAt: performance.now(), levels: [] });
    if (!stillHeld) _endHold();

    // Live level meter
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      R.actx = new AC();
      R.analyser = R.actx.createAnalyser();
      R.analyser.fftSize = 256;
      R.actx.createMediaStreamSource(stream).connect(R.analyser);
    } catch (_) { R.analyser = null; }

    rec.ondataavailable = (ev) => { if (ev.data && ev.data.size) R.chunks.push(ev.data); };
    rec.onstop = () => {
      const keep = R.state === 'stopping';
      _releaseMic();
      if (!keep) return;
      R.blob = new Blob(R.chunks, { type: (rec.mimeType || mime || 'audio/webm') });
      if (R.blob.size < 400 || R.seconds < 1) { toast('That recording was too short.', 'info'); return _reset(); }
      R.url = URL.createObjectURL(R.blob);
      R.state = 'preview';
      _render(R.ctx);
    };
    rec.start(250);
    R.timer = setInterval(_recTick, 100);
    _render(ctxName);
  }
  window.supVoiceStart = () => _start('staff');
  window.ttVoiceStart  = () => _start('customer');

  function _recTick() {
    if (R.state !== 'recording') return;
    R.seconds = (performance.now() - R.startedAt) / 1000;
    if (R.analyser) {
      const buf = new Uint8Array(R.analyser.fftSize);
      R.analyser.getByteTimeDomainData(buf);
      let peak = 0;
      for (const v of buf) peak = Math.max(peak, Math.abs(v - 128));
      R.levels.push(Math.min(100, 12 + peak * 1.6));
      if (R.levels.length > BARS) R.levels.shift();
    }
    const t = document.getElementById('supVoiceTimer');
    if (t) t.textContent = fmt(R.seconds);
    const lv = document.getElementById('supVoiceLevels');
    if (lv) lv.innerHTML = R.levels.map(p => `<i style="height:${p}%"></i>`).join('');
    if (R.seconds >= MAX_SECONDS) { toast('Voice notes can be up to 3 minutes — stopped for you.', 'info'); supVoiceStop(); }
  }

  window.supVoiceStop = function () {
    if (R.state !== 'recording') return;
    R.seconds = (performance.now() - R.startedAt) / 1000;
    R.state = 'stopping';
    try { R.rec.stop(); } catch (_) { _reset(); }
    _render(R.ctx);
  };

  window.supVoiceCancel = function () {
    if (R.state === 'recording') { R.state = 'cancelled'; try { R.rec.stop(); } catch (_) {} }
    _reset();
  };

  function _toDataUrl(blob) {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result);
      fr.onerror = () => reject(fr.error);
      fr.readAsDataURL(blob);
    });
  }

  window.supVoiceSend = async function () {
    if (R.state !== 'preview' || !R.blob) return;
    const ctxName = R.ctx, ctx = CTX[ctxName], threadId = R.threadId;
    if (!threadId || threadId !== ctx.thread()) { toast('You switched chats — record the voice note again here.', 'error'); return _reset(); }
    R.state = 'sending';
    _render(ctxName);
    try {
      await ctx.send(threadId, await _toDataUrl(R.blob), Math.max(1, Math.round(R.seconds)));
      _reset();
      await ctx.after(threadId);
      toast('Voice note sent ✓', 'success');
    } catch (e) {
      R.state = 'preview';
      _render(ctxName);
      toast((e && e.message) || "Couldn't send the voice note", 'error');
    }
  };

  /* ── Hold-to-record gesture ────────────────────────────────────────── */
  const CANCEL_PX = 90, LOCK_PX = 70, TAP_MS = 300;
  let _H = null;      // { x0, y0, t0, released }

  function _endHold() {
    if (!_H) return;
    document.removeEventListener('pointermove', _onMove);
    document.removeEventListener('pointerup', _onUp);
    document.removeEventListener('pointercancel', _onCancel);
    _H = null;
  }

  function _holdDown(ctxName, e) {
    if (R.state !== 'idle' || (e.pointerType === 'mouse' && e.button !== 0)) return;
    e.preventDefault();
    _H = { x0: e.clientX, y0: e.clientY, t0: performance.now(), released: false };
    document.addEventListener('pointermove', _onMove);
    document.addEventListener('pointerup', _onUp);
    document.addEventListener('pointercancel', _onCancel);
    _start(ctxName, true);
  }

  function _lock() {
    R.hold = false;
    _endHold();
    _render(R.ctx);
  }

  function _onMove(e) {
    if (!_H || R.state !== 'recording' || !R.hold) return;
    const dx = Math.min(0, e.clientX - _H.x0), dy = Math.min(0, e.clientY - _H.y0);
    if (-dx > CANCEL_PX) { _endHold(); return window.supVoiceCancel(); }
    if (-dy > LOCK_PX) return _lock();
    const slide = document.querySelector('#supVoicePanel .sup-vp-slide');
    if (slide) { slide.style.transform = `translateX(${dx}px)`; slide.style.opacity = String(1 - (-dx / CANCEL_PX) * 0.7); }
    const lk = document.querySelector('#supVoicePanel .sup-vp-lock');
    if (lk) lk.style.transform = `translateY(${Math.max(dy, -LOCK_PX) * 0.5}px)`;
  }

  function _onUp() {
    if (!_H) return;
    _H.released = true;
    const quick = performance.now() - _H.t0 < TAP_MS;
    if (R.state !== 'recording') return;          // still waiting for the mic → _start() goes hands-free
    if (quick) return _lock();                    // a tap: keep recording hands-free (stop with ■)
    if (R.hold) { _endHold(); window.supVoiceStop(); }   // released → preview
  }

  // The browser took the gesture over (scroll, system dialog): keep the
  // recording rather than lose it.
  function _onCancel() { if (_H) { _H.released = true; if (R.state === 'recording' && R.hold) _lock(); } }

  /* ── Composer UI ───────────────────────────────────────────────────── */
  function _ensureMic(ctxName) {
    const ctx = CTX[ctxName], row = ctx.row();
    if (!row) return null;
    const id = ctxName === 'staff' ? 'supVoiceBtn' : 'ttVoiceBtn';
    if (!document.getElementById(id)) {
      const b = document.createElement('button');
      b.id = id; b.type = 'button'; b.className = ctx.btnClass;
      b.title = 'Hold to record a voice note, or tap for hands-free'; b.setAttribute('aria-label', 'Record a voice note');
      b.innerHTML = ICON.mic;
      b.addEventListener('pointerdown', (e) => _holdDown(ctxName, e));
      b.addEventListener('contextmenu', (e) => e.preventDefault());       // long-press menu on phones
      b.onclick = (e) => { if (e.detail === 0) _start(ctxName); };        // keyboard (Enter / Space)
      row.insertBefore(b, ctx.before(row) || null);
    }
    return row;
  }

  function _render(ctxName) {
    ctxName = ctxName || R.ctx;
    if (!ctxName) return;
    const ctx = CTX[ctxName];
    const row = _ensureMic(ctxName);
    if (!row) return;
    const mine = R.ctx === ctxName && R.state !== 'idle';
    // A different chat is open now: drop a recording made for another conversation.
    if (mine && R.threadId && ctx.thread() && R.threadId !== ctx.thread()) {
      toast('Voice note discarded — you opened another chat.', 'info');
      return _reset();
    }
    let panel = document.getElementById('supVoicePanel');
    if (panel && panel.dataset.ctx !== ctxName) panel = null;     // belongs to the other composer
    if (!mine) {
      if (panel) { _stopPlayerFor(panel); panel.remove(); }
      row.style.display = 'flex';
      return;
    }
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'supVoicePanel';
      panel.dataset.ctx = ctxName;
      panel.className = ctxName === 'customer' ? 'tt-voice-panel' : '';
      row.parentNode.insertBefore(panel, row.nextSibling);
    }
    row.style.display = 'none';
    const sig = (R.state === 'stopping' || R.state === 'recording') ? (R.hold ? 'holding' : 'recording') : R.state;
    if (panel.dataset.state === sig && sig !== 'sending') return;   // keep the preview player as it is
    panel.dataset.state = sig;

    if (sig === 'holding') {
      _stopPlayerFor(panel);
      panel.innerHTML = `
        <span class="sup-vp-dot" aria-hidden="true"></span>
        <span id="supVoiceTimer" class="sup-vp-timer">${fmt(R.seconds)}</span>
        <span class="sup-vp-slide">‹ Slide to cancel</span>
        <span class="sup-vp-lock" aria-hidden="true">${ICON.lock}${ICON.up}</span>
        <span class="sup-vp-holdmic" aria-hidden="true">${ICON.mic}</span>
        <div class="sup-vp-note">Release to preview · slide up for hands-free</div>`;
    } else if (sig === 'recording') {
      _stopPlayerFor(panel);
      panel.innerHTML = `
        <button type="button" class="sup-vp-icon" onclick="supVoiceCancel()" title="Cancel" aria-label="Cancel recording">${ICON.bin}</button>
        <span class="sup-vp-dot" aria-hidden="true"></span>
        <span id="supVoiceTimer" class="sup-vp-timer">${fmt(R.seconds)}</span>
        <div id="supVoiceLevels" class="sup-vp-levels" aria-hidden="true"></div>
        <span class="sup-vp-hint">Recording… max 3:00</span>
        <button type="button" class="sup-vp-stop" onclick="supVoiceStop()" title="Stop and preview" aria-label="Stop and preview">${ICON.stop}</button>`;
    } else {
      const sending = sig === 'sending';
      panel.innerHTML = `
        <button type="button" class="sup-vp-icon" onclick="supVoiceCancel()" title="Delete" aria-label="Delete voice note"${sending ? ' disabled' : ''}>${ICON.bin}</button>
        <div class="sup-vp-preview">${_playerHtml(`data-src="${R.url}"`, R.seconds, R.url)}</div>
        <button type="button" class="sup-vp-send" onclick="supVoiceSend()" title="Send voice note" aria-label="Send voice note"${sending ? ' disabled' : ''}>${sending ? '<span class="sup-vp-spin"></span>' : ICON.send}</button>`;
      if (!sending) panel.insertAdjacentHTML('beforeend', `<div class="sup-vp-note">${esc(ctx.note)}</div>`);
    }
  }

  // Wrap a global function so the mic (and any recording in progress) is
  // redrawn after it re-renders the chat.
  function _wrap(name, flag, afterFn) {
    const orig = window[name];
    if (typeof orig !== 'function') return false;
    if (orig[flag]) return true;
    const wrapped = async function () {
      const result = await orig.apply(this, arguments);
      try { afterFn(); } catch (_) {}
      return result;
    };
    Object.keys(orig).forEach(k => { wrapped[k] = orig[k]; });   // keep other wrappers' markers
    wrapped[flag] = true;
    window[name] = wrapped;
    return true;
  }
  const _redraw = (ctxName) => () => { const p = document.getElementById('supVoicePanel'); if (p && p.dataset.ctx === ctxName) delete p.dataset.state; _render(ctxName); };
  function _hookAll() {
    const a = _wrap('openSupportThread', '__voiceWrapped', _redraw('staff'));
    const b = _wrap('_loadTicketThread', '__voiceWrapped', _redraw('customer'));
    // Closing the customer chat mid-recording or mid-preview drops the voice note.
    const c = _wrap('closeTicketThread', '__voiceWrapped', () => { if (R.ctx === 'customer' && R.state !== 'idle') supVoiceCancel(); });
    _ensureMic('customer');
    return a && b && c;
  }
  window.addEventListener('load', () => {
    if (_hookAll()) return;
    let n = 0; const t = setInterval(() => { if (_hookAll() || ++n > 20) clearInterval(t); }, 150);
  });
  // Don't leave the mic on if the tab is closed mid-recording.
  window.addEventListener('pagehide', () => { if (R.state === 'recording') window.supVoiceCancel(); });

  /* ── Styles ────────────────────────────────────────────────────────── */
  const st = document.createElement('style');
  st.textContent = `
    .ev-voice{display:flex;align-items:center;gap:7px;width:250px;max-width:100%;min-width:0;margin:2px 0 4px;color:inherit;}
    .ev-voice-play{width:36px;height:36px;flex-shrink:0;border-radius:50%;border:0;cursor:pointer;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.16);color:inherit;}
    .ev-voice-play:hover{background:rgba(255,255,255,.26);}
    .ev-voice-play.loading{opacity:.55;animation:evVoicePulse 1s infinite;}
    .ev-voice-track{flex:1;min-width:0;height:30px;cursor:pointer;display:flex;align-items:center;outline:none;}
    .ev-voice-bars{display:flex;align-items:center;gap:1.5px;width:100%;height:100%;overflow:hidden;}
    .ev-voice-bars i,.sup-vp-levels i{flex:1;min-width:1px;max-width:4px;border-radius:2px;background:currentColor;opacity:.35;transition:opacity .12s;}
    .ev-voice-bars i.on{opacity:1;}
    .ev-voice-speed{flex-shrink:0;font:inherit;font-size:10.5px;font-weight:800;padding:2px 6px;border-radius:999px;border:0;cursor:pointer;background:rgba(255,255,255,.14);color:inherit;min-width:30px;}
    .ev-voice-time{flex-shrink:0;font-size:11px;font-variant-numeric:tabular-nums;opacity:.85;min-width:30px;text-align:right;}
    .ev-voice-exp{font-size:10px;opacity:.6;margin:0 0 4px;}
    .ev-voice-wrap{position:relative;}
    .ev-voice-heard{display:none;position:absolute;left:24px;top:24px;width:18px;height:18px;border-radius:50%;align-items:center;justify-content:center;background:#0f1729;color:#93a3ba;pointer-events:none;}
    .ev-voice-heard svg{width:11px;height:11px;}
    .ev-voice-heard-txt{display:none;}
    .ev-voice-heard-txt b{font-weight:700;}
    #supportChatPane .ev-voice-wrap[data-from=admin] .ev-voice-heard,
    #ttMessages .ev-voice-wrap[data-from=user] .ev-voice-heard{display:inline-flex;}
    #supportChatPane .ev-voice-wrap[data-from=admin] .ev-voice-heard-txt,
    #ttMessages .ev-voice-wrap[data-from=user] .ev-voice-heard-txt{display:inline;}
    .ev-voice-wrap[data-played="1"] .ev-voice-heard{color:#53bdeb;}
    .ev-voice-wrap[data-played="1"] .ev-voice-heard-txt b{color:#9fdcff;}
    .ev-voice-wrap[data-played="1"] .ev-voice-exp{opacity:.85;}
    .ev-shot-gone svg{vertical-align:-3px;width:14px;height:14px;}
    .ev-voice-gone{color:inherit;opacity:.8;border-color:currentColor;}
    .sup-voice-btn{width:44px;height:44px;flex-shrink:0;background:#111a2c;border:1px solid #1e2a40;border-radius:12px;color:#c3d3e0;cursor:pointer;display:flex;align-items:center;justify-content:center;}
    .sup-voice-btn:hover{border-color:rgba(61,212,74,.55);color:#3dd44a;}
    #supVoicePanel{display:flex;flex-wrap:wrap;align-items:center;gap:10px;min-height:44px;color:#e8eef7;}
    .sup-vp-icon{width:40px;height:40px;flex-shrink:0;border-radius:12px;border:1px solid #2a3a58;background:#111a2c;color:#ff8a8a;cursor:pointer;display:flex;align-items:center;justify-content:center;}
    .sup-vp-icon:disabled,.sup-vp-send:disabled{opacity:.5;cursor:default;}
    .sup-vp-dot{width:10px;height:10px;border-radius:50%;background:#ff4d4d;flex-shrink:0;animation:evVoicePulse 1s infinite;}
    .sup-vp-timer{font-size:14px;font-weight:700;font-variant-numeric:tabular-nums;min-width:38px;}
    .sup-vp-levels{flex:1;min-width:60px;height:26px;display:flex;align-items:center;justify-content:flex-end;gap:2px;color:#3dd44a;overflow:hidden;}
    .sup-vp-levels i{opacity:.85;flex:0 0 3px;}
    .sup-vp-hint{font-size:11px;color:#93a3ba;}
    @media(max-width:600px){.sup-vp-hint{display:none;}}
    /* phones: text + send stay on the first row, mic joins order + ⚡ underneath */
    @media(max-width:768px){
      body.sup-chat-full #supportChatPane .sup-voice-btn{order:5;width:52px !important;height:38px !important;border-radius:10px !important;}
      body.sup-chat-full #supVoicePanel{padding:2px 0;}
      body.sup-chat-full .sup-msg .ev-voice{width:220px;}
    }
    .sup-vp-stop{width:44px;height:44px;flex-shrink:0;border-radius:50%;border:0;background:#ff4d4d;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center;}
    .sup-vp-preview{flex:1;min-width:0;background:#111a2c;border:1px solid #2a3a58;border-radius:14px;padding:4px 10px;}
    .sup-vp-preview .ev-voice{width:100%;margin:0;}
    .sup-vp-send{width:44px;height:44px;flex-shrink:0;background:#3dd44a;border:0;border-radius:12px;color:#062b0c;cursor:pointer;display:flex;align-items:center;justify-content:center;}
    .sup-vp-note{flex-basis:100%;font-size:10.5px;color:#93a3ba;}
    #supVoicePanel.tt-voice-panel{padding:10px 12px 14px;border-top:1px solid #1e2a40;background:#0c1322;flex-shrink:0;}
    .tt-voice-panel .sup-vp-icon{border-radius:50%;}
    .tt-voice-panel .sup-vp-send{border-radius:50%;background:linear-gradient(135deg,#3dd44a,#28a035);color:#fff;}
    .sup-voice-btn,.tt-voice-btn{touch-action:none;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;}
    #supVoicePanel{position:relative;}
    .sup-vp-slide{flex:1;min-width:0;text-align:center;font-size:13px;color:#c3d3e0;white-space:nowrap;animation:evVoiceNudge 1.4s ease-in-out infinite;}
    .sup-vp-lock{position:absolute;right:12px;bottom:100%;margin-bottom:10px;width:40px;padding:8px 0 6px;border-radius:999px;background:#111a2c;border:1px solid #2a3a58;color:#c3d3e0;display:flex;flex-direction:column;align-items:center;gap:2px;box-shadow:0 6px 18px rgba(0,0,0,.4);}
    .sup-vp-holdmic{width:52px;height:52px;flex-shrink:0;border-radius:50%;background:#3dd44a;color:#062b0c;display:flex;align-items:center;justify-content:center;margin-right:6px;box-shadow:0 0 0 6px rgba(61,212,74,.18);}
    @keyframes evVoiceNudge{50%{text-indent:-10px;}}
    .sup-vp-spin{width:16px;height:16px;border-radius:50%;border:2px solid rgba(6,43,12,.3);border-top-color:#062b0c;animation:evVoiceSpin .8s linear infinite;}
    @keyframes evVoicePulse{50%{opacity:.35;}}
    @keyframes evVoiceSpin{to{transform:rotate(360deg);}}
  `;
  document.head.appendChild(st);
})();
