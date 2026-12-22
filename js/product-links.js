// Роутинг клика по услуге в каталоге на соответствующий существующий экран покупки.
function openCatalogItem(entry){
  if(entry.type === 'rate'){
    openCategory(entry.key);
  } else if(entry.type === 'more-item'){
    openCategory(entry.key);
  } else if(entry.type === 'list-item'){
    const item = LIST_CONFIG[entry.listKey]?.items.find(i => i.id === entry.itemId);
    if(item) openItemDetail(item);
  }
}

function renderListProduct(cat){
  const cfg = LIST_CONFIG[cat];
  const wrap = document.getElementById('listProductRows');
  wrap.innerHTML = `<div class="section-label" style="margin-top:0;">${cfg.title}</div>`;
  cfg.items.forEach(item => {
    const row = document.createElement('div');
    row.className = 'prod-row';
    row.innerHTML = `
      <div class="glyph">${glyphHtml(item.glyph, item.imageUrl)}</div>
      <div class="info"><h4>${item.title}</h4><span>${item.sub}</span></div>
      <div class="price">${renderPriceCell(listItemPriceLabel(item), listItemSale(item))}</div>
      <div class="go"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></div>`;
    
    row.addEventListener('click', () => openItemDetail(item));
    wrap.appendChild(row);
  });
}

// Рисует содержимое "иконки" товара: если у товара заполнена колонка
// image_url — вставляет картинку (обложку), иначе — эмодзи из glyph как раньше.
// Используется везде, где раньше просто подставлялся glyph как текст
// (строки каталога, шапка карточки товара и т.п.), чтобы можно было залить
// фото товара через таблицу products вместо эмодзи.
function glyphHtml(glyph, imageUrl){
  const url = imageUrl && String(imageUrl).trim();
  if(url) return `<img src="${url}" alt="" loading="lazy">`;
  return glyph || '';
}

// Показывает/скрывает оранжевый баннер-предупреждение над товаром.
// text — значение колонки warning_text у товара; если пусто/NULL, баннер
// просто скрывается (по умолчанию его нет ни у одного товара).
function renderWarningBox(boxId, textId, text){
  const box = document.getElementById(boxId);
  const trimmed = (text || '').trim();
  if(!trimmed){
    box.style.display = 'none';
    return;
  }
  document.getElementById(textId).innerHTML = renderDescriptionHtml(trimmed);
  box.style.display = '';
}

// Разбирает колонку related_self из строки Supabase — jsonb-объект вида
// {"icon": "🇷🇺", "label": "Россия"} — в {icon, label}. Оба поля необязательны.
// Если колонка пустая/NULL или не объект — вернёт {icon:'', label:''}, и тогда
// при отрисовке подставятся резервные значения (glyph/title товара).
function parseSelfLink(raw){
  let val = raw;
  // Если колонка в Supabase текстовая (text), а не jsonb — значение придёт
  // строкой вида '{"icon":"...","label":"..."}'. Пробуем распарсить JSON.
  if(typeof val === 'string'){
    const trimmed = val.trim();
    if(!trimmed) return {icon:'', label:''};
    try { val = JSON.parse(trimmed); }
    catch(e){
      // Не JSON — считаем, что в колонку просто вписали текст названия кнопки
      // без иконки (например "Глобал"), используем его как label как есть.
      return {icon:'', label: trimmed};
    }
  }
  // На случай, если значение записали как массив
  // [{"icon":"...", "label":"..."}] вместо объекта {"icon":"...", "label":"..."} —
  // берём первый элемент, чтобы кнопка всё равно отобразилась правильно.
  const obj = Array.isArray(val) ? val[0] : val;
  if(!obj || typeof obj !== 'object' || Array.isArray(obj)) return {icon:'', label:''};
  return {
    icon: (obj.icon && String(obj.icon).trim()) || '',
    label: (obj.label && String(obj.label).trim()) || ''
  };
}

// Разбирает колонку related_links из строки Supabase в чистый массив
// {icon, label, productId}. Невалидные элементы (без product_id) отбрасываются.
function parseRelatedLinks(rawLinks){
  return Array.isArray(rawLinks)
    ? rawLinks
        .filter(l => l && l.product_id)
        .map(l => ({
          icon: (l.icon && String(l.icon).trim()) || '🔗',
          label: (l.label && String(l.label).trim()) || '',
          productId: l.product_id
        }))
    : [];
}

// Рисует панель мини-иконок вверху карточки товара со ссылками на другие
// товары. Панель показывается, только если у товара реально заданы ссылки
// (и они ведут на существующий активный товар), иначе остаётся скрытой.
//
// selfLink — {icon, label} для САМОЙ ТЕКУЩЕЙ карточки. Если передан и в
// товаре есть хотя бы одна related-ссылка, текущая карточка добавляется
// первой (слева) и подсвечивается синим (класс .selected), чтобы было
// видно "вы сейчас здесь". Она не кликабельна — клик по ней ничего не делает.
// Подпись над переключателем и заголовок шторки — поменяйте при необходимости.
const RELATED_PICKER_LABEL = 'Регион';
const RELATED_PICKER_TITLE = 'Регион аккаунта';
const RL_CHEV = '<svg class="rl-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
const RL_CHECK = '<svg class="rl-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';

function relatedPriceLabel(entry){
  try { return entry ? catalogItemPriceLabel(entry) : ''; } catch(e){ return ''; }
}

// Рисует вверху карточки товара строку-селект со связанными товарами (например,
// версии для разных регионов). По нажатию открывается шторка со списком и поиском.
// Логика прежняя: панель видна, только если у товара есть related-ссылки на
// существующие товары; текущая карточка отмечена галочкой и не кликабельна,
// выбор другой строки открывает тот товар (openCatalogItem).
// selfLink — {icon, label, productId} текущей карточки; productId нужен для цены.
function renderRelatedLinks(containerId, relatedLinks, selfLink){
  const wrap = document.getElementById(containerId);
  wrap.innerHTML = '';
  const links = (relatedLinks || [])
    .map(l => ({ link: l, target: PRODUCTS_BY_ID[l.productId] }))
    .filter(x => !!x.target);
  if(!links.length){
    wrap.style.display = 'none';
    return;
  }
  wrap.style.display = '';

  const items = [];
  const self = selfLink || {};
  if(self.icon || self.label){
    items.push({
      icon: self.icon || '🔗', label: self.label || '',
      price: relatedPriceLabel(self.productId ? PRODUCTS_BY_ID[self.productId] : null),
      selected: true, target: null
    });
  }
  links.forEach(({link, target}) => {
    items.push({ icon: link.icon, label: link.label, price: relatedPriceLabel(target), selected: false, target });
  });
  const current = items.find(i => i.selected) || null;

  const labelId = containerId + 'Label';
  wrap.innerHTML =
    `<span class="rl-label" id="${labelId}">${escapeHtml(RELATED_PICKER_LABEL)}</span>` +
    `<button type="button" class="rl-trigger" aria-haspopup="dialog" aria-expanded="false" aria-labelledby="${labelId} ${containerId}Value">` +
      `<span class="rl-ico" aria-hidden="true">${current ? current.icon : '🌐'}</span>` +
      `<span class="rl-name" id="${containerId}Value">${escapeHtml(current ? current.label : 'Выберите вариант')}</span>` +
      (current && current.price ? `<span class="rl-price">${escapeHtml(current.price)}</span>` : '') +
      RL_CHEV +
    `</button>`;
  const trigger = wrap.querySelector('.rl-trigger');
  trigger.addEventListener('click', () => openRelatedSheet(items, trigger));
}

let RL_SHEET = null;
function ensureRelatedSheet(){
  if(RL_SHEET) return RL_SHEET;
  const el = document.createElement('div');
  el.className = 'rl-sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-labelledby', 'rlTitle');
  el.innerHTML =
    `<div class="rl-panel">
      <div class="rl-grab" aria-hidden="true"></div>
      <div class="rl-head">
        <div class="rl-title" id="rlTitle"></div>
        <button type="button" class="rl-close" aria-label="Закрыть"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>
      </div>
      <label class="rl-search">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        <input type="search" placeholder="Страна или регион" autocomplete="off" enterkeyhint="search" aria-label="Поиск">
      </label>
      <div class="rl-list" role="listbox"></div>
    </div>`;
  document.body.appendChild(el);
  el.addEventListener('click', e => { if(e.target === el) closeRelatedSheet(); });
  el.querySelector('.rl-close').addEventListener('click', closeRelatedSheet);
  el.addEventListener('keydown', e => {
    if(e.key === 'Escape'){ e.preventDefault(); closeRelatedSheet(); return; }
    if(e.key === 'ArrowDown' || e.key === 'ArrowUp'){
      const opts = [...el.querySelectorAll('.rl-opt')];
      if(!opts.length) return;
      e.preventDefault();
      let i = opts.indexOf(document.activeElement);
      i = e.key === 'ArrowDown' ? Math.min(opts.length - 1, i + 1) : Math.max(0, i - 1);
      opts[i].focus();
    }
  });
  RL_SHEET = { el, list: el.querySelector('.rl-list'), search: el.querySelector('.rl-search'),
               input: el.querySelector('.rl-search input'), title: el.querySelector('#rlTitle'),
               items: [], trigger: null };
  RL_SHEET.input.addEventListener('input', () => renderRelatedOptions(RL_SHEET.input.value));
  return RL_SHEET;
}

function renderRelatedOptions(query){
  const sh = RL_SHEET;
  const q = String(query || '').trim().toLowerCase();
  const shown = sh.items.filter(i => !q || String(i.label).toLowerCase().includes(q));
  if(!shown.length){
    sh.list.innerHTML = `<div class="rl-empty">Ничего не найдено. Попробуйте другое название.</div>`;
    return;
  }
  sh.list.innerHTML = '';
  shown.forEach(it => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rl-opt' + (it.selected ? ' selected' : '');
    b.setAttribute('role', 'option');
    b.setAttribute('aria-selected', it.selected ? 'true' : 'false');
    b.innerHTML =
      `<span class="rl-ico" aria-hidden="true">${it.icon}</span>` +
      `<span class="rl-name">${escapeHtml(it.label)}</span>` +
      (it.price ? `<span class="rl-price">${escapeHtml(it.price)}</span>` : '') +
      RL_CHECK;
    b.addEventListener('click', () => {
      if(it.selected){ closeRelatedSheet(); return; }
      closeRelatedSheet(true);
      switchRelatedItem(it.target);
    });
    sh.list.appendChild(b);
  });
}

// Смена региона ЗАМЕНЯЕТ текущую карточку в истории, а не добавляет новую.
// Иначе каждый выбор региона ложился в navStack, и кнопка «назад» по очереди
// прокручивала все регионы, которые человек перебирал. Теперь «назад» сразу
// возвращает туда, откуда пришли в карточку (каталог, список и т.п.).
function switchRelatedItem(entry){
  const top = state.navStack[state.navStack.length - 1];
  if(state.navStack.length > 1 && (top === 'item-detail' || CATEGORY_VIEWS.includes(top))){
    state.navStack.pop();
    if(top === 'item-detail' && state.itemDetailStack.length) state.itemDetailStack.pop();
    if(CATEGORY_VIEWS.includes(top) && state.categoryStack.length) state.categoryStack.pop();
  }
  openCatalogItem(entry);
}

function openRelatedSheet(items, trigger){
  const sh = ensureRelatedSheet();
  sh.items = items;
  sh.trigger = trigger;
  sh.title.textContent = RELATED_PICKER_TITLE;
  sh.input.value = '';
  sh.search.style.display = items.length >= 5 ? '' : 'none';   // поиск показываем, когда регионов 5 и больше
  renderRelatedOptions('');
  trigger.setAttribute('aria-expanded', 'true');
  document.documentElement.style.overflow = 'hidden';
  sh.el.classList.add('show');
  requestAnimationFrame(() => {
    const sel = sh.list.querySelector('.rl-opt.selected') || sh.list.querySelector('.rl-opt');
    if(sel){ sel.scrollIntoView({block:'nearest'}); sel.focus({preventScroll:true}); }
  });
}

function closeRelatedSheet(skipFocus){
  const sh = RL_SHEET;
  if(!sh || !sh.el.classList.contains('show')) return;
  sh.el.classList.remove('show');
  document.documentElement.style.overflow = '';
  if(sh.trigger){
    sh.trigger.setAttribute('aria-expanded', 'false');
    if(skipFocus !== true) sh.trigger.focus({preventScroll:true});
  }
}

