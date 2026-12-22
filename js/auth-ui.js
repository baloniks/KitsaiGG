/* ---- Интерфейс ---- */
const authUI = (() => {
  const $ = id => document.getElementById(id);
  let email = '', captcha = '', tsWidget = null, cooldownTimer = null;
  let pendingReload = false; // сессия уже выдана, но окно «создайте логин и пароль» не закрыто — после закрытия обновим страницу

  const steps = ['authStepMain', 'authStepCode', 'authStepPw', 'authStepSetup', 'authStepReset', 'authStepAcc'];
  let curStep = 'authStepMain', downOnOverlay = false;
  let isResetFlow = false; // true, если код с почты запрошен через «Забыли пароль?»
  function show(step){ curStep = step; steps.forEach(s => $(s).classList.toggle('show', s === step)); }
  function open(step){ isResetFlow = false; $('authOverlay').classList.add('show'); show(step); warmAuth(); }
  function close(){
    _tgLoginToken++; $('authOverlay').classList.remove('show'); resetTg(); isResetFlow = false;
    if(pendingReload) location.reload();
  }
  function resetTg(){
    $('authTgBtn').disabled = false; $('authTgBtn').textContent = 'Войти через Telegram';
    $('authTgLink').style.display = 'none'; $('authTgHint').style.display = 'none';
  }
  const err = (id, m) => { $(id).textContent = m || ''; };

  function loadTurnstile(){
    if(!TURNSTILE_SITE_KEY || tsWidget !== null) return;
    const render = () => {
      tsWidget = window.turnstile.render('#authTurnstile', {
        sitekey: TURNSTILE_SITE_KEY, theme: 'dark',
        callback: t => { captcha = t; }, 'expired-callback': () => { captcha = ''; },
      });
    };
    if(window.turnstile){ render(); return; }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.onload = render; document.head.appendChild(s);
  }
  function resetTurnstile(){ captcha = ''; try{ if(tsWidget !== null) window.turnstile.reset(tsWidget); }catch(e){} }

  function startCooldown(){
    const btn = $('authResendBtn'); let left = 60;
    clearInterval(cooldownTimer);
    const tick = () => {
      if(left <= 0){ clearInterval(cooldownTimer); btn.disabled = false; btn.textContent = 'Отправить код ещё раз'; return; }
      btn.disabled = true; btn.textContent = 'Повторно через ' + left + ' с'; left--;
    };
    tick(); cooldownTimer = setInterval(tick, 1000);
  }

  async function sendCode(){
    err('authErr', ''); err('authErr2', '');
    email = $('authEmail').value.trim();
    if(!email){ err('authErr', 'Введите почту'); return false; }
    if(TURNSTILE_SITE_KEY && !captcha){ err('authErr', 'Подтвердите, что вы не робот'); return false; }
    try{
      await emailStart(email, captcha || undefined);
      return true;
    }catch(e){
      err('authErr', e.message);
      return false;
    }finally{ resetTurnstile(); }
  }

  function bind(){
    $('btnAuth').addEventListener('click', () => open('authStepMain'));
    $('authClose').addEventListener('click', close);
    // Закрываем по клику на фон, только если и нажатие началось на фоне (иначе выделение текста в поле
    // с отпусканием за картой закрывало окно) и только не на шаге «логин и пароль» — оттуда выходят кнопками.
    const ov = $('authOverlay');
    ['pointerdown', 'mousedown', 'touchstart'].forEach(ev => ov.addEventListener(ev, e => { downOnOverlay = (e.target === ov); }, true));
    ov.addEventListener('click', e => {
      if(e.target === ov && downOnOverlay && curStep !== 'authStepSetup' && curStep !== 'authStepReset') close();
      downOnOverlay = false;
    });

    $('authTgBtn').addEventListener('click', async () => {
      err('authErr', '');
      $('authTgBtn').disabled = true; $('authTgBtn').textContent = 'Ожидаем подтверждение…';
      try{
        await tgLogin(link => {
          const a = $('authTgLink'); a.href = link; a.style.display = 'block';
          $('authTgHint').style.display = 'block';
          try{ window.open(link, '_blank', 'noopener'); }catch(e){}
        });
        location.reload();
      }catch(e){
        resetTg();
        if(e.message !== 'cancelled') err('authErr', e.message);
      }
    });

    $('authEmailBtn').addEventListener('click', async () => {
      const btn = $('authEmailBtn'); btn.disabled = true;
      const ok = await sendCode();
      btn.disabled = false;
      if(ok){
        $('authCodeSub').textContent = 'Мы отправили код на ' + email;
        $('authCode').value = ''; show('authStepCode'); startCooldown(); $('authCode').focus();
      }
    });
    $('authResendBtn').addEventListener('click', async () => {
      err('authErr2', '');
      try{ await emailStart(email, captcha || undefined); startCooldown(); }
      catch(e){ err('authErr2', e.message); }
    });
    $('authBackBtn').addEventListener('click', () => { err('authErr', ''); show('authStepMain'); loadTurnstile(); });
    $('authVerifyBtn').addEventListener('click', async () => {
      err('authErr2', '');
      const code = $('authCode').value.trim();
      if(!code){ err('authErr2', 'Введите код из письма'); return; }
      const btn = $('authVerifyBtn'); btn.disabled = true;
      try{
        const r = await emailVerify(email, code);
        if(isResetFlow){
          pendingReload = true; btn.disabled = false;
          ['authResetPass', 'authResetPass2'].forEach(id => { $(id).value = ''; });
          err('authErrReset', ''); show('authStepReset'); $('authResetPass').focus();
        } else if(r && r.needs_setup){
          // Новый аккаунт (или логин ещё не задан): предлагаем придумать логин и пароль
          pendingReload = true; btn.disabled = false;
          ['authSetUser', 'authSetPass', 'authSetPass2'].forEach(id => { $(id).value = ''; });
          err('authErrSetup', ''); show('authStepSetup'); $('authSetUser').focus();
        } else location.reload();
      }
      catch(e){ err('authErr2', e.message); btn.disabled = false; }
    });

    // Вход по логину и паролю
    $('authPwOpenBtn').addEventListener('click', () => { err('authErr', ''); err('authErrPw', ''); show('authStepPw'); $('authPwUser').focus(); });
    $('authPwBackBtn').addEventListener('click', () => { err('authErrPw', ''); show('authStepMain'); });
    $('authForgotBtn').addEventListener('click', () => {
      isResetFlow = true;
      err('authErrPw', ''); err('authErr', '');
      show('authStepMain'); loadTurnstile();
      $('authEmail').focus();
    });
    const doPwLogin = async () => {
      err('authErrPw', '');
      const u = $('authPwUser').value.trim(), pw = $('authPwPass').value;
      if(!u || !pw){ err('authErrPw', 'Введите логин и пароль'); return; }
      const btn = $('authPwBtn'); btn.disabled = true;
      try{ await passwordLogin(u, pw); location.reload(); }
      catch(e){ err('authErrPw', e.message); btn.disabled = false; }
    };
    $('authPwBtn').addEventListener('click', doPwLogin);
    $('authPwPass').addEventListener('keydown', e => { if(e.key === 'Enter') doPwLogin(); });

    // Логин и пароль после первого входа по почте
    $('authSetBtn').addEventListener('click', async () => {
      err('authErrSetup', '');
      const u = $('authSetUser').value.trim().toLowerCase(), p1 = $('authSetPass').value, p2 = $('authSetPass2').value;
      if(!/^[a-z][a-z0-9_]{2,19}$/.test(u)){ err('authErrSetup', authMsg('bad_username')); return; }
      if(p1.length < 8){ err('authErrSetup', 'Пароль: минимум 8 символов'); return; }
      if(p1 !== p2){ err('authErrSetup', 'Пароли не совпадают'); return; }
      const btn = $('authSetBtn'); btn.disabled = true;
      try{
        const r = await setCredentials(u, p1); pendingReload = false;
        // Смена пароля завершает прежние сессии на сервере — берём новую, выданную функцией
        if(r.session) await applySession(r.session);
        else { try{ await supabaseClient.auth.signOut({ scope: 'local' }); }catch(e){} }
        location.reload();
      }
      catch(e){ err('authErrSetup', e.message); btn.disabled = false; }
    });
    $('authSetSkipBtn').addEventListener('click', () => { pendingReload = false; location.reload(); });
    $('authResetBtn').addEventListener('click', async () => {
      err('authErrReset', '');
      const p1 = $('authResetPass').value, p2 = $('authResetPass2').value;
      if(p1.length < 8){ err('authErrReset', 'Пароль: минимум 8 символов'); return; }
      if(p1 !== p2){ err('authErrReset', 'Пароли не совпадают'); return; }
      const btn = $('authResetBtn'); btn.disabled = true;
      try{
        const r = await resetPassword(p1); pendingReload = false; isResetFlow = false;
        if(r.session) await applySession(r.session);
        else { try{ await supabaseClient.auth.signOut({ scope: 'local' }); }catch(e){} }
        location.reload();
      }
      catch(e){ err('authErrReset', e.message); btn.disabled = false; }
    });
    $('authLogoutBtn').addEventListener('click', async () => {
      try{ await supabaseClient.auth.signOut(); }catch(e){}
      location.reload();
    });
    loadTurnstile();
  }

  return { bind, open };
})();

