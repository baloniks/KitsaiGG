function catalogHasQuery(){ return !!state.catalogQuery.trim(); }
function catalogSectionVisible(id){ return CATALOG_SECTIONS.some(sec=>sec.id===id); }
// Mobile search does not change the underlying section/filter selection.
let mobileCatalogBeforeSearch=null;

function sectionCount(id){
  if(id === 'topup') return CATALOG_ITEMS.filter(i => !LINKED_PRODUCT_IDS.has(i.itemId || i.key)).length;
  if(id === 'guides') return GUIDES.length;
  if(id === 'custom') return OFFERS.length;
  return 0;
}

function renderCatalogView(){
  const hub = document.getElementById('catalogHub');
  const bar = document.getElementById('catalogSectionBar');
  const catRow = document.getElementById('categoryRow');
  const subRow = document.getElementById('subcategoryRow');
  const label = document.getElementById('catalogSectionLabel');

  // Если выбранный раздел скрыт в catalog_sections — возвращаемся к плиткам.
  if(state.catalogSection && !CATALOG_SECTIONS.some(c => c.id === state.catalogSection)) state.catalogSection = null;
  // Сайт: вместо плиток-разделов — табы; товары видны сразу. Поиск идёт по всему каталогу.
  const WEB = document.documentElement.classList.contains('web') && window.matchMedia('(min-width:860px)').matches;
  const searching = catalogHasQuery();
  const main = document.getElementById('main');
  let restoreMobileScroll = null;
  if(!WEB && searching){
    if(!mobileCatalogBeforeSearch)mobileCatalogBeforeSearch={
      section:state.catalogSection,category:state.catalogCategory,sub:state.catalogSubcategory,
      scroll:main.scrollTop
    };
  }else if(mobileCatalogBeforeSearch){
    if(!WEB && mobileCatalogBeforeSearch.section===state.catalogSection &&
       mobileCatalogBeforeSearch.category===state.catalogCategory &&
       mobileCatalogBeforeSearch.sub===state.catalogSubcategory)
      restoreMobileScroll=mobileCatalogBeforeSearch.scroll;
    mobileCatalogBeforeSearch=null;
  }
  if(WEB){
    if(catalogHasQuery()){
      if(state.catalogSection){ state.webPrevSection = state.catalogSection; state.catalogSection = null; }
    } else if(!state.catalogSection){
      const keep = state.webPrevSection && CATALOG_SECTIONS.some(c => c.id === state.webPrevSection) ? state.webPrevSection : null;
      state.catalogSection = keep || (CATALOG_SECTIONS[0] && CATALOG_SECTIONS[0].id) || null;
    }
    renderWebSectionTabs();
    const cv = document.querySelector('.view[data-view="catalog"]'); if(cv) cv.classList.toggle('searching', catalogHasQuery());
    const hero = document.getElementById('webHero');
    if(hero) hero.style.display = catalogHasQuery() ? 'none' : '';
  }
  kgShelf();
  const showHub = !state.catalogSection && !catalogHasQuery();

  hub.style.display = showHub ? 'flex' : 'none';
  if(showHub){
    hub.innerHTML = '';
    CATALOG_SECTIONS.forEach(sec => {
      const card = document.createElement('button');
      card.type = 'button';
      card.dataset.section=sec.id;
      card.className = 'hub-card tone-' + toneOf(catTone(sec.accent));
      const n = sectionCount(sec.id);
      card.innerHTML = tileHtml(sec.glyph, sec.imageUrl, catTone(sec.accent), 62) +
        `<div class="hub-txt"><h3>${escapeHtml(sec.id==="topup"&&sec.title==="Пополнение сервисов"?"Пополнения":sec.title)}</h3>${sec.sub ? `<p>${escapeHtml(sec.sub)}</p>` : ''}</div>` +
        `<div class="hub-meta">${n > 0 ? `<span class="hub-count">${n}</span>` : ''}<span class="hub-go">›</span></div>`;
      card.addEventListener('click', () => selectCatalogSection(sec.id));
      hub.appendChild(card);
    });
    bar.style.display = 'none';
    catRow.style.display = 'none';
    subRow.style.display = 'none';
    label.style.display = 'none';
    document.getElementById('catalogList').innerHTML = '';
    document.getElementById('catalogEmpty').style.display = 'none';
    rememberCatalogPaint();
    if(restoreMobileScroll!==null)main.scrollTop=restoreMobileScroll;
    return;
  }

  bar.style.display = state.catalogSection && !searching ? 'flex' : 'none';
  label.style.display = 'block';
  renderCatalogFilters();
  renderCatalogList();
  rememberCatalogPaint();
  if(restoreMobileScroll!==null)main.scrollTop=restoreMobileScroll;
}

function renderWebSectionTabs(){
  const box = document.getElementById('webSectionTabs');
  if(!box) return;
  box.innerHTML = '';
  CATALOG_SECTIONS.forEach(sec => {
    const b = document.createElement('button');
    b.type = 'button';
    b.setAttribute('role', 'tab');
    const on = state.catalogSection === sec.id;
    b.className = 'wst tone-' + toneOf(catTone(sec.accent)) + (on ? ' active' : '');
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    if(sec.sub) b.title = sec.sub;
    const n = sectionCount(sec.id);
    b.innerHTML = `<span class="wst-ic">${tileInner(sec.glyph, sec.imageUrl)}</span><span class="wst-t">${escapeHtml(sec.id==="topup"&&sec.title==="Пополнение сервисов"?"Пополнения":sec.title)}</span>${n > 0 ? `<span class="wst-n">${n}</span>` : ''}`;
    b.addEventListener('click', () => {
      if(catalogHasQuery()){
        // выбор раздела во время поиска сбрасывает поиск
        const si = document.getElementById('catalogSearch'), wi = document.getElementById('webSearch');
        if(si) si.value = ''; if(wi) wi.value = '';
        state.catalogQuery = '';
        const wb = document.getElementById('webSearchBox'); if(wb) wb.classList.remove('has-q');
      }
      selectCatalogSection(sec.id);
    });
    box.appendChild(b);
  });
}

function selectCatalogSection(id){
  mobileCatalogBeforeSearch=null;
  state.catalogSection = id;
  state.catalogCategory = 'all';
  state.catalogSubcategory = null;
  renderCatalogView();
  document.getElementById('main').scrollTop = 0;
}

function backToCatalogHub(){
  mobileCatalogBeforeSearch=null;
  state.catalogSection = null;
  state.catalogCategory = 'all';
  state.catalogSubcategory = null;
  renderCatalogView();
  document.getElementById('main').scrollTop = 0;
}

// SVG-иконки для пилюль фильтров. Ключ — эмодзи из CATALOG_CATEGORIES / catalog_filters.
// Если для эмодзи иконки нет — показывается сам эмодзи, ничего не ломается.
const PILL_SVG = (body) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const PILL_ICONS = {
  '✨': PILL_SVG('<path d="M10 3.5l1.9 5 5.1 1.9-5.1 1.9-1.9 5-1.9-5L3 10.4l5.1-1.9z"/><path d="M18.5 15l.8 2.1 2.2.9-2.2.9-.8 2.1-.8-2.1-2.2-.9 2.2-.9z"/>'),
  '🎮': PILL_SVG('<path d="M17.3 5H6.7a4 4 0 0 0-4 3.6C2.6 9.4 2 14.5 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.4-1.4A2 2 0 0 1 9.8 16h4.4a2 2 0 0 1 1.4.6L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.5-.6-6.600-.7-7.300A4 4 0 0 0 17.3 5z"/><path d="M6 11h4M8 9v4"/><path d="M15 12h.01M18 10h.01" stroke-width="2.5"/>'),
  '⚙': PILL_SVG('<path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7V20a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>'),
  '🎁': PILL_SVG('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M19 12v7a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2v-7"/><path d="M7.5 8a2.5 2.5 0 0 1 0-5C11 3 12 8 12 8s1-5 4.5-5a2.5 2.5 0 0 1 0 5"/>'),
};
// Дополнительные иконки: заменяют системные эмодзи в фильтрах инструкций и услуг (catalog_filters.icon).
Object.assign(PILL_ICONS, {
  '🧩': PILL_SVG('<path d="M19.4 7.9a1 1 0 0 0 .3.9l1.6 1.6a2.4 2.4 0 0 1 0 3.4l-1.6 1.6a1 1 0 0 1-.8.3c-.5-.1-.8-.5-1-.9a2.5 2.5 0 1 0-3.2 3.200c.4.2.9.5.9 1a1 1 0 0 1-.3.8l-1.600 1.600a2.400 2.400 0 0 1-3.400 0l-1.600-1.600a1 1 0 0 0-.9-.3c-.5.1-.8.5-1 1a2.500 2.500 0 1 1-3.200-3.200c.5-.2.900-.5 1-1a1 1 0 0 0-.3-.9l-1.600-1.600a2.400 2.400 0 0 1 0-3.400l1.500-1.500c.2-.2.600-.4.900-.3.500.1.900.5 1.100 1a2.500 2.500 0 1 0 3.300-3.300c-.5-.2-.9-.6-1-1.100 0-.3.100-.7.300-.9l1.500-1.500a2.400 2.400 0 0 1 3.400 0l1.600 1.600c.2.2.600.3.900.3.500-.1.800-.5 1-1a2.500 2.500 0 1 1 3.200 3.200c-.5.200-.9.500-1 1z"/>'),
  '📦': PILL_SVG('<path d="M11 21.7a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.700l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.700z"/><path d="M12 22V12"/><path d="M3.300 7 12 12l8.700-5"/><path d="M7.500 4.300l9 5.200"/>'),
  '📖': PILL_SVG('<path d="M2 4h6a4 4 0 0 1 4 4v13a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v13a3 3 0 0 1 3-3h7z"/>'),
  '📚': PILL_SVG('<path d="M4 4h4v16H4z"/><path d="M10 4h4v16h-4z"/><path d="M16 6l4 1-3.500 13-4-1z"/>'),
  '🌍': PILL_SVG('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'),
  '🌐': PILL_SVG('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18"/>'),
  '🔑': PILL_SVG('<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M16 7l3 3M14 9l2 2"/>'),
  '💳': PILL_SVG('<rect x="3" y="5.500" width="18" height="13" rx="3"/><path d="M3 10h18M7 15h3"/>'),
  '👤': PILL_SVG('<circle cx="12" cy="8" r="4"/><path d="M4 21v-1a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v1"/>'),
  '👥': PILL_SVG('<circle cx="9" cy="8" r="3.500"/><path d="M2 21v-1a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v1"/><path d="M16 4.300a3.500 3.500 0 0 1 0 7M22 21v-1a5 5 0 0 0-3.500-4.800"/>'),
  '🛡': PILL_SVG('<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>'),
  '🔒': PILL_SVG('<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'),
  '❓': PILL_SVG('<circle cx="12" cy="12" r="9"/><path d="M9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.6.300-1 .8-1 1.500"/><path d="M12 17h.01"/>'),
  '⭐': PILL_SVG('<path d="M12 3l2.700 5.600 6.100.9-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100L3.200 9.500l6.100-.9z"/>'),
  '🌟': PILL_SVG('<path d="M12 3l2.700 5.600 6.100.9-4.400 4.300 1 6.100L12 17l-5.400 2.900 1-6.100L3.200 9.500l6.100-.9z"/>'),
  '💬': PILL_SVG('<path d="M7.900 20A9 9 0 1 0 4 16.100L2 22z"/>'),
  '📱': PILL_SVG('<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>'),
  '💻': PILL_SVG('<rect x="4" y="5" width="16" height="11" rx="2"/><path d="M2 20h20"/>'),
  '🖥': PILL_SVG('<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 21h8M12 16v5"/>'),
  '🎬': PILL_SVG('<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M8 4v16M16 4v16M3 9h5M3 15h5M16 9h5M16 15h5"/>'),
  '🎵': PILL_SVG('<path d="M9 18V5l11-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="17" cy="16" r="3"/>'),
  '🎧': PILL_SVG('<path d="M4 15v-3a8 8 0 0 1 16 0v3"/><rect x="3" y="14" width="4" height="7" rx="2"/><rect x="17" y="14" width="4" height="7" rx="2"/>'),
  '⚡': PILL_SVG('<path d="M13 2L4 14h7l-1 8 9-12h-7z"/>'),
  '🔥': PILL_SVG('<path d="M12 22c4 0 7-2.800 7-7 0-3-1.700-5-3.500-7-.5 1.500-1.300 2.300-2.500 2.500.3-3-.5-5.500-3-8.500C9.500 6 5 9.500 5 15c0 4.200 3 7 7 7z"/>'),
  '🛒': PILL_SVG('<circle cx="9" cy="20" r="1.500"/><circle cx="18" cy="20" r="1.500"/><path d="M2 3h3l2.700 11.500a2 2 0 0 0 2 1.500h7.800a2 2 0 0 0 2-1.500L21 7H6"/>'),
  '🛠': PILL_SVG('<path d="M14.700 6.300a1 1 0 0 0 0 1.400l1.600 1.600a1 1 0 0 0 1.400 0l3.770-3.770a6 6 0 0 1-7.940 7.940l-6.910 6.910a2.120 2.120 0 0 1-3-3l6.910-6.910a6 6 0 0 1 7.940-7.940l-3.760 3.760z"/>'),
  '🔧': PILL_SVG('<path d="M14.700 6.300a1 1 0 0 0 0 1.400l1.600 1.600a1 1 0 0 0 1.400 0l3.770-3.770a6 6 0 0 1-7.940 7.940l-6.910 6.910a2.120 2.120 0 0 1-3-3l6.910-6.910a6 6 0 0 1 7.940-7.940l-3.760 3.760z"/>'),
  '🎨': PILL_SVG('<circle cx="13.500" cy="6.500" r="1"/><circle cx="17.500" cy="10.500" r="1"/><circle cx="8.500" cy="7.500" r="1"/><circle cx="6.500" cy="12.500" r="1"/><path d="M12 3a9 9 0 1 0 0 18c1.200 0 2-.8 2-1.800 0-.5-.2-.9-.5-1.300-.3-.4-.5-.8-.5-1.300 0-1 .8-1.800 1.800-1.800H17a4 4 0 0 0 4-4c0-4.400-4-7.800-9-7.800z"/>'),
  '📝': PILL_SVG('<path d="M4 20l4-1 11-11a2.100 2.100 0 0 0-3-3L5 16z"/><path d="M14 7l3 3"/>'),
  '🖼': PILL_SVG('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="1.600"/><path d="M21 16l-5-5-8 8"/>'),
  '💎': PILL_SVG('<path d="M6 3h12l4 6-10 13L2 9z"/><path d="M11 3L8 9l4 13 4-13-3-6"/><path d="M2 9h20"/>'),
  '🧾': PILL_SVG('<path d="M5 3h14v18l-3-2-2 2-2-2-2 2-2-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
  '✅': PILL_SVG('<circle cx="12" cy="12" r="9"/><path d="M8 12.500l3 3 5-6"/>'),
  '⚠': PILL_SVG('<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18h.01"/>'),
  '🔄': PILL_SVG('<path d="M21 12a9 9 0 0 1-15.500 6.200L3 16"/><path d="M3 21v-5h5"/><path d="M3 12a9 9 0 0 1 15.500-6.200L21 8"/><path d="M21 3v5h-5"/>'),
  '🕒': PILL_SVG('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  '📍': PILL_SVG('<path d="M12 22s7-6 7-12a7 7 0 0 0-14 0c0 6 7 12 7 12z"/><circle cx="12" cy="10" r="2.500"/>'),
  '📣': PILL_SVG('<path d="M3 11v3a1 1 0 0 0 1 1h2l5 4V7L6 10H4a1 1 0 0 0-1 1z"/><path d="M16 8.500a5 5 0 0 1 0 7M19 6a9 9 0 0 1 0 12"/>'),
});
// Нейтральная иконка-«метка» для эмодзи, которого нет в списке выше (чтобы системные эмодзи не торчали из общего стиля).
const PILL_FALLBACK = PILL_SVG('<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="8" cy="8" r="1.200"/>');
function pillIconHtml(icon){
  if(!icon) return '';
  const svg = PILL_ICONS[String(icon).replace(/\uFE0F/g,'').trim()];
  return `<span class="pill-ico" aria-hidden="true">${svg || PILL_FALLBACK}</span>`;
}

function renderCatalogFilters(){
  catalogLastPaint=null;
  const catRow = document.getElementById('categoryRow');
  const subRow = document.getElementById('subcategoryRow');
  catRow.innerHTML = '';
  subRow.innerHTML = '';
  subRow.style.display = 'none';

  if(catalogHasQuery()){ catRow.style.display='none'; return; }
  let cats = null;
  if(state.catalogSection === 'topup') cats = CATALOG_CATEGORIES;
  else if(state.catalogSection === 'guides' || state.catalogSection === 'custom'){
    const f = CATALOG_FILTERS[state.catalogSection] || [];
    if(f.length) cats = [{ id:'all', label:'Все', icon:'✨' }, ...f];
  }
  if(!cats){ catRow.style.display = 'none'; return; }

  catRow.style.display = 'flex';
  cats.forEach(cat => {
    const pill = document.createElement('div');
    pill.className = 'filter-pill' + (state.catalogCategory === cat.id ? ' active' : '');
    pill.innerHTML =
      pillIconHtml(cat.icon) +
      `<span>${escapeHtml(cat.label)}</span>`;
    pill.addEventListener('click', () => selectCatalogCategory(cat.id));
    catRow.appendChild(pill);
  });

  const subs = state.catalogSection === 'topup' ? CATALOG_SUBCATEGORIES[state.catalogCategory] : null;
  if(subs && subs.length){
    subRow.style.display = 'flex';
    subRow.classList.add('sub-row');
    const allPill = document.createElement('div');
    allPill.className = 'filter-pill' + (state.catalogSubcategory === null ? ' active' : '');
    allPill.textContent = 'Все';
    allPill.addEventListener('click', () => selectCatalogSubcategory(null));
    subRow.appendChild(allPill);
    subs.forEach(sc => {
      const pill = document.createElement('div');
      pill.className = 'filter-pill' + (state.catalogSubcategory === sc.id ? ' active' : '');
      pill.textContent = sc.label;
      pill.addEventListener('click', () => selectCatalogSubcategory(sc.id));
      subRow.appendChild(pill);
    });
  }
}

function selectCatalogCategory(id){
  state.catalogCategory = (state.catalogCategory === id && id !== 'all') ? 'all' : id;
  state.catalogSubcategory = null;
  renderCatalogFilters();
  renderCatalogList();
}

function selectCatalogSubcategory(id){
  state.catalogSubcategory = (state.catalogSubcategory === id) ? null : id;
  renderCatalogFilters();
  renderCatalogList();
}

function filteredCatalogItems(){
  const q = state.catalogQuery.trim().toLowerCase();
  // Раздел «Пополнение» фильтрует по категориям товаров; в общем поиске категория не применяется.
  const useCats = !catalogHasQuery() && state.catalogSection === 'topup';
  return CATALOG_ITEMS.filter(item => {
    if(LINKED_PRODUCT_IDS.has(item.itemId || item.key)) return false; // это инструкция/услуга — показывается в своём разделе
    if(useCats && state.catalogCategory !== 'all' && item.category !== state.catalogCategory) return false;
    if(useCats && state.catalogSubcategory && !item.subcats.includes(state.catalogSubcategory)) return false;
    if(q && !matchesQuery(q,item.title,item.sub)) return false;
    return true;
  });
}

function matchesQuery(q, ...texts){
  return !q || Number.isFinite(kgRank(q,...texts));
}

// Записи для текущего экрана: товары, инструкции и услуги — по выбранному разделу или по всем сразу (поиск).
function catalogEntries(){
  const q = state.catalogQuery.trim().toLowerCase();
  const sec = catalogHasQuery() ? null : state.catalogSection;
  const out = [];
  const subOk = x => !(sec && state.catalogCategory !== 'all') || x.subcats.includes(state.catalogCategory);

  if(catalogSectionVisible('topup') && (!sec || sec === 'topup')){
    filteredCatalogItems().forEach(item => out.push({ kind:'product', tag: sec ? '' : 'Пополнение', item }));
  }
  if(catalogSectionVisible('guides') && (!sec || sec === 'guides')){
    GUIDES.forEach(g => {
      if(sec === 'guides' && !subOk(g)) return;
      if(matchesQuery(q, g.title, g.sub, g.desc, g.highlights.join(' '))) out.push({ kind:'guide', tag: sec ? '' : 'Инструкции', guide:g });
    });
  }
  if(catalogSectionVisible('custom') && (!sec || sec === 'custom')){
    OFFERS.forEach(o => {
      if(sec === 'custom' && !subOk(o)) return;
      if(matchesQuery(q, o.title, o.sub, o.desc, o.includes.join(' '))) out.push({ kind:'offer', tag: sec ? '' : 'Услуги', offer:o });
    });
  }
  return out;
}

// Ярлык «из какого раздела результат» (только при поиске по всему каталогу):
// цвет и иконка берутся из настроек раздела (CATALOG_SECTIONS), текст — короткий.
function catTagHtml(e){
  const secId = { product:'topup', guide:'guides', offer:'custom' }[e.kind];
  const sec = CATALOG_SECTIONS.find(c => c.id === secId) || {};
  const g = String(sec.glyph || '');
  const icon = g.startsWith('icon:') && ICONS[g.slice(5)] ? ICONS[g.slice(5)] : '<circle cx="12" cy="12" r="4"/>';
  return `<div class="cat-tag tone-${toneOf(catTone(sec.accent))}"><svg viewBox="0 0 24 24" aria-hidden="true">${icon}</svg><i>${escapeHtml(e.tag)}</i></div>`;
}

function renderCatalogList(){
  catalogLastPaint=null;
  // Товары «Нет в наличии» уходят в самый низ списка (порядок остальных сохраняется).
  const _all = catalogEntries();
  if(catalogHasQuery()){
    _all.forEach(e=>e.rank=kgOrderRank(e));
    _all.sort((a,b)=>a.rank-b.rank);
  }
  const _isOut = e => e.kind === 'product' && catalogEntryOut(e.item);
  const entries = _all.filter(e => !_isOut(e)).concat(_all.filter(_isOut));
  const wrap = document.getElementById('catalogList');
  const empty = document.getElementById('catalogEmpty');
  const label = document.getElementById('catalogSectionLabel');

  const secInfo = CATALOG_SECTIONS.find(c => c.id === state.catalogSection);
  if(catalogHasQuery()) label.textContent = `Результаты · ${entries.length}`;
  else if(secInfo) label.textContent = secInfo.title;
  else label.textContent = 'Каталог';

  wrap.innerHTML = '';
  if(!entries.length){
    const emptyInSection = !catalogHasQuery() && state.catalogCategory === 'all' && (state.catalogSection === 'guides' || state.catalogSection === 'custom');
    empty.querySelector('h3').textContent = emptyInSection ? 'Пока здесь пусто' : 'Ничего не найдено';
    empty.querySelector('p').textContent = emptyInSection ? 'Скоро добавим новые позиции' : 'Попробуйте изменить запрос или выбрать другую категорию';
    empty.style.display = 'block';
    return;
  }
  empty.style.display = 'none';

  entries.forEach(e => {
    const x=e.kind==='product'?e.item:e.kind==='guide'?e.guide:e.offer;
    const row=catalogEntryControl(e.kind,e.kind==='product'?kgId(x):x.id,()=>
      e.kind==='product'?openCatalogItem(x):e.kind==='guide'?openGuide(x):openOffer(x));
    row.className = 'prod-row';
    const tag = e.tag ? catTagHtml(e) : '';
    if(e.kind === 'product'){
      const entry = e.item;
      const out = catalogEntryOut(entry);
      if(out) row.classList.add('out');
      row.innerHTML = `
        <div class="glyph">${tileInner(entry.glyph,entry.imageUrl)}</div>
        <div class="info">${tag}<h4>${escapeHtml(entry.title)}</h4><span>${escapeHtml(entry.sub)}</span><small class="kgRating">${kgRating(kgId(entry))}</small></div>
        ${out ? '<div class="price txt">'+(storePauses.unavailable(kgId(entry))?'Временно недоступно':'Нет в наличии')+'</div>'
              : `<div class="price">${renderPriceCell(catalogItemPriceLabel(entry), catalogItemSale(entry))}</div><div class="go"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></div>`}`;
    } else {
      const x = e.kind === 'guide' ? e.guide : e.offer;
      row.innerHTML = `
        ${tileHtml(x.glyph, x.imageUrl, catTone(x.accent))}
        <div class="info">${tag}<h4>${escapeHtml(x.title)}</h4><span>${escapeHtml(x.sub)}</span>${e.kind==='guide' && x.productId ? `<small class="kgRating">${kgRating(x.productId)}</small>` : ''}</div>
        ${entryPriceHtml(x)}
        <div class="go"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></div>`;
    }
    wrap.appendChild(row);
  });
}

