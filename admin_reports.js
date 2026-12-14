/* ═══════════════ ADMIN — COMMAND CENTER → SALES & PROFIT ═══════════════
 * Flexible analytics: pick ANY range (this week, last month, a specific
 * month, a specific week, custom dates…) and group it by day, week or
 * month. Shows, for the range:
 *   • headline cards with the change vs the period just before
 *   • Sales vs Profit per period (grouped bars, hover for the details)
 *   • Net to business per period (after affiliates + free/reorder costs)
 *   • a period-by-period table (newest first, with totals) + CSV download
 *   • best-selling services and sales by platform for the range
 *
 * Backend: GET /admin/stats/report?group=day|week|month&start=&end=
 * (routers/admin.py → admin_stats_report). Same money definitions as the
 * rest of the Command Center, so the numbers match the other cards:
 *   sales  = paid customer orders, after wallet refunds
 *   profit = sales × markup / (1 + markup)
 *   net    = profit − affiliate commission − cost of free & reorder orders
 * Periods are Kenyan time; weeks run Monday → Sunday.
 *
 * The tab itself (button + #chcSection-reports with #rpRoot) is part of the
 * Command Center skeleton in admin.js; chcShowSection('reports') calls
 * loadAdminReports({ ifNeeded: true }) the first time it's opened. Below the
 * report, admin.js draws "Real Profit — last 30 days" (#chcRealProfit).
 * Depends on: api(), fmtKES(), esc(), _chcKpi(), _chcPanel() (admin.js)
 * ═════════════════════════════════════════════════════════════════════ */
(function () {
  const C_SALES = '#2196f3';     // validated pair on the dark card (#1a2435)
  const C_PROFIT = '#28a035';
  const C_NET = '#28a035';
  const C_NEG = '#e53935';

  const R = { group: 'week', preset: 'last12w', start: null, end: null, data: null, loading: false, seq: 0 };

  /* ── Dates (browser local time = Kenya for you and your team) ───────── */
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const monday = (d) => addDays(d, -((d.getDay() + 6) % 7));
  const monthStart = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
  const monthEnd = (d) => new Date(d.getFullYear(), d.getMonth() + 1, 0);
  const addMonths = (d, n) => new Date(d.getFullYear(), d.getMonth() + n, 1);

  const PRESETS = [
    ['thisweek',  'This week',          'day'],
    ['lastweek',  'Last week',          'day'],
    ['last4w',    'Last 4 weeks',       'week'],
    ['last12w',   'Last 12 weeks',      'week'],
    ['thismonth', 'This month',         'week'],
    ['lastmonth', 'Last month',         'week'],
    ['last3m',    'Last 3 months',      'week'],
    ['last6m',    'Last 6 months',      'month'],
    ['last12m',   'Last 12 months',     'month'],
    ['thisyear',  'This year',          'month'],
    ['pickmonth', 'A specific month…',  'week'],
    ['pickweek',  'A specific week…',   'day'],
    ['custom',    'Custom dates…',      null],
  ];

  function rangeFor(preset) {
    const t = new Date(); t.setHours(0, 0, 0, 0);
    switch (preset) {
      case 'thisweek':  return [monday(t), t];
      case 'lastweek':  { const m = addDays(monday(t), -7); return [m, addDays(m, 6)]; }
      case 'last4w':    return [addDays(monday(t), -21), t];
      case 'last12w':   return [addDays(monday(t), -77), t];
      case 'thismonth': return [monthStart(t), t];
      case 'lastmonth': { const m = addMonths(t, -1); return [m, monthEnd(m)]; }
      case 'last3m':    return [addMonths(t, -2), t];
      case 'last6m':    return [addMonths(t, -5), t];
      case 'last12m':   return [addMonths(t, -11), t];
      case 'thisyear':  return [new Date(t.getFullYear(), 0, 1), t];
      case 'pickmonth': { const v = document.getElementById('rpMonth')?.value; const m = v ? parse(v + '-01') : monthStart(t); return [m, monthEnd(m)]; }
      case 'pickweek':  { const v = document.getElementById('rpWeek')?.value; const m = monday(v ? parse(v) : t); return [m, addDays(m, 6)]; }
      default: {
        const a = document.getElementById('rpFrom')?.value, b = document.getElementById('rpTo')?.value;
        return [a ? parse(a) : addDays(t, -29), b ? parse(b) : t];
      }
    }
  }

  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  function label(p, group, long) {
    const a = parse(p.start), b = parse(p.end);
    if (group === 'month') return long ? `${MON[a.getMonth()]} ${a.getFullYear()}` : `${MON[a.getMonth()]}${a.getMonth() === 0 ? ' ' + String(a.getFullYear()).slice(2) : ''}`;
    if (group === 'day') return long ? `${DOW[a.getDay()]} ${a.getDate()} ${MON[a.getMonth()]} ${a.getFullYear()}` : `${a.getDate()} ${MON[a.getMonth()]}`;
    const sameM = a.getMonth() === b.getMonth();
    if (!long) return `${a.getDate()} ${MON[a.getMonth()]}`;
    if (p.start === p.end) return `${a.getDate()} ${MON[a.getMonth()]} ${a.getFullYear()}`;
    return sameM ? `${a.getDate()}–${b.getDate()} ${MON[a.getMonth()]} ${a.getFullYear()}` : `${a.getDate()} ${MON[a.getMonth()]} – ${b.getDate()} ${MON[b.getMonth()]} ${b.getFullYear()}`;
  }
  const kes = (n) => (typeof fmtKES === 'function' ? fmtKES(n) : 'KES ' + Number(n || 0).toLocaleString());
  const kesShort = (n) => {
    const v = Math.abs(n);
    const s = v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e4 ? Math.round(v / 1e3) + 'K' : v >= 1e3 ? (v / 1e3).toFixed(1) + 'K' : Math.round(v).toString();
    return (n < 0 ? '−' : '') + s;
  };
  const pct = (a, b) => (b ? Math.round(((a - b) / Math.abs(b)) * 1000) / 10 : (a ? null : null));
  const groupWord = (g) => ({ day: 'day', week: 'week', month: 'month' }[g]);
  // "(so far)" = still running; "(part week)" = only part of it is inside the range.
  function partTxt(p, g) {
    if (!p.partial) return '';
    return p.end >= iso(new Date()) ? 'so far' : `part ${groupWord(g)}`;
  }

  /* ── Layout ─────────────────────────────────────────────────────────── */
  // Fill #rpRoot (from the Command Center skeleton) with the controls once.
  function _ensureSection() {
    const sec = document.getElementById('rpRoot');
    if (!sec || sec.dataset.ready) return !!sec;
    sec.dataset.ready = '1';
    R.data = null;                       // a fresh skeleton: draw again
    sec.innerHTML = `
      <style>
        #chcSection-reports .rp-bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center;margin-bottom:18px;}
        #chcSection-reports .rp-seg{display:inline-flex;border:1px solid var(--border);border-radius:10px;overflow:hidden;}
        #chcSection-reports .rp-seg button{background:var(--card);color:var(--muted);border:0;padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;}
        #chcSection-reports .rp-seg button+button{border-left:1px solid var(--border);}
        #chcSection-reports .rp-seg button.on{background:var(--green);color:#04140a;}
        #chcSection-reports select,#chcSection-reports input{background:var(--card);color:var(--white);border:1px solid var(--border);border-radius:10px;padding:8px 10px;font-size:12px;font-family:inherit;color-scheme:dark;}
        #chcSection-reports .rp-range{font-size:12px;color:var(--muted);}
        #chcSection-reports .rp-btn{background:var(--card);color:var(--white);border:1px solid var(--border);border-radius:10px;padding:8px 14px;font-size:12px;font-weight:700;cursor:pointer;display:inline-flex;align-items:center;gap:6px;}
        #chcSection-reports .rp-btn:hover{border-color:rgba(255,255,255,.3);}
        #chcSection-reports .rp-legend{display:flex;gap:16px;font-size:12px;color:var(--white);}
        #chcSection-reports .rp-legend i{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:6px;vertical-align:-1px;}
        #chcSection-reports .rp-chart{position:relative;overflow-x:auto;}
        #chcSection-reports .rp-tip{position:absolute;pointer-events:none;background:#0d1117;border:1px solid var(--border);border-radius:10px;padding:10px 12px;font-size:12px;color:var(--white);box-shadow:0 8px 24px rgba(0,0,0,.45);white-space:nowrap;z-index:5;display:none;}
        #chcSection-reports .rp-tip b{display:block;margin-bottom:6px;font-size:12px;}
        #chcSection-reports .rp-tip div{display:flex;justify-content:space-between;gap:18px;line-height:1.7;}
        #chcSection-reports .rp-tip span{color:var(--muted);}
        #chcSection-reports .rp-tbl{width:100%;border-collapse:collapse;font-size:12px;}
        #chcSection-reports .rp-tbl th{color:var(--muted);font-weight:700;text-align:right;padding:8px 10px;border-bottom:1px solid var(--border);white-space:nowrap;position:sticky;top:0;background:var(--card);}
        #chcSection-reports .rp-tbl td{color:var(--white);text-align:right;padding:8px 10px;border-bottom:1px solid rgba(255,255,255,.05);white-space:nowrap;font-variant-numeric:tabular-nums;}
        #chcSection-reports .rp-tbl th:first-child,#chcSection-reports .rp-tbl td:first-child{text-align:left;}
        #chcSection-reports .rp-tbl tr.tot td{font-weight:800;border-top:1px solid var(--border);border-bottom:0;}
        #chcSection-reports .rp-tbl tr:hover td{background:rgba(255,255,255,.025);}
        #chcSection-reports .rp-soft{color:var(--muted);font-weight:500;font-size:11px;}
        #chcSection-reports .rp-neg{color:#ff8a80 !important;}
        #chcSection-reports .rp-scroll{overflow:auto;max-height:520px;}
        #chcSection-reports .rp-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px;margin-bottom:18px;}
        @media (max-width:1100px){#chcSection-reports .rp-kpis{grid-template-columns:repeat(2,minmax(0,1fr));}}
        #chcSection-reports .rp-kpis .chc-kpi{min-width:0;}
        #chcSection-reports .rp-plat{display:grid;grid-template-columns:110px minmax(0,1fr) auto;gap:10px;align-items:center;font-size:12px;margin-bottom:8px;}
        @media (max-width:600px){#chcSection-reports .rp-plat{grid-template-columns:72px minmax(0,1fr) auto;}}
      </style>
      <div class="rp-bar">
        <div class="rp-seg" role="group" aria-label="Group by">
          <button data-g="day">Daily</button><button data-g="week" class="on">Weekly</button><button data-g="month">Monthly</button>
        </div>
        <select id="rpPreset" aria-label="Date range">${PRESETS.map(([k, t]) => `<option value="${k}"${k === R.preset ? ' selected' : ''}>${t}</option>`).join('')}</select>
        <input type="month" id="rpMonth" style="display:none" aria-label="Month">
        <span id="rpWeekWrap" style="display:none;font-size:12px;color:var(--muted);">week containing <input type="date" id="rpWeek" aria-label="Any day in the week"></span>
        <span id="rpCustom" style="display:none;gap:6px;align-items:center;font-size:12px;color:var(--muted);">
          <input type="date" id="rpFrom" aria-label="From"> to <input type="date" id="rpTo" aria-label="To">
        </span>
        <span class="rp-range" id="rpRangeTxt"></span>
        <span style="flex:1"></span>
        <button class="rp-btn" id="rpCsv" title="Download the table as a spreadsheet (CSV)"><svg class=ev-i aria-hidden=true><use href=#ev-download></use></svg> Download CSV</button>
      </div>
      <div id="rpBody"><div class="loading-spinner"><div class="spinner"></div><span>Loading…</span></div></div>`;

    // Defaults for the pickers
    const t = new Date();
    sec.querySelector('#rpMonth').value = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`;
    sec.querySelector('#rpWeek').value = iso(t);
    sec.querySelector('#rpFrom').value = iso(addDays(t, -29));
    sec.querySelector('#rpTo').value = iso(t);

    sec.querySelectorAll('.rp-seg button').forEach(b => b.onclick = () => { setGroup(b.dataset.g); load(); });
    sec.querySelector('#rpPreset').onchange = (e) => {
      R.preset = e.target.value;
      const p = PRESETS.find(x => x[0] === R.preset);
      if (p && p[2]) setGroup(p[2]);
      showPickers(); load();
    };
    ['rpMonth', 'rpWeek', 'rpFrom', 'rpTo'].forEach(id => sec.querySelector('#' + id).onchange = () => load());
    sec.querySelector('#rpCsv').onclick = downloadCsv;
    showPickers();
    return true;
  }

  function setGroup(g) {
    R.group = g;
    document.querySelectorAll('#chcSection-reports .rp-seg button').forEach(b => b.classList.toggle('on', b.dataset.g === g));
  }
  function showPickers() {
    const p = R.preset;
    document.getElementById('rpMonth').style.display = p === 'pickmonth' ? '' : 'none';
    document.getElementById('rpWeekWrap').style.display = p === 'pickweek' ? '' : 'none';
    document.getElementById('rpCustom').style.display = p === 'custom' ? 'inline-flex' : 'none';
  }

  /* ── Data ───────────────────────────────────────────────────────────── */
  async function load(opts) {
    if (!_ensureSection()) return;
    if (opts && opts.ifNeeded && (R.data || R.loading)) return;
    const body = document.getElementById('rpBody');
    if (!body) return;
    const [a, b] = rangeFor(R.preset);
    R.start = iso(a); R.end = iso(b);
    const seq = ++R.seq;
    R.loading = true;
    body.style.opacity = R.data ? '.55' : '1';
    try {
      const d = await api(`/admin/stats/report?group=${R.group}&start=${R.start}&end=${R.end}`);
      if (seq !== R.seq) return;                     // a newer request replaced this one
      R.data = d;
      render();
    } catch (e) {
      if (seq !== R.seq) return;
      body.innerHTML = `<div style="padding:30px;text-align:center;color:#ff8a80;font-size:13px;">${esc((e && e.message) || "Couldn't load the report")}</div>`;
    } finally {
      if (seq === R.seq) { R.loading = false; body.style.opacity = '1'; }
    }
  }
  window.loadAdminReports = load;

  /* ── Render ─────────────────────────────────────────────────────────── */
  function render() {
    const d = R.data, body = document.getElementById('rpBody');
    if (!d || !body) return;
    const t = d.totals, pv = d.previous, g = d.group;
    const fmtD = (s) => { const x = parse(s); return `${x.getDate()} ${MON[x.getMonth()]} ${x.getFullYear()}`; };
    document.getElementById('rpRangeTxt').textContent = `${fmtD(d.start)} – ${fmtD(d.end)} · compared with ${fmtD(d.previous_start)} – ${fmtD(d.previous_end)}`;

    const marginTxt = (m) => (m === null || m === undefined ? '—' : m + '%');
    const kpis = `
      <div class="rp-kpis">
        ${_chcKpi({ icon: '<svg class=ev-i aria-hidden=true><use href=#ev-receipt></use></svg>', label: 'Sales', value: kes(t.sales_kes), sub: `was ${kes(pv.sales_kes)}`, trend: pct(t.sales_kes, pv.sales_kes), tone: 'blue' })}
        ${_chcKpi({ icon: '<svg class=ev-i aria-hidden=true><use href=#ev-coins></use></svg>', label: 'Profit', value: kes(t.profit_kes), sub: `was ${kes(pv.profit_kes)}`, trend: pct(t.profit_kes, pv.profit_kes), tone: 'green' })}
        ${_chcKpi({ icon: '<svg class=ev-i aria-hidden=true><use href=#ev-trophy></use></svg>', label: 'Net to business', value: kes(t.net_kes), sub: `after affiliates ${kes(t.affiliate_kes)} + free/reorders ${kes(t.absorbed_kes)}`, trend: pct(t.net_kes, pv.net_kes), tone: t.net_kes < 0 ? 'red' : 'green' })}
        ${_chcKpi({ icon: '<svg class=ev-i aria-hidden=true><use href=#ev-scale></use></svg>', label: 'Profit margin', value: marginTxt(t.margin_pct), sub: `net margin ${marginTxt(t.net_margin_pct)}` })}
        ${_chcKpi({ icon: '<svg class=ev-i aria-hidden=true><use href=#ev-package></use></svg>', label: 'Orders', value: t.orders.toLocaleString(), sub: `was ${pv.orders.toLocaleString()}`, trend: pct(t.orders, pv.orders) })}
        ${_chcKpi({ icon: '<svg class=ev-i aria-hidden=true><use href=#ev-cart></use></svg>', label: 'Avg. order', value: t.avg_order_kes == null ? '—' : kes(t.avg_order_kes), sub: pv.avg_order_kes == null ? '' : `was ${kes(pv.avg_order_kes)}`, trend: (t.avg_order_kes != null && pv.avg_order_kes) ? pct(t.avg_order_kes, pv.avg_order_kes) : null })}
        ${_chcKpi({ icon: '<svg class=ev-i aria-hidden=true><use href=#ev-users></use></svg>', label: 'Paying customers', value: t.customers.toLocaleString(), sub: `was ${pv.customers.toLocaleString()}`, trend: pct(t.customers, pv.customers) })}
        ${_chcKpi({ icon: '<svg class=ev-i aria-hidden=true><use href=#ev-user-plus></use></svg>', label: 'New customers', value: t.new_customers.toLocaleString(), sub: `first-ever order · was ${pv.new_customers.toLocaleString()}`, trend: pct(t.new_customers, pv.new_customers) })}
      </div>`;

    const per = d.periods;
    const unit = groupWord(g);
    const legend = `<div class="rp-legend"><span><i style="background:${C_SALES}"></i>Sales</span><span><i style="background:${C_PROFIT}"></i>Profit</span></div>`;
    const chart1 = _chcPanel({
      title: `Sales vs profit by ${unit}`, icon: '<svg class=ev-i aria-hidden=true><use href=#ev-chart></use></svg>',
      sub: `Profit = sales × markup (${Math.round((d.markup_percent_used || 0) * 100)}%). Hover a ${unit} for the details.`,
      extra: legend, body: `<div class="rp-chart" id="rpChart1"></div>`,
    });
    const chart2 = _chcPanel({
      title: `Net to business by ${unit}`, icon: '<svg class=ev-i aria-hidden=true><use href=#ev-trophy></use></svg>',
      sub: 'Profit minus affiliate commission and the provider cost of free & reorder orders',
      body: `<div class="rp-chart" id="rpChart2"></div>`,
    });

    const rows = per.slice().reverse().map(p => `
      <tr>
        <td>${esc(label(p, g, true))}${p.partial ? ` <span class="rp-soft">(${partTxt(p, g)})</span>` : ''}</td>
        <td>${p.orders.toLocaleString()}</td>
        <td>${kes(p.sales_kes)}</td>
        <td>${kes(p.provider_cost_kes)}</td>
        <td>${kes(p.profit_kes)}</td>
        <td>${marginTxt(p.margin_pct)}</td>
        <td>${kes(p.affiliate_kes)}</td>
        <td>${kes(p.absorbed_kes)}${p.absorbed_orders ? ` <span class="rp-soft">(${p.absorbed_orders})</span>` : ''}</td>
        <td class="${p.net_kes < 0 ? 'rp-neg' : ''}">${kes(p.net_kes)}</td>
        <td>${p.avg_order_kes == null ? '—' : kes(p.avg_order_kes)}</td>
        <td>${p.customers.toLocaleString()}</td>
        <td>${p.new_customers.toLocaleString()}</td>
      </tr>`).join('');
    const table = _chcPanel({
      title: `${unit[0].toUpperCase() + unit.slice(1)} by ${unit}`, icon: '<svg class=ev-i aria-hidden=true><use href=#ev-clipboard></use></svg>',
      sub: `Newest first. "(so far)" = still running · "(part ${unit})" = only part of it falls inside your range.`,
      body: `<div class="rp-scroll"><table class="rp-tbl">
        <thead><tr><th>Period</th><th>Orders</th><th>Sales</th><th>Provider cost</th><th>Profit</th><th>Margin</th><th>Affiliates</th><th>Free / reorders</th><th>Net</th><th>Avg. order</th><th>Customers</th><th>New</th></tr></thead>
        <tbody>${rows}
          <tr class="tot"><td>Total</td><td>${t.orders.toLocaleString()}</td><td>${kes(t.sales_kes)}</td><td>${kes(t.provider_cost_kes)}</td><td>${kes(t.profit_kes)}</td><td>${marginTxt(t.margin_pct)}</td><td>${kes(t.affiliate_kes)}</td><td>${kes(t.absorbed_kes)}</td><td class="${t.net_kes < 0 ? 'rp-neg' : ''}">${kes(t.net_kes)}</td><td>${t.avg_order_kes == null ? '—' : kes(t.avg_order_kes)}</td><td>${t.customers.toLocaleString()}</td><td>${t.new_customers.toLocaleString()}</td></tr>
        </tbody></table></div>`,
    });

    const topSvc = d.top_services.length ? `<table class="rp-tbl"><thead><tr><th>Service</th><th>Orders</th><th>Sales</th><th>Profit</th></tr></thead><tbody>${
      d.top_services.map(s => `<tr><td style="max-width:260px;overflow:hidden;text-overflow:ellipsis;" title="${esc(s.name)}">${esc(s.name)}</td><td>${s.orders.toLocaleString()}</td><td>${kes(s.sales_kes)}</td><td>${kes(s.profit_kes)}</td></tr>`).join('')
    }</tbody></table>` : '<div class="rp-soft" style="padding:10px 0;">No paid orders in this range.</div>';
    const platMax = Math.max(1, ...d.platforms.map(p => p.sales_kes));
    const plats = d.platforms.length ? d.platforms.map(p => `
      <div class="rp-plat">
        <span style="color:var(--white);">${esc(p.platform)}</span>
        <span style="height:10px;background:rgba(255,255,255,.05);border-radius:3px;overflow:hidden;"><span style="display:block;height:100%;width:${(p.sales_kes / platMax * 100).toFixed(1)}%;background:${C_SALES};border-radius:0 3px 3px 0;"></span></span>
        <span style="text-align:right;color:var(--white);font-variant-numeric:tabular-nums;">${kes(p.sales_kes)} <span class="rp-soft">· ${p.orders}</span></span>
      </div>`).join('') : '<div class="rp-soft" style="padding:10px 0;">No paid orders in this range.</div>';

    body.innerHTML = kpis + chart1 + chart2 + table + `
      <div class="chc-two-col">
        ${_chcPanel({ title: 'Best-selling services', icon: '<svg class=ev-i aria-hidden=true><use href=#ev-star></use></svg>', sub: 'Top 10 by sales in this range', body: `<div class="rp-scroll">${topSvc}</div>` })}
        ${_chcPanel({ title: 'Sales by platform', icon: '<svg class=ev-i aria-hidden=true><use href=#ev-globe></use></svg>', sub: 'Sales · number of orders', body: plats })}
      </div>`;

    drawGrouped(document.getElementById('rpChart1'), per, g);
    drawNet(document.getElementById('rpChart2'), per, g);
  }

  /* ── Charts (hand-drawn SVG, one KES axis each) ─────────────────────── */
  const H = 230, PAD_L = 52, PAD_R = 12, PAD_T = 22, PAD_B = 30;

  // A round step (1, 2, 2.5 or 5 × 10ⁿ) giving 3–5 gridlines, and the top value.
  function niceScale(v) {
    if (v <= 0) return { max: 1, step: 0.25 };
    const raw = v / 4, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map(m => m * p).find(x => x >= raw);
    return { max: Math.ceil(v / step - 1e-9) * step, step };
  }

  function frame(el, n, minGroupW) {
    const avail = Math.max(280, el.clientWidth || 700);
    const W = Math.max(avail, PAD_L + PAD_R + n * minGroupW);
    return { W, plotW: W - PAD_L - PAD_R, plotH: H - PAD_T - PAD_B };
  }

  function gridAndAxis(W, plotH, yMin, yMax, step) {
    let s = '';
    for (let v = yMin; v <= yMax + step / 2; v += step) {
      const y = PAD_T + plotH - (v - yMin) / (yMax - yMin) * plotH;
      s += `<line x1="${PAD_L}" x2="${W - PAD_R}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,${Math.abs(v) < 1e-9 ? .22 : .06})" stroke-width="1"/>`;
      s += `<text x="${PAD_L - 8}" y="${y + 4}" text-anchor="end" font-size="10" fill="#7a8fad">${kesShort(v)}</text>`;
    }
    return s;
  }

  // Evenly spaced labels that never overlap; the latest period is always labelled.
  function xLabels(per, g, x0, step) {
    const GAP = 58, end = x0 + step * per.length;
    const pos = (i) => Math.min(Math.max(x0 + i * step + step / 2, x0 + 22), end - 22);
    const every = Math.max(1, Math.ceil(GAP / step));
    const keep = [];
    for (let i = 0; i < per.length; i += every) keep.push(i);
    const last = per.length - 1;
    while (keep.length && keep[keep.length - 1] !== last && pos(last) - pos(keep[keep.length - 1]) < GAP) keep.pop();
    if (keep[keep.length - 1] !== last) keep.push(last);
    return keep.map(i => `<text x="${pos(i)}" y="${H - 9}" text-anchor="middle" font-size="10" fill="#7a8fad">${esc(label(per[i], g, false))}</text>`).join('');
  }

  // A bar with a 4px rounded data end and a square base on the zero line.
  function bar(x, y0, y1, w, color) {
    const top = Math.min(y0, y1), h = Math.abs(y1 - y0);
    if (h < 0.5) return '';
    const r = Math.min(4, w / 2, h);
    const up = y1 < y0;   // positive value: rounded end on top
    return up
      ? `<path d="M${x},${y0}V${top + r}Q${x},${top} ${x + r},${top}H${x + w - r}Q${x + w},${top} ${x + w},${top + r}V${y0}Z" fill="${color}"/>`
      : `<path d="M${x},${y0}V${top + h - r}Q${x},${top + h} ${x + r},${top + h}H${x + w - r}Q${x + w},${top + h} ${x + w},${top + h - r}V${y0}Z" fill="${color}"/>`;
  }


  // Value label on the end of a bar. Upright when there is room across the
  // bar's slot, turned on its side when bars are packed tight; it sits just
  // past the bar's end (above for positive values, below for negative ones)
  // and moves inside the bar if it would run out of the chart.
  function valLabel(cx, yEnd, y0, text, slotW) {
    const neg = yEnd > y0 + 0.01;
    const fs = 9.5, len = text.length * fs * 0.6;
    const ink = '#dbe4f5';
    if (len + 4 <= slotW) {
      let ty = neg ? yEnd + fs + 3 : yEnd - 5;
      if (!neg && ty - fs < 2) ty = yEnd + fs + 3;          // no room above: tuck inside
      if (neg && ty > H - PAD_B - 2) ty = yEnd - 5;
      return `<text x="${cx}" y="${ty}" text-anchor="middle" font-size="${fs}" font-weight="700" fill="${ink}" pointer-events="none">${esc(text)}</text>`;
    }
    // Rotated: reads bottom-to-top, anchored next to the bar end.
    let ty = neg ? yEnd + 4 : yEnd - 4, anchor = neg ? 'end' : 'start';
    if (!neg && ty - len < 2) { ty = yEnd + 4; anchor = 'end'; }
    if (neg && ty + len > H - PAD_B - 2) { ty = yEnd - 4; anchor = 'start'; }
    return `<text transform="translate(${cx + fs * 0.35},${ty}) rotate(-90)" text-anchor="${anchor}" font-size="${fs}" font-weight="700" fill="${ink}" pointer-events="none">${esc(text)}</text>`;
  }

  function attachHover(el, svg, per, g, x0, step, tipFor) {
    el.innerHTML = svg + '<div class="rp-tip"></div>';
    const tip = el.querySelector('.rp-tip');
    const sv = el.querySelector('svg');
    const hl = sv.querySelector('.rp-hl');
    function at(clientX) {
      const r = sv.getBoundingClientRect();
      const x = (clientX - r.left) * (sv.viewBox.baseVal.width / r.width);
      const i = Math.floor((x - x0) / step);
      return (i >= 0 && i < per.length) ? i : -1;
    }
    function show(e) {
      const i = at(e.clientX);
      if (i < 0) return hide();
      hl.setAttribute('x', x0 + i * step); hl.style.display = '';
      tip.innerHTML = tipFor(per[i]);
      tip.style.display = 'block';
      const er = el.getBoundingClientRect();
      let left = e.clientX - er.left + el.scrollLeft + 14;
      if (left + tip.offsetWidth > el.scrollLeft + el.clientWidth) left = e.clientX - er.left + el.scrollLeft - tip.offsetWidth - 14;
      tip.style.left = Math.max(el.scrollLeft, left) + 'px';
      tip.style.top = '8px';
    }
    function hide() { tip.style.display = 'none'; hl.style.display = 'none'; }
    sv.addEventListener('pointermove', show);
    sv.addEventListener('pointerdown', show);
    sv.addEventListener('pointerleave', hide);
  }

  function tipHtml(p, g) {
    const m = p.margin_pct == null ? '—' : p.margin_pct + '%';
    return `<b>${esc(label(p, g, true))}${p.partial ? ` <span>(${partTxt(p, g)})</span>` : ''}</b>
      <div><span>Sales</span>${kes(p.sales_kes)}</div>
      <div><span>Profit</span>${kes(p.profit_kes)}</div>
      <div><span>Margin</span>${m}</div>
      <div><span>Net to business</span>${kes(p.net_kes)}</div>
      <div><span>Orders</span>${p.orders.toLocaleString()}</div>`;
  }

  function drawGrouped(el, per, g) {
    if (!el) return;
    if (!per.length) { el.innerHTML = '<div class="rp-soft">No data.</div>'; return; }
    const { W, plotW, plotH } = frame(el, per.length, 30);   // room for a label on each bar of the pair
    const sc = niceScale(Math.max(...per.map(p => Math.max(p.sales_kes, p.profit_kes))) * 1.12), yMax = sc.max;
    const step = plotW / per.length;
    const bw = Math.max(3, Math.min(26, (step - 8) / 2 - 1));
    const y = (v) => PAD_T + plotH - (v / yMax) * plotH;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="display:block;max-width:none;min-width:100%" role="img" aria-label="Sales and profit by ${groupWord(g)}">`;
    s += gridAndAxis(W, plotH, 0, yMax, sc.step);
    s += `<rect class="rp-hl" x="0" y="${PAD_T}" width="${step}" height="${plotH}" fill="rgba(255,255,255,.05)" style="display:none"/>`;
    per.forEach((p, i) => {
      const cx = PAD_L + i * step + step / 2;
      s += bar(cx - bw - 1, y(0), y(p.sales_kes), bw, C_SALES);      // 2px gap between the pair
      s += bar(cx + 1, y(0), y(p.profit_kes), bw, C_PROFIT);
      s += valLabel(cx - bw / 2 - 1, y(p.sales_kes), y(0), kesShort(p.sales_kes), step / 2);
      s += valLabel(cx + 1 + bw / 2, y(p.profit_kes), y(0), kesShort(p.profit_kes), step / 2);
    });
    s += xLabels(per, g, PAD_L, step) + '</svg>';
    attachHover(el, s, per, g, PAD_L, step, (p) => tipHtml(p, g));
  }

  function drawNet(el, per, g) {
    if (!el) return;
    if (!per.length) { el.innerHTML = '<div class="rp-soft">No data.</div>'; return; }
    const { W, plotW, plotH } = frame(el, per.length, 18);
    const vals = per.map(p => p.net_kes);
    const span = (Math.max(0, ...vals) - Math.min(0, ...vals)) * 1.12;
    const sc = niceScale(span || 1);
    const hi = Math.ceil(Math.max(0, ...vals) * 1.12 / sc.step - 1e-9) * sc.step || sc.step;
    const lo = Math.floor(Math.min(0, ...vals) * 1.12 / sc.step + 1e-9) * sc.step;
    const step = plotW / per.length;
    const bw = Math.max(3, Math.min(34, step - 8));
    const y = (v) => PAD_T + plotH - ((v - lo) / (hi - lo)) * plotH;
    let s = `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" style="display:block;max-width:none;min-width:100%" role="img" aria-label="Net to business by ${groupWord(g)}">`;
    s += gridAndAxis(W, plotH, lo, hi, sc.step);
    s += `<rect class="rp-hl" x="0" y="${PAD_T}" width="${step}" height="${plotH}" fill="rgba(255,255,255,.05)" style="display:none"/>`;
    per.forEach((p, i) => {
      const x = PAD_L + i * step + (step - bw) / 2;
      s += bar(x, y(0), y(p.net_kes), bw, p.net_kes < 0 ? C_NEG : C_NET);
      s += valLabel(x + bw / 2, y(p.net_kes), y(0), kesShort(p.net_kes), step);
    });
    s += xLabels(per, g, PAD_L, step) + '</svg>';
    attachHover(el, s, per, g, PAD_L, step, (p) => `<b>${esc(label(p, g, true))}${p.partial ? ` <span>(${partTxt(p, g)})</span>` : ''}</b>
      <div><span>Profit</span>${kes(p.profit_kes)}</div>
      <div><span>− Affiliates</span>${kes(p.affiliate_kes)}</div>
      <div><span>− Free / reorders</span>${kes(p.absorbed_kes)}</div>
      <div><span>= Net</span>${kes(p.net_kes)}</div>`);
  }

  // Redraw the charts at the new width when the window is resized.
  let _rz = 0;
  window.addEventListener('resize', () => { clearTimeout(_rz); _rz = setTimeout(() => { if (R.data && document.getElementById('rpChart1')) { drawGrouped(document.getElementById('rpChart1'), R.data.periods, R.data.group); drawNet(document.getElementById('rpChart2'), R.data.periods, R.data.group); } }, 200); });

  /* ── CSV ────────────────────────────────────────────────────────────── */
  function downloadCsv() {
    const d = R.data; if (!d) return;
    const head = ['Period start', 'Period end', 'Still running', 'Orders', 'Sales KES', 'Provider cost KES', 'Profit KES', 'Margin %', 'Affiliates KES', 'Free/reorder cost KES', 'Free/reorder orders', 'Net KES', 'Avg order KES', 'Customers', 'New customers'];
    const line = (p, a, b, part) => [a, b, part ? 'yes' : '', p.orders, p.sales_kes, p.provider_cost_kes, p.profit_kes, p.margin_pct ?? '', p.affiliate_kes, p.absorbed_kes, p.absorbed_orders, p.net_kes, p.avg_order_kes ?? '', p.customers, p.new_customers];
    const rows = [head, ...d.periods.map(p => line(p, p.start, p.end, p.partial)), line(d.totals, 'TOTAL', `${d.start} to ${d.end}`, false)];
    const csv = rows.map(r => r.map(v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(',')).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `endaviral-report-${d.group}-${d.start}-to-${d.end}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  /* ── The Command Center's Refresh button also refreshes the report ───── */
  function hook() {
    const origLoad = window.loadAdminCommandCenter;
    if (typeof origLoad !== 'function') return false;
    if (origLoad.__reports) return true;
    const w2 = async function (force) {
      const r = await origLoad.apply(this, arguments);
      if (force && document.getElementById('chcSection-reports')?.classList.contains('active')) load();
      return r;
    };
    Object.keys(origLoad).forEach(k => { w2[k] = origLoad[k]; });
    w2.__reports = true;
    window.loadAdminCommandCenter = w2;
    return true;
  }
  if (!hook()) window.addEventListener('load', hook);
})();