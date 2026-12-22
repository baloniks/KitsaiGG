/* ---- Состояние: Telegram Mini App или обычный сайт ---- */
async function initWebAuth(){
  if(!supabaseClient) return;
  authUI.bind();
  // В Telegram работает прежняя авторизация по initData — вход на сайте не нужен
  if(window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData) return;

  let session = null;
  try{ session = (await supabaseClient.auth.getSession()).data.session; }catch(e){}
  window.__webUid = (session && session.user && session.user.id) || 0;
  renderOrderRecovery();
  refreshNotifyKeys();
  if(session) initStockInbox();
  const chip = document.getElementById('btnAuth');
  chip.classList.add('show');

  if(!session){
    setTimeout(warmAuth, 1500);   // гость, скорее всего, будет входить: заранее поднимаем функции входа
    chip.textContent = 'Войти';
    chip.onclick = () => authUI.open('authStepMain');
    // Профиль гостя: красивое приглашение вместо заглушки «Пользователь / @kitsaigg_user»
    const gc = document.getElementById('guestCard'), ph = document.getElementById('profileHead');
    if(gc && ph){
      gc.classList.add('show'); ph.style.display = 'none';
      document.getElementById('guestLoginBtn').onclick = () => authUI.open('authStepMain');
    }
    return;
  }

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
  chip.onclick = () => { document.getElementById('authAccLabel').textContent = accLabel; authUI.open('authStepAcc'); };

  // Профиль
  try{
    if(isTg && tgId && typeof state !== 'undefined') state.telegramId = tgId;
    if(typeof state !== 'undefined' && !state.telegramId){
      state.webLoggedIn = true;
      state.loginName = loginName || null; // логин для реф. ссылки — только у почтовых аккаунтов, у Telegram его не бывает
      if(typeof renderReferral === 'function') renderReferral();
    }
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
document.addEventListener('DOMContentLoaded', () => { initWebAuth().catch(e => console.error('initWebAuth', e)); });
