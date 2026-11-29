/* Admin sign-in with an authenticator app (backend: services/admin_2fa.py).
   After a correct admin password the API answers { totp_required, challenge } or, the first time,
   { totp_setup, challenge, secret, uri }. This shows the code step (or the one-time setup) in place of the
   login card, then finishes the sign-in exactly like doLogin() does. */
(function () {
  const css = `
.tfa-steps{text-align:left;list-style:none;margin:0 0 18px;padding:0;display:flex;flex-direction:column;gap:14px;}
.tfa-steps li{display:flex;gap:12px;align-items:flex-start;font-size:13px;line-height:1.5;color:#b8c8dc;}
.tfa-steps li b{color:#fff;font-weight:700;}
.tfa-num{flex-shrink:0;width:24px;height:24px;border-radius:7px;background:rgba(61,212,74,.14);color:#3dd44a;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center;}
.tfa-key{display:flex;align-items:center;gap:8px;margin-top:8px;background:#0f1b2c;border:1px solid #243048;border-radius:10px;padding:9px 10px;}
.tfa-key code{text-align:left;flex:1;min-width:0;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:13.5px;letter-spacing:1px;color:#3dd44a;word-break:normal;overflow-wrap:break-word;}
.tfa-copy{flex-shrink:0;display:inline-flex;align-items:center;gap:5px;background:none;border:1px solid #2c3d58;color:#cfe0f2;border-radius:8px;padding:6px 9px;font:600 12px inherit;font-family:inherit;cursor:pointer;}
.tfa-copy:hover{border-color:#3dd44a;color:#fff;}
.tfa-copy svg,.tfa-lock svg{width:15px;height:15px;}
.tfa-open{display:inline-block;margin-top:7px;font-size:12px;color:#3dd44a;text-decoration:none;font-weight:600;}
.tfa-code{width:100%;text-align:center;font-size:26px !important;letter-spacing:10px;font-weight:700;padding:12px !important;}
.tfa-lock{width:48px;height:48px;border-radius:14px;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#3dd44a;background:radial-gradient(circle at 30% 20%,rgba(61,212,74,.28),rgba(61,212,74,.06));box-shadow:0 0 24px rgba(61,212,74,.25);}
.tfa-lock svg{width:22px;height:22px;}
.tfa-foot{margin-top:14px;text-align:center;font-size:12px;color:#6a8aaa;line-height:1.6;}
.tfa-foot a{color:#3dd44a;text-decoration:none;font-weight:600;}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const ICON_LOCK = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="10" width="16" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><circle cx="12" cy="15.5" r="1.3"/></svg>';
  const ICON_COPY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/></svg>';
  const h = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function box() {
    let b = document.getElementById('tfaBox');
    if (!b) {
      b = document.createElement('div');
      b.className = 'lp-auth-card'; b.id = 'tfaBox';
      document.getElementById('loginBox').insertAdjacentElement('afterend', b);
    }
    return b;
  }

  window.evTfaBack = function () {
    const b = document.getElementById('tfaBox'); if (b) b.remove();
    document.getElementById('loginBox').style.display = '';
    document.getElementById('loginPass').value = '';
  };

  window.evShowTfa = function (data) {
    const setup = !!data.totp_setup;
    document.getElementById('loginBox').style.display = 'none';
    const b = box();
    b.style.display = '';
    const head = `
      <div class="lp-auth-card-header">
        <div class="tfa-lock">${ICON_LOCK}</div>
        <div class="lp-auth-header-text">
          <div class="auth-title">${setup ? 'Protect your admin sign-in' : 'Enter your sign-in code'}</div>
          <div class="auth-sub">${setup ? 'One-time setup, about a minute.' : 'Open your authenticator app and enter the 6-digit code shown for EndaViral.'}</div>
        </div>
      </div>
      <div class="auth-err" id="tfaErr"></div>`;
    const codeField = `
      <div class="field"><input id="tfaCode" class="tfa-code" inputmode="numeric" autocomplete="one-time-code" maxlength="7" placeholder="000000" aria-label="6-digit code"/></div>
      <button class="btn-primary" id="tfaBtn">${setup ? 'Confirm and log in' : 'Log in'}</button>`;
    const steps = setup ? `
      <ol class="tfa-steps">
        <li><span class="tfa-num">1</span><div><b>Install an authenticator app</b> on your phone: Google Authenticator or Microsoft Authenticator (free).</div></li>
        <li><span class="tfa-num">2</span><div><b>Add an account</b>, choose <b>Enter a setup key</b>, name it <b>EndaViral</b>, choose <b>Time based</b> and use this key:
          <div class="tfa-key"><code id="tfaKey">${h(data.secret)}</code><button type="button" class="tfa-copy" id="tfaCopy">${ICON_COPY}<span>Copy</span></button></div>
          <a class="tfa-open" href="${h(data.uri)}">Setting up on this phone? Open in the app</a>
          <div style="margin-top:6px;font-size:12px;color:#6a8aaa;">Keep a copy of this key somewhere safe. It's how you move EndaViral to a new phone.</div></div></li>
        <li><span class="tfa-num">3</span><div><b>Enter the 6-digit code</b> the app shows for EndaViral.</div></li>
      </ol>` : '';
    b.innerHTML = head + steps + codeField + `
      <div class="tfa-foot"><a href="#" onclick="evTfaBack();return false;">Use a different account</a><br>EndaViral staff will never ask you for this code.</div>`;

    const input = document.getElementById('tfaCode');
    const btn = document.getElementById('tfaBtn');
    const err = document.getElementById('tfaErr');
    const copyBtn = document.getElementById('tfaCopy');
    if (copyBtn) copyBtn.onclick = () => {
      navigator.clipboard.writeText(String(data.secret || '').replace(/\s/g, '')).then(() => {
        copyBtn.querySelector('span').textContent = 'Copied';
        setTimeout(() => { copyBtn.querySelector('span').textContent = 'Copy'; }, 1800);
      }).catch(() => {});
    };
    const send = async () => {
      err.classList.remove('show');
      const code = input.value.replace(/\D/g, '');
      if (code.length !== 6) { err.textContent = 'Enter the 6-digit code from your authenticator app.'; err.classList.add('show'); input.focus(); return; }
      btn.disabled = true; btn.textContent = 'Checking…';
      try {
        const res = await api(setup ? '/auth/admin-2fa/enable' : '/auth/login/totp',
          { method: 'POST', body: JSON.stringify({ challenge: data.challenge, code }) });
        token = res.token || res.access_token;
        currentUser = res.user || res;
        localStorage.setItem('ev_token', token);
        localStorage.setItem('ev_user', JSON.stringify(currentUser));
        const b2 = document.getElementById('tfaBox'); if (b2) b2.remove();
        document.getElementById('loginBox').style.display = '';
        document.getElementById('loginPass').value = '';
        initApp();
      } catch (e) {
        err.textContent = e.message || 'That code didn’t work. Try again.';
        err.classList.add('show');
        btn.disabled = false; btn.textContent = setup ? 'Confirm and log in' : 'Log in';
        input.select();
      }
    };
    btn.onclick = send;
    input.addEventListener('keydown', (e) => { if (e.key === 'Enter') send(); });
    input.addEventListener('input', () => { if (input.value.replace(/\D/g, '').length === 6 && !setup) send(); });
    setTimeout(() => input.focus(), 50);
    b.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };
})();
