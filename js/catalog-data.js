/* ---------------- CATALOG VIEW: разделы, поиск, категории, подкатегории ---------------- */

// ----- Иконки. В колонке glyph можно писать 'icon:card' и т.п. (набор ниже), обычный эмодзи
// или оставить пустым. Если заполнен image_url — вместо иконки показывается фото.
const ICONS = {
  card:    '<rect x="3" y="5.5" width="18" height="13" rx="3"/><path d="M3 10h18M7 15h3"/>',
  book:    '<path d="M12 6.5C10 5 7 4.5 3.5 5v13c3.5-.5 6.5 0 8.5 1.5 2-1.5 5-2 8.5-1.5V5C17 4.5 14 5 12 6.5z"/><path d="M12 6.5v13"/>',
  palette: '<path d="M12 3a9 9 0 1 0 0 18c1.2 0 2-.8 2-1.8 0-.5-.2-.9-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7" r="1"/>',
  film:    '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 4v16M16 4v16M3 9h5M3 15h5M16 9h5M16 15h5"/>',
  image:   '<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/>',
  pen:     '<path d="M4 20l4-1 11-11a2.1 2.1 0 0 0-3-3L5 16z"/><path d="M14 7l3 3"/>',
  spark:   '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 16l.7 2 2 .7-2 .7L19 21l-.7-1.6-2-.7 2-.7z"/>',
  globe:   '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>',
  key:     '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>',
  gift:    '<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v8h14v-8M12 8v12"/><path d="M12 8S10 3 7.5 4.5 8 8 12 8zm0 0s2-5 4.5-3.5S16 8 12 8z"/>',
  gamepad: '<rect x="2.5" y="7" width="19" height="11" rx="5"/><path d="M7 10.5v4M5 12.5h4"/><circle cx="16" cy="11.5" r=".9"/><circle cx="18" cy="13.5" r=".9"/>',
  send:    '<path d="M21 3L3 11l7 2.5L12.5 21z"/><path d="M10 13.5L21 3"/>',
  shield:  '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  receipt: '<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>',
  search:  '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  alert:   '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>',
  rocket:  '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
};
const TONES = ['blue','green','gold','violet','pink','cyan'];
// Палитра каталога (разделы, инструкции, услуги): холодная гамма бренда — синий → циан → фиолетовый.
// Старые значения accent из базы (green/gold) подменяются здесь, тон-классы green/gold в других местах не затронуты.
const CATALOG_TONE_MAP = { green:'cyan', gold:'violet' };
function catTone(t){ return CATALOG_TONE_MAP[t] || t; }
function toneOf(t){ return TONES.includes(t) ? t : 'blue'; }

// Содержимое плитки: фото (image_url) → иконка 'icon:имя' → эмодзи → иконка по умолчанию.
function tileInner(glyph, imageUrl){
  const url = imageUrl && String(imageUrl).trim();
  if(url) return `<img src="${escapeHtml(url)}" alt="" loading="lazy" decoding="async">`;
  const g = (glyph || '').trim();
  if(g.startsWith('icon:') && ICONS[g.slice(5)]) return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[g.slice(5)]}</svg>`;
  if(g && !g.startsWith('icon:')) return `<span class="emo">${escapeHtml(g)}</span>`;
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS.spark}</svg>`;
}
function tileHtml(glyph, imageUrl, tone, size){
  const hasImg = !!(imageUrl && String(imageUrl).trim());
  return `<div class="tile tone-${toneOf(tone)}${hasImg ? ' has-img' : ''}"${size ? ` style="--ts:${size}px"` : ''}>${tileInner(glyph, imageUrl)}</div>`;
}

// ----- Разделы. id фиксированы (topup / guides / custom): от них зависит логика.
// Название, подзаголовок, иконку/фото, цвет, порядок и видимость можно менять в таблице catalog_sections.
const DEFAULT_SECTIONS = [
  { id:'topup',  title:'Пополнение сервисов', sub:'Игры, сервисы и подарочные карты',       glyph:'icon:card',    accent:'blue'  },
  { id:'guides', title:'Инструкции',          sub:'Гайды по сервисам: регион, аккаунты и др.', glyph:'icon:book',    accent:'green' },
  { id:'custom', title:'Услуги',              sub:'Дизайн, монтаж и другие работы',          glyph:'icon:palette', accent:'gold'  },
];
let CATALOG_SECTIONS = DEFAULT_SECTIONS.slice();
let OFFERS = [];                 // таблица offers
let GUIDES = [];                 // таблица guides
let CATALOG_FILTERS = {};        // таблица catalog_filters: { guides:[…], custom:[…] }
let LINKED_PRODUCT_IDS = new Set(); // products.id, привязанные к инструкциям/услугам (скрыты из «Пополнения»)

// Менеджер, которому уходят заявки на услуги и вопросы.
const OFFERS_MANAGER_URL = 'https://t.me/Manager_KitsaiGG';

function toStrArr(v){
  if(Array.isArray(v)) return v.map(x => String(x)).filter(Boolean);
  if(typeof v === 'string' && v.trim()){
    try { const a = JSON.parse(v); if(Array.isArray(a)) return a.map(x => String(x)).filter(Boolean); } catch(_){}
  }
  return [];
}

// Рубли считаются автоматически: цена в $ × текущий курс (тот же, что в пополнении). Статична только цена в $.
function usdToRub(usd){
  if(usd == null || !ANTILOPAY_USD_RUB_RATE) return null;
  return Math.round(usd * ANTILOPAY_USD_RUB_RATE);
}
function rubTxt(usd){ const r = usdToRub(usd); return r == null ? '' : '≈ ' + fmtNum(r) + ' ₽'; }
function numOrNull(v){ if(v === null || v === undefined || v === '') return null; const n = Number(v); return Number.isFinite(n) ? n : null; }
// Доп. услуги: [{"id":"bg","title":"Прозрачный фон","price_usd":2}]
function toAddons(v){
  let a = v;
  if(typeof a === 'string'){ try { a = JSON.parse(a); } catch(_){ a = []; } }
  if(!Array.isArray(a)) return [];
  const seen = new Set();
  return a.map((x, i) => {
      const raw = (typeof x === 'string') ? '' : String(x.id ?? '').trim();
      // id должен быть уникальным в пределах услуги: пустые и повторяющиеся id заменяем на a<номер>,
      // иначе выбор одной доп. услуги отмечал/снимал сразу все с таким же id
      let id = raw && !seen.has(raw) ? raw : 'a' + i;
      while(seen.has(id)) id += '_' + i;
      seen.add(id);
      return (typeof x === 'string')
        ? { id, title:x, price:'', priceUsd:null }
        : { id, title:String(x.title || '').trim(), price:String(x.price || '').trim(),
            priceUsd:numOrNull(x.price_usd) };
    })
    .filter(x => x.title);
}

async function fetchActiveRows(table){
  for(let a = 0; a < 3; a++){
    try {
      const { data, error } = await supabaseClient.from(table).select('*').eq('active', true).order('sort_order', { ascending:true });
      if(error) throw error;
      // Сортируем и на клиенте (стабильно): меньше sort_order — выше; пустой — в конец.
      return (data || []).slice().sort((a, b) => (a.sort_order ?? 1e9) - (b.sort_order ?? 1e9));
    } catch(e){
      console.warn('catalog extras:', table, e);
      if(a < 2) await sleepMs(500 * (a + 1));
    }
  }
  return null;
}

// Грузит разделы, фильтры, инструкции и услуги. Никогда не бросает ошибку:
// если таблиц ещё нет — остаются значения по умолчанию, а каталог продолжает работать.
const EXTRAS_CACHE_KEY = 'catalog_extras_v1';
const PUBLIC_CATALOG_TTL = 5 * 60 * 1000;
function catalogCacheFresh(savedAt){
  const age = Date.now() - savedAt;
  return Number.isFinite(savedAt) && age >= 0 && age < PUBLIC_CATALOG_TTL;
}
function readExtrasCache(){
  try { return JSON.parse(localStorage.getItem(EXTRAS_CACHE_KEY) || 'null'); } catch(e){ return null; }
}
// Применяет строки разделов, фильтров, инструкций и услуг (можно вызывать повторно: сначала кэш, потом свежие данные)
function applyCatalogExtras(secRows, filterRows, guideRows, offerRows){
  CATALOG_SECTIONS = DEFAULT_SECTIONS.slice();
  OFFERS = []; GUIDES = []; CATALOG_FILTERS = {}; LINKED_PRODUCT_IDS = new Set();

  if(secRows && secRows.length){
    const list = [];
    secRows.forEach(r => {
      const def = DEFAULT_SECTIONS.find(d => d.id === r.id);
      if(!def) return;
      list.push({
        id:def.id, title:r.title || def.title, sub:(r.sub != null ? r.sub : def.sub),
        glyph:r.glyph || def.glyph, imageUrl:r.image_url || '', accent:r.accent || def.accent
      });
    });
    if(list.length) CATALOG_SECTIONS = list;   // порядок = sort_order; неактивные скрыты
  }

  (filterRows || []).forEach(r => {
    if(!CATALOG_FILTERS[r.section]) CATALOG_FILTERS[r.section] = [];
    CATALOG_FILTERS[r.section].push({ id:r.id, label:r.label, icon:r.icon || '' });
  });

  const base = r => ({
    id:r.id, title:r.title || '', sub:r.sub || '', desc:r.description || '',
    glyph:r.glyph || '', imageUrl:r.image_url || '', accent:r.accent || '',
    subcats:Array.isArray(r.subcats) ? r.subcats : [], productId:r.product_id || '',
    priceText:r.price_text || '', buttonLabel:r.button_label || '',
    priceUsd:numOrNull(r.price_usd)
  });
  GUIDES = (guideRows || []).map(r => ({ ...base(r), accent:r.accent || 'green', highlights:toStrArr(r.highlights) }));
  OFFERS = (offerRows || []).map(r => ({ ...base(r), accent:r.accent || 'gold', includes:toStrArr(r.includes), term:r.term || '', addons:toAddons(r.addons) }));

  [...GUIDES, ...OFFERS].forEach(x => { if(x.productId) LINKED_PRODUCT_IDS.add(x.productId); });
  if(state.navStack.at(-1)==='reviews')rvRender();
}

// Сначала мгновенно применяем кэш прошлого запуска (разделы, инструкции и услуги видны сразу),
// затем подтягиваем свежие данные. Возвращает true, если данные изменились.
async function loadCatalogExtras(){
  CATALOG_SECTIONS = DEFAULT_SECTIONS.slice();
  OFFERS = []; GUIDES = []; CATALOG_FILTERS = {}; LINKED_PRODUCT_IDS = new Set();
  if(!supabaseClient) return false;

  const cached = readExtrasCache();
  if(cached) applyCatalogExtras(cached.sec, cached.fil, cached.gui, cached.off);

  loadAntilopayRate().then(() => { if(typeof refreshOfferRub === 'function') refreshOfferRub(); }).catch(() => {});   // живой курс $ → ₽ для строки «≈ … ₽» у услуг (тот же, что в пополнении)
  // Не продлеваем срок разделов при каждом обновлении услуг или инструкций.
  const reuseSections = Array.isArray(cached?.sec) && catalogCacheFresh(cached.secAt);
  const reuseFilters = Array.isArray(cached?.fil) && catalogCacheFresh(cached.filAt);
  const [secRows, filterRows, guideRows, offerRows] = await Promise.all([
    reuseSections ? cached.sec : fetchActiveRows('catalog_sections'),
    reuseFilters ? cached.fil : fetchActiveRows('catalog_filters'),
    fetchActiveRows('guides'), fetchActiveRows('offers')
  ]);
  // если часть запросов не удалась, для неё остаётся значение из кэша
  const fresh = {
    sec: secRows ?? cached?.sec ?? null, fil: filterRows ?? cached?.fil ?? null,
    gui: guideRows ?? cached?.gui ?? null, off: offerRows ?? cached?.off ?? null
  };
  const changed = JSON.stringify(fresh) !== JSON.stringify(cached ? { sec: cached.sec, fil: cached.fil, gui: cached.gui, off: cached.off } : null);
  if(changed || !cached){
    applyCatalogExtras(fresh.sec, fresh.fil, fresh.gui, fresh.off);
  }
  if(changed || !reuseSections || !reuseFilters){
    const secAt = reuseSections || !secRows ? cached?.secAt : Date.now();
    const filAt = reuseFilters || !filterRows ? cached?.filAt : Date.now();
    try { localStorage.setItem(EXTRAS_CACHE_KEY, JSON.stringify({...fresh, secAt, filAt})); } catch(e){}
  }
  return changed;
}

// ----- Привязка к товару из products (оплата идёт через обычный create-order).
function linkedProductEntry(pid){
  if(!pid) return null;
  return CATALOG_ITEMS.find(e => (e.itemId || e.key) === pid) || null;
}
function openLinkedProduct(pid){
  const e = linkedProductEntry(pid);
  if(!e) return false;
  openCatalogItem(e);
  return true;
}
function entryPriceHtml(x){
  const e = linkedProductEntry(x.productId);
  if(e) return `<div class="price">${renderPriceCell(catalogItemPriceLabel(e), catalogItemSale(e))}</div>`;
  // Главная цена — текст из price_text; если его нет, берётся цена в $. Рубли в списке не показываются.
  if(!x.priceText && x.priceUsd != null) return `<div class="price"><span class="price-current">${rub(x.priceUsd)}</span></div>`;
  return `<div class="price txt">${escapeHtml(x.priceText || 'по запросу')}</div>`;
}
function entryPriceText(x){
  const e = linkedProductEntry(x.productId);
  if(e) return catalogItemPriceLabel(e);
  if(x.priceText) return x.priceText;
  if(x.priceUsd != null) return rub(x.priceUsd);
  return 'по запросу';
}
// Примерная цена в рублях под ценой в $ (только для позиций без оплаты через products)
function entryRubText(x){
  if(linkedProductEntry(x.productId)) return '';
  const r = usdToRub(x.priceUsd);
  if(r == null) return '';
  // у инструкции цена фиксированная (без «от»), у услуги цена ориентировочная
  return (GUIDES.includes(x) ? '' : 'от ') + fmtNum(r) + ' ₽';   // цена в $ нужна только для пересчёта в рубли
}
function setPriceSub(id, text){
  const el = document.getElementById(id);
  if(!el) return;
  el.textContent = text || ''; el.style.display = text ? 'block' : 'none';
}

