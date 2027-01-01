/* ---------------- ВХОД НА САЙТ (вне Telegram): Telegram-бот и почта ---------------- */
// Ключ Cloudflare Turnstile (публичный site key). Пусто — капча не показывается
// (тогда в Supabase должна быть выключена Captcha protection).
const TURNSTILE_SITE_KEY = '';

let _deviceInfo = null;
async function getDeviceInfo(){
  if(_deviceInfo) return _deviceInfo;
  let id = null;
  try{
    id = localStorage.getItem('kg_device_id');
    if(!id){ id = crypto.randomUUID(); localStorage.setItem('kg_device_id', id); }
  }catch(e){}
  let fp = null;
  try{
    const raw = [
      navigator.userAgent, navigator.language, navigator.hardwareConcurrency, navigator.platform,
      screen.width + 'x' + screen.height + 'x' + screen.colorDepth, devicePixelRatio,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    ].join('|');
    const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(raw));
    fp = [...new Uint8Array(d)].map(b => b.toString(16).padStart(2, '0')).join('');
  }catch(e){}
  return (_deviceInfo = { device_id: id, fp });
}

async function fnCall(name, body){
  if(name === 'email-start' || name === 'email-verify') body = { ...body, ...(await getDeviceInfo()) };
  // region: функция запускается рядом с базой (Франкфурт). Без этого она стартует в ближайшем к пользователю
  // регионе, и каждый её запрос к базе идёт через океан — вход становится в разы медленнее.
  const { data, error } = await supabaseClient.functions.invoke(name, { body, region: 'eu-central-1' });
  if(!error) return data;
  try{ return await error.context.json(); }catch(e){ return { error: 'network_error' }; }
}

// «Прогрев»: холодный старт функции занимает до пары секунд. Лёгкий запрос заранее поднимает её.
let _warmAt = 0;
function warmAuth(){
  if(!supabaseClient || Date.now() - _warmAt < 60000) return;
  _warmAt = Date.now();
  ['login-start', 'login-poll', 'email-start', 'email-verify', 'password-login'].forEach(n => { fnCall(n, { warm: true }).catch(() => {}); });
}

const AUTH_MESSAGES = {
  bad_email: 'Проверьте адрес почты',
  email_not_allowed: 'Этот почтовый домен не поддерживается',
  email_alias_exists: 'Эта почта уже зарегистрирована в другом написании',
  email_taken: 'Эта почта уже зарегистрирована',
  bad_code: 'Неверный или просроченный код',
  bad_request: 'Проверьте введённые данные',
  too_many_attempts: 'Слишком много попыток. Попробуйте позже',
  daily_limit: 'С вашей сети или устройства сегодня создано максимум аккаунтов. Войдите в существующий или попробуйте завтра',
  send_failed: 'Не удалось отправить письмо. Попробуйте позже',
  banned: 'Аккаунт заблокирован. Обратитесь в поддержку',
  bad_credentials: 'Неверный логин или пароль',
  bad_username: 'Логин: 3–20 символов, латиница, цифры и «_», начинается с буквы',
  username_taken: 'Этот логин уже занят, выберите другой',
  weak_password: 'Пароль слишком простой. Минимум 8 символов, лучше с цифрами и буквами',
  already_set: 'Логин и пароль уже заданы',
  no_password_set: 'Для этого аккаунта ещё не задан пароль. Войдите по коду с почты и создайте его.',
  unauthorized: 'Сессия устарела. Войдите заново',
};
const authMsg = code => AUTH_MESSAGES[code] || 'Не удалось войти. Попробуйте ещё раз';

async function applySession(s){ s=await kgAdminGate.beforeSignIn(s);
  const { error } = await supabaseClient.auth.setSession({ access_token: s.access_token, refresh_token: s.refresh_token });
  if(error) throw new Error('Не удалось сохранить сессию. Попробуйте ещё раз');
  kgInvite.finish();
}

let _tgLoginToken = 0; // новый запуск или закрытие окна отменяют прежний опрос
async function tgLogin(onLink){
  const token = ++_tgLoginToken;
  const referral=kgInvite.fields();
  const start = await fnCall('login-start', {});
  if(!start || !start.link) throw new Error(authMsg(start && start.error));
  onLink(start.link);
  const deadline = Date.now() + start.expires_in * 1000;
  let polls = 0;
  while(Date.now() < deadline){
    // Раньше ждали 2 с между опросами. Теперь 1 с, а при возврате на вкладку из Telegram опрашиваем сразу.
    await new Promise(res => {
      const t = setTimeout(done, polls++ < 120 ? 1000 : 2000);
      function done(){ clearTimeout(t); document.removeEventListener('visibilitychange', onVis); res(); }
      function onVis(){ if(document.visibilityState === 'visible') done(); }
      document.addEventListener('visibilitychange', onVis);
    });
    if(token !== _tgLoginToken) throw new Error('cancelled');
    const p = await fnCall('login-poll', { id: start.id, poll_secret: start.poll_secret, ...referral });
    if(p && p.status === 'ok'){ await applySession(p.session); return true; }
    if(p && p.status === 'expired') break;
    if(p && (p.status === 'limited' || (p.error && p.error !== 'network_error'))) throw new Error(authMsg(p.error));
  }
  throw new Error('Время подтверждения истекло. Запросите новую ссылку');
}
async function emailStart(email, captchaToken){
  const r = await fnCall('email-start', { email, captcha_token: captchaToken });
  if(!r || !r.ok) throw new Error(authMsg(r && r.error));
}
async function emailVerify(email, code){
  const r = await fnCall('email-verify', { email, code, ...kgInvite.fields() });
  if(!r || r.status !== 'ok') throw new Error(authMsg(r && r.error));
  await applySession(r.session);
  return r;
}
async function passwordLogin(username, password){
  const r = await fnCall('password-login', { username, password });
  if(!r || r.status !== 'ok') throw new Error(authMsg(r && r.error));
  await applySession(r.session);
}
async function setCredentials(username, password){
  const r = await fnCall('set-credentials', { username, password });
  if(!r || !r.ok) throw new Error(authMsg(r && r.error));
  return r;
}
async function resetPassword(password){
  const r = await fnCall('reset-password', { password });
  if(!r || !r.ok) throw new Error(authMsg(r && r.error));
  return r;
}

