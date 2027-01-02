/* ---- Состояние: Telegram Mini App или обычный сайт ---- */
// Разделяем гостя, ещё не проверенную сессию и ошибку проверки.
const profileAuthHidden = new WeakMap();
function setWebProfileAuth(mode){
  const profile = document.querySelector('.view[data-view="profile"]');
  if(!profile) return;
  profile.dataset.profileAuth = mode;
  const privateView = mode === 'account' || mode === 'telegram';
  for(const child of profile.children){
    if(child.id === 'guestCard' || child.id === 'profileAuthStatus') continue;
    if(!privateView){
      if(!profileAuthHidden.has(child)) profileAuthHidden.set(child, {
        hidden: child.hasAttribute('hidden'), inert: child.hasAttribute('inert')
      });
      child.hidden = true;
      child.setAttribute('inert', '');
    }else if(profileAuthHidden.has(child)){
      const previous = profileAuthHidden.get(child);
      child.toggleAttribute('hidden', previous.hidden);
      child.toggleAttribute('inert', previous.inert);
      profileAuthHidden.delete(child);
    }
  }
  const guest = document.getElementById('guestCard');
  if(guest) guest.classList.toggle('show', mode === 'guest');
  // На телефоне веб-подвал скрыт; ссылка возвратов должна остаться доступной
  // вместе с уже имеющимися ссылками оферты и политики в карточке входа.
  if(mode === 'guest' && guest && !guest.querySelector('.guest-refunds-link')){
    const refunds = document.createElement('button');
    refunds.type = 'button';
    refunds.className = 'guest-refunds-link';
    refunds.textContent = 'Политика возвратов';
    refunds.onclick = () => document.getElementById('linkRefundPolicy')?.click();
    guest.appendChild(refunds);
  }

  let status = document.getElementById('profileAuthStatus');
  if(mode !== 'error'){
    if(status) status.remove();
    return;
  }
  if(!status){
    status = document.createElement('div');
    status.id = 'profileAuthStatus';
    status.className = 'profile-auth-status';
    status.setAttribute('role', 'status');
    profile.prepend(status);
  }
  status.textContent = 'Не удалось проверить вход. Попробуйте ещё раз.';
  if(mode === 'error'){
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'auth-btn';
    retry.textContent = 'Повторить';
    retry.onclick = () => location.reload();
    status.appendChild(retry);
  }
}

function inTelegramProfile(){
  const tg = window.Telegram?.WebApp;
  // platform известна раньше initData в Telegram Desktop.
  return !!(tg && (tg.initData || (tg.platform && tg.platform !== 'unknown')));
}

// Вызывается из единого обработчика auth-событий (orders.js).
// При смене владельца в другой вкладке нельзя оставлять старый профиль/UID.
// Не вызываем Supabase из callback: перезагрузка вне его lock.
function onWebProfileAuthChange(event, session){
  if(inTelegramProfile() || (event !== 'SIGNED_IN' && event !== 'SIGNED_OUT')) return;
  if(typeof window.__webUid === 'undefined') return; // initWebAuth ещё читает сессию
  const next = session?.user?.id || 0;
  if(next === window.__webUid) return;
  // При первом входе через форму не прерываем шаг создания логина/пароля.
  // Форма уже перезагрузит страницу после завершения обычной процедуры.
  if(!window.__webUid && next && document.getElementById('authOverlay')?.classList.contains('show')) return;
  window.__webUid = 0;
  setWebProfileAuth('pending');
  document.getElementById('btnAuth')?.classList.remove('show');
  setTimeout(() => location.reload(), 0);
  return true;
}

async function initWebAuth(){
  if(inTelegramProfile()){
    setWebProfileAuth('telegram');
    if(supabaseClient) authUI.bind();
    return;
  }
  setWebProfileAuth('pending');
  if(!supabaseClient){ setWebProfileAuth('error'); return; }
  authUI.bind();

  let session;
  try{
    const { data, error } = await supabaseClient.auth.getSession();
    if(error || !data) throw error || new Error('missing_session_result');
    session = data.session;
  }catch(e){
    // Не выдаём сбой сети/SDK за отсутствие аккаунта.
    setWebProfileAuth(inTelegramProfile() ? 'telegram' : 'error');
    return;
  }
  if(inTelegramProfile()){ setWebProfileAuth('telegram'); return; }
  if(session)kgInvite.finish();
  window.__webUid = (session && session.user && session.user.id) || 0;
  renderOrderRecovery();
  refreshNotifyKeys();
  if(session) initStockInbox();
  const chip = document.getElementById('btnAuth');
  chip.classList.add('show');

  if(!session){
    chip.textContent = 'Войти';
    document.getElementById('btnHeaderBalance')?.before(chip);
    chip.onclick = () => authUI.open('authStepMain');
    const back = new URL(location.href);
    if(back.searchParams.get('recover')==='1'){
      back.searchParams.delete('recover');
      history.replaceState(history.state,'',back.pathname+back.search);
      authUI.open('authStepPw'); document.getElementById('authForgotBtn').click();
    }
    setWebProfileAuth('guest');
    const guestLogin = document.getElementById('guestLoginBtn');
    if(guestLogin) guestLogin.onclick = () => authUI.open('authStepMain');
    return;
  }
  setWebProfileAuth('account');

  // Если сервер больше не знает такую сессию (например, её завершили после смены пароля) — выходим локально,
  // иначе сайт считает пользователя вошедшим, а все запросы получают 401.
  supabaseClient.auth.getUser().then(({ error }) => {
    if(error && (error.status === 401 || error.status === 403 || error.name === 'AuthSessionMissingError')){
      supabaseClient.auth.signOut({ scope: 'local' }).catch(() => {}).finally(() => location.reload());
    }
  }).catch(() => {});

  const u = session.user || {};
  const isTg = (u.email || '').endsWith('@telegram.invalid');
  const tgId = isTg && u.user_metadata && Number(u.user_metadata.telegram_id);
  const loginName = (!isTg && u.user_metadata && u.user_metadata.login_name) || '';
  const label = isTg ? ('Telegram ID: ' + (tgId || '—')) : (u.email || 'Аккаунт');
  const accLabel = loginName ? (loginName + ' · ' + label) : label;

  chip.textContent = 'Аккаунт';
  const profileHead=document.getElementById('profileHead');
  if(profileHead && chip.parentNode!==profileHead) profileHead.insertBefore(chip,document.getElementById('profileLogout'));
  chip.onclick = () => { document.getElementById('authAccLabel').textContent = accLabel; authUI.open('authStepAcc'); };

  // Профиль
  try{
    if(isTg && tgId && typeof state !== 'undefined') state.telegramId = tgId;
    if(typeof state !== 'undefined' && !state.telegramId){
      state.webLoggedIn = true;
      state.loginName = loginName || null; // логин для реф. ссылки — только у почтовых аккаунтов, у Telegram его не бывает
      if(typeof renderReferral === 'function') renderReferral();
    }
    if(document.querySelector('.view.active[data-view=profile]')){kgInvite.ensureLink();profileStats()}
    const nameEl = document.getElementById('userName');
    const handleEl = document.getElementById('userHandle');
    const avatarEl = document.getElementById('userAvatar');
    if(nameEl) nameEl.textContent = isTg ? 'Пользователь Telegram' : loginName || (u.email || '').split('@')[0] || 'Пользователь';
    if(handleEl) handleEl.textContent = label;
    if(avatarEl) avatarEl.textContent = ((isTg ? 'T' : (loginName || u.email || 'K')[0]) || 'K').toUpperCase();
    const head = document.getElementById('profileHead');
    if(head && !document.getElementById('profileLogout')){
      const b = document.createElement('button');
      b.id = 'profileLogout'; b.className = 'profile-logout'; b.type = 'button'; b.textContent = 'Выйти';
      b.onclick = async () => { try{ await supabaseClient.auth.signOut(); }catch(e){} location.reload(); };
      head.appendChild(b);
    }
  }catch(e){}
}
document.addEventListener('DOMContentLoaded', async () => {
  if(!inTelegramProfile()){
    setWebProfileAuth('pending');
    renderOrders();
  }
  if(!(await kgAdminGate.ready()))return;
  initWebAuth().catch(e => console.error('initWebAuth', e));
});
