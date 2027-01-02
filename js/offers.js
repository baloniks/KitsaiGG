// Кэш предложений (stale-while-revalidate).
// Карточка ВСЕГДА рисуется сразу из кэша (даже если он устарел), а свежие данные подтягиваются
// в фоне и перерисовывают карточку только если что-то изменилось. Кэш хранится и между запусками.

// A pause is a mask over the original indices. Never rewrite prices or provider caches.
const storePauses=(()=>{
 let snapshot={shop:false,alt:false,blocked:[],mixed:[]},pending=null,installed=false;
 // A previously confirmed pause survives a temporary connectivity failure.
 try{
  const saved=JSON.parse(localStorage.getItem('kg.store.pauses.v1'));
  if(saved&&typeof saved.shop==='boolean'&&typeof saved.alt==='boolean'&&Array.isArray(saved.blocked)&&Array.isArray(saved.mixed)){
   snapshot=saved;installed=true
  }
 }catch{}
 const standard=id=>snapshot.shop||snapshot.blocked.includes(id);
 const alternate=()=>snapshot.shop||snapshot.alt;
 const affected=id=>standard(id)||snapshot.mixed.includes(id);
 const stopped=p=>!!p&&(p.offer_provider==='alt'?alternate():standard(p.product_id));
 function visible(id,cfg,v,i,map){
  if(!affected(id))return true;
  if(!alternate()&&map?.[i]?.some(o=>Number(o.price_usd)>0))return true;
  return !standard(id)&&variantPrice(v)>0&&stdOfferAvailable(cfg.stockInfo,i)
 }
 function unavailable(id,map){
  if(!affected(id))return false;
  const cfg=productCfgById(id),variants=cfg?.plans||cfg?.variants;
  if(!Array.isArray(variants)||!variants.length)return standard(id);
  const offers=map??catalogOfferMap(id);
  return !variants.some((v,i)=>visible(id,cfg,v,i,offers))
 }
 function detail(name,id,map){
  const page=document.querySelector('.view[data-view="'+name+'"]');
  if(page)page.classList.toggle('pausedProduct',unavailable(id,map))
 }
 function redraw(){
  catalogPriceRevision++;kg.sig='';
  renderCatalogView();
  if(document.getElementById('homeSaved')?.open)homeRenderSaved();
  const name=document.querySelector('.view.active')?.dataset.view;
  if(name==='list-product'&&LIST_CONFIG[state.currentCategory])renderListProduct(state.currentCategory);
  if(name==='item-detail'&&state.currentListItem){
   if(state.itemVariantSelected!=null&&state.itemOfferId==null&&!standard(state.currentListItem.id))state.itemOfferId='std';
   const item=state.currentListItem;
   if(state.itemVariantSelected!=null&&stopped({product_id:item.id,offer_provider:state.itemOfferId&&state.itemOfferId!=='std'?'alt':'std'})){
    state.itemVariantSelected=null;state.itemOfferId=null;showToast('Предложение отключено. Выбери заново.')
   }
   renderItemChips(item);renderItemOffers(item);updateItemSummary()
  }
  if(name==='premium-product'&&MORE_ITEM_CONFIG[state.currentCategory]){
   const cfg=MORE_ITEM_CONFIG[state.currentCategory];
   if(state.premiumSelected!=null&&state.premiumOfferId==null&&!standard(state.currentCategory))state.premiumOfferId='std';
   if(state.premiumSelected!=null&&stopped({product_id:state.currentCategory,offer_provider:state.premiumOfferId&&state.premiumOfferId!=='std'?'alt':'std'})){
    state.premiumSelected=null;state.premiumOfferId=null;showToast('Предложение отключено. Выбери заново.')
   }
   renderPremiumChips(cfg);renderPremiumOffers(cfg);updatePremiumSummary()
  }
  if(name==='guide-detail')detail(name,state.currentGuide?.productId);
  if(name==='offer-detail')detail(name,state.currentOffer?.productId);
  if(name==='rate-product')detail(name,state.currentCategory);
  if(name==='checkout'&&stopped(state.pendingPurchase)&&!state.pendingPurchase?.submitting&&!state.pendingPurchase?.checkoutPaid&&!checkoutPending()){
   goBack();showToast('Предложение отключено. Выбери заново.')
  }
 }
 async function fetchState(){
  if(!supabaseClient?.rpc)return true;
  const controller=globalThis.AbortController?new AbortController():null,timer=setTimeout(()=>controller?.abort(),4000);
  try{
   const request=supabaseClient.rpc('kg_store_pauses_v1');
   const {data,error}=await (controller&&request.abortSignal?request.abortSignal(controller.signal):request);
   if(error||typeof data?.shop!=='boolean'||typeof data.alt!=='boolean'||!Array.isArray(data.blocked)||!Array.isArray(data.mixed))return !installed;
   installed=true;
   const next={shop:data.shop,alt:data.alt,blocked:data.blocked,mixed:data.mixed};
   if(JSON.stringify(next)!==JSON.stringify(snapshot)){
    snapshot=next;
    try{localStorage.setItem('kg.store.pauses.v1',JSON.stringify(next))}catch{}
    if(PRODUCTS_LOADED||CATALOG_ITEMS.length){
     redraw();
     if(!alternate())prefetchCatalogOffers().then(()=>renderCatalogView()).catch(()=>{})
    }
   }
   return true
  }catch{return !installed}finally{clearTimeout(timer)}
 }
 function refresh(){
  if(!pending)pending=fetchState().finally(()=>{pending=null});
  return pending
 }
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh()});
 window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
 return {standard,alternate,affected,visible,unavailable,stopped,detail,refresh}
})();

const OFFER_LS_KEY = 'mo_v2';
const OFFER_TTL_MS = 60_000;
const OFFER_CACHE = (() => {   // product_id -> { t, map }
  try { return JSON.parse(localStorage.getItem(OFFER_LS_KEY) || '{}') || {}; } catch(e){ return {}; }
})();
const OFFER_INFLIGHT = {};     // product_id -> Promise (параллельные запросы не дублируются)
function saveOfferCache(){ try { localStorage.setItem(OFFER_LS_KEY, JSON.stringify(OFFER_CACHE)); } catch(e){} }
function peekOfferMap(productId){ const c = OFFER_CACHE[productId]; return c ? c.map : null; }   // любой возраст
function offerCacheFresh(productId){ const c = OFFER_CACHE[productId]; return !!c && Date.now() - c.t < OFFER_TTL_MS; }
// Не даём карточке висеть скрытой, если ответ завис: через 4 с показываем как есть
function offersWithTimeout(p){
  return Promise.race([p, new Promise(res => setTimeout(() => res({}), 4000))]);
}
// ---- Объединение одинаковых объявлений ----
// В таблице market_offers у объявлений можно указать group_id: объявления с одинаковым group_id
// (в рамках одного номинала) показываются клиенту ОДНОЙ строкой. Главное объявление задаётся
// is_primary = true (если не задано, берётся самое дешёвое), название строки — group_title.
// Данные групп отдаёт RPC market_offer_groups(). Если его нет или он упал, объединения просто не будет.
let OFFER_GROUPS = { t: 0, map: {}, p: null };
function fetchOfferGroups(){
  if(Date.now() - OFFER_GROUPS.t < OFFER_TTL_MS) return Promise.resolve(OFFER_GROUPS.map);
  if(OFFER_GROUPS.p) return OFFER_GROUPS.p;
  if(!supabaseClient) return Promise.resolve(OFFER_GROUPS.map);
  OFFER_GROUPS.p = (async () => {
    try {
      const { data, error } = await supabaseClient.rpc('market_offer_groups');
      if(error) throw error;
      const m = {};
      (data || []).forEach(g => { if(g.listing_id != null && g.group_id != null && String(g.group_id) !== '') m[String(g.listing_id)] = g; });
      OFFER_GROUPS.map = m;
    } catch(e){ console.warn('market_offer_groups', e); }
    OFFER_GROUPS.t = Date.now();   // и при ошибке ждём TTL, чтобы не долбить сервер
    OFFER_GROUPS.p = null;
    return OFFER_GROUPS.map;
  })();
  return OFFER_GROUPS.p;
}
function mergeOfferRows(rows, groups){
  const out = [], buckets = {};
  rows.forEach(r => {
    const g = groups && groups[String(r.listing_id)];
    if(!g){ out.push(r); return; }
    const key = r.variant_index + ':' + g.group_id;
    if(!buckets[key]){ buckets[key] = []; out.push({ __bucket: key }); }
    buckets[key].push({ r, g });
  });
  return out.map(x => {
    if(!x.__bucket) return x;
    const list = buckets[x.__bucket];
    const main = list.find(e => e.g.is_primary) ||
                 list.slice().sort((a, b) => Number(a.r.price_usd) - Number(b.r.price_usd))[0];
    const titled = main.g.group_title ? main : list.find(e => e.g.group_title);
    return Object.assign({}, main.r, {
      offer_title: titled ? String(titled.g.group_title) : null,
      merged_ids: list.map(e => Number(e.r.listing_id)).filter(id => id !== Number(main.r.listing_id))
    });
  });
}
// Свежие данные: из кэша, если он свежий, иначе запрос в сеть
function fetchOfferMap(productId){
  if(offerCacheFresh(productId)) return Promise.resolve(OFFER_CACHE[productId].map);
  if(OFFER_INFLIGHT[productId]) return OFFER_INFLIGHT[productId];
  const pr = (async () => {
    const stale = peekOfferMap(productId);
    if(!supabaseClient) return stale || {};
    try {
      const [{ data, error }, groups] = await Promise.all([
        supabaseClient.rpc('market_offers_public', { p_product_id: productId, p_variant_index: null }),
        fetchOfferGroups()
      ]);
      if(error) throw error;
      const map = {};
      mergeOfferRows(data || [], groups).forEach(r => { (map[r.variant_index] = map[r.variant_index] || []).push(r); });
      catalogPriceRevision++;
      OFFER_CACHE[productId] = { t: Date.now(), map };   // кэшируем только успешный ответ
      saveOfferCache();
      return map;
    } catch(e){ console.warn('market_offers_public', e); return stale || {}; }
  })().finally(() => { delete OFFER_INFLIGHT[productId]; });
  OFFER_INFLIGHT[productId] = pr;
  return pr;
}
// Фоновое обновление: onChange вызывается, только если данные реально изменились
function revalidateOffers(productId, shown, onChange){
  if(offerCacheFresh(productId)) return;
  fetchOfferMap(productId).then(m => {
    if(JSON.stringify(m) !== JSON.stringify(shown)) onChange(m);
  });
}
// Для каталога нужны только цены и наличие. Карточки читают исключительно
// полный OFFER_CACHE, чтобы сокращённые строки не попали в выбор поставщика.
const CATALOG_OFFERS_KEY = 'kg_catalog_offers_v1';
const catalogOffers = (() => {
  try { return JSON.parse(localStorage.getItem(CATALOG_OFFERS_KEY) || '{}') || {}; }
  catch(_) { return {}; }
})();
function catalogOfferEntry(id){
  const full = OFFER_CACHE[id], summary = catalogOffers[id];
  return !summary || (full && full.t >= summary.t) ? full : summary;
}
function catalogOfferMap(id){
  return storePauses.alternate()?{}:catalogOfferEntry(id)?.map;
}
function catalogNeedsOffers(variants, stock){
  if(!variants?.length) return false;
  // minVariantPrice, kgDiscount и catalogEntryOut — три потребителя на витрине.
  return variants.some(v => variantPrice(v) <= 0 || Number(v.old_price) > variantPrice(v))
    || variants.every((_,i) => isOutOfStock(stock,i));
}
function catalogOfferIds(){
  const ids = new Set();
  for(const [id,cfg] of Object.entries(MORE_ITEM_CONFIG)){
    if(storePauses.standard(id)||catalogNeedsOffers(cfg.plans,cfg.stockInfo)) ids.add(id);
  }
  for(const list of Object.values(LIST_CONFIG)){
    for(const item of list.items || []){
      if(item.id && (storePauses.standard(item.id)||catalogNeedsOffers(item.variants,item.stockInfo))) ids.add(item.id);
    }
  }
  return [...ids];
}

async function fetchCatalogOffers(ids){
  const started = Date.now();
  let fallback = ids;
  try {
    const [{data,error},groups] = await Promise.all([
      supabaseClient.rpc('catalog_offer_prices_v1',{p_product_ids:ids}),
      fetchOfferGroups()
    ]);
    if(error || !data) throw error || new Error('empty catalog response');
    fallback = [];
    for(const id of ids){
      const rows = data[id];
      if(!Array.isArray(rows) || rows.some(r => r?.variant_index == null || r.price_usd == null)){
        fallback.push(id);
        continue;
      }
      const map = {};
      for(const row of mergeOfferRows(rows,groups)){
        (map[row.variant_index] ||= []).push(row);
      }
      catalogPriceRevision++;
      catalogOffers[id] = {t:started,map};
    }
    try { localStorage.setItem(CATALOG_OFFERS_KEY, JSON.stringify(catalogOffers)); } catch(_) {}
  } catch(e){
    console.warn('catalog_offer_prices_v1',e);
    fallback = ids;
  }
  // Совместимость до установки SQL и при частичном ответе.
  const queue = fallback.slice();
  await Promise.all(Array.from({length:Math.min(window.__LITE ? 2 : 6,queue.length)},async()=>{
    while(queue.length) await fetchOfferMap(queue.shift());
  }));
}

async function prefetchCatalogOffers(){
  if(storePauses.alternate())return;
  const ids = catalogOfferIds().filter(id => {
    const entry = catalogOfferEntry(id);
    return !entry || Date.now() - entry.t >= OFFER_TTL_MS;
  });
  if(!ids.length) return;
  const refresh = (async()=>{
    for(let i=0; i<ids.length; i+=64) await fetchCatalogOffers(ids.slice(i,i+64));
  })();
  const ready = ids.every(id => catalogOfferMap(id));
  if(!ready){
    const done = await Promise.race([refresh.then(()=>true), sleepMs(3000)]);
    if(done) return;
  }
  // Если уже показали кеш или истекло ожидание, обновляем витрину по готовности.
  refresh.then(()=>renderCatalogView()).catch(e=>console.warn('catalog offers',e));
}

// Все предложения выбранного номинала по возрастанию цены: альтернативные + стандартное, если оно доступно
function offersForVariant(item, i){
  if(storePauses.alternate())return [];
  const list = ((state.itemOfferMap || {})[i] || []).map(o => ({
    id: String(o.listing_id), provider: 'alt', price: Number(o.price_usd),
    stab: o.stability == null ? null : Number(o.stability), sec: o.delivery_seconds,
    note: o.note == null ? null : String(o.note),
    title: o.offer_title || null,
  }));
  if(!list.length) return [];   // альтернативных нет: выбирать нечего, покупка как раньше
  const v = item.variants[i];
  if(!storePauses.standard(item.id) && v && variantPrice(v) > 0 && stdOfferAvailable(item.stockInfo, i)){
    list.push({ id: 'std', provider: 'std', price: variantPrice(v), stab: null, sec: null });
  }
  return list.sort((a, b) => a.price - b.price);
}
function selectedOffer(item){
  if(!item || !item.variants || state.itemVariantSelected == null) return null;
  return offersForVariant(item, state.itemVariantSelected).find(o => o.id === String(state.itemOfferId)) || null;
}
// Подпись справа в строке предложения. Берётся из market_offers.offer_note:
// NULL -> стандартный текст, '' (пустая строка) -> ничего не показывать, иначе свой текст.
// В тексте можно писать {sec} (скорость) и {stab} (процент успешных выдач).
function offerMetaText(o){
  if(o.provider === 'std') return '';
  if(o.note != null){
    return escapeHtml(String(o.note)
      .split('{sec}').join(fmtOfferSec(o.sec) || '—')
      .split('{stab}').join(fmtOfferStab(o.stab)));
  }
  if(o.stab == null && o.sec == null) return '⚡ автоматическая выдача';
  return '⚡ ' + (fmtOfferSec(o.sec) || '—') + ' · ✅ ' + fmtOfferStab(o.stab) + ' выдач';
}
// Подпись предложения: части, разделённые «·», «|» или переносом, идут отдельными строками:
// первая — крупнее, остальные — приглушённые. Без текста остаётся «автовыдача».
function offerMetaHtml(meta){
  const parts = String(meta || '').replace(/⚡\uFE0F?/g, '').split(/·|\||\n|\\n/).map(s => s.trim()).filter(Boolean);
  if(!parts.length) parts.push('автовыдача');
  return `<span class="om">${parts.map((s, i) => `<span class="${i ? 'om-sub' : 'om-main'}">${s}</span>`).join('')}</span>`;
}
function fmtOfferSec(s){ return s == null ? '' : (s < 60 ? '~' + s + ' с' : '~' + Math.round(s / 60) + ' мин'); }
function fmtOfferStab(s){ return s == null ? 'нет данных' : (Math.round(s * 10) / 10) + '%'; }

// ---- Страницы ----
// Если элементов больше, чем помещается в PAGE_ROWS строк, лишние прячутся и под списком появляется переключатель страниц.
// Страница запоминается по ключу (товар/номинал): перерисовка из-за пришедших предложений её не сбрасывает.
const PAGE_ROWS = 6;
const PAGER_STATE = {};   // id контейнера -> { key, page }
function clearGridPager(container){
  const old = document.getElementById(container.id + 'Pager');
  if(old) old.remove();
}
function chipsPerPage(grid){
  var long = !!grid.querySelector('.chip .amt.long'), cols = long ? 2 : 3;
  // на ПК-сайте плитки в 4 колонки (3 при ширине до 1000px) — страница должна заканчиваться полной строкой
  if(document.documentElement.classList.contains('web') && window.matchMedia('(min-width:860px)').matches && !long){
    cols = window.matchMedia('(max-width:1000px)').matches ? 3 : 4;
  }
  return PAGE_ROWS * cols;
}   // 2 колонки, если есть длинные названия (см. CSS)
function applyPager(container, itemSel, perPage, key, mode){
  clearGridPager(container);
  const items = Array.from(container.querySelectorAll(itemSel));
  const pages = Math.ceil(items.length / perPage);
  if(pages <= 1){ delete PAGER_STATE[container.id]; return; }
  let st = PAGER_STATE[container.id];
  if(!st || st.key !== key) st = PAGER_STATE[container.id] = { key, page: 0 };
  if(st.page >= pages) st.page = pages - 1;
  const pager = document.createElement('div');
  pager.id = container.id + 'Pager';
  pager.className = 'grid-pager';
  pager.innerHTML = '<button type="button" data-d="-1" aria-label="Назад">‹</button><span class="pg"></span><button type="button" data-d="1" aria-label="Вперёд">›</button>';
  const prev = pager.querySelector('[data-d="-1"]'), next = pager.querySelector('[data-d="1"]'), label = pager.querySelector('.pg');
  const show = () => {
    items.forEach((el, k) => { el.style.display = Math.floor(k / perPage) === st.page ? '' : 'none'; });
    prev.disabled = st.page <= 0;
    next.disabled = st.page >= pages - 1;
    label.textContent = (st.page + 1) + ' / ' + pages;
  };
  pager.addEventListener('click', e => {
    const b = e.target.closest('button');
    if(!b || b.disabled) return;
    st.page = Math.max(0, Math.min(pages - 1, st.page + Number(b.dataset.d)));
    show();
  });
  if(mode === 'inside') container.appendChild(pager); else container.insertAdjacentElement('afterend', pager);
  show();
}

