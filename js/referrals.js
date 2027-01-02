// Preserve a landing invite across catalog navigation and the login dialog.
const kgInvite = (() => {
  const key='kg_invite_v3', ttl=7*86400000;
  const valid=s=>typeof s==='string' && (/^[a-z][a-z0-9_]{2,19}$/i.test(s) ||
    (/^-?[1-9][0-9]{0,15}$/.test(s)&&Number.isSafeInteger(Number(s))));
  let pending=null;
  const save=item=>{pending=item;try{localStorage.setItem(key,JSON.stringify(item))}catch{}};
  try{pending=JSON.parse(localStorage.getItem(key))}catch{}
  function code(){
    return valid(pending?.code)&&pending.until>Date.now()&&pending.until<=Date.now()+ttl ? pending.code : '';
  }
  const params=new URLSearchParams(location.search);
  if(!window.Telegram?.WebApp?.initData && params.getAll('ref').length===1 && valid(params.get('ref'))){
    save({code:params.get('ref').toLowerCase(),until:Date.now()+ttl});
    try{const url=new URL(location.href);url.searchParams.delete('ref');history.replaceState(history.state,'',url)}catch{}
  }
  let channel;
  function render(){
    const tg=!!window.Telegram?.WebApp?.initData;
    const choice=channel || (tg?'tg':'web');
    const value=valid(state.loginName)?state.loginName.toLowerCase():String(state.telegramId||state.referralId||'');
    const link=valid(value)?(choice==='web'?'https://kitsai.shop/?ref=':'https://t.me/'+BOT_USERNAME+'?start=')+encodeURIComponent(value):'';
    document.querySelectorAll('[data-invite-channel]').forEach(button=>{
      button.setAttribute('aria-pressed',String(button.dataset.inviteChannel===choice));
      button.style.order=button.dataset.inviteChannel===(tg?'tg':'web')?'0':'1';
      button.onclick=()=>{channel=button.dataset.inviteChannel;render()};
    });
    document.getElementById('refLinkText').textContent=link||'Загрузка…';
    document.getElementById('btnCopyRef').disabled=!link;
    document.getElementById('fxLink').value=link;
    document.getElementById('fxCopy').disabled=document.getElementById('fxShare').disabled=!link;
  }
  let loading=false;
  async function ensureLink(){
    render();
    if(loading||!state.webLoggedIn||state.telegramId||state.referralId||valid(state.loginName))return;
    loading=true;
    try{
      const ctx=await ordersContext();
      if(ctx.status!=='ready')return;
      const {data,error}=await invokeFast('kg-referrals-v2',{body:{init_data:ctx.initData,tab:'all',query:'',page:0}});
      if(error||!valid(String(data?.referral_id))||(await ordersContext()).owner!==ctx.owner)return;
      state.referralId=data.referral_id;
      state.referral.count=data.total;state.referral.earned=data.earned;
      renderReferral();
    }catch{}finally{
      loading=false;
      if(document.getElementById('btnCopyRef').disabled)document.getElementById('refLinkText').textContent='Открой «Мои лисички» для обновления';
    }
  }
  return {render,ensureLink,fields:()=>code()?{ref_code:code()}:{},finish(){if(pending)save(null)}};
})();

function renderReferral(){
  document.getElementById('refCount').textContent = state.referral.count;
  document.getElementById('refEarned').textContent = state.referral.earned.toLocaleString('ru-RU') + ' KC';
  kgInvite.render();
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

let referralRead=null;
function profileStats(){
 const owner=getTelegramInitData()||window.__webUid;
 if(referralRead&&referralRead.owner===owner)return referralRead.promise;
 const item={owner};
 referralRead=item;
 item.promise=loadReferralStats().finally(()=>{if(referralRead===item)referralRead=null});
 return item.promise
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

    if(initData!==await waitForTelegramInitData())return;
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


// Private referral data exists only while the view is active.
const foxHub=(()=>{
  const by=id=>document.getElementById('fx'+id);
  let generation=0, history=false, page=0, timer, owner, bound=false;
  const money=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:8})+' KC';
  function clear(){
    ++generation; clearTimeout(timer);
    by('Rows').replaceChildren(); by('Pages').hidden=true;
    by('Note').textContent='';
    kgInvite.render();
    for(const id of ['Total','Paid','Earn'])by(id).textContent='—';
  }
  function exit(){
    if(!bound)return;
    clear(); owner=null; by('Search').value=''; by('Filter').value='all';
    history=false; page=0;
  }
  function row(r){
    const item=document.createElement('div'), left=document.createElement('div');
    const nick=document.createElement('b'), time=document.createElement('small'), bonus=document.createElement('strong');
    nick.textContent=r.nick;
    const label=history?'Начисление':r.registered?'Регистрация':'Привязка';
    time.textContent=label+' · '+(r.dt?new Date(r.dt).toLocaleString('ru-RU',{timeZone:'Europe/Moscow',dateStyle:'short',timeStyle:'short'}):'—');
    bonus.textContent=money(r.amount);
    if(!history){
      const count=document.createElement('small');
      count.textContent='Начислений '+r.n; bonus.append(count);
    }
    left.append(nick,time);item.append(left,bonus);return item;
  }
  async function load(next=0){
    clear();const id=generation; page=next;
    by('People').setAttribute('aria-pressed',String(!history));
    by('History').setAttribute('aria-pressed',String(history));
    by('Filter').hidden=history;by('Note').textContent='Загружаем статистику…';
    try{
      const ctx=await ordersContext();
      if(id!==generation)return;
      if(ctx.status!=='ready'){by('Note').textContent='Войди в аккаунт, чтобы увидеть приглашённых.';return}
      if(owner&&owner!==ctx.owner){exit();return load()}
      owner=ctx.owner;
      const {data,error}=await invokeFast('kg-referrals-v2',{body:{init_data:ctx.initData,tab:history?'history':by('Filter').value,query:by('Search').value.trim(),page}});
      if(id!==generation)return;
      const current=await ordersContext();
      if(id!==generation)return;
      if(current.owner!==owner){exit();return}
      if(error||!Array.isArray(data?.rows))throw Error();
      if(page>0&&!data.rows.length)return load(0);
      state.referral.count=data.total;state.referral.earned=data.earned;
      if(!state.telegramId)state.referralId=data.referral_id;
      renderReferral();setReferralStatsCache(data.total,data.earned);
      by('Total').textContent=data.total;by('Paid').textContent=data.paid;by('Earn').textContent=money(data.earned);
      by('Note').textContent=data.matches?'Найдено '+data.matches:by('Search').value||(!history&&by('Filter').value!=='all')?'Нет совпадений':history?'Начислений пока нет':'Здесь появятся друзья, которые зарегистрируются по твоей ссылке.';
      by('Rows').replaceChildren(...data.rows.map(row));
      by('Pages').hidden=data.matches<=20;by('Prev').disabled=!page;by('Next').disabled=(page+1)*20>=data.matches;
      by('Page').textContent=(page+1)+' из '+Math.ceil(data.matches/20);
    }catch{if(id===generation)by('Note').textContent='Подробная статистика пока недоступна. Нажми «Обновить» позже.'}
  }
  function open(){
    if(!bound){
      bound=true;
      by('People').onclick=()=>{history=false;load()};
      by('History').onclick=()=>{history=true;load()};
      by('Refresh').onclick=()=>load(page);
      by('Top').onclick=openRefTop;
      by('Filter').onchange=()=>load();
      by('Search').oninput=()=>{clear();timer=setTimeout(()=>load(),420)};
      by('Prev').onclick=()=>load(page-1);by('Next').onclick=()=>load(page+1);
      by('Copy').onclick=()=>copyToClipboard(by('Link').value,'Ссылка скопирована');
      by('Share').onclick=()=>openExternalLink('https://t.me/share/url?url='+encodeURIComponent(by('Link').value)+'&text='+encodeURIComponent('Заходи в KitsaiGG!'));
      supabaseClient?.auth?.onAuthStateChange?.((event,session)=>{
        if(owner?.startsWith('web:')&&owner!=='web:'+session?.user?.id)exit();
      });
    }
    load();
  }
  return {open,exit};
})();
