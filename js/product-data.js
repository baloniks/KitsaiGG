function stockLabelFor(info, i){
  if(!info || !info.updated_at) return '';
  if(Date.now() - new Date(info.updated_at).getTime() > 3*60*60*1000) return '';
  const n = (info.variants || [])[i];
  if(n == null) return '';
  if(n <= 0) return 'Нет в наличии';
  if(n >= 100) return 'В наличии: 100+';
  return 'В наличии: ' + n;
}
// Остаток для товара type='rate' (stock_info.variants[0]); null, если данных нет или они старше 3 часов.
function rateStockN(cfg){
  const info = cfg && cfg.stockInfo;
  if(!info || !info.updated_at) return null;
  if(Date.now() - new Date(info.updated_at).getTime() > 3*60*60*1000) return null;
  const n = (info.variants || [])[0];
  return n == null || !Number.isFinite(Number(n)) ? null : Number(n);
}
function rateOutOfStock(cfg){ const n = rateStockN(cfg); return n != null && n <= 0; }
// Максимум количества: меньшее из max_qty товара и остатка у поставщика.
function rateMaxQty(cfg){
  let m = cfg.maxQty || Infinity;
  const n = rateStockN(cfg);
  if(n != null && n > 0) m = Math.min(m, n);
  return m;
}
// «Нет в наличии» в ленте: у всех номиналов нет стандартного остатка и нет альтернативных предложений.
function listItemAllStdOut(item){
  if(!item) return false;
  if(item.variants && item.variants.length) return item.variants.every((v, i) => isOutOfStock(item.stockInfo, i));
  return isOutOfStock(item.stockInfo, 0);
}
// У всех тарифов стандартный остаток нулевой (альтернативных предложений здесь не учитываем).
function moreItemAllStdOut(cfg){
  return !!cfg && cfg.plans.length > 0 && cfg.plans.every((p, i) => isOutOfStock(cfg.stockInfo, i));
}
// Есть ли у какого-нибудь из n номиналов предложение другого поставщика. null — данных о предложениях нет.
function anyAltOffer(id, n){
  const offers = catalogOfferMap(id);
  if(!offers) return null;
  for(let i = 0; i < n; i++){ if((offers[i] || []).length) return true; }
  return false;
}
function catalogEntryOut(entry){
  const id=kgId(entry);
  if(storePauses.affected(id))return storePauses.unavailable(id);
  if(entry.type === 'rate') return rateOutOfStock(RATE_CONFIG[entry.key]);
  if(entry.type === 'more-item'){
    const cfg = MORE_ITEM_CONFIG[entry.key];
    if(!moreItemAllStdOut(cfg)) return false;
    // «Нет в наличии» только если и у других поставщиков предложений нет (null — не знаем, не затемняем)
    return anyAltOffer(entry.key, cfg.plans.length) === false;
  }
  if(entry.type === 'list-item'){
    const item = LIST_CONFIG[entry.listKey]?.items.find(i => i.id === entry.itemId);
    if(!item || !listItemAllStdOut(item)) return false;
    const n = (item.variants && item.variants.length) || 1;
    // не знаем про альтернативные предложения (null) — не затемняем
    return anyAltOffer(item.id, n) === false;
  }
  return false;
}
function emptyIcon(icon, tone){
  return '<div class="empty-ico">' + tileHtml('icon:' + icon, '', tone || 'blue', 60) + '</div>';
}
function hourglassLoader(){
  return '<div class="hg-wrap" role="img" aria-label="Загрузка"><div class="tile tone-blue">' +
    '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      '<path d="M6 3h12M6 21h12M7 3v3.5c0 1.3.6 2.5 1.7 3.3L12 12l-3.3 2.2A4 4 0 0 0 7 17.5V21M17 3v3.5c0 1.3-.6 2.5-1.7 3.3L12 12l3.3 2.2A4 4 0 0 1 17 17.5V21"/>' +
      '<path class="hg-sand hg-top" d="M9 6h6l-3 4.5z"/>' +
      '<path class="hg-stream" d="M12 11.5v6"/>' +
      '<path class="hg-sand hg-bot" d="M9 18h6l-3-4.5z"/>' +
    '</svg></div></div>';
}
const PRODUCTS_CACHE_KEY = 'products_cache_v1';
// На диске храним точный текст карточки с сервера. Остатки приходят при каждом запросе.
function decodeCatalogItems(items, previous = []){
  if(!Array.isArray(items)) throw Error('bad_catalog_items');
  const saved = new Map(previous.map(([id,,text]) => [id,text]));
  const seen = new Set();
  const rows = [], full = [];
  for(const entry of items){
    if(!Array.isArray(entry) || entry.length !== 3) throw Error('bad_catalog_entry');
    const [id, stock, body] = entry;
    const text = body === null ? saved.get(id) : body;
    if(typeof id !== 'string' || !id || seen.has(id) || typeof text !== 'string') throw Error('bad_catalog_id');
    const row = JSON.parse(text);
    if(row?.id !== id || row.active !== true) throw Error('bad_catalog_row');
    row.stock_info = stock;
    seen.add(id);
    rows.push(row);
    full.push([id, stock, text]);
  }
  return {rows, items:full};
}

function readProductsCache(){
  try {
    const c = JSON.parse(localStorage.getItem(PRODUCTS_CACHE_KEY) || 'null');
    if(c?.items?.length) return {...decodeCatalogItems(c.items), merges:c.merges || {}};
    if(c && Array.isArray(c.rows) && c.rows.length) return c;
  } catch(e){}
  return null;
}
function saveProductsCache({rows, merges, items}){
  try {
    localStorage.setItem(PRODUCTS_CACHE_KEY, JSON.stringify({t:Date.now(),merges,...(items ? {items} : {rows})}));
  } catch(e){}
}

async function catalogVersions(items){
  if(!items?.length) return {};
  const encoder = new TextEncoder();
  const versions = await Promise.all(items.map(async ([id,,text])=>{
    const hash = await crypto.subtle.digest('SHA-256', encoder.encode(text));
    return [id,btoa(String.fromCharCode(...new Uint8Array(hash)))];
  }));
  return Object.fromEntries(versions);
}

async function fetchCatalogDelta(cached){
  const known = await catalogVersions(cached?.items);
  const {data,error} = await supabaseClient.rpc('kg_catalog_delta_v1',{p_known:known});
  if(error || !Array.isArray(data?.merges) || !data.merges.every(r=>r && r.id != null)) throw Error('catalog_delta_unavailable');
  const decoded = decodeCatalogItems(data.items,cached?.items);
  return {...decoded,merges:catalogMergeMap(data.merges)};
}

// Старый API остаётся доступен при отсутствии RPC или несовместимом ответе.
async function fetchProductsWithRetry(cached){
  if(globalThis.crypto?.subtle && typeof TextEncoder !== 'undefined' && typeof btoa === 'function'){
    try { return await fetchCatalogDelta(cached); }
    catch(e){ console.warn('Загружаем полный каталог',e); }
  }
  const delays = [500, 1500, 3000];
  let lastErr = null;
  for(let a = 0; a <= delays.length; a++){
    try {
      const [{ data, error }, merges] = await Promise.all([
        supabaseClient.from('products_public').select('*').eq('active', true).order('sort_order', { ascending: true }),
        fetchProductMerges()
      ]);
      if(error) throw error;
      if(!Array.isArray(data)) throw new Error('bad response');
      return { rows: data, merges };
    } catch(e){
      lastErr = e;
      if(a < delays.length) await sleepMs(delays[a]);
    }
  }
  throw lastErr;
}
// Отрисованный кэш не означает, что сервер подтвердил цены или наличие.
let PRODUCTS_LOADING = false, PRODUCTS_LOADED = false, productsReconnectQueued = false;
let productsRetryTimer = null, productsRetryCount = 0, productsNextTry = 0;
function catalogConnection(message=''){
  const label=document.getElementById('catalogConnection');
  if(label){label.textContent=message;label.hidden=!message;}
}
async function loadProducts(){
  if(PRODUCTS_LOADING) return;
  PRODUCTS_LOADING = true;
  try { await loadProductsInner(); } finally {
    PRODUCTS_LOADING = false;
    if(productsReconnectQueued){
      productsReconnectQueued=false;
      if(!PRODUCTS_LOADED && navigator.onLine!==false) scheduleProductsRetry(0);
    }
  }
}
async function loadProductsInner(){
  const wrap = document.getElementById('catalogList');
  const cached = supabaseClient ? readProductsCache() : null;
  catalogConnection(cached ? 'Показан сохранённый каталог. Обновляем цены и наличие…' : '');
  if(wrap && !cached){
    wrap.innerHTML = '<div class="empty-state">' + hourglassLoader() + '<h3>Загружаем каталог…</h3><p>Это займёт пару секунд</p></div>';
  }

  if(!supabaseClient){
    buildProductConfigs([]);
    await loadCatalogExtras();
    renderCatalogView();
    return;
  }

  // Разделы, инструкции и услуги грузятся параллельно с товарами.
  const extrasPromise = loadCatalogExtras();
  const incoming = fetchProductsWithRetry(cached).then(data=>({data}),error=>({error}));
  await storePauses.refresh();

  // Есть кэш с прошлого запуска: показываем каталог мгновенно, свежие данные подтянем в фоне
  if(cached){
    buildProductConfigs(cached.rows, cached.merges || {});
    // кэш разделов/услуг уже применён синхронно; ждём сеть, только если кэша ещё нет (первый запуск)
    if(!readExtrasCache()) await Promise.race([extrasPromise, sleepMs(1200)]);
    renderCatalogView();catalogOpenLocation();
    // свежие разделы/услуги перерисовываем сразу, не дожидаясь предложений поставщиков
    extrasPromise.then(changed => { if(changed) renderCatalogView(); }).catch(() => {});
  }

  let fresh = null;
  try {
    const result=await incoming;
    if(result.error)throw result.error;
    fresh = result.data;
  } catch(e){
    console.error('loadProducts error:', e);
    logClientError('catalog_load_failed', e);
  }

  if(fresh){
    const changed = !cached || JSON.stringify(cached.rows) !== JSON.stringify(fresh.rows) ||
                    JSON.stringify(cached.merges || {}) !== JSON.stringify(fresh.merges);
    if(changed || !cached?.items || !fresh.items) saveProductsCache(fresh);
    if(changed){ buildProductConfigs(fresh.rows, fresh.merges); }
    PRODUCTS_LOADED = true; productsRetryCount=0; productsNextTry=0;
    clearTimeout(productsRetryTimer); productsRetryTimer=null; catalogConnection();
  } else {
    PRODUCTS_LOADED=false;
    if(!cached)buildProductConfigs([]);
    catalogConnection(cached ? 'Нет свежих данных. Цены и наличие из сохранённого каталога могут измениться.' :
      'Не удалось загрузить каталог. Проверьте подключение к интернету.');
    scheduleProductsRetry();
  }
  await extrasPromise;
  renderCatalogView();catalogOpenLocation(!!fresh);          // услуги и инструкции показываем сразу после загрузки…
  if(supabaseClient) await prefetchCatalogOffers();         // …а предложения поставщиков (до 3 с) дорисуем следом
  renderCatalogView();
}
// Не более шести фоновых повторов. Новое соединение начинает новый цикл.
function scheduleProductsRetry(delay){
  if(PRODUCTS_LOADED || productsRetryCount>=6 || navigator.onLine===false)return;
  if(productsRetryTimer!=null && delay!==0)return;
  clearTimeout(productsRetryTimer);
  const wait=delay ?? 4000*(productsRetryCount+1);
  productsNextTry=Date.now()+wait;
  productsRetryTimer=setTimeout(()=>{
    productsRetryTimer=null;
    if(PRODUCTS_LOADED || navigator.onLine===false)return;
    if(PRODUCTS_LOADING){productsReconnectQueued=true;return;}
    productsRetryCount++;loadProducts();
  },wait);
}
window.addEventListener('online',()=>{
  if(!PRODUCTS_LOADED){
    productsRetryCount=0;
    if(PRODUCTS_LOADING)productsReconnectQueued=true;else scheduleProductsRetry(0);
  }
  if(typeof state!=='undefined' && !state.ordersLoaded)loadOrders();
});
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible' && !PRODUCTS_LOADED && !PRODUCTS_LOADING
      && productsRetryTimer==null && Date.now()>=productsNextTry)scheduleProductsRetry();
});

// Возвращает цену за 1 единицу для конкретного количества qty, с учётом
// ступенчатых тарифов (cfg.tiers). Если тарифов нет — просто cfg.rate.
// Убираем только "шум" плавающей точки (0.1+0.2=0.30000000000000004 и т.п.),
// округляя до 8 знаков после запятой — этого достаточно, чтобы погасить
// погрешность float, но НЕ теряет реальную точность цены. Никакого округления
// до центов/долларов: сумма/курс товара (в т.ч. очень маленькие вроде 0.0062)
// должны совпадать с тем, что задано, без искажений.
function round2(n){
  return Math.round((n + Number.EPSILON) * 1e8) / 1e8;
}
// Форматируем число для показа пользователю: полная точность (до 8 знаков
// после запятой, без округления значимых цифр), но без лишних хвостовых
// нулей — toLocaleString сам их не добавляет, т.к. minimumFractionDigits не
// задан.
function fmtNum(n){
  return round2(n).toLocaleString('ru-RU', { maximumFractionDigits: 8 });
}
function rateForQty(cfg, qty){
  if(!cfg.tiers || !cfg.tiers.length) return cfg.rate;
  let result = cfg.tiers[0].rate;
  for(const tier of cfg.tiers){
    if(qty >= tier.minQty) result = tier.rate; else break;
  }
  return result;
}
// То же самое, но для настоящей рублёвой ставки (cfg.rateRub / tier.rubRate) —
// используется только для поля "Примерная сумма в ₽", чтобы оно бралось из
// колонки rate таблицы products, а не дублировало цену в $ (см. updateRateSummary).
function rateForQtyRub(cfg, qty){
  if(!cfg.tiers || !cfg.tiers.length) return cfg.rateRub;
  let result = cfg.tiers[0].rubRate;
  for(const tier of cfg.tiers){
    if(qty >= tier.minQty) result = tier.rubRate; else break;
  }
  return result;
}

// Минимальная цена по номиналам. Если в variants цены нет, берём самое дешёвое
// предложение поставщика для этого номинала (из кэша market_offers_public).
function minVariantPrice(productId, variants){
  const offers = catalogOfferMap(productId) || {};
  const prices = variants.map((v, i) => {
    const cfg=productCfgById(productId);
    const own = storePauses.standard(productId)||(storePauses.affected(productId)&&!stdOfferAvailable(cfg?.stockInfo,i))?0:variantPrice(v);
    if(own > 0) return own;
    const alt = (offers[i] || []).map(o => Number(o.price_usd)).filter(p => p > 0);
    return alt.length ? Math.min(...alt) : 0;
  }).filter(p => p > 0);
  return prices.length ? Math.min(...prices) : 0;
}

// Считаем отображаемую цену услуги независимо от её типа.
function catalogItemPrice(entry){
  if(entry.type === 'rate'){
    const cfg = RATE_CONFIG[entry.key];
    if(!cfg) return 0;
    // Ручная цена из колонки price (см. overridePrice в buildProductConfigs) —
    // если она задана в Supabase, показываем её как есть и не пересчитываем.
    if(cfg.overridePrice != null) return cfg.overridePrice;
    // Иначе — автоматический расчёт по умолчанию.
    // Минимальное доступное количество: либо наименьший пресет из options,
    // либо min_qty (для товаров с input_mode='input', где options пустой),
    // либо большее из двух, если оба заданы — реальный минимум не может
    // быть ниже min_qty, даже если самый маленький чип меньше.
    let baseQty = cfg.options && cfg.options.length ? Math.min(...cfg.options) : null;
    if(cfg.minQty != null) baseQty = baseQty != null ? Math.max(baseQty, cfg.minQty) : cfg.minQty;
    if(baseQty == null) baseQty = 1;
    return round2(baseQty * rateForQty(cfg, baseQty));
  }
  if(entry.type === 'more-item'){
    const cfg = MORE_ITEM_CONFIG[entry.key];
    return cfg && cfg.plans.length ? minVariantPrice(entry.key, cfg.plans) : 0;
  }
  if(entry.type === 'list-item'){
    const item = LIST_CONFIG[entry.listKey]?.items.find(i => i.id === entry.itemId);
    if(!item) return 0;
    // Если у товара несколько номиналов (variants), собственного price у него
    // может не быть (price=null в базе) — тогда берём минимальную цену из вариантов.
    if(item.variants && item.variants.length){
      return minVariantPrice(item.id, item.variants);
    }
    return item.price;
  }
  return 0;
}
function catalogItemHasRange(entry){
  if(entry.type === 'rate' || entry.type === 'more-item') return true;
  if(entry.type === 'list-item'){
    const item = LIST_CONFIG[entry.listKey]?.items.find(i => i.id === entry.itemId);
    return !!(item && item.variants && item.variants.length);
  }
  return false;
}
function catalogItemPriceLabel(entry){
  if(storePauses.unavailable(kgId(entry)))return 'Временно недоступно';
  const sale = catalogItemSale(entry);
  if(sale && sale.price != null) return rub(sale.price);
  const price = catalogItemPrice(entry);
  if(catalogItemHasRange(entry)) return price > 0 ? 'от ' + rub(price) : '—';
  return rub(price);
}

// Возвращает { oldPrice, price } если у товара включена акция (зачёркнутая старая цена +
// красная текущая) — но ТОЛЬКО для товаров с одной ценой (variants — объект-пометка
// {old_price}, а не массив номиналов). Если у товара несколько номиналов/тарифов
// (variants — массив), акция во внешнем списке (каталог/категория) НЕ показывается —
// список остаётся обычным ("от X $"), а красная цена + зачёркивание видны только
// внутри самого товара, на конкретном номинале/чипе (см. рендер чипов ниже).
function listItemSale(item){
  if(storePauses.standard(item.id))return null;
  return (item.saleOldPrice != null) ? { oldPrice: item.saleOldPrice, price: item.price } : null;
}
function listItemPriceLabel(item){
  if(storePauses.unavailable(item.id))return 'Временно недоступно';
  const sale = listItemSale(item);
  if(sale) return rub(sale.price);
  if(item.variants && item.variants.length){
    const minPrice = minVariantPrice(item.id, item.variants);
    return minPrice > 0 ? 'от ' + rub(minPrice) : '—';
  }
  return rub(item.price);
}
function catalogItemSale(entry){
  if(storePauses.standard(kgId(entry)))return null;
  if(entry.type === 'rate'){
    const cfg = RATE_CONFIG[entry.key];
    return (cfg && cfg.saleOldPrice != null) ? { oldPrice: cfg.saleOldPrice } : null;
  }
  if(entry.type === 'more-item'){
    // У more-item всегда несколько тарифов (variants — массив) — акцию в общем
    // списке не показываем, только внутри самого товара на конкретном тарифе.
    return null;
  }
  if(entry.type === 'list-item'){
    const item = LIST_CONFIG[entry.listKey]?.items.find(i => i.id === entry.itemId);
    return item ? listItemSale(item) : null;
  }
  return null;
}
// Блок цены на чипе номинала. Скидка показывается, только если старая цена выше новой.
function chipPriceHtml(chip, price, oldPrice){
  const old = Number(oldPrice);
  if(oldPrice == null || !(old > price)) return `<div class="sub"><span>${rub(price)}</span></div>`;
  chip.classList.add('has-sale');
  const pct = Math.round((1 - price / old) * 100);
  return `${pct > 0 ? `<span class="sale-badge">−${pct}%</span>` : ''}<div class="sub sale"><span class="price-current sale">${rub(price)}</span><span class="price-old">${rub(old)}</span></div>`;
}
// Собирает HTML для ячейки цены: обычная цена, либо зачёркнутая старая +
// текущая красным, если у товара есть акция (sale).
function renderPriceCell(currentLabel, sale){
  if(!sale) return `<span class="price-current">${currentLabel}</span>`;
  return `<span class="price-current sale">${currentLabel}</span><span class="price-old">${rub(sale.oldPrice)}</span>`;
}

