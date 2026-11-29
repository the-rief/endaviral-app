/* ════════════════════ ADMIN — CONSULTATIONS PANEL ════════════════════
 * Worklist of paid "Hire EndaViral" consult bookings — call the person,
 * set up a Google Meet, and log what happened. No video call happens
 * inside this app; this is purely the CRM layer around the payment.
 *
 * Depends on: api(), toast(), esc() — globals from index.html / admin.js
 * Entry point: adminTab('consultations', el) calls loadAdminConsultations()
 *
 * HTML this expects:
 *   #adminConsultationsList   — the table container
 *   #consultStatsRow          — small stat cards row
 *   #consultStageFilter       — <select> filter
 *   #consultScheduleModal     — schedule modal, with #consultScheduleAt / #consultMeetLink
 * ════════════════════════════════════════════════════════════════════════ */

let _adminConsultCache = [];
let _adminConsultSchedulingId = null;

async function loadAdminConsultations() {
  const el = document.getElementById('adminConsultationsList');
  if (!el) return;
  el.innerHTML = '<div class="loading-spinner"><div class="spinner"></div><span>Loading consultations…</span></div>';

  const stage = document.getElementById('consultStageFilter')?.value || '';
  const tier = document.getElementById('consultTierFilter')?.value || '';
  const pay = document.getElementById('consultPayFilter')?.value || 'paid';
  const qs = new URLSearchParams();
  if (stage) qs.set('stage', stage);
  if (tier) qs.set('tier', tier);
  if (pay === 'all') qs.set('only_paid', 'false');

  try {
    const [bookings, stats] = await Promise.all([
      api(`/admin/consultations${qs.toString() ? `?${qs}` : ''}`),
      api('/admin/consultations/stats'),
    ]);
    _adminConsultCache = bookings || [];
    _renderConsultStats(stats);
    _renderAdminConsultations();
  } catch (e) {
    el.innerHTML = `<div class="empty-state"><div class="icon"><svg class=ev-i aria-hidden=true><use href=#ev-alert></use></svg></div><p>${esc(e.message)}</p></div>`;
  }
}

function _renderConsultStats(stats) {
  const el = document.getElementById('consultStatsRow');
  if (!el || !stats) return;
  const cards = [
    ['Paid Bookings', stats.paid_bookings],
    ['Awaiting Contact', stats.awaiting_contact],
    ['Completed', stats.completed],
    ['Revenue', fmtKES(stats.revenue_kes)],
  ];
  el.innerHTML = cards.map(([label, val]) => `
    <div style="background:var(--card);border:1px solid var(--border);border-radius:12px;padding:14px;">
      <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px;">${esc(label)}</div>
      <div style="font-size:20px;font-weight:700;margin-top:4px;">${val}</div>
    </div>
  `).join('');
  _renderConsultTierStats(stats.by_tier || []);
}

const _CONSULT_TIER_STYLE = {
  smart_growth:['rgba(34,211,238,.14)', '#5fd8ee'],
  creator_plan:['rgba(61,212,74,.14)', 'var(--green)'],
  business_plan:['rgba(155,107,255,.16)', '#b99bff'],
  quick_fix:   ['rgba(122,143,173,.16)', '#a9b8d0'],
  growth_plan: ['rgba(61,212,74,.14)', 'var(--green)'],
  money_plan:  ['rgba(34,211,238,.14)', 'var(--cyan)'],
  management:  ['rgba(255,176,32,.15)', 'var(--gold)'],
};
const _CONSULT_GOAL_LABEL = {
  sales: 'More customers', brand_deals: 'Brand deals',
  grow_audience: 'Grow audience', engagement: 'Engagement',
};

function _tierBadge(tier, label) {
  const [bg, fg] = _CONSULT_TIER_STYLE[tier] || _CONSULT_TIER_STYLE.quick_fix;
  return `<span style="font-size:11px;font-weight:700;padding:3px 8px;border-radius:6px;background:${bg};color:${fg};white-space:nowrap;">${esc(label || tier)}</span>`;
}

// One card per package — click to filter the table to that package
function _renderConsultTierStats(rows) {
  const el = document.getElementById('consultTierStatsRow');
  if (!el) return;
  const active = document.getElementById('consultTierFilter')?.value || '';
  el.innerHTML = rows.map(r => {
    const [, fg] = _CONSULT_TIER_STYLE[r.tier] || _CONSULT_TIER_STYLE.quick_fix;
    const on = active === r.tier;
    return `
    <div onclick="adminConsultFilterTier('${esc(r.tier)}')" style="cursor:pointer;background:var(--card);border:1px solid ${on ? fg : 'var(--border)'};border-left:3px solid ${fg};border-radius:12px;padding:12px 14px;">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:2px 6px;">
        <div style="font-size:12.5px;font-weight:800;color:${fg};">${esc(r.label)}</div>
        <div style="font-size:11px;color:var(--muted);white-space:nowrap;">${fmtKES(r.price_kes)}${r.kind === 'monthly' ? '/mo' : ''}</div>
      </div>
      <div style="font-size:20px;font-weight:700;margin-top:4px;">${r.paid} <span style="font-size:12px;color:var(--muted);font-weight:600;">paid</span></div>
      <div style="font-size:11.5px;color:var(--muted);margin-top:2px;">${fmtKES(r.revenue_kes)} · ${r.awaiting_contact ? `<span style="color:#ffc107;">${r.awaiting_contact} to call</span>` : 'all contacted'}</div>
    </div>`;
  }).join('');
}

function adminConsultFilterTier(tier) {
  const sel = document.getElementById('consultTierFilter');
  if (!sel) return;
  sel.value = sel.value === tier ? '' : tier;
  loadAdminConsultations();
}

function _stageBadge(stage) {
  const map = {
    to_contact: ['rgba(255,193,7,.14)', '#ffc107', 'To contact'],
    contacted:  ['rgba(74,168,255,.14)', '#4aa8ff', 'Contacted'],
    scheduled:  ['rgba(155,107,255,.16)', '#9b6bff', 'Scheduled'],
    completed:  ['rgba(61,212,74,.14)', 'var(--green)', 'Completed'],
  };
  const [bg, fg, label] = map[stage] || map.to_contact;
  return `<span style="font-size:11px;padding:3px 8px;border-radius:6px;background:${bg};color:${fg};">${label}</span>`;
}

function _payBadge(status) {
  const map = {
    success:   ['rgba(61,212,74,.14)', 'var(--green)', 'Paid'],
    pending:   ['rgba(255,193,7,.14)', '#ffc107', 'Pending'],
    failed:    ['rgba(255,82,82,.14)', '#ff6b6b', 'Failed'],
    cancelled: ['rgba(122,143,173,.16)', '#a9b8d0', 'Cancelled'],
  };
  const [bg, fg, label] = map[status] || map.pending;
  return `<span style="font-size:11px;padding:3px 8px;border-radius:6px;background:${bg};color:${fg};">${label}</span>`;
}

// Receipt chip — click opens full payment details
function _receiptChip(b) {
  if (b.mpesa_receipt) {
    return `<button type="button" onclick="adminConsultOpenReceipt('${esc(b.id)}')" title="View payment receipt"
      style="margin-top:4px;display:inline-flex;align-items:center;gap:4px;background:rgba(61,212,74,.1);border:1px solid rgba(61,212,74,.35);color:var(--green);border-radius:6px;padding:2px 7px;font-size:11px;font-weight:700;font-family:monospace;cursor:pointer;">
      <svg class=ev-i aria-hidden=true><use href=#ev-receipt></use></svg>${esc(b.mpesa_receipt)}</button>`;
  }
  return `<button type="button" onclick="adminConsultOpenReceipt('${esc(b.id)}')" style="margin-top:4px;background:none;border:none;padding:0;color:#ffc107;font-size:11px;cursor:pointer;text-decoration:underline;">No receipt no. · details</button>`;
}

function _renderAdminConsultations() {
  const el = document.getElementById('adminConsultationsList');
  if (!el) return;
  if (!_adminConsultCache.length) {
    el.innerHTML = '<div class="empty-state"><div class="icon"><svg class=ev-i aria-hidden=true><use href=#ev-briefcase></use></svg></div><p>No consultations match this filter.</p></div>';
    return;
  }
  const showAll = (document.getElementById('consultPayFilter')?.value || 'paid') === 'all';
  el.innerHTML = `<div class="tbl-wrap"><table>
    <thead><tr><th>Package</th><th>Name</th><th>Phone</th><th>Account &amp; goal</th><th>Notes</th><th>${showAll ? 'Payment' : 'Paid &amp; receipt'}</th><th>Stage</th><th>Meet</th><th>Actions</th></tr></thead>
    <tbody>${_adminConsultCache.map(b => {
      const paid = b.status === 'success';
      const when = b.paid_at || (!paid && b.created_at);
      return `
      <tr>
        <td>${_tierBadge(b.tier, b.tier_label)}
          <div style="font-size:11px;color:var(--muted);margin-top:4px;">${fmtKES(b.amount_kes)}${b.credit_kes ? ` <span title="Consult fee credited">(−${fmtKES(b.credit_kes)} credit)</span>` : ''}</div></td>
        <td><strong>${esc(b.name)}</strong>${b.business_name ? `<div style="font-size:11px;color:var(--muted);">${esc(b.business_name)}</div>` : ''}${b.email ? `<div style="font-size:11px;color:var(--muted);">${esc(b.email)}</div>` : ''}</td>
        <td><a href="tel:+${esc(_consultPhoneDigits(b.phone))}" style="color:var(--white);">${esc(b.phone)}</a></td>
        <td>${b.social_handle ? `<strong>${esc(b.social_handle)}</strong>` : '—'}${b.goal ? `<div style="font-size:11px;color:var(--muted);"><svg class=ev-i aria-hidden=true><use href=#ev-target></use></svg> ${esc(_CONSULT_GOAL_LABEL[b.goal] || b.goal)}</div>` : ''}</td>
        <td style="max-width:220px;font-size:12.5px;color:var(--muted);white-space:normal;">${esc(b.notes || '—')}</td>
        <td>${showAll ? _payBadge(b.status) + '<br>' : ''}<span style="font-size:12.5px;">${when ? new Date(when).toLocaleString() : '—'}</span><br>${_receiptChip(b)}</td>
        <td>${paid ? _stageBadge(b.stage) : '<span style="color:var(--muted);font-size:11px;">—</span>'}</td>
        <td>${b.meet_link ? `<a href="${esc(b.meet_link)}" target="_blank" rel="noopener" style="color:var(--green);">Join link</a>${b.scheduled_at ? `<div style="font-size:11px;color:var(--muted);">${new Date(b.scheduled_at).toLocaleString()}</div>` : ''}` : '—'}</td>
        <td>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            <button class="action-btn" style="background:rgba(61,212,74,.14);color:var(--green);border-color:rgba(61,212,74,.4);" onclick="adminConsultOpenInbox('${esc(b.id)}')" title="Open this customer's chat in the Support inbox"><svg class=ev-i aria-hidden=true><use href=#ev-message></use></svg> Message</button>
            <button class="action-btn" onclick="adminConsultOpenMessage('${esc(b.id)}')" title="Send by WhatsApp, SMS, email or call"><svg class=ev-i aria-hidden=true><use href=#ev-phone></use></svg> WhatsApp / SMS</button>
            ${paid ? `
            ${!b.contacted_at ? `<button class="action-btn" onclick="adminConsultMarkContacted('${esc(b.id)}')">Mark Contacted</button>` : ''}
            <button class="action-btn" onclick="adminConsultOpenSchedule('${esc(b.id)}')">${b.scheduled_at ? 'Reschedule' : 'Schedule'}</button>
            ${!b.completed_at ? `<button class="action-btn" onclick="adminConsultMarkCompleted('${esc(b.id)}')">Mark Completed</button>` : ''}` : ''}
          </div>
        </td>
      </tr>`;
    }).join('')}</tbody>
  </table></div>`;
}

// ─── Contact helpers ────────────────────────────────────────────────────

// 0703… / +254703… / 254703… / 703… → 254703…  (wa.me & sms need full intl digits)
function _consultPhoneDigits(phone) {
  let d = String(phone || '').replace(/\D/g, '');
  if (d.startsWith('0')) d = '254' + d.slice(1);
  else if (d.length === 9 && /^[17]/.test(d)) d = '254' + d;
  return d;
}

function _consultFirstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || 'there';
}

function _consultTemplate(key, b) {
  const first = _consultFirstName(b.name);
  const pkg = b.tier_label || 'consultation';
  const ref = b.mpesa_receipt ? ` (M-Pesa ref ${b.mpesa_receipt})` : '';
  const when = b.scheduled_at ? new Date(b.scheduled_at).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  const acct = b.social_handle ? ` We'll review ${b.social_handle} before we talk.` : '';
  if (b.status !== 'success' && key === 'intro') {
    return `Hi ${first}, this is the EndaViral team. We noticed your ${pkg} booking payment didn't go through. Would you like help completing it? Just reply here and we'll sort it out.`;
  }
  switch (key) {
    case 'missed':
      return `Hi ${first}, this is the EndaViral team. We tried calling you about your ${pkg} booking${ref}. Please call us back or reply with a good time to reach you.`;
    case 'scheduled':
      return `Hi ${first}, your EndaViral ${pkg} session is confirmed${when ? ` for ${when}` : ''}.${b.meet_link ? `\n\nJoin here: ${b.meet_link}` : ''}${acct}\n\nSee you then!`;
    case 'followup':
      return `Hi ${first}, thank you for your ${pkg} session with EndaViral! Any questions about the plan we discussed? Just reply here, we're happy to help.`;
    default:
      return `Hi ${first}, this is the EndaViral team. Thank you for booking the ${pkg}${ref}! 🎉${acct}\n\nWhen is a good time for your session? Reply with a day and time that works for you and we'll send the Google Meet link.`;
  }
}

let _adminConsultMsgId = null;

// "Message" → the customer's conversation in the admin Support inbox, with a
// ready-to-edit message in the reply box (or the first-message box if they
// have never chatted with support).
function adminConsultOpenInbox(id) {
  const b = _adminConsultCache.find(x => x.id === id);
  if (!b) return;
  if (!b.user_id) {
    toast('This booking isn\'t linked to a customer account, so there\'s no support inbox. Use WhatsApp / SMS instead.', 'error');
    adminConsultOpenMessage(id);
    return;
  }
  const tpl = b.status !== 'success' ? 'intro' : b.completed_at ? 'followup' : b.scheduled_at ? 'scheduled' : 'intro';
  adminMessageCustomer(b.user_id, b.account_email || '', {
    label: b.account_name || b.name || b.account_email || b.phone,
    prefill: _consultTemplate(tpl, b),
    type: 'other',
  });
}

function adminConsultOpenMessage(id) {
  const b = _adminConsultCache.find(x => x.id === id);
  if (!b) return;
  _adminConsultMsgId = id;
  document.getElementById('consultMsgName').textContent = b.name || '';
  document.getElementById('consultMsgSub').textContent =
    `${b.phone}${b.email ? ' · ' + b.email : ''} · ${b.tier_label}`;
  const tpl = b.completed_at ? 'followup' : b.scheduled_at ? 'scheduled' : 'intro';
  document.getElementById('consultMsgTemplate').value = tpl;
  document.getElementById('consultMsgText').value = _consultTemplate(tpl, b);
  const canMark = b.status === 'success' && !b.contacted_at;
  document.getElementById('consultMsgMarkWrap').style.display = canMark ? 'flex' : 'none';
  document.getElementById('consultMsgMark').checked = canMark;
  const emailBtn = document.getElementById('consultMsgEmailBtn');
  emailBtn.disabled = !b.email;
  emailBtn.title = b.email ? '' : 'No email on this booking';
  emailBtn.style.opacity = b.email ? '' : '.45';
  document.getElementById('consultMsgModal').classList.add('show');
}

function adminConsultApplyTemplate() {
  const b = _adminConsultCache.find(x => x.id === _adminConsultMsgId);
  if (!b) return;
  document.getElementById('consultMsgText').value =
    _consultTemplate(document.getElementById('consultMsgTemplate').value, b);
}

function adminConsultCloseMessage() {
  document.getElementById('consultMsgModal').classList.remove('show');
  _adminConsultMsgId = null;
}

async function _consultCopy(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch (_) {
    const ta = document.createElement('textarea');
    ta.value = text; document.body.appendChild(ta); ta.select();
    let ok = false; try { ok = document.execCommand('copy'); } catch (_) {}
    ta.remove(); return ok;
  }
}

async function adminConsultSend(channel) {
  const b = _adminConsultCache.find(x => x.id === _adminConsultMsgId);
  if (!b) return;
  const text = document.getElementById('consultMsgText').value.trim();
  const digits = _consultPhoneDigits(b.phone);
  const enc = encodeURIComponent(text);

  if (channel === 'copy') {
    toast((await _consultCopy(text)) ? 'Message copied' : 'Could not copy', 'success');
    return;
  }
  if (channel === 'email' && !b.email) { toast('No email on this booking', 'error'); return; }
  if (channel !== 'call' && !text) { toast('Write a message first', 'error'); return; }

  const url = {
    whatsapp: `https://wa.me/${digits}?text=${enc}`,
    sms:      `sms:+${digits}?body=${enc}`,
    email:    `mailto:${b.email}?subject=${encodeURIComponent('Your EndaViral ' + (b.tier_label || 'consultation'))}&body=${enc}`,
    call:     `tel:+${digits}`,
  }[channel];
  if (channel === 'whatsapp') window.open(url, '_blank', 'noopener');
  else window.location.href = url;

  const mark = document.getElementById('consultMsgMark');
  const shouldMark = mark && mark.checked && document.getElementById('consultMsgMarkWrap').style.display !== 'none';
  adminConsultCloseMessage();
  if (shouldMark) {
    try {
      await api(`/admin/consultations/${b.id}/contacted`, { method: 'POST', body: JSON.stringify({}) });
      toast('Marked as contacted', 'success');
      loadAdminConsultations();
    } catch (e) { toast(e.message, 'error'); }
  }
}

// ─── Payment receipt ────────────────────────────────────────────────────

function adminConsultOpenReceipt(id) {
  const b = _adminConsultCache.find(x => x.id === id);
  if (!b) return;
  const row = (label, val, mono) => `
    <div style="display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid var(--border);font-size:13px;">
      <span style="color:var(--muted);">${label}</span>
      <span style="text-align:right;word-break:break-all;${mono ? 'font-family:monospace;' : ''}font-weight:600;">${val}</span>
    </div>`;
  const receipt = b.mpesa_receipt
    ? `<div style="text-align:center;margin:4px 0 14px;">
         <div style="font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px;">M-Pesa receipt</div>
         <div style="font-size:24px;font-weight:800;font-family:monospace;color:var(--green);letter-spacing:1px;">${esc(b.mpesa_receipt)}</div>
         <button class="action-btn" style="margin-top:6px;" onclick="_consultCopy('${esc(b.mpesa_receipt)}').then(()=>toast('Receipt copied','success'))"><svg class=ev-i aria-hidden=true><use href=#ev-clipboard></use></svg> Copy</button>
       </div>`
    : `<div style="background:rgba(255,193,7,.1);border:1px solid rgba(255,193,7,.35);color:#ffc107;border-radius:10px;padding:10px 12px;font-size:12.5px;margin-bottom:12px;">
         No M-Pesa receipt number was saved for this payment${b.status === 'success' ? ' (the provider confirmed it but didn\'t send a code). Search your M-Pesa statement by the phone and time below.' : '.'}
       </div>`;
  document.getElementById('consultReceiptBody').innerHTML = receipt +
    row('Status', _payBadge(b.status)) +
    row('Customer', esc(b.name)) +
    row('Paid from', esc(b.phone)) +
    row('Package', esc(b.tier_label)) +
    (b.credit_kes ? row('List price', fmtKES(b.list_price_kes)) + row('Credit applied', '−' + fmtKES(b.credit_kes)) : '') +
    row('Amount charged', fmtKES(b.amount_kes)) +
    row('Paid at', b.paid_at ? new Date(b.paid_at).toLocaleString() : '—') +
    row('Booked at', b.created_at ? new Date(b.created_at).toLocaleString() : '—') +
    row('Provider', esc(b.provider || '—')) +
    row('Checkout ID', esc(b.checkout_request_id || '—'), true) +
    row('Booking ID', esc(b.id), true);
  document.getElementById('consultReceiptModal').classList.add('show');
}

function adminConsultCloseReceipt() {
  document.getElementById('consultReceiptModal').classList.remove('show');
}

// ─── Actions ────────────────────────────────────────────────────────────

async function adminConsultMarkContacted(id) {
  try {
    await api(`/admin/consultations/${id}/contacted`, { method: 'POST', body: JSON.stringify({}) });
    toast('Marked as contacted', 'success');
    loadAdminConsultations();
  } catch (e) {
    toast(e.message, 'error');
  }
}

async function adminConsultMarkCompleted(id) {
  try {
    await api(`/admin/consultations/${id}/complete`, { method: 'POST', body: JSON.stringify({}) });
    toast('Marked as completed', 'success');
    loadAdminConsultations();
  } catch (e) {
    toast(e.message, 'error');
  }
}

function adminConsultOpenSchedule(id) {
  _adminConsultSchedulingId = id;
  const b = _adminConsultCache.find(x => x.id === id);
  document.getElementById('consultScheduleAt').value = b?.scheduled_at ? b.scheduled_at.slice(0, 16) : '';
  document.getElementById('consultMeetLink').value = b?.meet_link || '';
  document.getElementById('consultScheduleModal').classList.add('show');
}

function adminConsultCloseSchedule() {
  document.getElementById('consultScheduleModal').classList.remove('show');
  _adminConsultSchedulingId = null;
}

async function adminConsultSaveSchedule() {
  if (!_adminConsultSchedulingId) return;
  const scheduled_at = document.getElementById('consultScheduleAt').value;
  const meet_link = document.getElementById('consultMeetLink').value.trim();
  if (!scheduled_at) { toast('Pick a date and time', 'error'); return; }
  try {
    await api(`/admin/consultations/${_adminConsultSchedulingId}/schedule`, {
      method: 'POST',
      body: JSON.stringify({ scheduled_at: new Date(scheduled_at).toISOString(), meet_link }),
    });
    toast('Session scheduled', 'success');
    adminConsultCloseSchedule();
    loadAdminConsultations();
  } catch (e) {
    toast(e.message, 'error');
  }
}
