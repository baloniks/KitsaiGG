function renderReferral(){
  document.getElementById('refCount').textContent = state.referral.count;
  // Бонус реферера начисляется в KCoin, а не в рублях — не показываем как $
  document.getElementById('refEarned').textContent = state.referral.earned.toLocaleString('ru-RU') + ' KC';

  const linkEl = document.getElementById('refLinkText');
  const refId = state.telegramId || state.referralId;
  // Если у аккаунта задан логин с сайта (только у входа по почте, см. set-credentials) —
  // ссылка показывает его вместо служебного числового id: короче, читается и не меняется.
  // Бот (/start) понимает оба варианта — см. resolveReferrerId на сервере.
  const refCode = state.loginName || refId;
  if (refCode) {
    // Ссылка ведёт на самого бота: новый пользователь придёт в личку с
    // сообщением "/start <id или логин>", и вебхук бота (не мини-апп)
    // сразу зафиксирует, кто кого привёл, ещё до открытия мини-аппа.
    linkEl.textContent = `https://t.me/${BOT_USERNAME}?start=${refCode}`;
  } else if (state.webLoggedIn) {
    linkEl.textContent = 'Загрузка...';
  } else {
    linkEl.textContent = 'Откройте через Telegram, чтобы получить свою ссылку';
  }
}

/* Подтягиваем статистику по рефералам с сервера */
// Кэш реферальной статистики — данные меняются только при покупках рефералов,
// поэтому запрашиваем не чаще одного раза в 10 минут.
// ВАЖНО: ключ кэша должен быть привязан к конкретному telegram_id — иначе
// это был баг: один и тот же общий ключ в localStorage читали/писали ВСЕ
// пользователи, поэтому у всех показывалась статистика того, кто зашёл
// первым и закэшировал её на 6 часов.
const REFERRAL_STATS_CACHE_KEY_BASE = 'kitsaigg_referral_stats_cache';
const REFERRAL_STATS_TTL_MS = 6 * 60 * 60 * 1000; // 6 часов

function getReferralStatsCacheKey() {
  // Без привязки к пользователю кэш не годится — просто не используем его.
  const id = state.telegramId || state.referralId;
  if (!id) return null;
  return `${REFERRAL_STATS_CACHE_KEY_BASE}_${id}`;
}

function getReferralStatsCache() {
  try {
    const key = getReferralStatsCacheKey();
    if (!key) return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || !parsed.ts) return null;
    if (Date.now() - parsed.ts > REFERRAL_STATS_TTL_MS) return null; // протух
    return parsed;
  } catch {
    return null;
  }
}

function setReferralStatsCache(count, earned) {
  try {
    const key = getReferralStatsCacheKey();
    if (!key) return;
    localStorage.setItem(key, JSON.stringify({
      ts: Date.now(),
      count,
      earned
    }));
  } catch {
    // localStorage недоступен (встроенный браузер Telegram) — просто пропускаем
  }
}

async function loadReferralStats({ force = false } = {}){
  if(!supabaseClient) return;
  const initData = await waitForTelegramInitData();
  if(!initData) return;

  // Если кэш свежий и принудительное обновление не запрошено — берём из кэша
  if(!force){
    const cached = getReferralStatsCache();
    if(cached){
      state.referral.count = cached.count;
      state.referral.earned = cached.earned;
      renderReferral();
      return;
    }
  }

  try {
    const { data, error } = await invokeFast('get-referral-stats', {
      body: { init_data: initData }
    });

    if(error){
      console.error('get-referral-stats error:', error);
      return;
    }

    const count = Number(data?.referral_count) || 0;
    const earned = Number(data?.kcoin_earned) || 0;

    if(!state.telegramId && data?.referral_id) state.referralId = Number(data.referral_id);
    state.referral.count = count;
    state.referral.earned = earned;
    setReferralStatsCache(count, earned);
    renderReferral();
  } catch(e){
    console.error('get-referral-stats error:', e);
  }
}

/* ---------------- ТОП ПО РЕФЕРАЛАМ ---------------- */
const refTopState = { items: [], count: 0, loadedAt: 0, loading: false, failed: false };
const REFTOP_TTL_MS = 60 * 1000; // не дёргаем сервер чаще раза в минуту

function renderRefTop(){
  const list = document.getElementById('refTopList');
  if(!list) return;

  const myCount = Number(refTopState.count) || 0;
  document.getElementById('refTopMyCount').innerHTML = `${myCount.toLocaleString('ru-RU')}<small>👥</small>`;

  const posEl = document.getElementById('refTopMyPos');
  const myIdx = refTopState.items.findIndex(i => i.is_me);
  if(myIdx >= 0){
    posEl.textContent = `${Number(refTopState.items[myIdx].place) || myIdx + 1} место`;
    posEl.classList.add('in');
  } else {
    posEl.textContent = refTopState.loading ? '...' : 'вне топ-15';
    posEl.classList.remove('in');
  }

  if(refTopState.loading && !refTopState.items.length){
    list.innerHTML = '<div class="empty-state" style="padding-top:30px;">' + hourglassLoader() + '<h3>Загрузка...</h3></div>';
    return;
  }
  if(refTopState.failed && !refTopState.items.length){
    list.innerHTML = '<div class="empty-state" style="padding-top:30px;">' + emptyIcon('alert','gold') + '<h3>Не удалось загрузить</h3><p>Попробуйте открыть экран ещё раз чуть позже.</p></div>';
    return;
  }
  if(!refTopState.items.length){
    list.innerHTML = '<div class="empty-state" style="padding-top:30px;">' + emptyIcon('rocket') + '<h3>Пока пусто</h3><p>Пригласите друзей и станьте первым в рейтинге.</p></div>';
    return;
  }

  const maxCnt = Math.max(1, ...refTopState.items.map(x => Number(x.count) || 0));
  list.innerHTML = refTopState.items.map((it, i) => {
    const place = Number(it.place) || i + 1;
    const pct = Math.max(6, Math.round((Number(it.count) || 0) / maxCnt * 100));
    const cls = ['reftop-row', place <= 3 ? `p${place}` : '', it.is_me ? 'me' : ''].filter(Boolean).join(' ');
    return `<div class="${cls}">
      <div class="place">${place}</div>
      <div class="rt-main">
        <div class="nick">${escapeHtml(String(it.nick ?? '***'))}${it.is_me ? '<span class="me">Вы</span>' : ''}</div>
        <div class="rt-bar"><i style="width:${pct}%"></i></div>
      </div>
      <div class="cnt">${(Number(it.count) || 0).toLocaleString('ru-RU')}<span>реф.</span></div>
    </div>`;
  }).join('');
}

async function loadRefTop({ force = false } = {}){
  if(refTopState.loading) return;
  if(!force && refTopState.items.length && Date.now() - refTopState.loadedAt < REFTOP_TTL_MS){
    renderRefTop();
    return;
  }
  refTopState.count = state.referral.count; // пока грузится — показываем уже известное число
  if(!supabaseClient){
    refTopState.failed = true;
    renderRefTop();
    return;
  }

  refTopState.loading = true;
  refTopState.failed = false;
  renderRefTop();
  try {
    const initData = await waitForTelegramInitData();
    if(!initData) throw new Error('no_init_data');

    const { data, error } = await invokeFast('get-referral-stats', {
      body: { init_data: initData }
    });
    if(error) throw error;
    if(!Array.isArray(data?.top)) throw new Error('top_missing'); // функция get-referral-stats ещё без топа

    if(!state.telegramId && data.referral_id) state.referralId = Number(data.referral_id);
    refTopState.items = data.top;
    refTopState.count = Number(data.referral_count) || 0;
    refTopState.loadedAt = Date.now();

    // заодно освежаем карточку «Реферальная программа»
    const earned = Number(data.kcoin_earned) || 0;
    state.referral.count = refTopState.count;
    state.referral.earned = earned;
    setReferralStatsCache(refTopState.count, earned);
    renderReferral();
  } catch(e){
    console.error('ref top error:', e);
    refTopState.failed = true;
  } finally {
    refTopState.loading = false;
    renderRefTop();
  }
}

function openRefTop(){
  pushView('ref-top', {sub:true, title:'Топ по рефералам'});
  renderRefTop();
  loadRefTop();
}

function openExternalLink(url) {
  const tg = window.Telegram && window.Telegram.WebApp;

  // Баг с неработающим tg.openLink() свойственен именно нативному
  // десктоп-приложению Telegram (Windows/macOS/Linux), а не веб-версии.
  // Веб-версия (weba/webk) рендерит мини-апп внутри iframe — там обязательно
  // нужен tg.openLink(), который открывает настоящую новую вкладку. Если для
  // неё тоже уйти на location.assign(), страница оплаты попытается
  // открыться прямо в iframe и будет заблокирована его же X-Frame-Options —
  // заказ создастся, а на экране будет пусто.
  const desktopPlatforms = ['tdesktop', 'macos'];
  const isDesktopClient = tg && desktopPlatforms.includes(tg.platform);

  if (tg && url.includes('t.me') && typeof tg.openTelegramLink === 'function' && !isDesktopClient) {
    tg.openTelegramLink(url);
    return;
  }
  if (tg && typeof tg.openLink === 'function' && !isDesktopClient) {
    tg.openLink(url);
    return;
  }
  // Не window.open() — если вызов идёт после await (как при оплате), браузер
  // к этому моменту уже не считает это прямым действием пользователя и тихо
  // блокирует popup. Полный редирект текущей страницы попапом не считается
  // и не блокируется никогда.
  window.location.assign(url);
}

