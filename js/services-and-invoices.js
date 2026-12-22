/* ---- Экраны «Инструкция» и «Услуга» ---- */
function fillList(boxId, title, items, withDot){
  const box = document.getElementById(boxId);
  if(items && items.length){
    box.style.display = 'block';
    box.innerHTML = `<div class="dl-title">${title}</div>` +
      items.map(t => `<div class="dl-item">${withDot ? '<span class="dl-dot">✓</span>' : ''}<span>${escapeHtml(t)}</span></div>`).join('');
  } else { box.style.display = 'none'; box.innerHTML = ''; }
}

function openOffer(o){
  state.currentOffer = o;
  document.getElementById('offerGlyph').innerHTML = tileHtml(o.glyph, o.imageUrl, catTone(o.accent), 68);
  document.getElementById('offerTitle').textContent = o.title;
  document.getElementById('offerPrice').textContent = entryPriceText(o);
  setPriceSub('offerPriceSub', entryRubText(o));
  loadAntilopayRate().then(() => setPriceSub('offerPriceSub', entryRubText(o))).catch(() => {});
  const d = document.getElementById('offerDesc');
  d.textContent = o.desc; d.style.display = o.desc ? 'block' : 'none';
  fillList('offerIncludes', 'Что входит', o.includes, true);
  const term = document.getElementById('offerTerm');
  term.textContent = o.term ? '⏱ ' + o.term : ''; term.style.display = o.term ? 'block' : 'none';
  const buyable = !!linkedProductEntry(o.productId);
  // Доп. услуги и комментарий работают в режиме «написать менеджеру» (когда нет оплаты через products)
  state.offerAddonsSel = new Set();
  const ab = document.getElementById('offerAddons');
  const cm = document.getElementById('offerComment');
  cm.value = ''; cm.style.height = '';
  cm.style.display = buyable ? 'none' : 'block';
  if(!buyable && o.addons && o.addons.length){
    ab.style.display = 'block';
    ab.innerHTML = '<div class="ad-title">Дополнительно</div>' + o.addons.map(a => {
      const pr = a.priceUsd != null
        ? `<span class="ad-price">+${escapeHtml(fmtNum(a.priceUsd))} $${rubTxt(a.priceUsd) ? `<small>${escapeHtml(rubTxt(a.priceUsd))}</small>` : ''}</span>`
        : (a.price ? `<span class="ad-price">${escapeHtml(a.price)}</span>` : '');
      return `<div class="addon-row" data-id="${escapeHtml(a.id)}"><span class="ad-check">✓</span><span class="ad-name">${escapeHtml(a.title)}</span>${pr}</div>`;
    }).join('') + '<div class="addons-total" id="offerAddonsTotal" style="display:none;"></div>';
    ab.querySelectorAll('.addon-row').forEach(row => row.addEventListener('click', () => {
      const id = row.dataset.id;
      if(state.offerAddonsSel.has(id)) state.offerAddonsSel.delete(id); else state.offerAddonsSel.add(id);
      row.classList.toggle('on', state.offerAddonsSel.has(id));
      updateOfferTotal();
    }));
  } else { ab.style.display = 'none'; ab.innerHTML = ''; }
  document.getElementById('offerOrderBtn').textContent = o.buttonLabel || (buyable ? 'Заказать' : 'Обсудить и заказать');
  pushView('offer-detail', {sub:true, title:o.title});
}

function openGuide(g){
  state.currentGuide = g;
  rvGuideInfo(g);
  document.getElementById('guideGlyph').innerHTML = tileHtml(g.glyph, g.imageUrl, catTone(g.accent), 68);
  document.getElementById('guideTitle').textContent = g.title;
  document.getElementById('guidePrice').textContent = entryPriceText(g);
  setPriceSub('guidePriceSub', entryRubText(g));
  loadAntilopayRate().then(() => setPriceSub('guidePriceSub', entryRubText(g))).catch(() => {});
  const d = document.getElementById('guideDesc');
  d.textContent = g.desc; d.style.display = g.desc ? 'block' : 'none';
  fillList('guideHighlights', 'Что внутри', g.highlights, true);
  document.getElementById('guideBuyBtn').textContent = g.buttonLabel || 'Купить инструкцию';
  document.getElementById('guideDeliveryNote').style.display = (linkedProductEntry(g.productId) || (g.productId && g.priceUsd != null)) ? 'block' : 'none';
  pushView('guide-detail', {sub:true, title:g.title});
}

// ===================== СЧЕТА =====================
async function invoiceCall(payload){
  const initData = await waitForTelegramInitData();
  if(!initData) return { error:'no_init' };
  try {
    const { data, error } = await invokeRegion('invoice', { body: { init_data: initData, ...payload } });
    if(error || data?.error){
      let code = data?.error;
      if(!code && error && error.context && typeof error.context.json === 'function'){
        try { code = (await error.context.json())?.error; } catch(_){}
      }
      return { error: code || 'failed' };
    }
    return data || {};
  } catch(e){ console.error('invoice call failed:', e); return { error:'failed' }; }
}
const INVOICE_ERRORS = {
  no_init:'Откройте приложение через Telegram-бота', unauthorized:'Не удалось подтвердить пользователя Telegram',
  invoice_not_found:'Счёт не найден', invoice_not_yours:'Этот счёт выставлен другому пользователю',
  invoice_paid:'Счёт уже оплачен', invoice_cancelled:'Счёт отменён', invoice_expired:'Срок действия счёта истёк',
  invoice_busy:'Счёт сейчас обрабатывается, попробуйте через минуту', insufficient_funds:'Недостаточно средств на балансе',
  banned:'Аккаунт заблокирован. Обратитесь в поддержку', profile_not_found:'Профиль не найден',
  forbidden:'Нет доступа', invalid_params:'Проверьте заполнение полей'
};

function invoiceCodeFromLaunch(){
  try {
    const sp = window.Telegram?.WebApp?.initDataUnsafe?.start_param || '';
    if(/^inv_[A-Za-z0-9]{4,32}$/.test(sp)) return sp.slice(4);
    const q = new URLSearchParams(location.search).get('inv');
    if(q && /^[A-Za-z0-9]{4,32}$/.test(q)) return q;
  } catch(_){}
  return null;
}

async function openInvoiceByCode(code){
  const res = await invoiceCall({ action:'get', code });
  if(res.error){ showToast(INVOICE_ERRORS[res.error] || 'Не удалось открыть счёт'); return; }
  state.invoice = res.invoice;
  state.invoiceBusy = false;
  document.getElementById('invoiceGlyph').innerHTML = tileHtml('icon:card', '', 'blue', 68);
  pushView('invoice-detail', {sub:true, title:'Счёт'});
  renderInvoice();
  loadAntilopayRate().then(() => { if(state.invoice) renderInvoice(); }).catch(() => {});
}

function renderInvoice(){
  const inv = state.invoice;
  if(!inv || !document.getElementById('invoiceTitle')) return;
  document.getElementById('invoiceTitle').textContent = inv.title;
  document.getElementById('invoicePrice').textContent = rub(inv.amount);
  const r = usdToRub(inv.amount);
  setPriceSub('invoicePriceSub', r == null ? '' : '≈ ' + fmtNum(r) + ' ₽');
  const c = document.getElementById('invoiceComment');
  c.textContent = inv.comment || ''; c.style.display = inv.comment ? 'block' : 'none';

  const note = document.getElementById('invoiceNote');
  const btn = document.getElementById('invoicePayBtn');
  const setNote = (cls, text) => { note.className = 'note-box' + (cls ? ' ' + cls : ''); note.textContent = text; note.style.display = text ? 'block' : 'none'; };
  btn.classList.remove('disabled');

  if(inv.status === 'paid'){
    setNote('ok', '✅ Счёт оплачен. Менеджер скоро приступит к работе, подтверждение придёт вам в чат с ботом.');
    btn.style.display = 'none';
  } else if(inv.status === 'cancelled' || inv.status === 'expired' || inv.status === 'paying'){
    setNote('warn', inv.status === 'expired' ? 'Срок действия счёта истёк. Напишите менеджеру, он выставит новый.'
      : inv.status === 'paying' ? 'Счёт сейчас обрабатывается. Откройте его чуть позже.' : 'Счёт отменён.');
    btn.style.display = 'none';
  } else {
    btn.style.display = '';
    const bal = Number(state.balance) || 0;
    if(bal + 1e-9 >= inv.amount){
      setNote('', `Оплата спишется с вашего баланса. Сейчас на балансе: ${fmtNum(bal)} $`);
      btn.textContent = state.invoiceBusy ? 'Обрабатываем...' : `Оплатить ${fmtNum(inv.amount)} $`;
      if(state.invoiceBusy) btn.classList.add('disabled');
    } else {
      setNote('warn', `Не хватает ${fmtNum(inv.amount - bal)} $. На балансе: ${fmtNum(bal)} $. Пополните баланс и вернитесь к счёту.`);
      btn.textContent = 'Пополнить баланс';
    }
  }
}

async function payInvoice(){
  const inv = state.invoice;
  if(!inv || state.invoiceBusy) return;
  if(inv.status !== 'pending') return;
  if((Number(state.balance) || 0) + 1e-9 < inv.amount){ openTopup(); return; }
  state.invoiceBusy = true; renderInvoice();
  const res = await invoiceCall({ action:'pay', code: inv.code });
  state.invoiceBusy = false;
  if(res.error){
    showToast(INVOICE_ERRORS[res.error] || 'Не удалось оплатить. Попробуйте ещё раз');
    if(res.error === 'insufficient_funds') renderInvoice();
    else if(['invoice_paid','invoice_cancelled','invoice_expired'].includes(res.error)){
      inv.status = res.error === 'invoice_paid' ? 'paid' : res.error === 'invoice_expired' ? 'expired' : 'cancelled'; renderInvoice();
    } else renderInvoice();
    return;
  }
  inv.status = 'paid';
  state.balance = Number(res.balance);
  state.kcoinBalance = Number(res.kcoin_balance);
  state.ordersLoaded = false;
  renderBalance();
  showToast('Счёт оплачен');
}


// ===================== АДМИН-ПАНЕЛЬ: СТАТИСТИКА =====================
// Бэкенд: Edge Function 'invoice', action 'admin_analytics', body { period: 'day'|'week'|'month' }.
// Ответ (все поля необязательны, нет поля — на экране прочерк):
// { users, new_users, buyers, orders, revenue_usd, avg_check_usd, topups_usd,
//   pending, refunds_count, refunds_usd,
//   top_products:[{title,count,revenue_usd}], series:[{label,revenue_usd}] }
const AS_LABELS = { day:'Сегодня', week:'За 7 дней', month:'За 30 дней' };
state.asPeriod = 'day'; state.asReq = 0;
function asNum(v){ return (v==null || v==='' || isNaN(Number(v))) ? '—' : fmtNum(Number(v)); }
function asMoney(v){ return (v==null || v==='' || isNaN(Number(v))) ? '—' : fmtNum(Math.round(Number(v)*100)/100) + ' $'; }
function asSet(id, v){ document.getElementById(id).textContent = v; }
function asRenderTop(list){
  const box = document.getElementById('asTop'); box.textContent = '';
  if(!Array.isArray(list) || !list.length){
    const e = document.createElement('div'); e.className = 'as-empty'; e.textContent = 'Нет данных'; box.appendChild(e); return;
  }
  list.slice(0,5).forEach((p,i) => {
    const row = document.createElement('div'); row.className = 'as-top-row';
    [['rk', String(i+1)], ['nm', p.title || p.name || '—'], ['ct', '× ' + asNum(p.count ?? p.orders)], ['sm', asMoney(p.revenue_usd ?? p.revenue)]]
      .forEach(([c,txt]) => { const s = document.createElement('span'); s.className = c; s.textContent = txt; row.appendChild(s); });
    box.appendChild(row);
  });
}
function asRenderChart(series){
  const box = document.getElementById('asChartBox'), bars = document.getElementById('asBars');
  bars.textContent = '';
  box.querySelectorAll('.as-bar-lbls').forEach(n => n.remove());
  if(!Array.isArray(series) || series.length < 2){ box.style.display = 'none'; return; }
  const vals = series.map(s => Number(s.revenue_usd ?? s.revenue ?? 0) || 0);
  const max = Math.max(...vals, 0);
  vals.forEach((v,i) => {
    const d = document.createElement('div'); d.className = 'as-bar' + (v > 0 ? '' : ' zero');
    d.style.height = (max > 0 ? Math.max(3, Math.round(v / max * 100)) : 3) + '%';
    d.title = (series[i].label || '') + ': ' + asMoney(v);
    bars.appendChild(d);
  });
  const l = document.createElement('div'); l.className = 'as-bar-lbls';
  const f = document.createElement('span'); f.textContent = series[0].label || '';
  const e = document.createElement('span'); e.textContent = series[series.length-1].label || '';
  l.appendChild(f); l.appendChild(e); box.appendChild(l);
  box.style.display = '';
}
async function asLoad(){
  const period = state.asPeriod, req = ++state.asReq;
  const hero = document.getElementById('asHero'), btn = document.getElementById('asRefresh');
  asSet('asPeriodLbl', AS_LABELS[period]);
  btn.disabled = true; asSet('asUpdated', 'Загрузка...');
  const res = await invoiceCall({ action:'admin_analytics', period });
  if(req !== state.asReq) return; // уже выбран другой период
  btn.disabled = false;
  if(res.error){
    hero.classList.add('err');
    ['asRevenue','asOrders','asAvg','asUsers','asNew','asBuyers','asConv','asTopups','asPending','asRefundN','asRefundSum'].forEach(id => asSet(id, '—'));
    asRenderTop(null); asRenderChart(null);
    asSet('asUpdated', res.error === 'forbidden' ? 'Нет доступа' : 'Не удалось загрузить данные');
    return;
  }
  hero.classList.remove('err');
  const orders = res.orders ?? res.sales_count;
  const revenue = res.revenue_usd ?? res.revenue ?? res.earned;
  const users = res.users ?? res.visitors ?? res.active_users;
  const avg = res.avg_check_usd ?? ((orders > 0 && revenue != null) ? Number(revenue) / Number(orders) : null);
  const conv = (users > 0 && res.buyers != null) ? Math.round(Number(res.buyers) / Number(users) * 1000) / 10 + '%' : '—';
  asSet('asRevenue', asMoney(revenue));
  asSet('asOrders', asNum(orders));
  asSet('asAvg', asMoney(avg));
  asSet('asUsers', asNum(users));
  asSet('asNew', asNum(res.new_users));
  asSet('asBuyers', asNum(res.buyers));
  asSet('asConv', conv);
  asSet('asTopups', asMoney(res.topups_usd));
  asSet('asPending', asNum(res.pending));
  asSet('asRefundN', asNum(res.refunds_count));
  asSet('asRefundSum', asMoney(res.refunds_usd));
  asRenderTop(res.top_products);
  asRenderChart(res.series);
  asSet('asUpdated', 'Обновлено в ' + new Date().toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'}));
}
function asSetPeriod(p){
  state.asPeriod = p;
  document.querySelectorAll('#asSeg .as-pill').forEach(b => {
    const on = b.dataset.p === p; b.classList.toggle('active', on); b.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  asLoad();
}
function openAdminStats(){
  pushView('admin-stats', {sub:true, title:'Статистика и заработок'});
  asSetPeriod('day'); // по умолчанию — день
}

// ----- Форма выставления счёта (видна только админам; проверка на сервере) -----
async function checkInvoiceAdmin(){
  const res = await invoiceCall({ action:'is_admin' });
  const el = document.getElementById('linkAdminPanel');
  if(el) el.style.display = res.admin ? '' : 'none';
  if(res.admin) initAdminTickets();
}
async function createInvoiceFromForm(){
  const btn = document.getElementById('invCreateBtn');
  if(btn.classList.contains('disabled')) return;
  const amount = Number(String(document.getElementById('invAmount').value).replace(',', '.'));
  const title = document.getElementById('invTitle').value.trim();
  if(!title || !(amount > 0)){ showToast('Укажите название и сумму счёта'); return; }
  const payload = { action:'create', title, amount_usd: amount,
    comment: document.getElementById('invComment').value.trim(),
    telegram_id: document.getElementById('invTgId').value.trim() || null,
    days: document.getElementById('invDays').value.trim() || null };
  btn.classList.add('disabled'); btn.textContent = 'Создаём...';
  const res = await invoiceCall(payload);
  btn.classList.remove('disabled'); btn.textContent = 'Выставить счёт';
  if(res.error){ showToast(INVOICE_ERRORS[res.error] || 'Не удалось создать счёт'); return; }
  const out = document.getElementById('invResult');
  let msg = payload.telegram_id
    ? (res.sent ? '✅ Счёт отправлен покупателю в личные сообщения.' : '⚠️ Счёт создан, но бот не смог написать покупателю (он должен хотя бы раз запустить бота' + (res.no_button ? ', и не заданы MINIAPP_LINK/MINIAPP_URL' : '') + '). Отправьте ему ссылку вручную.')
    : '✅ Счёт создан. Отправьте ссылку покупателю: ';
  if(res.link) msg += `\n${res.link}`;
  else msg += `\nКод счёта: ${res.code} (задайте секрет MINIAPP_LINK, чтобы получать готовую ссылку)`;
  out.textContent = msg; out.style.whiteSpace = 'pre-line'; out.style.display = 'block';
  if(res.link){ try { await navigator.clipboard.writeText(res.link); showToast('Ссылка скопирована'); } catch(_){} }
}

function messageManager(text){
  openExternalLink(`${OFFERS_MANAGER_URL}?text=${encodeURIComponent(text)}`);
}
// Итого ≈ базовая цена + выбранные доп. услуги. Считается только если у всех выбранных позиций указана цена в $.
function offerTotals(o){
  const chosen = (o.addons || []).filter(a => state.offerAddonsSel && state.offerAddonsSel.has(a.id));
  if(!chosen.length || o.priceUsd == null) return null;
  if(chosen.some(a => a.priceUsd == null)) return null;
  const usd = o.priceUsd + chosen.reduce((s, a) => s + a.priceUsd, 0);
  return { usd, rub: usdToRub(usd) };
}
function refreshOfferRub(){
  try {
    if(typeof renderCatalogView === 'function' && document.getElementById('catalogList')) renderCatalogView();
    if(state.currentOffer) setPriceSub('offerPriceSub', entryRubText(state.currentOffer));
    if(state.currentGuide) setPriceSub('guidePriceSub', entryRubText(state.currentGuide));
    updateOfferTotal();
  } catch(e){ console.warn('refreshOfferRub', e); }
}
function updateOfferTotal(){
  const el = document.getElementById('offerAddonsTotal');
  const o = state.currentOffer;
  if(!el || !o) return;
  const t = offerTotals(o);
  if(!t){ el.style.display = 'none'; return; }
  el.style.display = 'flex';
  el.innerHTML = `<span>Итого примерно</span><span class="at-val">${escapeHtml(fmtNum(t.usd))} $${t.rub != null ? ` · ≈ ${escapeHtml(fmtNum(t.rub))} ₽` : ''}</span>`;
}
function orderOffer(o){
  if(o.productId && openLinkedProduct(o.productId)) return;   // есть оплата через products
  const lines = [`Здравствуйте! Хочу заказать услугу: «${o.title}».`];
  if(o.priceText || o.priceUsd != null){
    const rt = entryRubText(o);
    const base = o.priceText || (fmtNum(o.priceUsd) + ' $');
    const fromBase = /^\s*от\s/i.test(base) ? base : 'от ' + base;   // в тексте цена всегда «от …»
    lines.push(`Цена: ${fromBase}${rt ? ' (' + rt + ')' : ''}`);
  }
  const chosen = (o.addons || []).filter(a => state.offerAddonsSel && state.offerAddonsSel.has(a.id));
  if(chosen.length){
    lines.push('', 'Дополнительно:');
    chosen.forEach(a => {
      const p = a.priceUsd != null
        ? ` (+${fmtNum(a.priceUsd)} $${usdToRub(a.priceUsd) != null ? ', ' + rubTxt(a.priceUsd) : ''})`
        : (a.price ? ` (${a.price})` : '');
      lines.push(`• ${a.title}${p}`);
    });
  }
  const tot = offerTotals(o);
  if(tot) lines.push('', `Итого от ${fmtNum(tot.usd)} $${tot.rub != null ? ' (от ' + fmtNum(tot.rub) + ' ₽)' : ''}`);
  const note = (document.getElementById('offerComment').value || '').trim();
  if(note) lines.push('', 'Пожелания: ' + note);
  messageManager(lines.join('\n'));
}
function buyGuide(g){
  // старый путь: инструкция привязана к товару из products
  if(g.productId && openLinkedProduct(g.productId)) return;
  // инструкция создана в guides: сразу оформляем покупку, ссылка придёт ботом в личный чат
  if(g.productId && g.priceUsd != null){
    const purchase = {
      cat: 'services', glyph: '📘', title: g.title,
      recipient: null, recipient2: null, field2Label: '',
      price: g.priceUsd,           // только для чека на экране, реальную цену считает create-order
      product_id: g.productId,
      qty: 1
    };
    state.pendingPurchase = purchase;
    renderCheckoutReceipt(purchase);
    pushView('checkout', {sub:true, title:'Подтверждение'});
    return;
  }
  // нет product_id или цены: единственный запасной вариант, написать менеджеру
  messageManager(`Здравствуйте! Хочу купить инструкцию: «${g.title}».`);
}

