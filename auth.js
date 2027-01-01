// ── Referral code capture ─────────────────────────────────────────────────────
// If the page was opened with ?ref=CODE, store it in sessionStorage so it
// survives the registration form interaction without showing in the URL.
(function () {
  const params = new URLSearchParams(window.location.search);
  const ref = params.get('ref');
  if (ref) {
    sessionStorage.setItem('ev_ref_code', ref.trim());
    // Clean the ref param from the URL bar without a page reload
    const clean = window.location.pathname + window.location.hash;
    window.history.replaceState({}, '', clean);
  }
})();

// ── Academy deep link (/?go=academy[&m=<module>][&l=<lesson>]) ───────────────
// Used by the public /learn pages. Remembered until after login/registration,
// then initApp() opens the Academy (and the module/lesson) automatically.
(function () {
  const params = new URLSearchParams(window.location.search);
  if (params.get('go') !== 'academy') return;
  const clean = s => (s || '').replace(/[^a-z0-9_]/gi, '').slice(0, 40);
  sessionStorage.setItem('ev_go_academy', JSON.stringify({ m: clean(params.get('m')), l: clean(params.get('l')) }));
  params.delete('go'); params.delete('m'); params.delete('l');
  const qs = params.toString();
  window.history.replaceState({}, '', window.location.pathname + (qs ? '?' + qs : '') + window.location.hash);
})();

function _evConsumeAcademyDeepLink() {
  let target = null;
  try { target = JSON.parse(sessionStorage.getItem('ev_go_academy') || 'null'); } catch (_) {}
  if (!target) return;
  sessionStorage.removeItem('ev_go_academy');
  setTimeout(async () => {
    if (target.m && target.m.startsWith('guide_') && typeof acOpenGuide === 'function') { acOpenGuide(target.m); return; }
    if (typeof navTo === 'function') navTo('academy');
    if (!target.m || typeof ACADEMY_MODULES === 'undefined') return;
    const mod = ACADEMY_MODULES.find(x => x.id === target.m);
    if (!mod) return;
    try { if (typeof initAcademyPage === 'function') await initAcademyPage(); } catch (_) {}
    if (typeof _acGoToLesson === 'function' && target.l && mod.lessons.some(x => x.id === target.l)) _acGoToLesson(mod.id, target.l);
    else if (typeof _acOpenModule === 'function') _acOpenModule(mod.id);
  }, 300);
}

// ── JWT helpers ───────────────────────────────────────────────────────────────
function isTokenExpired(t) {
  try {
    const payload = JSON.parse(atob(t.split('.')[1]));
    return payload.exp * 1000 < Date.now();
  } catch(_) { return true; }
}

// Load persisted session — clear immediately if the JWT has already expired.
let token = localStorage.getItem('ev_token') || null;
let currentUser = JSON.parse(localStorage.getItem('ev_user') || 'null');
if (token && isTokenExpired(token)) {
  localStorage.removeItem('ev_token');
  localStorage.removeItem('ev_user');
  token = null;
  currentUser = null;
}

function showLogin() {
  document.getElementById('loginBox').style.display = '';
  document.getElementById('regBox').style.display = 'none';
  document.getElementById('forgotBox').style.display = 'none';
  document.getElementById('loginBox').scrollIntoView({behavior:'smooth',block:'center'});
}
function showReg() {
  document.getElementById('loginBox').style.display = 'none';
  document.getElementById('regBox').style.display = '';
  document.getElementById('forgotBox').style.display = 'none';
  document.getElementById('regBox').scrollIntoView({behavior:'smooth',block:'center'});
}

async function doLogin() {
  const email = document.getElementById('loginEmail').value.trim();
  const pass  = document.getElementById('loginPass').value;
  const err   = document.getElementById('loginErr');
  err.classList.remove('show');

  // ── Client-side validation ────────────────────────────────────────────────
  if (!email) {
    err.textContent = 'Please enter your email address.';
    err.classList.add('show');
    document.getElementById('loginEmail').focus();
    return;
  }
  if (!pass) {
    err.textContent = 'Please enter your password.';
    err.classList.add('show');
    document.getElementById('loginPass').focus();
    return;
  }

  // ── API call ──────────────────────────────────────────────────────────────
  // One request at a time: on a slow network people tap again, which sent the same sign-in several times.
  const btn = document.querySelector('#loginBox .btn-primary');
  if (btn && btn.disabled) return;
  if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = 'Logging in…'; }
  try {
    const data = await api('/auth/login', { method:'POST', body:JSON.stringify({email, password:pass}) });
    if (data.totp_required || data.totp_setup) { evShowTfa(data); return; } // admins: authenticator code next (admin_2fa.js)
    token = data.token || data.access_token;
    currentUser = data.user || data;
    localStorage.setItem('ev_token', token);
    localStorage.setItem('ev_user', JSON.stringify(currentUser));
    initApp();
  } catch(e) {
    err.textContent = e.message || 'Login failed. Please try again.';
    err.classList.add('show');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || 'Log In →'; }
  }
}

async function doRegister() {
  const name  = document.getElementById('regName').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const pass  = document.getElementById('regPass').value;
  const err   = document.getElementById('regErr');
  err.classList.remove('show');

  // ── T&C check ─────────────────────────────────────────────────────────────
  if (!document.getElementById('tncCheck').checked) {
    document.getElementById('tncErr').classList.add('show');
    return;
  }
  document.getElementById('tncErr').classList.remove('show');

  // ── Client-side validation ────────────────────────────────────────────────
  if (!name || name.length < 2) {
    err.textContent = 'Please enter your full name (at least 2 characters).';
    err.classList.add('show');
    document.getElementById('regName').focus();
    return;
  }
  if (!email) {
    err.textContent = 'Please enter your email address.';
    err.classList.add('show');
    document.getElementById('regEmail').focus();
    return;
  }
  // Real format check, not just "ends with @gmail.com" — that let things
  // like "name @gmail.com" (stray space before the @) through, which then
  // created an account whose welcome email silently failed to send.
  const GMAIL_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9._%+-]*[a-zA-Z0-9])?@gmail\.com$/i;
  if (!GMAIL_RE.test(email)) {
    err.textContent = 'Please enter a valid Gmail address, e.g. name@gmail.com';
    err.classList.add('show');
    document.getElementById('regEmail').focus();
    return;
  }
  if (!pass || pass.length < 8) {
    err.textContent = 'Password must be at least 8 characters long.';
    err.classList.add('show');
    document.getElementById('regPass').focus();
    return;
  }

  // ── API call ──────────────────────────────────────────────────────────────
  // One request at a time: repeated taps while waiting sent up to 9 sign-ups at once (1 made, 8 "already exists").
  const btn = document.querySelector('#regBox .btn-primary');
  if (btn && btn.disabled) return;
  if (btn) { btn.disabled = true; btn.dataset.label = btn.textContent; btn.textContent = 'Creating your account…'; }
  try {
    const refCode = sessionStorage.getItem('ev_ref_code') || undefined;
    const data = await api('/auth/register', { method:'POST', body:JSON.stringify({name, email, password:pass, ref_code: refCode}) });
    token = data.token || data.access_token;
    currentUser = data.user || data;
    localStorage.setItem('ev_token', token);
    localStorage.setItem('ev_user', JSON.stringify(currentUser));
    sessionStorage.removeItem('ev_ref_code');  // clear after successful registration
    initApp();
    toast('Account created! Welcome to EndaViral 🚀', 'success');
  } catch(e) {
    err.textContent = e.message || 'Registration failed. Please try again.';
    err.classList.add('show');
  } finally {
    if (btn) { btn.disabled = false; btn.textContent = btn.dataset.label || 'Create My Account →'; }
  }
}

// ── Real-time push (SSE) ──────────────────────────────────────────────────────
// Replaces every poll loop this used to rely on: admin.js's ticket-list
// watcher, its per-thread 15s poll, and connect.js's unread-badge poll.
// Those "do the actual work" functions still exist — they're just called
// by a push event now instead of a timer, so the moment something
// actually happens is the moment the UI updates, with zero requests in
// between while nothing has changed.
//
// FIX (single shared connection): this used to be TWO independent
// EventSource connections per tab — this one, plus payment_events.js's own
// _connect()/_mintTicket() — each minting its own ticket and running its
// own reconnect loop. Every payment flow (checkout, deposit, escrow
// funding, academy purchase) doubled the ticket-mint traffic and open
// connection count for no reason; payment_status events arrive on the
// exact same /connect/events stream as new_message/ticket events, there's
// no reason a second physical connection existed. payment_events.js is
// now a pure dispatch target — PaymentEvents._dispatch(evt) below — with
// no connection of its own.
//
// FIX (backoff): reconnectDelay used to reset to its floor (1000ms) on
// every successful onopen. That's fine for a connection that actually
// stays open — but when the connection opens and then dies almost
// immediately (proxy/LB idle-timeout killing it before the server's
// heartbeat had a chance to land — see events.py's HEARTBEAT_SECONDS
// comment), onopen still fires first, so the delay got reset to the
// floor on every single cycle and never actually backed off. That's what
// produced the observed-in-prod pattern of POST /connect/events/ticket
// firing every ~5-6s continuously. The events.py heartbeat fix addresses
// the root cause (connections dying), but this backoff floor is kept as
// a second line of defense: a connection only counts as "actually held"
// — and gets to reset the delay — if it stays open past MIN_HEALTHY_MS.
// A connection that dies faster than that keeps backing off exponentially
// instead of hammering the ticket endpoint at a constant fast interval.
//
// FIX (visibility-aware pausing — this is the main Neon-cost fix): a tab
// sitting in the background (minimized, other tab focused, phone screen
// off) was still reconnecting on the same ~15s backoff-ceiling cadence as
// a foregrounded tab, each cycle costing a DB round-trip in events.py's
// get_current_user dependency (ticket mint) plus a second one validating
// the ticket at stream-open — i.e. real Neon compute usage 24/7 for a tab
// nobody is looking at, which is exactly what keeps compute from ever
// autosuspending. The stream now stops trying to reconnect the instant
// the tab goes hidden, and picks back up immediately when it's visible
// again — no DB traffic at all while backgrounded.
//
// DIAGNOSTIC: onerror now logs how long the connection actually stayed
// open (heldMs) before dying. If that number clusters just under
// _EVT_MIN_HEALTHY_MS (20000) every time even while the tab is
// foregrounded and visible, that points to a proxy/LB idle-timeout
// racing events.py's HEARTBEAT_SECONDS rather than backgrounding — check
// the console for this before touching the heartbeat value.
let _evtSource = null;
let _evtReconnectTimer = null;
let _evtReconnectDelay = 1000;
let _evtHasConnectedBefore = false; // true once the first connection of this session has opened — gates the reconnect catch-up so it doesn't duplicate initApp()'s own catch-up on the very first connect
const _EVT_MAX_RECONNECT_DELAY = 15000;
const _EVT_MIN_HEALTHY_MS = 20000; // must stay open this long to count as "healthy" and reset backoff

function _evtJitter(ms) {
  // +/-20% jitter so many tabs/users reconnecting after the same outage
  // don't all hit /connect/events/ticket in lockstep.
  const spread = ms * 0.2;
  return Math.round(ms - spread + Math.random() * spread * 2);
}

let _evtConnecting = false; // true while a ticket is being minted — see the guard below

async function startEventStream() {
  if (!token) return;
  if (_evtSource) return; // already connected — don't stack a second one
  // FIX: _evtSource is only set AFTER the ticket request returns, so two
  // calls in quick succession (initApp() runs twice on page load: once with
  // the cached session, once after /auth/me) both passed the check above and
  // opened TWO streams per tab — the first one orphaned and never closed.
  if (_evtConnecting) return;
  if (document.hidden) return; // tab backgrounded — visibilitychange handler resumes this on focus
  clearTimeout(_evtReconnectTimer);
  _evtReconnectTimer = null;

  let openedAt = 0;
  _evtConnecting = true;
  try {
    const { ticket } = await api('/connect/events/ticket', { method: 'POST' });
    if (!token || _evtSource || document.hidden) { _evtConnecting = false; return; } // logged out / tab hidden while minting
    // FIX: this used `${API_BASE}`, which only exists inside one function in
    // index.html — here it threw a ReferenceError on EVERY attempt, so the
    // live stream never connected and the catch below re-minted a ticket
    // (a database query) every few seconds for as long as a tab was open.
    // That was the "ticket POST every ~5-6s" pattern noted further up.
    // API is the page-wide base URL (index.html), already ending in /api/v1.
    _evtSource = new EventSource(`${API}/connect/events?ticket=${encodeURIComponent(ticket)}`);
    _evtConnecting = false;
    _evtSource.onopen = () => {
      openedAt = Date.now();
      // Catch up on anything pushed while we had no live connection — e.g.
      // support replied to a ticket while this connection was down. Pushes
      // are fire-and-forget (see sse.py): nothing sent while disconnected
      // is queued for redelivery, so the client has to actively re-check
      // on every reconnect, not just on login/tab-foreground. Skipped on
      // the very first connection of the session since initApp() already
      // ran this same catch-up immediately before calling startEventStream().
      if (_evtHasConnectedBefore) {
        if (typeof _bgTicketWatchTick === 'function') _bgTicketWatchTick();
        // (was sbOnTicketEvent(evt) — `evt` doesn't exist here, so this threw
        // and skipped the unread-count catch-up on the next line)
        if (typeof sbOnTicketEvent === 'function') sbOnTicketEvent();   // live-refresh the Support Centre tabs
        if (typeof _cnPollUnread === 'function') _cnPollUnread();
        // Broadcasts sent while the stream was down → pop-up now.
        if (typeof bcLoad === 'function') bcLoad();
      }
      _evtHasConnectedBefore = true;
    };
    _evtSource.onmessage = (e) => {
      let evt;
      try { evt = JSON.parse(e.data); } catch(_) { return; }
      if (evt.type === 'new_message') {
        Store.invalidate('notifications');
        if (typeof _cnPollUnread === 'function') _cnPollUnread();
      } else if (evt.type === 'new_ticket_message' || evt.type === 'ticket_reply') {
        window._bgAllThreadsClosed = false;   // a push means there IS something (e.g. the client's first message)
        if (typeof _bgTicketWatchTick === 'function') _bgTicketWatchTick();
        if (typeof sbOnTicketEvent === 'function') sbOnTicketEvent();   // staff Support Centre live refresh (no-op for customers)
        // Free-order approvals / rejections / restores arrive as ticket_reply
        // pushes (backend support_tickets.py) — refresh the dashboard card
        // now instead of polling for it.
        if (evt.type === 'ticket_reply' && typeof freeOrderRefreshCard === 'function') freeOrderRefreshCard();
        // Refresh the open thread itself if this push is for the one
        // currently on-screen (thread_id is included in both push types
        // from support_chat.py) — this is what replaces the old 15s
        // per-thread poll.
        if (typeof _refreshOpenTicketThread === 'function' && evt.thread_id) {
          _refreshOpenTicketThread(evt.thread_id);
        }
      } else if (evt.type === 'voice_played') {
        // The other side played a support voice note → blue "played" mic (support_voice.js).
        if (typeof evVoiceOnPlayed === 'function') evVoiceOnPlayed(evt);
      } else if (evt.type === 'broadcast' || evt.type === 'broadcast_removed') {
        // Admin → everyone message: big pop-up + chat refresh (broadcasts.js).
        if (typeof bcOnEvent === 'function') bcOnEvent(evt);
      } else if (evt.type === 'sms_blast') {
        // Admin → Broadcasts: live progress of the SMS copy (broadcasts.js).
        if (typeof bcaOnSmsEvent === 'function') bcaOnSmsEvent(evt);
      } else if (evt.type === 'wallet_credit') {
        // A failed paid order was refunded to the EndaViral Wallet (order_wallet.js).
        if (typeof walletOnPush === 'function') walletOnPush(evt);
      } else if (evt.type === 'payment_status') {
        if (typeof PaymentEvents !== 'undefined' && PaymentEvents._dispatch) {
          PaymentEvents._dispatch(evt);
        }
      }
    };
    _evtSource.onerror = () => {
      const heldMs = openedAt ? Date.now() - openedAt : 0;
      if (_evtSource) { _evtSource.close(); _evtSource = null; }
      // Temporary diagnostic — safe to leave in, it's one console line per
      // reconnect. Remove once the root cause is confirmed.
      console.debug('[SSE] connection died after', heldMs, 'ms (hidden=' + document.hidden + ')');

      if (document.hidden) return; // don't reconnect into a backgrounded tab — visibilitychange resumes this

      // A redeemed ticket is one-time-use, so EventSource's own native
      // retry (which reopens the same URL) won't work a second time —
      // close it and re-mint a fresh ticket instead, backing off unless
      // the connection actually held for a meaningful stretch first.
      _evtReconnectDelay = heldMs >= _EVT_MIN_HEALTHY_MS
        ? 1000
        : Math.min(_evtReconnectDelay * 2, _EVT_MAX_RECONNECT_DELAY);
      clearTimeout(_evtReconnectTimer);
      if (token) _evtReconnectTimer = setTimeout(startEventStream, _evtJitter(_evtReconnectDelay));
    };
  } catch(e) {
    _evtConnecting = false;
    if (document.hidden) return;
    _evtReconnectDelay = Math.min(_evtReconnectDelay * 2, _EVT_MAX_RECONNECT_DELAY);
    clearTimeout(_evtReconnectTimer);
    if (token) _evtReconnectTimer = setTimeout(startEventStream, _evtJitter(_evtReconnectDelay));
  }
}

function stopEventStream() {
  _evtConnecting = false;
  clearTimeout(_evtReconnectTimer);
  _evtReconnectTimer = null;
  _evtReconnectDelay = 1000;
  _evtHasConnectedBefore = false;
  if (_evtSource) { _evtSource.close(); _evtSource = null; }
  if (typeof PaymentEvents !== 'undefined' && PaymentEvents._clear) PaymentEvents._clear();
}

// Tab went to background → drop the connection and stop retrying (no more
// DB traffic for this tab until the user actually comes back to it). Tab
// came to foreground → reconnect right away rather than waiting out
// whatever backoff delay was in flight.
document.addEventListener('visibilitychange', () => {
  if (!token) return;
  if (document.hidden) {
    clearTimeout(_evtReconnectTimer);
    _evtReconnectTimer = null;
    if (_evtSource) { _evtSource.close(); _evtSource = null; }
  } else {
    _evtReconnectDelay = 1000; // fresh start, don't carry over a stale backoff from before backgrounding
    startEventStream();
    // The SSE connection was closed for the whole time this tab was
    // backgrounded (see the `if (document.hidden)` branch above), and
    // sse.py's push()/push_admins() only deliver to queues that are open
    // at the moment they fire — nothing is queued for a disconnected
    // listener. So a support reply (or any other push event) that landed
    // while this tab was hidden is gone, not just delayed. Re-run the same
    // one-off catch-up reads initApp() does on login to pick up anything
    // that was missed, exactly like coming back from being logged out.
    if (typeof _bgTicketWatchTick === 'function') _bgTicketWatchTick();
    if (typeof _cnPollUnread === 'function') _cnPollUnread();
  }
});

function doLogout() {
  idleStop();
  _stopBgTicketWatch();
  stopEventStream();
  token = null; currentUser = null;
  if (typeof walletRefreshCard === 'function') walletRefreshCard();   // hide top-bar wallet balance
  localStorage.removeItem('ev_token');
  localStorage.removeItem('ev_user');
  // Compute-hour work also introduced two caches (the Store module and the
  // api() GET cache in index.html) that sit in front of the DB. Neither
  // knows "the user changed" on its own — without this, a second person
  // logging in on the same device/browser could briefly see the previous
  // user's cached orders/campaigns/stats until each cache's own TTL expired.
  if (typeof Store !== 'undefined') Store.reset();
  if (typeof _apiGetCache !== 'undefined') _apiGetCache.clear();
  if (typeof _acClearCachedState === 'function') _acClearCachedState(); // Academy's saved progress (academy.js)
  if (typeof bcReset === 'function') bcReset(); // broadcast pop-up (broadcasts.js)
  document.getElementById('appWrap').classList.remove('show');
  document.getElementById('appWrap').style.display = 'none';
  document.getElementById('authWrap').style.display = '';
  showLogin();
}

// Dashboard fetch throttling is now handled by Store's TTL on the
// 'dashboardOrders' slice (see index.html). This used to be a pair of
// module-level vars (DASH_CACHE_TTL / _dashLastFetched) intended to skip
// re-fetching within 60s, but _dashLastFetched was never actually set or
// checked anywhere, so it never did anything — removed rather than fixed,
// since Store now covers the same intent properly.

function initApp() {
  document.getElementById('authWrap').style.display = 'none';
  document.getElementById('appWrap').style.display = 'flex';
  document.getElementById('appWrap').classList.add('show');
  const u = currentUser || {};
  const name = u.name || u.username || u.email || 'User';
  document.getElementById('sbUsername').textContent = name;
  document.getElementById('sbAvatar').textContent = name.charAt(0).toUpperCase();
  document.getElementById('sbRole').textContent = u.role === 'admin' ? 'Admin' : (u.is_ccr_agent ? 'Support' : 'User');
  const isAdmin = u.role === 'admin';
  const isCCR = !!u.is_ccr_agent;
  if (isAdmin || isCCR) {
    document.getElementById('adminNavSection').style.display = '';
    document.getElementById('adminNavItem').style.display = '';
    // CCR-only agents only get Support + Create Order inside this panel
    // (enforced in navTo()/applyCCRAdminTabRestrictions in ccr_agent.js)
    // — relabel so "Admin Panel" doesn't overstate what they can reach.
    const label = document.getElementById('adminNavLabel');
    if (label) label.textContent = isAdmin ? 'Admin Panel' : 'Support Panel';
  } else {
    // Belt-and-suspenders: ensure admin nav and page are completely hidden for non-admins
    document.getElementById('adminNavSection').style.display = 'none';
    document.getElementById('adminNavItem').style.display = 'none';
    document.getElementById('sec-admin').style.display = 'none';
  }
  // CCR agents (see ccr_agent.js) get the full normal-user platform plus a
  // "My Earnings" nav item — called here so it's correct the moment the
  // session is established, not just on the next navTo() (navTo also
  // calls it as a backup in case this file's timing ever changes).
  if (typeof applyCCRNavVisibility === 'function') applyCCRNavVisibility();
  loadDashboard();
  // loadServices is cache-aware (15-min TTL in index.html) -- will skip
  // the network fetch if the catalog is already warm. Safe to call here.
  loadServices();
  idleStart();
  // One immediate catch-up read on login (covers anything that arrived
  // while the user was logged out), then the SSE stream takes over —
  // no more 30s/60s polling after this.
  if (typeof _bgTicketWatchTick === 'function') _bgTicketWatchTick();
  if (typeof _cnPollUnread === 'function') _cnPollUnread();
  startEventStream();
  // Pop-up for any admin broadcast sent while this user was away (broadcasts.js).
  if (typeof bcInit === 'function') bcInit();
  if (typeof _updateAffiliateBadge === 'function') _updateAffiliateBadge();
  // Boot chat widget now that token is available — loads existing support threads
  if (typeof evBootWidget === 'function') evBootWidget();
  _evConsumeAcademyDeepLink();
}


// ── Inactivity auto-logout ────────────────────────────────────────────────────
const IDLE_TIMEOUT_MS  = 5 * 60 * 1000;   // 5 min until warning appears
const IDLE_WARNING_SEC = 60;               // 60s countdown before forced logout

let idleTimer       = null;
let idleCountTimer  = null;
let idleSecsLeft    = IDLE_WARNING_SEC;
let idleWarningUp   = false;
let idgeBadgeTimer  = null;

const IDLE_EVENTS = ['mousemove','mousedown','keydown','touchstart','scroll','click'];

function idleReset() {
  if (!token) return;             // not logged in — do nothing
  clearTimeout(idleTimer);
  clearInterval(idleCountTimer);
  if (idleWarningUp) idleHideWarning();
  idleTimer = setTimeout(idleShowWarning, IDLE_TIMEOUT_MS);
  idleFlashBadge();
}

function idleStart() {
  IDLE_EVENTS.forEach(e => document.addEventListener(e, idleReset, { passive: true }));
  idleReset();
}

function idleStop() {
  IDLE_EVENTS.forEach(e => document.removeEventListener(e, idleReset));
  clearTimeout(idleTimer);
  clearInterval(idleCountTimer);
}

function idleShowWarning() {
  if (!token) return;
  idleWarningUp = true;
  idleSecsLeft  = IDLE_WARNING_SEC;
  document.getElementById('idleCountdown').textContent  = idleSecsLeft;
  document.getElementById('idleCountdown').classList.remove('urgent');
  document.getElementById('idleProgressBar').style.width = '100%';
  document.getElementById('idleProgressBar').style.transition = 'none';
  document.getElementById('idleOverlay').classList.add('show');

  // force reflow so transition kicks in on next tick
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.getElementById('idleProgressBar').style.transition = `width ${IDLE_WARNING_SEC}s linear`;
      document.getElementById('idleProgressBar').style.width = '0%';
    });
  });

  idleCountTimer = setInterval(() => {
    idleSecsLeft--;
    const el = document.getElementById('idleCountdown');
    el.textContent = idleSecsLeft;
    if (idleSecsLeft <= 10) el.classList.add('urgent');
    if (idleSecsLeft <= 0) {
      clearInterval(idleCountTimer);
      idleHideWarning();
      doLogout();
      toast('You were signed out due to inactivity.', 'error');
    }
  }, 1000);
}

function idleHideWarning() {
  idleWarningUp = false;
  clearInterval(idleCountTimer);
  document.getElementById('idleOverlay').classList.remove('show');
}

function idleStay() {
  idleHideWarning();
  idleReset();
}

function idleAdjust() {
  toast('Timeout is set to 5 minutes of inactivity.', 'success');
}

function idleFlashBadge() {
  const badge = document.getElementById('idleBadge');
  const text  = document.getElementById('idleBadgeText');
  if (!badge || !text) return;
  const mins  = Math.floor(IDLE_TIMEOUT_MS / 60000);
  text.textContent = `Auto-logout in ${mins}m`;
  badge.classList.add('show');
  clearTimeout(idgeBadgeTimer);
  idgeBadgeTimer = setTimeout(() => badge.classList.remove('show'), 2000);
}

function showForgot() {
  document.getElementById('loginBox').style.display = 'none';
  document.getElementById('regBox').style.display = 'none';
  document.getElementById('forgotBox').style.display = 'block';
  resetForgotForm();
  document.getElementById('forgotBox').scrollIntoView({behavior:'smooth',block:'center'});
}

function resetForgotForm() {
  document.getElementById('forgotStep1').style.display = '';
  document.getElementById('forgotStep2').style.display = 'none';
  document.getElementById('forgotErr').style.display = 'none';
  document.getElementById('forgotErr').textContent = '';
  document.getElementById('forgotEmail').value = '';
  document.getElementById('forgotSub').textContent = "Enter your email and we'll send you a code";
  const btn = document.getElementById('forgotBtn');
  btn.disabled = false;
  btn.textContent = 'Email me a code →';
}

function forgotError(msg) {
  const errEl = document.getElementById('forgotErr');
  errEl.textContent = msg;
  errEl.style.display = msg ? 'block' : 'none';
}

// Step 1: email a 6-digit code. The answer is the same for every email, so nobody can check who has an account.
async function doForgotPassword(again) {
  const email = document.getElementById('forgotEmail').value.trim();
  forgotError('');
  if (!email) { forgotError('Please enter your email address.'); document.getElementById('forgotEmail').focus(); return; }
  const btn = document.getElementById('forgotBtn');
  btn.disabled = true;
  btn.textContent = 'Sending…';
  try {
    const data = await api('/auth/forgot-password', { method:'POST', body:JSON.stringify({email}) });
    document.getElementById('forgotStep1').style.display = 'none';
    document.getElementById('forgotStep2').style.display = '';
    document.getElementById('forgotSub').textContent =
      `If ${email} has an EndaViral account, a code is on its way. It works for ${(data && data.minutes) || 15} minutes.`;
    if (again) forgotError('');
    document.getElementById('forgotCode').focus();
  } catch(e) {
    forgotError(e.message || 'Something went wrong. Please try again.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Email me a code →';
  }
}

// Step 2: the code from the email and a new password. Then sign in with it.
async function doResetPassword() {
  const email = document.getElementById('forgotEmail').value.trim();
  const code = document.getElementById('forgotCode').value.replace(/\D/g, '');
  const pass = document.getElementById('forgotNewPass').value;
  forgotError('');
  if (code.length !== 6) { forgotError('Enter the 6-digit code from your email.'); return; }
  if (pass.length < 8) { forgotError('Choose a password of at least 8 characters.'); return; }
  const btn = document.getElementById('forgotResetBtn');
  btn.disabled = true;
  btn.textContent = 'Saving…';
  try {
    await api('/auth/reset-password', { method:'POST', body:JSON.stringify({email, code, new_password: pass}) });
    showLogin();
    const le = document.getElementById('loginEmail'), lp = document.getElementById('loginPass');
    if (le) le.value = email;
    if (lp) lp.value = pass;
    if (typeof doLogin === 'function') doLogin();
  } catch(e) {
    forgotError(e.message || 'That code is wrong or has expired. Ask for a new one.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Set new password →';
  }
}

if (token && currentUser) {
  initApp(); // paint immediately with the cached session — no flash of the login screen
  // currentUser above is a localStorage snapshot from this user's LAST
  // login. If an admin granted (or revoked) their CCR role, changed
  // is_admin, or their wallet balance moved since then, none of that is
  // reflected until this refresh lands — this is the fix for "I assigned
  // the CCR role but the agent still can't see the Support panel": they
  // were logged in (or had a cached session) from before the assignment.
  // Non-fatal if it fails — the cached session still works, just possibly
  // stale until their next real login.
  api('/auth/me').then(fresh => {
    if (!fresh) return;
    currentUser = { ...currentUser, ...fresh };
    localStorage.setItem('ev_user', JSON.stringify(currentUser));
    initApp(); // re-run with live role / is_ccr_agent / wallet_balance
  }).catch(() => {});
}
else { document.getElementById('authWrap').style.display = 'block'; document.getElementById('appWrap').style.display = 'none'; }