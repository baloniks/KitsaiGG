/* ---------------- ORDERS VIEW ---------------- */

// Фолбэк-иконка по категории, если для неё нет глифа в RATE_CONFIG
// (например category='other' — там глиф хранится на уровне товара, а не группы).
function categoryGlyph(cat){
  if(RATE_CONFIG[cat]?.glyph) return RATE_CONFIG[cat].glyph;
  const fallback = { stars:'⭐', robux:'🟩', other:'🔑' };
  return fallback[cat] || '🧾';
}

// Иконка заказа в списке: обложка товара (image_url из каталога), если нашли товар по названию,
// иначе фирменная SVG-иконка в плитке .tile — как в каталоге, вместо системного эмодзи.
const ORDER_TILE = {
  game:     { icon:'gamepad', tone:'blue'   },
  services: { icon:'globe',   tone:'violet' },
  key:      { icon:'key',     tone:'gold'   },
  guides:   { icon:'book',    tone:'green'  },
  invoice:  { icon:'card',    tone:'pink'   }
};
function orderCoverUrl(title, productId){
  const norm = x => String(x || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const t = norm(title);
  const all = [];
  const add = c => { if(c && c.title && c.imageUrl) all.push(c); };
  Object.values(RATE_CONFIG || {}).forEach(add);
  Object.values(MORE_ITEM_CONFIG || {}).forEach(add);
  Object.values(LIST_CONFIG || {}).forEach(g => (g.items || []).forEach(add));
  [CATALOG_ITEMS, OFFERS, GUIDES].forEach(arr => (Array.isArray(arr) ? arr : []).forEach(add));
  // 1) точное попадание по id товара (если он известен)
  if(productId != null && productId !== ''){
    const pid = String(productId);
    const hit = all.find(c => [c.key, c.itemId, c.id].some(v => v != null && String(v) === pid));
    if(hit) return hit.imageUrl;
  }
  // 2) по названию: «Название», «Название · 100 ⭐», «Название × 2» и т.п. — берём самое длинное совпадение
  let best = null;
  all.forEach(c => {
    const ct = norm(c.title);
    if(!ct) return;
    if(t === ct || (t.startsWith(ct) && !/[a-zа-яё0-9]/i.test(t.charAt(ct.length) || ' '))){
      if(!best || ct.length > norm(best.title).length) best = c;
    }
  });
  return best ? best.imageUrl : '';
}
function orderTileHtml(o){
  const meta = ORDER_TILE[orderTab(o)] || { icon:'receipt', tone:'blue' };
  return tileHtml('icon:' + meta.icon, orderCoverUrl(o.title, o.productId), meta.tone, 44);
}

// Короткий "человеческий" номер чека, выведенный из настоящего id заказа в Supabase
// (первые 8 символов uuid) — стабилен для одного и того же заказа.
function orderNumber(id){
  if(!id) return '—';
  return 'KG-' + String(id).replace(/-/g,'').slice(0,8).toUpperCase();
}

function fmtDateFrom(iso){
  const d = iso ? new Date(iso) : new Date();
  return d.toLocaleDateString('ru-RU',{day:'2-digit',month:'short'}) + ', ' + d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
}

// Статус хранится в колонке purchases.status ('completed' по умолчанию).
// 'cancelled' и 'refunded' показывают один и тот же объединённый статус —
// "Отменён" в списке заказов, а внутри чека сразу дописывается, что средства
// возвращены (без отдельного статуса "возврат оформлен").
// Любое другое/пустое значение (например 'processing') считаем ещё не завершённым
// заказом и показываем "Обрабатывается".
// Штрих-код: одинаковая высота, ширина полос берётся из номера чека (стабильно, без Math.random) + подпись
function barcodeHTML(code){
  const s = String(code);
  let h = 2166136261;
  for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  let x = h || 1;
  const rnd = () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; };
  const cell = (c, r, l) => `<rect class="l${l}" x="${c + .07}" y="${r + .07}" width=".86" height=".86" rx=".2"/>`;
  let rects = '';
  for(let r = 0; r < 7; r++){
    for(let c = 0; c < 4; c++){
      const v = rnd();
      if(v < .4) continue;
      const lvl = v > .88 ? 3 : v > .66 ? 2 : 1;
      rects += cell(c, r, lvl);
      if(c < 3) rects += cell(6 - c, r, lvl);
    }
  }
  const hex = h.toString(16).toUpperCase().padStart(8, '0');
  return `<div class="seal" role="img" aria-label="Цифровая пломба чека ${escapeHtml(s)}"><svg viewBox="0 0 7 7" aria-hidden="true">${rects}</svg><div class="seal-txt"><b>Цифровая пломба</b><span>Чек ${escapeHtml(s)} подлинный</span><i>${hex.slice(0,4)}-${hex.slice(4)}</i></div></div>`;
}

// Медальон в шапке чека. kind: 'ok' | 'cancelled' | 'processing' | '' (без значка)
function receiptMedalHTML(item, kind){
  const meta = ORDER_TILE[orderTab(item || {})] || { icon:'receipt', tone:'blue' };
  const ICO = {
    ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    cancelled: '<path d="M6 6l12 12M18 6L6 18"/>',
    processing: '<path d="M12 3a9 9 0 1 0 9 9"/>'
  };
  const badge = kind && ICO[kind]
    ? `<span class="rbadge ${kind}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round">${ICO[kind]}</svg></span>`
    : '';
  return `<div class="rmedal">${tileHtml('icon:' + meta.icon, orderCoverUrl(item && item.title, item && (item.productId || item.product_id)), meta.tone, 72)}${badge}</div>`;
}

// Время обработки по умолчанию (мин), если для заказа не задано ни у поставщика, ни у товара.
const ORDER_ETA_DEFAULT_MIN = 30;

// 15 -> «15 мин», 60 -> «1 ч», 90 -> «1 ч 30 мин», 1440 -> «1 дня», 2880 -> «2 дней»
function fmtEtaMinutes(m){
  m = Math.round(Number(m) || 0);
  if(m < 60) return m + ' мин';
  if(m < 1440){ const h = Math.floor(m / 60), r = m % 60; return h + ' ч' + (r ? ' ' + r + ' мин' : ''); }
  const d = Math.floor(m / 1440);
  if(m%1440)return d+" дн. "+fmtEtaMinutes(m%1440);
  const w = (d % 10 === 1 && d % 100 !== 11) ? 'дня' : 'дней';
  return d + ' ' + w;
}

function orderStatusMeta(status){
  const map = {
    completed: { label:'Выполнен', badgeClass:'', stampClass:'', stampText:'✓ ОПЛАЧЕНО · ВЫПОЛНЕНО' },
    cancelled: { label:'Отменён', badgeClass:'cancelled', stampClass:'cancelled', stampText:'✕ ОТМЕНЁН · СРЕДСТВА ВОЗВРАЩЕНЫ' },
    refunded:  { label:'Отменён', badgeClass:'cancelled', stampClass:'cancelled', stampText:'✕ ОТМЕНЁН · СРЕДСТВА ВОЗВРАЩЕНЫ' }
  };
  return map[status] || { label:'Обрабатывается', badgeClass:'processing', stampClass:'processing', stampText:'⏳ ЗАКАЗ ОБРАБАТЫВАЕТСЯ' };
}

// Тянем историю заказов через Edge Function get-orders — telegram_id для
// фильтрации сервер достаёт сам из проверенного init_data, а не из
// непроверенного state.telegramId (см. обсуждение безопасности в чате).
// UI states are separate from payment recovery. Never infer "no purchases"
// from a missing token, failed request, or a filtered-out list.
let ordersAccess='pending', ordersOwner=null, ordersGeneration=0, ordersRecoveryOwner;
function ordersTelegramContext(){
  const tg=window.Telegram?.WebApp;
  return !!(tg && (tg.initData || (tg.platform && tg.platform!=='unknown')));
}
function ordersClearPrivate(){
  document.getElementById('kgRecList')?.replaceChildren();
  resetPurchaseFilters();
  state.orders=[];state.ordersLoaded=false;state.currentOrderId=null;
  document.querySelector('#successReceipt .kgGuideReceipt')?.remove();
  const receipt=document.getElementById('orderDetailReceipt');
  if(receipt) receipt.innerHTML='';
  const review=document.getElementById('kgReview');
  if(review){review.hidden=true;review.innerHTML='';}
  if(document.querySelector('.view.active')?.dataset.view==='order-detail'){
    state.navStack=['orders'];
    markActiveTab('orders');
    showView('orders');
  }
}
function ordersTelegramOwner(){
  const tg=window.Telegram?.WebApp;
  if(!tg?.initData)return null;
  let id;
  try{id=JSON.parse(new URLSearchParams(tg.initData).get('user')||'null')?.id;}catch(e){}
  id=id ?? tg.initDataUnsafe?.user?.id;
  return id ? 'tg:'+id : null;
}
async function ordersContext(){
  if(!supabaseClient)return {status:'error'};
  const tgData=getTelegramInitData();
  if(tgData){
    const owner=ordersTelegramOwner();
    return owner?{status:'ready',owner,initData:tgData}:{status:'denied'};
  }
  // A Telegram window with missing/expired initData is not a web guest.
  if(ordersTelegramContext())return {status:'denied'};
  try{
    const {data,error}=await supabaseClient.auth.getSession();
    if(error || !data)return {status:'error'};
    const session=data.session;
    if(!session)return {status:'guest'};
    if(!session.user?.id || !session.access_token)return {status:'denied'};
    return {status:'ready',owner:'web:'+session.user.id,initData:'web:'+session.access_token};
  }catch(e){return {status:'error'};}
}
// Supabase emits auth events after sign-in/out (including cross-tab changes).
// The existing auth code still owns login and logout; this only invalidates
// the private order list and an in-flight order response.
document.addEventListener('DOMContentLoaded',()=>{
  supabaseClient?.auth?.onAuthStateChange?.((event,session)=>{
    if(ordersTelegramContext())return;
    const reloading=typeof onWebProfileAuthChange==='function'&&onWebProfileAuthChange(event,session);
    const next=session?.user?.id ? 'web:'+session.user.id : null;
    ordersRecoveryOwner=next;
    if(ordersOwner===next && ordersOwner!==null)return;
    // There is nothing private to invalidate before the first identity has
    // been resolved. Let an active load finish its own context check.
    if(ordersOwner===null && (state.ordersLoading || event==='INITIAL_SESSION' || event==='TOKEN_REFRESHED'))return;
    ordersGeneration++;ordersOwner=null;ordersClearPrivate();
    state.ordersLoading=false;
    ordersAccess=next?'pending':'guest';
    renderOrders(state.currentOrdersFilter || 'all');renderReviewBanner();
    if(next && !reloading && document.querySelector('.view.active')?.dataset.view==='orders'){
      // Do not reenter the SDK from inside its auth callback/lock.
      const generation=ordersGeneration;
      setTimeout(()=>{if(generation===ordersGeneration&&!state.ordersLoading)loadOrders();},0);
    }
  });
});
async function loadOrders(){
  if(state.ordersLoading)return;
  const generation=++ordersGeneration;
  ordersAccess='pending';state.ordersLoading=true;
  renderOrders(state.currentOrdersFilter || 'all');
  try {
    await waitForTelegramInitDataTg();
    const context=await ordersContext();
    const initData=context.initData;
    if(generation!==ordersGeneration)return;
    if(context.status!=='error')ordersRecoveryOwner=context.status==='ready'?context.owner:null;
    if(context.status!=='ready'){
      ordersOwner=null;ordersClearPrivate();ordersAccess=context.status;
      return;
    }
    if(ordersOwner!==context.owner){ordersClearPrivate();ordersOwner=context.owner;}
    ordersAccess='loading';
    renderOrders(state.currentOrdersFilter || 'all');

    // До 3 попыток: на слабой сети первый запрос к Edge Function часто обрывается
    let data = null, error = null;
    for(let a = 0; a < 3; a++){
      try {
        const res = await invokeFast('get-orders', { body: { init_data: initData } });
        data = res.data; error = res.error;
      } catch(e){ data = null; error = e; }
      // 401 приходит как FunctionsHttpError без тела — повторять бессмысленно, считаем это «unauthorized»
      if(error && error.context && error.context.status === 401){ data = { error: 'unauthorized' }; error = null; }
      if(!error && data && !data.error) break;
      if(data && data.error === 'unauthorized') break;   // initData протух — повтор не поможет
      if(a < 2) await sleepMs(700 * (a + 1));
    }

    // Re-check the same authenticated context after transport. A response
    // that crosses logout/account switch must never be rendered.
    const current=await ordersContext();
    if(generation!==ordersGeneration)return;
    if(current.status!=='error')ordersRecoveryOwner=current.status==='ready'?current.owner:null;
    if(current.status!=='ready'||current.owner!==context.owner){
      ordersOwner=null;ordersClearPrivate();
      ordersAccess=current.status==='ready'?'pending':current.status;
      if(current.status==='ready'&&document.querySelector('.view.active')?.dataset.view==='orders'){
        setTimeout(()=>{if(generation===ordersGeneration&&!state.ordersLoading)loadOrders();},0);
      }
      return;
    }
    if(error || !data || data.error || !Array.isArray(data.orders)){
      console.error('loadOrders error:', error || (data && data.error));
      logClientError('orders_load_failed', (data && data.error) || error);
      ordersAccess=data?.error==='unauthorized'?'denied':'error';
      if(ordersAccess==='denied'){
        ordersClearPrivate();ordersOwner=null;
      }
      if(data && data.error === 'unauthorized'){
        if(!state.ordersLoaded && !state.webLoggedIn) showToast('Сессия устарела. Закройте и откройте приложение заново из бота');
      } else if(!state.ordersLoaded){     // уже показанные заказы не пугаем ошибкой
        showToast('Не удалось загрузить заказы. Пробуем ещё раз…');
        setTimeout(() => { if(!state.ordersLoaded && !state.ordersLoading) loadOrders(); }, 8000);
      }
      return;
    }

    kg.loaded=Date.now();
    kg.loyalty=data.loyalty||null;
    kg.enabled=!!data.gift_enabled;
    kg.reviewNames=data.review_names===true;
    kgProgress();
    document.querySelectorAll('.kgGift').forEach(el=>{
      const prefix=el.id.replace('Gift',''),id=prefix==='item'?state.currentListItem?.id:state.currentCategory;
      const c=productCfgById(id);
      el.hidden=!(kg.enabled&&c?.needsField&&c.usernameFormat.includes('telegram'));
    });
    state.orders = (data?.orders || []).map(row => ({
      gift:!!row.gift,reviewed:!!row.reviewed,completedAt:row.kg_completed_at,
      id: row.id,
      cat: row.category,
      productId: row.product_id || null,
      variantIndex: row.variant_index != null ? Number(row.variant_index) : null,
      qty: row.qty != null ? Number(row.qty) : null,
      glyph: categoryGlyph(row.category),
      title: row.title,
      recipient: row.recipient,
      recipient2: row.recipient2,
      field2Label: row.field2_label,
      price: Number(row.price_rub) || 0,
      kcoinUsed: Number(row.kcoin_used) || 0,
      cashback: Number(row.cashback) || 0,
      promoCode: row.promo_code || null,
      promoDiscountPercent: row.promo_discount_percent != null ? Number(row.promo_discount_percent) : null,
      status: row.status || 'processing',
      // Причина отмены — колонка purchases.cancel_reason (get-orders должен её отдавать)
      cancelReason: String(row.cancel_reason ?? row.cancellation_reason ?? row.admin_note ?? '').trim() || null,
      // Время обработки в минутах: purchases.processing_minutes (в БД заполняется из поставщика/товара, см. processing_time.sql)
      processingMinutes: (row.processing_minutes != null && Number(row.processing_minutes) > 0) ? Number(row.processing_minutes) : null,
      isInvoice: !!(row.invoice_id || row.invoice_code || row.is_invoice || row.source === 'invoice'),
      reviewDismissed: !!row.review_dismissed,
      createdAt: row.created_at,
      date: fmtDateFrom(row.created_at)
    }));
    state.ordersLoaded = true;ordersAccess='ready';
    rvGuidePrompt();
    kgShelf();
  } catch(e){
    if(generation!==ordersGeneration)return;
    ordersAccess='error';
    console.error('loadOrders error:', e);
    showToast('Не удалось загрузить заказы');
  } finally {
    if(generation===ordersGeneration){
      state.ordersLoading=false;
      renderOrders(state.currentOrdersFilter || 'all');
      renderReviewBanner();
    }
  }
}

// В какую вкладку «Мои заказы» попадает заказ.
// Счета — оплаты по счёту, который выставил менеджер (action 'pay' в функции invoice).
// Инструкции — заказы на инструкции из каталога (определяем по категории или по названию из GUIDES).
// Остальное — по category заказа (services / game / key ...).
function orderTab(o){
  const cat = String(o.cat || '').toLowerCase();
  if(o.isInvoice || ['invoice','invoices','custom','offer','bill'].includes(cat)) return 'invoice';
  if(['guide','guides','instruction','instructions'].includes(cat)) return 'guides';
  if(typeof GUIDES !== 'undefined' && Array.isArray(GUIDES) && GUIDES.some(g => g && ((g.productId && g.productId === o.productId) || g.title === o.title))) return 'guides';
  return cat;
}

function ordersEmptyText(filter){
  if(filter === 'guides') return 'Здесь появятся купленные инструкции.';
  if(filter === 'invoice') return 'Здесь появятся оплаченные счета, которые выставил менеджер.';
  return 'Здесь появятся чеки за купленные звёзды, Premium, Robux, ключи и карты.';
}

function resetPurchaseFilters(){
  const query=document.getElementById('kgOrderQuery'),status=document.getElementById('kgOrderStatus');
  if(query)query.value='';
  if(status)status.value='';
  state.currentOrdersFilter='all';
}
function renderRecentOrders(visible){
  const list=document.getElementById('kgRecList');
  if(!list)return;
  list.replaceChildren();
  if(!visible){
    list.textContent=ordersAccess==='ready'?'Здесь появятся чеки покупок.':ordersAccess==='error'?'Не удалось обновить историю.':'';
    return;
  }
  for(const o of state.orders.slice(0,3)){
    const row=document.createElement('button'),meta=orderStatusMeta(o.status);
    row.type='button';
    row.className='kgRecentRow';
    row.innerHTML=orderTileHtml(o)+'<span><b></b><small></small></span><span><b></b><small></small></span>';
    const [info,amount]=Array.from(row.children).slice(-2);
    info.firstChild.textContent=o.title;
    info.lastChild.textContent=o.date;
    amount.firstChild.textContent=rub(Math.max(0,o.price-(o.kcoinUsed||0)));
    if(meta.badgeClass==='cancelled')amount.firstChild.style.textDecoration='line-through';
    amount.lastChild.textContent=meta.label;
    amount.lastChild.className=meta.badgeClass;
    row.onclick=()=>openOrderDetail(o.id);
    list.append(row);
  }
}
function bindPurchaseTools(){
  const el=id=>document.getElementById(id);
  if(!el('kgFind'))return;
  const refresh=()=>renderOrders(state.currentOrdersFilter||'all');
  el('kgOrderQuery').oninput=refresh;
  el('kgOrderStatus').onchange=refresh;
  el('kgReset').onclick=()=>{resetPurchaseFilters();refresh();el('kgOrderQuery').focus()};
  el('kgToOrders').onclick=()=>{resetPurchaseFilters();goTab('orders')};
  el('kgToSupport').onclick=()=>el('linkSupport').click();
  el('kgToTickets').onclick=()=>el('linkMyTickets').click();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',bindPurchaseTools,{once:true});
else bindPurchaseTools();

function renderOrders(filter='all'){
  renderOrderRecovery();
  state.currentOrdersFilter = filter;
  const list = document.getElementById('ordersList');

  // Telegram can also switch identity without a browser auth event.
  if(ordersOwner?.startsWith('tg:') && ordersOwner!==ordersTelegramOwner()){
    ordersGeneration++;ordersOwner=null;ordersRecoveryOwner=ordersTelegramOwner();ordersClearPrivate();
    state.ordersLoading=false;ordersAccess='denied';
  }
  const filterRow=document.getElementById('ordersFilterRow');
  const recovery=document.getElementById('orderRecovery');
  // renderOrderRecovery owns its existing logic. Only mask a recovery from
  // an account different from the most recently confirmed session.
  if(recovery && ordersRecoveryOwner!==undefined){
    const key=checkoutKey();
    if(!ordersRecoveryOwner || key!=='kg:checkout:'+ordersRecoveryOwner)recovery.hidden=true;
  }
  const tools=document.getElementById('kgFind');
  const visible=state.orders.length>0 && ['ready','loading','error'].includes(ordersAccess) && !!ordersOwner;
  if(tools)tools.hidden=!visible;
  renderRecentOrders(visible);
  const confirmedEmpty=ordersAccess==='ready' && state.ordersLoaded && !state.orders.length && !state.ordersLoading;
  if(filterRow){
    const available=new Set(state.orders.map(orderTab));
    const pills=Array.from(document.querySelectorAll('#ordersFilterRow .filter-pill'));
    if(filter!=='all' && (!available.has(filter)||!pills.some(p=>p.dataset.f===filter))) filter='all';
    state.currentOrdersFilter=filter;
    for(const pill of pills){
      const key=pill.dataset.f;
      pill.style.display=key==='all'||available.has(key)?'':'none';
      pill.classList.toggle('active',key===filter);
    }
    filterRow.style.display=ordersAccess==='guest'||!state.orders.length?'none':'';
  }
  function accessState(kind,title,description,login=false,retry=false,catalog=false){
    const actions=(login?'<button type="button" class="btn-primary" id="ordersGuestLogin">Войти</button>':'')+
      (retry?'<button type="button" class="btn-secondary" id="ordersRetry">Повторить</button>':'')+
      (catalog?'<button type="button" class="btn-secondary" id="ordersGoCatalog">В каталог</button>':'');
    list.innerHTML=`<div class="empty-state orders-access-state" data-orders-state="${kind}">${emptyIcon('receipt')}<h3>${title}</h3><p role="status">${description}</p>${actions}</div>`;
    if(login)document.getElementById('ordersGuestLogin')?.addEventListener('click',()=>authUI.open('authStepMain'));
    if(retry)document.getElementById('ordersRetry')?.addEventListener('click',loadOrders);
    if(catalog)document.getElementById('ordersGoCatalog')?.addEventListener('click',()=>goTab('catalog'));
  }
  if(ordersAccess==='guest'){
    accessState('guest','Войдите, чтобы увидеть свои покупки','История покупок, статусы и чеки будут доступны в вашем аккаунте.',true,false,true);
    return;
  }
  if(ordersAccess==='denied'){
    accessState('denied','Не удалось подтвердить вход',ordersTelegramContext()?'Закройте и откройте приложение из Telegram-бота или повторите проверку.':'Войдите в свой аккаунт заново или повторите проверку.',!ordersTelegramContext(),true);
    return;
  }
  if(ordersAccess==='pending'||(ordersAccess==='loading'&&!state.ordersLoaded)){
    accessState('pending','Загружаем чеки…','Загружаем историю покупок.');
    return;
  }
  if(ordersAccess==='error'&&!state.orders.length){
    accessState('error','Не удалось загрузить заказы','История покупок сейчас недоступна. Попробуйте ещё раз.',false,true);
    return;
  }
  if(confirmedEmpty){
    accessState('empty','Пока нет покупок','Здесь появятся ваши заказы и чеки.',false,false,true);
    return;
  }

  const term=(document.getElementById('kgOrderQuery')?.value||'').trim().toLowerCase();
  const status=document.getElementById('kgOrderStatus')?.value||'';
  const filtered=state.orders.filter(o=>
    (filter==='all'||orderTab(o)===filter) &&
    (!status||(orderStatusMeta(o.status).badgeClass||'completed')===status) &&
    (!term||[o.title,orderNumber(o.id),o.id].some(s=>String(s||'').toLowerCase().includes(term))));
  if(tools){
    document.getElementById('kgCount').textContent='Показано '+filtered.length+' из '+state.orders.length;
    document.getElementById('kgReset').hidden=!(term||status||filter!=='all');
  }
  if(filtered.length === 0){
    if(ordersAccess==='error'){
      accessState('error','Не удалось обновить заказы','Повторите загрузку или выберите другой фильтр.',false,true);
      return;
    }
    if(term||status){accessState('empty','Ничего не найдено','Измени запрос или сбрось фильтры.');return}
    list.innerHTML = `<div class="empty-state">${emptyIcon('receipt')}<h3>Пока пусто</h3><p>${ordersEmptyText(filter)}</p></div>`;
    return;
  }
  list.innerHTML = (ordersAccess==='error' ? '<div class="order-loading" role="status">Не удалось обновить. Показаны ранее загруженные заказы.</div>' : '') + '<div class="kgOrderHeading" aria-hidden="true"><span>Товар и номер заказа</span><span>Дата и время</span><span>Статус</span><span>Сумма</span></div>' + filtered.map(o => {
    const meta = orderStatusMeta(o.status);
    const isCancelled = o.status === 'cancelled' || o.status === 'refunded';
    return `
    <div class="order-item${isCancelled ? ' is-cancelled' : ''}" data-order-id="${o.id}" role="button" tabindex="0">
      ${orderTileHtml(o)}
      <div class="meta"><h4>${escapeHtml(o.title)}</h4><span>${orderNumber(o.id)}<i class="kgMobileTime"> · ${o.date}</i></span>${meta.badgeClass==='processing'?`<span>Обычно до ${fmtEtaMinutes(o.processingMinutes||kgEta(o.productId))}</span>`:''}${o.recipient2 ? `<span class="order-item-field2">${extraFieldSummaryLine(o.recipient2, o.field2Label)}</span>` : ''}${isCancelled && o.cancelReason ? `<span class="order-item-reason">Причина: ${escapeHtml(o.cancelReason)}</span>` : ''}</div>
      <time class="kgOrderTime">${o.date}</time><div class="right"><div class="price">${rub(Math.max(0, o.price - (o.kcoinUsed || 0)))}</div><div class="badge ${meta.badgeClass}">${meta.label}</div></div>
      <div class="chevron">›</div>
    </div>
  `;
  }).join('');

  list.querySelectorAll('.order-item').forEach(el => {
    el.addEventListener('click', () => openOrderDetail(el.dataset.orderId));
    el.addEventListener('keydown', e => { if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); openOrderDetail(el.dataset.orderId); } });
  });
}

function filterOrders(f){
  document.querySelectorAll('#ordersFilterRow .filter-pill').forEach(p => p.classList.toggle('active', p.dataset.f===f));
  renderOrders(f);
}

// Полный чек по конкретному заказу — что куплено, номер заказа в Supabase, статус, возврат.
// ИСПРАВЛЕНО (баг: "Итого" в чеке заказа не учитывало списанный KCoin):
// o.price — это цена товара УЖЕ СО СКИДКОЙ по промокоду (именно её присылает
// и сохраняет create-order), но БЕЗ вычета KCoin — KCoin лишь частично
// оплачивает эту сумму. Раньше в "Итого" выводился напрямую o.price, из-за
// чего при одновременном использовании промокода И KCoin сумма в чеке была
// завышена ровно на величину списанного KCoin. Теперь — как и во временном
// чеке при оформлении (см. receiptHTML/rubDue) — "Итого к оплате" считается
// как o.price минус o.kcoinUsed, а сама цена товара (со скидкой, если она
// есть) показывается отдельной строкой "Цена".
async function showPaidGuide(receipt,order){
 if(!receipt||!order?.id||!['processing','completed'].includes(order.status)||orderTab(order)!=='guides')return;
 const box=document.createElement('div');
 box.className='kgGuideReceipt';
 box.setAttribute('aria-live','polite');
 receipt.insertBefore(box,receipt.querySelector(':scope > .repeat-card'));
 const retry=()=>{
  if(!box.isConnected)return;
  const b=document.createElement('button');
  b.type='button';b.className='btn-secondary';b.textContent='Проверить доступ к инструкции';
  b.onclick=load;box.replaceChildren(b)
 };
 async function load(){
  box.textContent='Получаем инструкцию…';
  try{
   const ctx=await ordersContext();
   if(ctx.status!=='ready'||!box.isConnected){box.replaceChildren();return}
   const token=getTelegramInitData()?(await kgAdminGate.identity()||ctx.initData):ctx.initData;
   const {data,error}=await invokeRegion('get-profile',{body:{init_data:token,guide_order:order.id}});
   const current=await ordersContext();
   if(!box.isConnected||current.status!=='ready'||ctx.owner!==current.owner){box.replaceChildren();return}
   if(error||!Array.isArray(data?.guide_links))return retry();
   const links=[];
   for(const raw of data.guide_links.slice(0,10)){
    let url;try{url=new URL(raw)}catch{continue}
    if(url.protocol!=='https:'||url.username||url.password)continue;
    const a=document.createElement('a');
    a.className='btn-primary';a.href=url.href;a.target='_blank';a.rel='noopener noreferrer';
    a.textContent='Открыть инструкцию'+(links.length?' · '+(links.length+1):'');
    links.push(a)
   }
   if(!links.length)return retry();
   box.replaceChildren(...links)
  }catch{retry()}
 }
 await load()
}

function orderReceiptHTML(o){
  const meta = orderStatusMeta(o.status);
  const rubDue = Math.max(0, o.price - (o.kcoinUsed || 0));
  const isCancelled = o.status === 'cancelled' || o.status === 'refunded';
  const kind = isCancelled ? 'cancelled' : (o.status === 'completed' ? 'ok' : 'processing');
  // Время обработки: у заказа своё (поставщик > товар), иначе общее по умолчанию
  const etaMin = o.processingMinutes || kgEta(o.productId);
  const overdue = o.createdAt && (Date.now() - new Date(o.createdAt).getTime()) > etaMin * 60000;
  const etaSub = overdue ? 'Дольше обычного · напишите в поддержку' : 'Обычно до ' + fmtEtaMinutes(etaMin);
  const ICONS = {
    ok: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    cancelled: '<path d="M6 6l12 12M18 6L6 18"/>',
    processing: '<path d="M12 3a9 9 0 1 0 9 9"/>'
  };
  const TEXT = {
    ok:         ['Заказ выполнен', o.completedAt&&o.createdAt?'Время выполнения · '+(Date.parse(o.completedAt)-Date.parse(o.createdAt)<60000?'меньше минуты':fmtEtaMinutes(Math.ceil((Date.parse(o.completedAt)-Date.parse(o.createdAt))/60000))):'Оплачено'],
    cancelled:  ['Заказ отменён',       'Средства возвращены'],
    processing: ['Заказ обрабатывается', etaSub]
  }[kind];
  const statusBox = `
    <div class="status-box is-${kind === 'ok' ? 'ok' : kind}" role="status">
      <div class="status-head">
        <span class="status-ico" aria-hidden="true"><svg class="${kind === 'processing' ? 'spin' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${ICONS[kind]}</svg></span>
        <div><div class="status-title">${TEXT[0]}</div><div class="status-sub">${TEXT[1]}</div></div>
      </div>
      ${isCancelled ? `<div class="status-reason">
        <span class="lbl">Причина отмены</span>
        ${o.cancelReason ? `<p>${escapeHtml(o.cancelReason)}</p>` : `<p class="empty">Причина не указана. Если остались вопросы — напишите в поддержку.</p>`}
      </div>` : ''}
    </div>`;
  return `
    <div class="rmain">
    <div class="rhead">
      ${receiptMedalHTML(o, kind)}
      <div class="k">KitsaiGG</div>
      <div class="id">чек № ${orderNumber(o.id)} · ${o.date}</div>
    </div>
    ${statusBox}
    <div class="receipt-row"><span>ID заказа</span><span class="fill"></span><span class="value copy-id" data-copy="${o.id}" title="Нажмите, чтобы скопировать">${o.id}</span></div>
    <div class="receipt-row"><span>Товар</span><span class="fill"></span><span class="value">${o.title}</span></div>
    ${o.recipient ? `<div class="receipt-row"><span>${o.gift?"🎁 Подарок для":"Получатель"}</span><span class="fill"></span><span class="value">${escapeHtml(o.recipient)}</span></div>` : ''}
    ${extraFieldRowsHtml(o.recipient2, o.field2Label)}
    ${(o.promoCode || o.kcoinUsed>0) ? `<div class="receipt-row"><span>Цена</span><span class="fill"></span><span class="value">${rub(o.price)}</span></div>` : ''}
    ${o.promoCode ? `<div class="receipt-row"><span>Промокод ${o.promoCode}</span><span class="fill"></span><span class="value" style="color:var(--green)">− ${o.promoDiscountPercent}%</span></div>` : ''}
    ${o.kcoinUsed>0 ? `<div class="receipt-row"><span>Оплачено KCoin</span><span class="fill"></span><span class="value" style="color:var(--gold)">− ${o.kcoinUsed.toLocaleString('ru-RU')} KC</span></div>` : ''}
    ${o.cashback>0 ? `<div class="receipt-row"><span>Начислен кэшбек</span><span class="fill"></span><span class="value" style="color:var(--green)">+ ${o.cashback.toLocaleString('ru-RU')} KC</span></div>` : ''}
    </div>
    <div class="rstub">
      <div class="rtotal${isCancelled ? ' is-void' : ''}"><span class="lbl">Итого к оплате</span><span class="val">${rub(rubDue)}</span></div>
      ${barcodeHTML(orderNumber(o.id))}
    </div>
    ${repeatCardHtml(o)}
  `;
}

// Карточка «Повторить заказ»: общая для чека из истории и экрана успеха
function repeatCardHtml(o){
  if(!o.productId || !PRODUCTS_BY_ID[o.productId]) return '';
  return `<div style="padding:14px 4px 0;"><button class="repeat-card" type="button">
      <span class="rc-ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 2l4 4-4 4"/><path d="M3 11V9a3 3 0 0 1 3-3h15"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v2a3 3 0 0 1-3 3H3"/></svg></span>
      <span class="rc-txt"><b>Повторить заказ</b><small>Тот же товар, номинал и получатель</small></span>
      <span class="rc-go" aria-hidden="true">›</span>
    </button></div>`;
}

function openOrderDetail(id){
  const order = state.orders.find(o => String(o.id) === String(id));
  if(!order) return;
  state.currentOrderId = order.id;
  kgReview(order);
  document.getElementById('orderDetailReceipt').innerHTML = orderReceiptHTML(order);
  void showPaidGuide(document.getElementById('orderDetailReceipt'),order);
  const rb = document.querySelector('#orderDetailReceipt .repeat-card');
  if(rb) rb.addEventListener('click', () => repeatOrder(order));
  pushView('order-detail', {sub:true, title:'Чек заказа'});
}

// Доп. поля заказа: recipient2 и field2Label склеены переносом строки.
// Сопоставляем по подписи (порядок полей у товара мог измениться), иначе по номеру.
function fillExtraFields2(ref, o){
  if(!o.recipient2) return;
  const prefix = { 'more-item':'premium', 'list-item':'item', 'rate':'rate' }[ref.type];
  const wrap = prefix && document.getElementById(prefix + 'FieldWrap2');
  if(!wrap) return;
  const values = String(o.recipient2).split('\n');
  const labels = String(o.field2Label || '').split('\n').map(s => s.trim());
  wrap.querySelectorAll('.field').forEach((field, i) => {
    const label = field.querySelector('label')?.textContent.trim();
    const found = labels.indexOf(label);
    const value = (values[found >= 0 ? found : i] || '').trim();
    if(!value) return;
    const input = field.querySelector('input');
    if(input){
      input.value = value;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      return;
    }
    const opt = Array.from(field.querySelectorAll('.kg-select-option')).find(el => el.dataset.value === value);
    if(opt) opt.click();
  });
}

// «Повторить заказ»: открываем тот же товар и подставляем номинал и получателя из прошлого заказа
function repeatOrder(o){
  const ref = o.productId ? PRODUCTS_BY_ID[o.productId] : null;
  if(!ref){ showToast('Этот товар больше недоступен'); return; }
  if(o.gift&&(!kg.enabled||!productCfgById(o.productId)?.usernameFormat?.includes('telegram'))){showToast('Повтор подарка временно недоступен');return}
  openCatalogItem(ref);
  setTimeout(() => {
    try {
      let chipsSel = null, userSel = null;
      if(ref.type === 'more-item'){ chipsSel = '#premiumChips .chip'; userSel = '#premiumUsername'; }
      else if(ref.type === 'list-item'){ chipsSel = '#itemVariants .chip'; userSel = '#itemUsername'; }
      else if(ref.type === 'rate'){ userSel = '#rateUsername'; }
      if(chipsSel && o.variantIndex != null){
        // После сортировки номиналов позиция на экране может отличаться от индекса в заказе.
        const chip = Array.from(document.querySelectorAll(chipsSel)).find(el=>el.dataset.variantIndex===String(o.variantIndex));
        if(chip && !chip.classList.contains('notify')) chip.click();
      }
      if(o.gift&&userSel){
        const giftBox=kgBy(userSel.slice(1).replace('Username','Gift'));
        if(!giftBox.hidden)giftBox.querySelector('input').checked=true;
      }
      if(userSel && o.recipient){
        const inp = document.querySelector(userSel);
        if(inp){ inp.value = o.recipient; inp.dispatchEvent(new Event('input', { bubbles: true })); }
      }
      fillExtraFields2(ref, o);
    } catch(e){ console.warn('repeatOrder prefill', e); }
  }, 180);
}

// Копирует текст в буфер обмена (с фолбэком для окружений без navigator.clipboard,
// например старых WebView в Telegram Desktop) и показывает тост об успехе.
// Копирует текст в буфer обмена. Сначала пробуем современный
// navigator.clipboard.writeText, а при ЛЮБОЙ его ошибке — не только когда
// API вообще недоступен, но и когда браузер его заблокировал через
// Permissions-Policy (см. NotAllowedError: "The Clipboard API has been
// blocked because of a permissions policy...", типично для встроенного
// Telegram WebView) — откатываемся на textarea + execCommand('copy').
// Раньше этот откат делался только когда navigator.clipboard вообще
// отсутствовал; если же он существовал, но был заблокирован политикой,
// writeText сразу падал в catch и копирование просто не происходило.
function legacyCopy(text){
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.focus();
  ta.select();
  const ok = document.execCommand('copy');
  document.body.removeChild(ta);
  if(!ok) throw new Error('execCommand copy failed');
}

async function copyToClipboard(text, successMessage = 'Скопировано'){
  try {
    if(navigator.clipboard && window.isSecureContext){
      await navigator.clipboard.writeText(text);
    } else {
      legacyCopy(text);
    }
    showToast(successMessage);
  } catch(e){
    console.warn('navigator.clipboard недоступен/заблокирован, пробуем execCommand:', e);
    try {
      legacyCopy(text);
      showToast(successMessage);
    } catch(e2){
      console.error('copyToClipboard error:', e2);
      showToast('Не удалось скопировать');
    }
  }
}

