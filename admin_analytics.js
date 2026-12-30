/* ════════════════════════════════════════════════════════════════════════
   Admin › Analytics (business) and Admin › User Analytics.
   Numbers come from /admin/analytics/* (app/services/analytics_engine.py).
   Every bar carries its number. Days are Kenyan days.
   ════════════════════════════════════════════════════════════════════════ */

const AN_GRAINS = [['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly'], ['year', 'Yearly'], ['all', 'Since inception']];
const AN_COLORS = { blue: '#4aa3ff', green: '#3dd44a', amber: '#ffb020', red: '#ff6b5a', grid: '#243048', muted: '#7a8fad', text: '#dfe7f2' };
const _anOpts = { loaded: false, platforms: [], services: [], first_day: null, today: null };
const _anState = {
  business: { grain: 'month', day: null, compare: 'prev', platform: 'all', service: 'all', customer: 'all', paid_by: 'all', status: 'all', size: 'any', data: null },
  users: { grain: 'day', day: null, compare: 'prev', platform: 'all', service: 'all', customer: 'all', paid_by: 'all', status: 'all', size: 'any', data: null },
};

/* ── Formatting ───────────────────────────────────────────────────────── */
const _anE = (v) => (typeof esc === 'function' ? esc(v) : String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])));
const _anKes = (n) => (n == null ? '—' : 'KES ' + Number(n).toLocaleString('en-KE', { maximumFractionDigits: 0 }));
const _anNum = (n) => (n == null ? '—' : Number(n).toLocaleString('en-KE', { maximumFractionDigits: 1 }));
const _anInt = (n) => (n == null ? '—' : Math.round(Number(n)).toLocaleString('en-KE'));
const _anPct = (n) => (n == null ? '—' : `${Number(n).toLocaleString('en-KE', { maximumFractionDigits: 1 })}%`);
function _anShort(n) {
  if (n == null) return '—';
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(/\.0$/, '') + 'M';
  if (a >= 1e3) return (n / 1e3).toFixed(a >= 1e4 ? 0 : 1).replace(/\.0$/, '') + 'K';
  return Math.round(n).toLocaleString('en-KE');
}
function _anDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function _anIso(dt) { return dt.toISOString().slice(0, 10); }

/* ── Styles (once) ────────────────────────────────────────────────────── */
function _anStyles() {
  if (document.getElementById('anStyles')) return;
  const st = document.createElement('style');
  st.id = 'anStyles';
  st.textContent = `
  .an-wrap{display:flex;flex-direction:column;gap:16px;}
  .an-head{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:flex-end;}
  .an-title{font-size:20px;font-weight:900;color:var(--white);}
  .an-sub{font-size:12px;color:var(--muted);margin-top:2px;}
  .an-bar{position:sticky;top:0;z-index:5;background:var(--black);padding:10px 0;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid var(--border);}
  .an-row{display:flex;flex-wrap:wrap;gap:8px;align-items:center;}
  .an-seg{display:inline-flex;border:1px solid var(--border);border-radius:10px;overflow:hidden;}
  .an-seg button{background:var(--card);color:var(--muted);border:0;padding:8px 12px;font:600 12px 'Montserrat',sans-serif;cursor:pointer;min-height:36px;}
  .an-seg button+button{border-left:1px solid var(--border);}
  .an-seg button.on{background:var(--green3);color:#fff;}
  .an-step{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--border);border-radius:10px;background:var(--card);padding:0 4px;min-height:36px;}
  .an-step button{background:none;border:0;color:var(--white);font-size:16px;cursor:pointer;width:30px;height:32px;border-radius:8px;}
  .an-step button:disabled{opacity:.3;cursor:default;}
  .an-step span{font:700 12px 'Montserrat',sans-serif;color:var(--white);min-width:150px;text-align:center;}
  .an-sel{background:var(--card);border:1px solid var(--border);border-radius:10px;color:var(--white);font:600 12px 'Montserrat',sans-serif;padding:8px 10px;min-height:36px;max-width:220px;}
  .an-sel.set{border-color:var(--green);color:var(--green);}
  .an-btn{background:var(--card);border:1px solid var(--border);border-radius:10px;color:var(--white);font:700 12px 'Montserrat',sans-serif;padding:8px 12px;cursor:pointer;min-height:36px;}
  .an-btn.g{color:var(--green);}
  .an-kpis{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;}
  .an-kpi{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:14px;}
  .an-kpi .l{font-size:10px;font-weight:800;letter-spacing:1.2px;color:var(--muted);text-transform:uppercase;}
  .an-kpi .v{font-size:20px;font-weight:900;color:var(--white);margin-top:4px;white-space:nowrap;}
  .an-kpi .s{font-size:11px;color:var(--muted);margin-top:4px;}
  .an-up{color:var(--green);font-weight:800;} .an-dn{color:#ff6b5a;font-weight:800;}
  .an-card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:16px;min-width:0;}
  .an-card h3{margin:0 0 2px;font-size:14px;font-weight:800;color:var(--white);}
  .an-card .an-sub{margin:0 0 10px;}
  .an-grid2{display:grid;grid-template-columns:repeat(auto-fit,minmax(340px,1fr));gap:14px;}
  .an-legend{display:flex;flex-wrap:wrap;gap:14px;font-size:11px;color:var(--muted);margin-bottom:6px;}
  .an-legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px;vertical-align:-1px;}
  .an-tbl{overflow-x:auto;}
  .an-tbl table{width:100%;border-collapse:collapse;font-size:12px;}
  .an-tbl th{font-size:10px;letter-spacing:.8px;text-transform:uppercase;color:var(--muted);text-align:right;padding:8px 10px;border-bottom:1px solid var(--border);white-space:nowrap;}
  .an-tbl td{text-align:right;padding:8px 10px;border-bottom:1px solid #1b2536;color:var(--white);white-space:nowrap;}
  .an-tbl th:first-child,.an-tbl td:first-child{text-align:left;}
  .an-tbl tr.tot td{font-weight:800;border-top:1px solid var(--border);}
  .an-note{font-size:11px;color:var(--muted);line-height:1.5;}
  .an-empty{padding:24px;text-align:center;color:var(--muted);font-size:13px;}
  @media(max-width:700px){.an-bar{position:static;}.an-step span{min-width:110px;}.an-kpi .v{font-size:19px;}}`;
  document.head.appendChild(st);
}

/* ── Charts (SVG, every bar labelled) ─────────────────────────────────── */
// Grouped vertical bars. series: [{key,label,color}], rows: [{label, [key]: n}], line: {key,label,color,fmt}
function _anBars({ rows, series, fmt = _anShort, line = null, height = 230, aria = '' }) {
  if (!rows.length) return '<div class="an-empty">No data in this period.</div>';
  const W = Math.max(1100, rows.length * (series.length * 30 + 24)), H = height, top = line ? 44 : 26, bot = 26;
  const max = Math.max(1, ...rows.flatMap(r => series.map(s => Number(r[s.key]) || 0)));
  const slot = (W - 20) / rows.length, bw = Math.min(30, (slot - 12) / series.length);
  let g = '';
  rows.forEach((r, i) => {
    const x0 = 10 + i * slot + (slot - bw * series.length - (series.length - 1) * 2) / 2;
    series.forEach((s, j) => {
      const v = Number(r[s.key]) || 0, h = Math.max(v ? 2 : 0, (H - top - bot) * v / max);
      const x = x0 + j * (bw + 2), y = H - bot - h;
      g += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${s.color}"><title>${_anE(r.label)} · ${_anE(s.label)}: ${_anE(fmt(v))}</title></rect>`;
      g += `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 4).toFixed(1)}" text-anchor="middle" font-size="10" font-weight="700" fill="${AN_COLORS.text}">${_anE(fmt(v))}</text>`;
    });
    if (line && r[line.key] != null) {
      g += `<text x="${(10 + i * slot + slot / 2).toFixed(1)}" y="14" text-anchor="middle" font-size="10" font-weight="800" fill="${line.color}">${_anE(line.fmt(r[line.key]))}</text>`;
    }
    const cur = r.current ? ' font-weight="800" fill="#fff"' : ` fill="${AN_COLORS.muted}"`;
    g += `<text x="${(10 + i * slot + slot / 2).toFixed(1)}" y="${H - 8}" text-anchor="middle" font-size="10"${cur}>${_anE(r.label)}</text>`;
  });
  return `<div style="overflow-x:auto;"><svg viewBox="0 0 ${W} ${H}" width="100%" style="min-width:${Math.min(W, 640)}px;display:block;" role="img" aria-label="${_anE(aria)}">
    <line x1="0" x2="${W}" y1="${H - bot}" y2="${H - bot}" stroke="${AN_COLORS.grid}"/>${g}</svg></div>`;
}

// Horizontal bars: items [{label, value, note}]
function _anHBars(items, { color = AN_COLORS.green, fmt = _anShort, aria = '' } = {}) {
  if (!items.length) return '<div class="an-empty">No data in this period.</div>';
  const max = Math.max(1, ...items.map(i => Number(i.value) || 0));
  const rowH = 30, W = 600, LW = 150, H = items.length * rowH + 4;
  let g = '';
  items.forEach((it, i) => {
    const y = i * rowH + 4, w = Math.max(it.value ? 2 : 0, (W - LW - 230) * (Number(it.value) || 0) / max);
    const lab = String(it.label || '').length > 24 ? String(it.label).slice(0, 23) + '…' : it.label;
    g += `<text x="0" y="${y + 15}" font-size="11" fill="${AN_COLORS.text}">${_anE(lab)}<title>${_anE(it.label)}</title></text>`;
    g += `<rect x="${LW}" y="${y + 3}" width="${w.toFixed(1)}" height="16" rx="3" fill="${it.color || color}"/>`;
    g += `<text x="${(LW + w + 6).toFixed(1)}" y="${y + 15}" font-size="11" font-weight="700" fill="${AN_COLORS.text}">${_anE(fmt(it.value))}${it.note ? ` <tspan fill="${AN_COLORS.muted}" font-weight="600">· ${_anE(it.note)}</tspan>` : ''}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="${_anE(aria)}" style="display:block;max-width:680px;">${g}</svg>`;
}

/* ── Shared filter bar ────────────────────────────────────────────────── */
function _anPeriodLabel(st) {
  const p = st.data?.period;
  return p ? p.label : '…';
}

function _anFilterBar(page) {
  const st = _anState[page];
  const seg = AN_GRAINS.map(([g, t]) => `<button type="button" class="${st.grain === g ? 'on' : ''}" aria-pressed="${st.grain === g}" onclick="anSet('${page}','grain','${g}')">${t}</button>`).join('');
  const opt = (v, t, cur) => `<option value="${_anE(v)}"${String(cur) === String(v) ? ' selected' : ''}>${_anE(t)}</option>`;
  const sel = (key, label, options) => `<select class="an-sel${(st[key] !== 'all' && st[key] !== 'any') ? ' set' : ''}" aria-label="${label}" onchange="anSet('${page}','${key}',this.value)">${options}</select>`;
  const isAll = st.grain === 'all';
  const atEnd = st.data?.period?.running;
  return `<div class="an-bar">
    <div class="an-row">
      <div class="an-seg" role="group" aria-label="Period">${seg}</div>
      ${isAll ? '' : `<div class="an-step"><button type="button" aria-label="Earlier" onclick="anStep('${page}',-1)">‹</button><span>${_anE(_anPeriodLabel(st))}</span><button type="button" aria-label="Later" onclick="anStep('${page}',1)" ${atEnd ? 'disabled' : ''}>›</button></div>
      <input type="date" class="an-sel" aria-label="Jump to a date" value="${_anE(st.day || _anOpts.today || '')}" min="${_anE(_anOpts.first_day || '')}" max="${_anE(_anOpts.today || '')}" onchange="anSet('${page}','day',this.value)">`}
      ${isAll ? '' : sel('compare', 'Compare with', opt('prev', 'Compare: previous period', st.compare) + opt('yoy', 'Compare: same time last year', st.compare) + opt('none', 'No comparison', st.compare))}
    </div>
    <div class="an-row">
      ${sel('platform', 'Platform', opt('all', 'All platforms', st.platform) + _anOpts.platforms.map(p => opt(p, p, st.platform)).join(''))}
      ${sel('service', 'Service', opt('all', 'All services', st.service) + _anOpts.services.map(s => opt(s.id, s.name, st.service)).join(''))}
      ${page === 'business' ? sel('customer', 'Customers', opt('all', 'New + returning customers', st.customer) + opt('new', 'New customers only', st.customer) + opt('returning', 'Returning customers only', st.customer)) : ''}
      ${sel('paid_by', 'Paid by', opt('all', 'Paid by: any', st.paid_by) + opt('mpesa', 'Paid by M-Pesa', st.paid_by) + opt('wallet', 'Paid from wallet', st.paid_by))}
      ${sel('status', 'Order status', opt('all', 'All paid orders', st.status) + opt('completed', 'Completed', st.status) + opt('partial', 'Partial', st.status) + opt('processing', 'Processing', st.status))}
      ${sel('size', 'Order size', opt('any', 'Any order size', st.size) + opt('small', 'Under KES 100', st.size) + opt('medium', 'KES 100–499', st.size) + opt('large', 'KES 500 and up', st.size))}
      <button type="button" class="an-btn g" onclick="anSaveView('${page}')">Save view</button>
      <button type="button" class="an-btn" onclick="anReset('${page}')">Reset</button>
      <button type="button" class="an-btn" onclick="anCsv('${page}')">Download CSV</button>
    </div>
  </div>`;
}

function _anVs(st) {
  if (st.compare === 'yoy') return 'same time last year';
  return { day: 'previous day', week: 'previous week', month: 'previous month', year: 'previous year' }[st.grain] || 'before';
}

function _anChange(page, key, { lowerIsBetter = false, points = false } = {}) {
  const st = _anState[page], d = st.data;
  if (!d || !d.previous) return '';
  const cur = d.kpis[key], prev = d.previous[key];
  if (cur == null || prev == null) return '';
  let txt, up;
  if (points) {
    const diff = Math.round((cur - prev) * 10) / 10;
    if (!diff) return `<span>same as ${_anVs(st)}</span>`;
    up = diff > 0; txt = `${Math.abs(diff)} pts`;
  } else {
    const c = d.changes[key];
    if (c == null) return `<span>was ${_anNum(prev)}</span>`;
    if (!c) return `<span>same as ${_anVs(st)}</span>`;
    up = c > 0; txt = `${Math.abs(c)}%`;
  }
  const good = lowerIsBetter ? !up : up;
  return `<span class="${good ? 'an-up' : 'an-dn'}" title="vs ${_anE(d.compare.label)}">${up ? '▲' : '▼'} ${txt}</span> vs ${_anVs(st)}`;
}

function _anKpi(page, label, value, key, opts = {}, extra = '') {
  return `<div class="an-kpi"><div class="l">${label}</div><div class="v">${value}</div><div class="s">${_anChange(page, key, opts)}${extra}</div></div>`;
}

/* ── Loading ──────────────────────────────────────────────────────────── */
function _anQuery(st) {
  const q = new URLSearchParams({ grain: st.grain, compare: st.compare, platform: st.platform, service: st.service,
    customer: st.customer, paid_by: st.paid_by, status: st.status, size: st.size });
  if (st.day) q.set('day', st.day);
  return q.toString();
}

async function _anOptions() {
  if (_anOpts.loaded) return;
  try { Object.assign(_anOpts, await api('/admin/analytics/options'), { loaded: true }); } catch (e) { /* filters still work without the lists */ }
}

function _anRestore(page) {
  try {
    const saved = JSON.parse(localStorage.getItem('an_view_' + page) || 'null');
    if (saved) Object.assign(_anState[page], saved, { data: null });
  } catch (e) { /* storage blocked: keep defaults */ }
}

async function loadAdminAnalytics(page) {
  _anStyles();
  const root = document.getElementById(page === 'business' ? 'anBusinessRoot' : 'anUsersRoot');
  if (!root) return;
  if (!root.dataset.ready) { _anRestore(page); root.dataset.ready = '1'; }
  const st = _anState[page];
  if (!st.data) root.innerHTML = '<div class="loading-spinner"><div class="spinner"></div><span>Working out the numbers…</span></div>';
  try {
    await _anOptions();
    st.data = await api(`/admin/analytics/${page}?${_anQuery(st)}`);
    root.innerHTML = page === 'business' ? _anBusinessHTML() : _anUsersHTML();
  } catch (e) {
    root.innerHTML = `<div class="an-empty">Couldn't load the numbers: ${_anE(e.message || e)}. <button class="an-btn" onclick="loadAdminAnalytics('${page}')">Try again</button></div>`;
  }
}

function anSet(page, key, value) {
  const st = _anState[page];
  st[key] = value;
  if (key === 'grain' && value === 'all') st.day = null;
  loadAdminAnalytics(page);
}

function anStep(page, dir) {
  const st = _anState[page], p = st.data?.period;
  if (!p) return;
  let d = _anDate(p.start);
  if (st.grain === 'day') d.setUTCDate(d.getUTCDate() + dir);
  else if (st.grain === 'week') d.setUTCDate(d.getUTCDate() + 7 * dir);
  else if (st.grain === 'month') d.setUTCMonth(d.getUTCMonth() + dir);
  else if (st.grain === 'year') d.setUTCFullYear(d.getUTCFullYear() + dir);
  let iso = _anIso(d);
  if (_anOpts.today && iso > _anOpts.today) iso = _anOpts.today;
  st.day = iso;
  loadAdminAnalytics(page);
}

function anSaveView(page) {
  const { data, ...view } = _anState[page];
  try { localStorage.setItem('an_view_' + page, JSON.stringify({ ...view, day: null })); if (typeof toast === 'function') toast('View saved. It opens like this next time.', 'success'); }
  catch (e) { alert('This browser would not save the view.'); }
}

function anReset(page) {
  try { localStorage.removeItem('an_view_' + page); } catch (e) { /* ignore */ }
  Object.assign(_anState[page], { grain: page === 'business' ? 'month' : 'day', day: null, compare: 'prev', platform: 'all',
    service: 'all', customer: 'all', paid_by: 'all', status: 'all', size: 'any', data: null });
  loadAdminAnalytics(page);
}

function anCsv(page) {
  const d = _anState[page].data;
  if (!d) return;
  const lines = [];
  const add = (...cells) => lines.push(cells.map(c => {
    const s = c == null ? '' : String(c);
    const safe = /^[=+\-@]/.test(s) ? "'" + s : s;            // spreadsheet formula guard
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  }).join(','));
  add('EndaViral ' + (page === 'business' ? 'Analytics' : 'User Analytics'), d.period.label);
  add();
  add('Measure', 'This period', d.compare ? d.compare.label : '');
  Object.keys(d.kpis).forEach(k => add(k, d.kpis[k], d.previous ? d.previous[k] : ''));
  add();
  if (page === 'business') {
    add('Trend', 'Revenue', 'Profit', 'Net profit', 'Orders', 'Customers');
    d.trend.buckets.forEach(b => add(b.label, b.revenue, b.profit, b.net_profit, b.orders, b.customers));
    add(); add('Platform', 'Revenue', 'Orders', 'Share %', 'Buyers', 'Repeat %');
    d.platforms.forEach(p => add(p.platform, p.revenue, p.orders, p.share_pct, p.buyers, p.repeat_pct));
    add(); add('Service', 'Platform', 'Revenue', 'Orders');
    d.services.forEach(s => add(s.service, s.platform, s.revenue, s.orders));
    add(); add('Month', 'Revenue', 'Profit', 'Net profit', 'Margin %', 'Orders', 'Customers', 'New', 'Returning', 'Spend per customer', 'Refunded %', 'Growth %');
    d.monthly.rows.forEach(m => add(m.month, m.revenue, m.profit, m.net_profit, m.margin_pct, m.orders, m.customers, m.new_customers, m.returning_customers, m.spend_per_customer, m.refunded_pct, m.growth_pct));
  } else {
    add('Day/period', 'New', 'Returning', 'Active', 'Ordered', 'Ordered %', 'New who ordered same day');
    d.series.buckets.forEach(b => add(b.label, b.new, b.returning, b.active, b.ordered, b.ordered_pct, b.signup_same_day));
    add(); add('Top payer', 'Phone', 'Spent', 'Orders', 'Platform', 'Last order', 'Repeat');
    d.top_payers.forEach(u => add(u.name, u.phone, u.spent, u.orders, u.platform, u.last_order, u.repeat ? 'yes' : 'no'));
    add(); add('Month', 'Sign-ups', 'Active', 'Ordered', 'First-time buyers', 'Repeat buyers', 'Same-day order %', 'Came back next month %');
    d.monthly.forEach(m => add(m.month, m.signups, m.active, m.ordered, m.first_time_buyers, m.repeat_buyers, m.signup_same_day_pct, m.came_back_next_month_pct));
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `endaviral-${page}-${d.period.start}.csv`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/* ── Business page ────────────────────────────────────────────────────── */
function _anBusinessHTML() {
  const st = _anState.business, d = st.data, k = d.kpis;
  const running = d.period.running ? ' <span class="an-note">(still running)</span>' : '';
  const trendRows = d.trend.buckets.map(b => ({ ...b }));
  const heat = (v, max) => (v && max ? `background:rgba(61,212,74,${(0.08 + 0.32 * v / max).toFixed(2)});` : '');
  const maxRev = Math.max(0, ...d.monthly.rows.map(r => r.revenue || 0));
  const maxNet = Math.max(0, ...d.monthly.rows.map(r => r.net_profit || 0));
  const cohortMax = 100;
  const months = Math.max(0, ...d.cohorts.map(c => c.cells.length));

  return `<div class="an-wrap">
    <div class="an-head"><div><div class="an-title">Analytics</div><div class="an-sub">How the business is doing. ${_anE(d.period.label)}${running}</div></div></div>
    ${_anFilterBar('business')}

    <div class="an-kpis">
      ${_anKpi('business', 'Revenue', _anKes(k.revenue), 'revenue')}
      ${_anKpi('business', 'Profit', _anKes(k.profit), 'profit', {}, `<div>${_anPct(k.margin_pct)} margin</div>`)}
      ${_anKpi('business', 'Net profit', _anKes(k.net_profit), 'net_profit', {}, `<div>after affiliates ${_anKes(k.affiliate)} and free/reorders ${_anKes(k.absorbed)}</div>`)}
      ${_anKpi('business', 'Orders', _anNum(k.orders), 'orders')}
      ${_anKpi('business', 'Paying customers', _anNum(k.customers), 'customers', {}, `<div>${_anNum(k.new_customers)} new · ${_anNum(k.returning_customers)} returning</div>`)}
      ${_anKpi('business', 'Average order', _anKes(k.avg_order), 'avg_order')}
      ${_anKpi('business', 'Repeat customers', _anPct(k.repeat_rate), 'repeat_rate', { points: true }, '<div>of paying customers have 2+ orders</div>')}
      ${_anKpi('business', 'Refunded to wallets', _anPct(k.refunded_pct), 'refunded_pct', { points: true, lowerIsBetter: true }, `<div>${_anKes(k.refunded)}</div>`)}
    </div>

    <div class="an-card">
      <h3>Revenue and net profit</h3><div class="an-sub">By ${_anE(d.trend.grain)}, KES. The bold label is the period you picked.</div>
      <div class="an-legend"><span><i style="background:${AN_COLORS.blue}"></i>Revenue</span><span><i style="background:${AN_COLORS.green}"></i>Net profit</span><span style="color:${AN_COLORS.amber}">Top number: orders</span></div>
      ${_anBars({ rows: trendRows, series: [{ key: 'revenue', label: 'Revenue', color: AN_COLORS.blue }, { key: 'net_profit', label: 'Net profit', color: AN_COLORS.green }],
        line: { key: 'orders', label: 'Orders', color: AN_COLORS.amber, fmt: n => _anNum(n) + ' orders' }, aria: 'Revenue and net profit by period' })}
    </div>

    <div class="an-grid2">
      <div class="an-card"><h3>Revenue by platform</h3><div class="an-sub">Share of revenue, and how many of each platform's buyers came back</div>
        ${_anHBars(d.platforms.map(p => ({ label: p.platform, value: p.revenue, note: `${_anPct(p.share_pct)} · ${_anNum(p.orders)} orders · ${_anPct(p.repeat_pct)} repeat` })), { aria: 'Revenue by platform' })}</div>
      <div class="an-card"><h3>Top services</h3><div class="an-sub">By revenue in the period</div>
        ${_anHBars(d.services.map(s => ({ label: s.service, value: s.revenue, color: AN_COLORS.blue, note: `${_anNum(s.orders)} orders` })), { aria: 'Top services by revenue' })}</div>
    </div>

    <div class="an-card"><h3>Paid, free and reorder orders</h3><div class="an-sub">Free and reorder orders earn nothing but cost provider money</div>
      ${_anHBars([{ label: 'Paid orders', value: d.kinds.paid.orders, color: AN_COLORS.green },
                  { label: 'Free orders', value: d.kinds.free.orders, color: AN_COLORS.amber, note: `cost ${_anKes(d.kinds.free.cost)}` },
                  { label: 'Reorders', value: d.kinds.reorder.orders, color: AN_COLORS.red, note: `cost ${_anKes(d.kinds.reorder.cost)}` }], { fmt: _anNum, aria: 'Paid, free and reorder orders' })}</div>

    <div class="an-card"><h3>Month by month</h3><div class="an-sub">Every month since you started, in KES, with the filters above. Darker green = stronger month.</div>
      <div class="an-tbl"><table>
        <thead><tr><th>Month</th><th>Revenue</th><th>Profit</th><th>Net profit</th><th>Net margin</th><th>Orders</th><th>Customers</th><th>New</th><th>Returning</th><th>Spend / customer</th><th>Refunded</th><th>Growth</th></tr></thead>
        <tbody>${d.monthly.rows.map(r => `<tr>
          <td>${_anE(r.month)}${r.running ? ' <span class="an-note">so far</span>' : ''}</td>
          <td style="${heat(r.revenue, maxRev)}">${_anInt(r.revenue)}</td><td>${_anInt(r.profit)}</td>
          <td style="${heat(r.net_profit, maxNet)}">${_anInt(r.net_profit)}</td><td>${_anPct(r.net_margin_pct)}</td>
          <td>${_anNum(r.orders)}</td><td>${_anNum(r.customers)}</td><td>${_anNum(r.new_customers)}</td><td>${_anNum(r.returning_customers)}</td>
          <td>${_anInt(r.spend_per_customer)}</td><td>${_anPct(r.refunded_pct)}</td>
          <td class="${r.growth_pct > 0 ? 'an-up' : r.growth_pct < 0 ? 'an-dn' : ''}">${r.growth_pct == null ? '—' : (r.growth_pct > 0 ? '+' : '') + _anPct(r.growth_pct)}</td></tr>`).join('')}
          <tr class="tot"><td>Since inception</td><td>${_anInt(d.monthly.total.revenue)}</td><td>${_anInt(d.monthly.total.profit)}</td><td>${_anInt(d.monthly.total.net_profit)}</td><td>${_anPct(d.monthly.total.net_margin_pct)}</td><td>${_anNum(d.monthly.total.orders)}</td><td>${_anNum(d.monthly.total.customers)}</td><td></td><td></td><td>${_anInt(d.monthly.total.spend_per_customer)}</td><td>${_anPct(d.monthly.total.refunded_pct)}</td><td></td></tr>
        </tbody></table></div></div>

    <div class="an-card"><h3>Do customers come back?</h3><div class="an-sub">Customers grouped by the month of their first paid order: the share who paid again 1, 2, 3… months later.</div>
      <div class="an-tbl"><table>
        <thead><tr><th>First order in</th><th>Customers</th>${Array.from({ length: months }, (_, i) => `<th>Month ${i + 1}</th>`).join('')}</tr></thead>
        <tbody>${d.cohorts.map(c => `<tr><td>${_anE(c.cohort)}</td><td>${_anNum(c.customers)}</td>${Array.from({ length: months }, (_, i) => {
          const cell = c.cells[i];
          if (!cell) return '<td></td>';
          const a = cell.pct == null ? 0 : (0.08 + 0.5 * cell.pct / cohortMax).toFixed(2);
          return `<td style="background:rgba(74,163,255,${a});" title="${cell.count} customers">${_anPct(cell.pct)}${cell.running ? '*' : ''}</td>`;
        }).join('')}</tr>`).join('')}</tbody></table></div>
      <div class="an-note">* this month, still running.</div></div>
  </div>`;
}

/* ── Users page ───────────────────────────────────────────────────────── */
function _anUsersHTML() {
  const d = _anState.users.data, k = d.kpis;
  const running = d.period.running ? ' <span class="an-note">(still running)</span>' : '';
  const perDay = d.period.grain !== 'day';
  return `<div class="an-wrap">
    <div class="an-head"><div><div class="an-title">User Analytics</div><div class="an-sub">Who signs up, who comes back and who pays. ${_anE(d.period.label)}${running}</div></div>
      <div class="an-note">${_anNum(d.totals.users)} users in total · ${_anNum(d.totals.paying_ever)} have ever paid</div></div>
    ${_anFilterBar('users')}

    <div class="an-kpis">
      ${_anKpi('users', 'New sign-ups', _anNum(k.signups), 'signups')}
      ${_anKpi('users', 'Active users', _anNum(k.active), 'active', {}, perDay ? `<div>${_anNum(k.avg_daily_active)} a day on average</div>` : '')}
      ${_anKpi('users', 'Returning users', _anNum(k.returning), 'returning', {}, '<div>active, joined before this period</div>')}
      ${_anKpi('users', 'Active users who ordered', _anPct(k.ordered_pct), 'ordered_pct', { points: true }, `<div>${_anNum(k.ordered)} of ${_anNum(k.active)}</div>`)}
      ${_anKpi('users', 'New users who ordered same day', _anPct(k.signup_same_day_pct), 'signup_same_day_pct', { points: true }, `<div>${_anNum(k.signup_same_day)} of ${_anNum(k.signups)}</div>`)}
      ${_anKpi('users', 'Ordered within 7 days', _anPct(k.signup_7_days_pct), 'signup_7_days_pct', { points: true }, `<div>${_anNum(k.signup_7_days)} of ${_anNum(k.signups)} new users</div>`)}
      ${_anKpi('users', 'First-time buyers', _anNum(k.first_time_buyers), 'first_time_buyers')}
      ${_anKpi('users', 'Repeat buyers', _anNum(k.repeat_buyers), 'repeat_buyers', {}, '<div>bought before this period too</div>')}
    </div>

    <div class="an-card"><h3>New and returning users</h3><div class="an-sub">By ${_anE(d.series.grain)}. Top number: share of that ${_anE(d.series.grain)}'s active users who ordered.</div>
      <div class="an-legend"><span><i style="background:${AN_COLORS.blue}"></i>New sign-ups</span><span><i style="background:${AN_COLORS.green}"></i>Returning users</span><span style="color:${AN_COLORS.amber}">% who ordered</span></div>
      ${_anBars({ rows: d.series.buckets.map(b => ({ ...b, current: b.start === d.period.start })), fmt: _anNum,
        series: [{ key: 'new', label: 'New sign-ups', color: AN_COLORS.blue }, { key: 'returning', label: 'Returning users', color: AN_COLORS.green }],
        line: { key: 'ordered_pct', label: '% ordered', color: AN_COLORS.amber, fmt: _anPct }, aria: 'New and returning users by period' })}
    </div>

    <div class="an-card"><h3>New users who ordered the same day</h3><div class="an-sub">Bars: new sign-ups who paid on the day they joined. Top number: their share of that period's sign-ups.</div>
      ${_anBars({ rows: d.series.buckets.map(b => ({ ...b, current: b.start === d.period.start })), fmt: _anNum, height: 190,
        series: [{ key: 'signup_same_day', label: 'Ordered same day', color: AN_COLORS.amber }],
        line: { key: 'signup_same_day_pct', label: '% of sign-ups', color: AN_COLORS.amber, fmt: _anPct }, aria: 'New users who ordered the same day' })}
    </div>

    <div class="an-grid2">
      <div class="an-card"><h3>From sign-up to first order</h3><div class="an-sub">People who signed up in this period</div>
        ${_anHBars([{ label: 'Signed up', value: k.signups, color: AN_COLORS.blue },
                    { label: 'Ordered same day', value: k.signup_same_day, note: _anPct(k.signup_same_day_pct) },
                    { label: 'Ordered within 7 days', value: k.signup_7_days, note: _anPct(k.signup_7_days_pct) }], { fmt: _anNum, aria: 'Sign-up to first order' })}</div>
      <div class="an-card"><h3>Active users who ordered</h3><div class="an-sub">Everyone who used EndaViral in this period</div>
        ${_anHBars([{ label: 'Active users', value: k.active, color: AN_COLORS.blue },
                    { label: 'Ordered', value: k.ordered, note: _anPct(k.ordered_pct) },
                    { label: 'First-time buyers', value: k.first_time_buyers, color: AN_COLORS.amber },
                    { label: 'Repeat buyers', value: k.repeat_buyers }], { fmt: _anNum, aria: 'Active users who ordered' })}</div>
    </div>

    <div class="an-grid2">
      <div class="an-card"><h3>Highest-paying users</h3><div class="an-sub">In this period, with filters</div>
        ${d.top_payers.length ? `<div class="an-tbl"><table><thead><tr><th>User</th><th>Spent</th><th>Orders</th><th>Platform</th><th>Last order</th><th>All-time orders</th></tr></thead>
        <tbody>${d.top_payers.map(u => `<tr><td>${_anE(u.name)} <span class="an-note">${_anE(u.phone)}</span></td><td>${_anKes(u.spent)}</td><td>${_anNum(u.orders)}</td><td>${_anE(u.platform)}</td><td>${_anE(_anDate(u.last_order).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }))}</td><td>${_anNum(u.lifetime_orders)}${u.repeat ? ' <span class="an-up">repeat</span>' : ''}</td></tr>`).join('')}</tbody></table></div>` : '<div class="an-empty">No paying users in this period.</div>'}</div>
      <div class="an-card"><h3>Repeat buyers by platform</h3><div class="an-sub">Buyers in this period with 2+ paid orders on that platform</div>
        ${_anHBars(d.repeat_platforms.map(p => ({ label: p.platform, value: p.repeat_buyers, note: `${_anPct(p.repeat_pct)} of ${_anNum(p.buyers)} buyers` })), { fmt: _anNum, aria: 'Repeat buyers by platform' })}</div>
    </div>

    <div class="an-card"><h3>Users month by month</h3><div class="an-sub">Every month since you started</div>
      <div class="an-tbl"><table><thead><tr><th>Month</th><th>Sign-ups</th><th>Active users</th><th>Ordered</th><th>First-time buyers</th><th>Repeat buyers</th><th>Ordered same day</th><th>Paid again next month</th></tr></thead>
      <tbody>${d.monthly.map(m => `<tr><td>${_anE(m.month)}${m.running ? ' <span class="an-note">so far</span>' : ''}</td><td>${_anNum(m.signups)}</td><td>${_anNum(m.active)}</td><td>${_anNum(m.ordered)}</td><td>${_anNum(m.first_time_buyers)}</td><td>${_anNum(m.repeat_buyers)}</td><td>${_anPct(m.signup_same_day_pct)}</td><td>${_anPct(m.came_back_next_month_pct)}</td></tr>`).join('')}</tbody></table></div></div>
    <div class="an-note">Active = signed in, used the app, signed up or ordered that day. Days are Kenyan days.</div>
  </div>`;
}
