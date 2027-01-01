// «Сообщить о наличии»: подписка на уведомление в Telegram (функция stock-subscribe, рассылает stock-notify)
const STOCK_SUB_BUSY = new Map();             // ключ -> запрос «в полёте»
const STOCK_SUB_KEY = 'stockSubs';
const STOCK_SUB_TTL = 30*24*60*60*1000;         // столько же живёт подписка на сервере
const BELL_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>';
const CHECK_SVG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';

// Локальная память о подписках: только для вида кнопки, источник истины — сервер
function stockSubKey(productId, idx){
  const uid = window.Telegram?.WebApp?.initDataUnsafe?.user?.id || window.__webUid || 0;
  return uid + ':' + productId + ':' + idx;
}
function isTgApp(){ return !!(window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData); }
function readStockSubs(){ try { return JSON.parse(localStorage.getItem(STOCK_SUB_KEY)) || {}; } catch(_){ return {}; } }
function isStockSubscribed(key){ return Date.now() - (readStockSubs()[key] || 0) < STOCK_SUB_TTL; }
function saveStockSub(key, on){
  try {
    const m = readStockSubs();
    if(on) m[key] = Date.now(); else delete m[key];
    localStorage.setItem(STOCK_SUB_KEY, JSON.stringify(m));
  } catch(_){}
}

function paintNotifyChip(chip, on){
  chip.classList.toggle('subscribed', on);
  chip.querySelector('.sub.stock.out').innerHTML = on ? CHECK_SVG + 'Уведомим' : BELL_SVG + 'Нет в наличии';
  chip.setAttribute('aria-label', (chip.querySelector('.amt')?.textContent || '') + (on ? ': нет в наличии, вы подписаны' : ': нет в наличии, сообщить о поступлении'));
}
function setupNotifyChip(chip, productId, idx){
  const key = stockSubKey(productId, idx);
  chip.classList.add('disabled', 'notify');
  chip.dataset.notifyKey = key;
  chip.dataset.notifyProduct = productId;
  chip.dataset.notifyIdx = String(idx);
  chip.setAttribute('role', 'button');
  chip.setAttribute('aria-haspopup', 'dialog');
  chip.tabIndex = 0;
  paintNotifyChip(chip, isStockSubscribed(key));
  chip.addEventListener('click', () => openStockSheet(productId, idx, chip));
  chip.addEventListener('keydown', e => {
    if(e.key === 'Enter' || e.key === ' '){ e.preventDefault(); chip.click(); }
  });
}
// После входа на сайте меняется ключ (появляется id пользователя) — пересчитываем кнопки
function refreshNotifyKeys(){
  document.querySelectorAll('.chip.notify').forEach(c => {
    if(c.dataset.notifyProduct == null) return;
    c.dataset.notifyKey = stockSubKey(c.dataset.notifyProduct, Number(c.dataset.notifyIdx));
    paintNotifyChip(c, isStockSubscribed(c.dataset.notifyKey));
  });
}
// Чипы могли перерисоваться, пока шёл запрос, — ищем по ключу
function repaintNotifyChips(key){
  document.querySelectorAll('.chip.notify').forEach(c => {
    if(c.dataset.notifyKey === key) paintNotifyChip(c, isStockSubscribed(key));
  });
}

// Запрос к серверу без UI. Повторный вызов для того же номинала получает тот же запрос
function subscribeStockWeb(productId, idx){
  const key = stockSubKey(productId, idx);
  if(STOCK_SUB_BUSY.has(key)) return STOCK_SUB_BUSY.get(key);
  const request = (async () => {
    try {
      const initData = await waitForTelegramInitData();
      if(!supabaseClient || !initData){
        const inBrowser = !(window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData);
        return inBrowser
          ? { error: 'Войдите в аккаунт, чтобы подписаться', needLogin: true }
          : { error: 'Откройте магазин из Telegram-бота, чтобы подписаться' };
      }
      const { data, error } = await invokeFast('stock-subscribe', {
        body: { init_data: initData, product_id: productId, variant_index: idx }
      });
      let code = data && data.error;
      if(!code && error && error.context && typeof error.context.json === 'function'){
        try { code = (await error.context.json())?.error; } catch(_){}
      }
      if(error || !data || data.error){
        if(code === 'limit') return { error: 'Можно подписаться не более чем на 20 товаров' };
        logClientError('stock_subscribe_failed', String(code || (error && error.message) || 'unknown'));
        return { error: 'Не удалось подписаться. Попробуйте ещё раз' };
      }
      saveStockSub(key, true);
      repaintNotifyChips(key);
      if(typeof loadStockInbox === 'function') loadStockInbox(true);
      return { ok: true };
    } catch(e){
      logClientError('stock_subscribe_failed', e);
      return { error: 'Не удалось подписаться. Попробуйте ещё раз' };
    }
  })().finally(() => STOCK_SUB_BUSY.delete(key));
  STOCK_SUB_BUSY.set(key, request);
  return request;
}

let STOCK_SHEET = null;
let STOCK_SHEET_RETURN = null;   // куда вернуть фокус
function ensureStockSheet(){
  if(STOCK_SHEET) return STOCK_SHEET;
  const el = document.createElement('div');
  el.className = 'ns-wrap';
  el.innerHTML = '<div class="ns-dim"></div><div class="ns-sheet" role="dialog" aria-modal="true" aria-labelledby="nsTitle">'
    + '<div class="ns-grab"></div><div class="ns-orb"></div><h2 class="ns-title" id="nsTitle"></h2><p class="ns-text" aria-live="polite"></p>'
    + '<div class="ns-error" role="alert" hidden></div><button type="button" class="ns-cta"></button><button type="button" class="ns-alt" hidden></button></div>';
  document.body.appendChild(el);
  el.querySelector('.ns-dim').addEventListener('click', closeStockSheet);
  document.addEventListener('keydown', e => { if(e.key === 'Escape') closeStockSheet(); });
  return (STOCK_SHEET = el);
}
function closeStockSheet(){
  if(!STOCK_SHEET || !STOCK_SHEET.classList.contains('show')) return;
  STOCK_SHEET.classList.remove('show');
  if(STOCK_SHEET_RETURN && STOCK_SHEET_RETURN.isConnected) STOCK_SHEET_RETURN.focus({preventScroll:true});
}
function openStockSheet(productId, idx, chip){
  const el = ensureStockSheet();
  const key = stockSubKey(productId, idx);
  const q = sel => el.querySelector(sel);
  const cta = q('.ns-cta'), alt = q('.ns-alt'), err = q('.ns-error');
  const name = chip.querySelector('.amt')?.textContent.trim() || 'Этот товар';
  el.dataset.key = key;
  STOCK_SHEET_RETURN = chip;

  const showDone = () => {
    q('.ns-sheet').classList.add('done');
    q('.ns-orb').innerHTML = CHECK_SVG;
    q('.ns-title').textContent = 'Готово, мы напишем';
    q('.ns-text').textContent = name + (isTgApp()
      ? ': пришлём сообщение в Telegram-боте, как только появится в наличии.'
      : ': покажем уведомление здесь, в колокольчике 🔔 вверху страницы, как только появится в наличии.');
    cta.disabled = false; cta.textContent = 'Отлично'; cta.onclick = closeStockSheet;
    alt.hidden = true; err.hidden = true;
  };
  const submit = async () => {
    cta.disabled = true; cta.textContent = 'Подписываем…'; err.hidden = true;
    const res = await subscribeStockWeb(productId, idx);
    if(el.dataset.key !== key) return;       // уже открыли другой номинал
    if(res.needLogin){
      closeStockSheet();
      showToast(res.error);
      try{ authUI.open('authStepMain'); }catch(_){}
      return;
    }
    if(res.ok){
      showDone();
      try { window.Telegram?.WebApp?.HapticFeedback?.notificationOccurred('success'); } catch(_){}
    } else {
      cta.disabled = false; cta.innerHTML = BELL_SVG + 'Попробовать ещё раз';
      err.textContent = res.error; err.hidden = false;
    }
  };

  // Ближайший номинал, который можно купить прямо сейчас
  const chips = Array.from(chip.parentElement.children);
  const at = chips.indexOf(chip);
  const other = chips.filter(c => !c.classList.contains('notify'))
    .sort((a, b) => Math.abs(chips.indexOf(a) - at) - Math.abs(chips.indexOf(b) - at))[0];

  if(isStockSubscribed(key)){
    showDone();
    subscribeStockWeb(productId, idx);       // тихо проверяем, что подписка на сервере ещё жива
  } else {
    q('.ns-sheet').classList.remove('done');
    q('.ns-orb').innerHTML = BELL_SVG;
    q('.ns-title').textContent = name + ': нет в наличии';
    q('.ns-text').textContent = (isTgApp() ? 'Напишем в Telegram' : 'Покажем уведомление на сайте') + ', когда появится. Это бесплатно и ни к чему не обязывает.';
    cta.disabled = false; cta.innerHTML = BELL_SVG + 'Сообщить о наличии'; cta.onclick = submit;
    err.hidden = true;
    alt.hidden = !other;
    if(other){
      const price = other.querySelector('.sub:not(.stock) span')?.textContent || '';
      alt.innerHTML = '<span>Есть сейчас: <b></b> <span></span></span><em>Выбрать ›</em>';
      alt.querySelector('b').textContent = other.querySelector('.amt').textContent.trim();
      alt.querySelector('span span').textContent = price;
      alt.onclick = () => { STOCK_SHEET_RETURN = other; closeStockSheet(); other.click(); };
    }
  }
  el.classList.add('show');
  cta.focus({preventScroll:true});
}

/* ---------- Колокольчик: уведомления «снова в наличии» в браузере ---------- */
const INBOX = { checkedAt: null, checkedUid: null, items: [], timer: null, wrap: null, btn: null, badge: null, loading: null, revision: 0, failed: false, removing: new Set() };
const INBOX_SEEN_KEY = 'stockInboxSeen';
function inboxSeen(){ try { return JSON.parse(localStorage.getItem(INBOX_SEEN_KEY)) || {}; } catch(_){ return {}; } }
function inboxMarkSeen(){
  try {
    const m = {}; INBOX.items.forEach(i => { m[i.id] = 1; });   // старые id отбрасываем
    localStorage.setItem(INBOX_SEEN_KEY, JSON.stringify(m));
  } catch(_){}
}
function inboxProductInfo(row){
  const ref = PRODUCTS_BY_ID[row.product_id];
  let title = '', label = '';
  try {
    if(ref && ref.type === 'rate'){ title = RATE_CONFIG[ref.key]?.title || ''; }
    else if(ref && ref.type === 'more-item'){
      const c = MORE_ITEM_CONFIG[ref.key]; title = c?.title || ''; label = c?.plans?.[row.variant_index]?.label || '';
    } else if(ref && ref.type === 'list-item'){
      const it = LIST_CONFIG[ref.listKey]?.items.find(i => i.id === ref.itemId);
      title = it?.title || ''; label = it?.variants?.[row.variant_index]?.label || '';
    }
  } catch(_){}
  return { ref, title: title || 'Товар', label };
}
function paintBell(){
  if(!INBOX.btn) return;
  const seen = inboxSeen();
  const n = INBOX.items.filter(i => !seen[i.id]).length;
  INBOX.badge.textContent = n > 9 ? '9+' : String(n);
  INBOX.badge.hidden = n === 0;
}
async function loadStockInbox(silent){
  const uid = window.__webUid;
  if(!supabaseClient || !uid || isTgApp()) return;
  if(INBOX.loading) return INBOX.loading;
  // Ручная проверка тоже начинает новый интервал.
  if(INBOX.btn){
    clearInterval(INBOX.timer);
    INBOX.timer = setInterval(() => { if(!document.hidden) loadStockInbox(false); }, 10 * 60 * 1000);
  }
  INBOX.checkedAt = Date.now();
  INBOX.checkedUid = uid;
  const revision = INBOX.revision;
  const current = () => uid === window.__webUid && revision === INBOX.revision;
  INBOX.loading = (async () => {
    try {
      const { data, error } = await supabaseClient.rpc('kg_stock_inbox_v1');
      if(!current()) return;
      if(error || !Array.isArray(data)){ INBOX.failed = true; return; }
      INBOX.failed = false;
      const seen = inboxSeen();
      const fresh = data.filter(i => !seen[i.id] && !INBOX.items.some(o => o.id === i.id));
      INBOX.items = data;
      paintBell();
      if(fresh.length && !silent){
        const f = inboxProductInfo(fresh[0]);
        showToast('🔔 Снова в наличии: ' + f.title + (f.label ? ' · ' + f.label : '') + (fresh.length > 1 ? ' и ещё ' + (fresh.length - 1) : ''));
      }
    } catch(_){ if(current()) INBOX.failed = true; }
  })();
  try { await INBOX.loading; } finally { INBOX.loading = null; }
}
function renderInbox(){
  const list = INBOX.wrap.querySelector('.nb-list');
  list.innerHTML = '';
  if(INBOX.failed){
    list.innerHTML = '<div class="nb-empty">Не удалось обновить уведомления. Откройте список ещё раз.</div>';
    if(!INBOX.items.length) return;
  }
  if(!INBOX.items.length){
    list.innerHTML = '<div class="nb-empty">Пока пусто. Нажмите на товар «Нет в наличии» и выберите «Сообщить о наличии» — когда он появится, уведомление будет здесь.</div>';
    return;
  }
  INBOX.items.forEach(row => {
    const info = inboxProductInfo(row);
    const el = document.createElement('div');
    el.className = 'nb-item';
    el.innerHTML = '<div class="nb-ic">' + BELL_SVG + '</div><div class="nb-body"><div class="nb-name"></div><div class="nb-sub">Снова в наличии</div></div>'
      + '<button type="button" class="nb-open">Открыть</button><button type="button" class="nb-x" aria-label="Убрать">✕</button>';
    el.querySelector('.nb-name').textContent = info.title + (info.label ? ' · ' + info.label : '');
    const open = el.querySelector('.nb-open');
    if(!info.ref) open.hidden = true;
    open.onclick = () => { closeInbox(); openCatalogItem(info.ref); };
    const remove = el.querySelector('.nb-x');
    remove.onclick = async () => {
      const uid = window.__webUid;
      if(!uid || INBOX.removing.has(row.id)) return;
      INBOX.removing.add(row.id);
      remove.disabled = true;
      try {
        const { data, error } = await supabaseClient.rpc('kg_stock_dismiss_v1', { p_id: row.id });
        if(uid !== window.__webUid) return;
        if(error || data !== true) throw new Error('dismiss_failed');
      } catch(_){
        if(uid === window.__webUid) showToast('Не удалось убрать уведомление. Попробуйте ещё раз.');
        return;
      } finally {
        INBOX.removing.delete(row.id);
        remove.disabled = false;
      }
      INBOX.revision++;
      INBOX.items = INBOX.items.filter(i => i.id !== row.id);
      renderInbox(); paintBell();
      saveStockSub(stockSubKey(row.product_id, row.variant_index), false);
      repaintNotifyChips(stockSubKey(row.product_id, row.variant_index));
    };
    list.appendChild(el);
  });
}
function openInbox(){
  if(!INBOX.wrap){
    const el = document.createElement('div');
    el.className = 'nb-wrap';
    el.innerHTML = '<div class="nb-dim"></div><div class="nb-sheet" role="dialog" aria-modal="true" aria-labelledby="nbTitle">'
      + '<div class="nb-head"><h2 class="nb-title" id="nbTitle">Уведомления</h2><button type="button" class="nb-close">Закрыть</button></div><div class="nb-list"></div></div>';
    document.body.appendChild(el);
    el.querySelector('.nb-dim').addEventListener('click', closeInbox);
    el.querySelector('.nb-close').addEventListener('click', closeInbox);
    document.addEventListener('keydown', e => { if(e.key === 'Escape') closeInbox(); });
    INBOX.wrap = el;
  }
  renderInbox();
  INBOX.wrap.classList.add('show');
  inboxMarkSeen(); paintBell();
  loadStockInbox(true).then(() => { if(INBOX.wrap.classList.contains('show')){ renderInbox(); inboxMarkSeen(); paintBell(); } });
}
function closeInbox(){ if(INBOX.wrap) INBOX.wrap.classList.remove('show'); }
function initStockInbox(){
  if(INBOX.btn || isTgApp()) return;
  const right = document.querySelector('.topbar-right');
  if(!right) return;
  const b = document.createElement('button');
  b.type = 'button'; b.className = 'bell-btn show'; b.id = 'btnBell';
  b.setAttribute('aria-label', 'Уведомления о наличии');
  b.innerHTML = BELL_SVG + '<span class="notif-badge" hidden>0</span>';
  right.insertBefore(b, right.firstChild);
  INBOX.btn = b; INBOX.badge = b.querySelector('.notif-badge');
  b.addEventListener('click', openInbox);
  loadStockInbox(false);
  document.addEventListener('visibilitychange', () => {
    if(document.hidden) return;
    const age = Date.now() - INBOX.checkedAt;
    if(INBOX.checkedUid !== window.__webUid || age < 0 || age >= 120000) loadStockInbox(false);
  });
}

