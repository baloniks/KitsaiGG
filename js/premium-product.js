function renderPremiumProduct(id){
  state.currentCategory = id;
  state.premiumSelected = null; state.premiumVarGroup = null;
  state.premiumOfferMap = {}; state.premiumOfferId = null;
  { const ob = document.getElementById('premiumOffers'); if(ob){ ob.style.display = 'none'; ob.innerHTML = ''; } }
  const cfg = MORE_ITEM_CONFIG[id];
  renderRelatedLinks('premiumRelatedLinks', cfg.relatedLinks, {icon: cfg.selfLinkIcon, label: cfg.selfLinkLabel, productId: id});
  renderWarningBox('premiumWarning', 'premiumWarningText', cfg.warningText);
  document.getElementById('premiumFieldWrap').style.display = cfg.needsField ? '' : 'none';
  document.getElementById('premiumFieldLabel').textContent = cfg.fieldLabel;
  document.getElementById('premiumUsername').placeholder = cfg.fieldPlaceholder || '@username';
  document.getElementById('premiumUsername').value = '';
  document.getElementById('premiumFieldWrap2').style.display = cfg.needsField2 ? '' : 'none';
  renderExtraFields2('premiumFieldWrap2', 'premium', cfg.fields2);
  document.getElementById('premiumPlanLabel').textContent = cfg.planLabel;
  document.getElementById('premiumHint').innerHTML = renderDescriptionHtml(cfg.hint);
  const premiumDesc = document.getElementById('premiumDescription');
  premiumDesc.innerHTML = renderDescriptionHtml(cfg.description);
  premiumDesc.style.display = cfg.description ? '' : 'none';
  const premiumDescTitle = document.getElementById('premiumDescriptionTitle');
  premiumDescTitle.innerHTML = renderDescriptionHtml(cfg.descriptionTitle);
  premiumDescTitle.style.display = (cfg.description && cfg.descriptionTitle) ? '' : 'none';
  renderFaqBlock('premium', cfg.faqTitle, cfg.faqItems);
  const premiumDesc2 = document.getElementById('premiumDescription2');
  document.getElementById('premiumDescription2Text').innerHTML = renderDescriptionHtml(cfg.description2);
  kgProduct('premium',id,cfg);
  premiumDesc2.style.display = cfg.description2 ? '' : 'none';
  setupConsent('premium', cfg.title, !!cfg.description, updatePremiumSummary, cfg.consentText);
  // Альтернативные предложения: рисуем сразу из кэша (если он есть), свежие данные подтягиваем в фоне
  const premCached = cfg.plans.length ? peekOfferMap(id) : null;
  if(premCached) state.premiumOfferMap = premCached;
  const premGrid = document.getElementById('premiumChips');
  renderPremiumChips(cfg);
  if(cfg.plans.length && !premCached){
    premGrid.style.visibility = 'hidden';   // кэша нет вообще: прячем чипы (место сохраняется) до ответа
    offersWithTimeout(fetchOfferMap(id)).then(m => {
      if(state.currentCategory !== id) return;
      state.premiumOfferMap = m;
      renderPremiumChips(cfg); renderPremiumOffers(cfg); updatePremiumSummary();
      premGrid.style.visibility = '';
    });
  } else {
    premGrid.style.visibility = '';
    if(premCached) revalidateOffers(id, premCached, m => {
      if(state.currentCategory !== id) return;
      state.premiumOfferMap = m;
      renderPremiumChips(cfg); renderPremiumOffers(cfg); updatePremiumSummary();
    });
  }
  updatePremiumSummary();
}

// Предложения выбранного номинала more-item: альтернативные + стандартное, если оно в наличии
function premiumOffersFor(cfg, i){
  if(storePauses.alternate())return [];
  const list = ((state.premiumOfferMap || {})[i] || []).map(o => ({
    id: o.listing_id != null ? String(o.listing_id) : 'ge' + i,
    listingId: o.listing_id != null ? Number(o.listing_id) : null,
    provider: 'alt', price: Number(o.price_usd),
    stab: o.stability == null ? null : Number(o.stability), sec: o.delivery_seconds,
    note: o.note == null ? null : String(o.note),
    title: o.offer_title || null,
  }));
  if(!list.length) return [];   // альтернативных нет: покупка как раньше
  const v = cfg.plans[i];
  if(!storePauses.standard(state.currentCategory) && v && variantPrice(v) > 0 && stdOfferAvailable(cfg.stockInfo, i)){
    list.push({ id: 'std', listingId: null, provider: 'std', price: variantPrice(v), stab: null, sec: null });
  }
  return list.sort((a, b) => a.price - b.price);
}
function premiumSelectedOffer(cfg){
  if(!cfg || state.premiumSelected == null) return null;
  return premiumOffersFor(cfg, state.premiumSelected).find(o => o.id === String(state.premiumOfferId)) || null;
}
function renderPremiumOffers(cfg){
  const box = document.getElementById('premiumOffers');
  if(!box) return;
  const i = state.premiumSelected;
  const list = (cfg && i != null) ? premiumOffersFor(cfg, i) : [];
  if(!list.length){ box.style.display = 'none'; box.innerHTML = ''; state.premiumOfferId = null; return; }
  if(!list.some(o => o.id === String(state.premiumOfferId))) state.premiumOfferId = list[0].id; // по умолчанию самое дешёвое
  box.style.display = '';
  box.innerHTML = '<div class="offer-title">Выберите предложение</div>' + list.map((o, k) => {
    const meta = offerMetaText(o);
    return `<div class="offer-row${o.id === String(state.premiumOfferId) ? ' selected' : ''}" data-offer="${o.id}">
      <span class="op">${k === 0 ? '🔥 ' : ''}${rub(o.price)}${o.title ? `<span class="ot">${escapeHtml(o.title)}</span>` : ''}</span>${offerMetaHtml(meta)}</div>`;
  }).join('');
  box.querySelectorAll('.offer-row').forEach(el => el.addEventListener('click', () => {
    state.premiumOfferId = el.dataset.offer;
    renderPremiumOffers(cfg);
    updatePremiumSummary();
  }));
  applyPager(box, '.offer-row', PAGE_ROWS, state.currentCategory + ':' + i, 'inside');
}

// Порядок и подкатегории номиналов — ТОЛЬКО отображение.
// В products.variants у номинала можно задать необязательные поля:
//   "sort":  число — место в списке (меньше = выше; без sort номинал стоит по своему месту в массиве)
//   "group": текст — подкатегория (вкладка), напр. "Алмазы", "Пассы"
// Сам массив variants не переставляется: variant_index, gengine_offers, stock_info,
// market_offers и автовыдача продолжают работать по прежним индексам.
function variantView(list, wanted, visible=()=>true){
  const num = x => (x != null && x !== '' && !isNaN(Number(x))) ? Number(x) : NaN;
  const rows = list.map((v, i) => {
    const n = num(v && v.sort), na = num(v && v.sort_all);
    const s = isNaN(n) ? i : n;
    return { i, s, sa: isNaN(na) ? s : na, g: String((v && v.group) || '').trim() };
  }).filter(r=>visible(r.i));
  if(rows.some(r => r.g)) rows.forEach(r => { if(!r.g) r.g = 'Прочее'; });
  const bySort = rows.slice().sort((a, b) => a.s - b.s || a.i - b.i);
  const groups = [];
  bySort.forEach(r => { if(r.g && !groups.includes(r.g)) groups.push(r.g); });
  // Если групп две и больше, первой вкладкой автоматически идёт «Все».
  // Во вкладке «Все» порядок задаёт sort_all (если нет — sort), в остальных вкладках — sort.
  const ALL = 'Все';
  const tabs = groups.length > 1 ? (groups.includes(ALL) ? groups : [ALL].concat(groups)) : [];
  const active = tabs.length ? (tabs.includes(wanted) ? wanted : tabs[0]) : null;
  const isAll = !active || (active === ALL && !groups.includes(ALL));
  const list2 = isAll
    ? rows.slice().sort((a, b) => a.sa - b.sa || a.i - b.i)
    : bySort.filter(r => r.g === active);
  return { order: list2.map(r => r.i), groups: tabs, active };
}
function renderVarTabs(id, vv, onPick){
  const el = document.getElementById(id);
  if(!el) return;
  el.innerHTML = '';
  if(!vv.groups.length){ el.style.display = 'none'; return; }
  el.style.display = '';
  vv.groups.forEach(g => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'var-tab' + (g === vv.active ? ' active' : '');
    b.textContent = g;
    b.addEventListener('click', () => { if(g !== vv.active) onPick(g); });
    el.appendChild(b);
  });
}

// Чипы тарифов/номиналов. Если у номинала есть альтернативные предложения, пишем «от X $ · предложений: N»
// и не блокируем чип, даже когда нет стандартного остатка.
function renderPremiumChips(cfg){
  const grid = document.getElementById('premiumChips');
  grid.innerHTML = '';
  clearGridPager(grid);
  storePauses.detail('premium-product',state.currentCategory,state.premiumOfferMap);
  const vv = variantView(cfg.plans, state.premiumVarGroup,i=>storePauses.visible(state.currentCategory,cfg,cfg.plans[i],i,state.premiumOfferMap));
  state.premiumVarGroup = vv.active;
  renderVarTabs('premiumVarTabs', vv, g => { state.premiumVarGroup = g; renderPremiumChips(cfg); });
  vv.order.forEach(i => {
    const p = cfg.plans[i];
    const offers = premiumOffersFor(cfg, i);
    const chip = document.createElement('div');
    chip.dataset.variantIndex=String(i);
    chip.className = 'chip' + (state.premiumSelected === i ? ' selected' : '');
    const hasSale = p.old_price != null && !offers.length;
    // Длинные названия тарифов (>16 символов) уменьшаем, см. .chip .amt.long в CSS
    const isLong = String(p.label || '').length > 16;
    const sl = offers.length ? '' : stockLabelFor(cfg.stockInfo, i);
    const priceHtml = offers.length
      ? `<div class="sub"><span>от ${rub(offers[0].price)}</span></div>`
      : chipPriceHtml(chip, variantPrice(p), p.old_price);
    chip.innerHTML = `
      <div class="amt${isLong ? ' long' : ''}">${p.label}</div>
      ${priceHtml}${offers.length ? `<div class="sub stock">предложений: ${offers.length}</div>` : (sl ? `<div class="sub stock${sl === 'Нет в наличии' ? ' out' : ''}">${sl}</div>` : '')}`;
    if(!offers.length && isOutOfStock(cfg.stockInfo, i)){
      setupNotifyChip(chip, state.currentCategory, i);
    } else {
      saveStockSub(stockSubKey(state.currentCategory, i), false);
      chip.addEventListener('click', () => selectPremium(i, chip));
    }
    grid.appendChild(chip);
  });
  applyPager(grid, '.chip', chipsPerPage(grid), state.currentCategory + '|' + (vv.active || ''), 'after');
}

function selectPremium(i, el){
  document.querySelectorAll('#premiumChips .chip').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  state.premiumSelected = i;
  state.premiumOfferId = null;
  renderPremiumOffers(MORE_ITEM_CONFIG[state.currentCategory]);
  updatePremiumSummary();
}

function updatePremiumSummary(){
  kgTime('premium');
  const btn = document.getElementById('premiumBuyBtn');
  const cfg = MORE_ITEM_CONFIG[state.currentCategory];
  const totalSubEl = document.getElementById('premiumTotalSub');
  if(state.premiumSelected == null){
    document.getElementById('premiumPlanVal').textContent = '—';
    document.getElementById('premiumTotalVal').textContent = '— $';
    if(totalSubEl) totalSubEl.textContent = '— ₽';
    btn.textContent = cfg.selectPrompt;
    btn.classList.add('disabled');
    return;
  }
  const plan = cfg.plans[state.premiumSelected];
  const offerSel = premiumSelectedOffer(cfg);
  const price = offerSel ? offerSel.price : variantPrice(plan);
  document.getElementById('premiumPlanVal').textContent = plan.label;
  document.getElementById('premiumTotalVal').textContent = rub(price);
  // Под "Итого" в $ — примерная сумма в ₽. Берётся напрямую из колонки price
  // внутри variants (а не через variantPrice, который для основной суммы
  // выше отдаёт приоритет rate_usd/price_usd) — иначе поле дублировало
  // долларовую сумму под видом рублей.
  const priceRub = Number(plan.price) || 0;
  if(totalSubEl){
    // У предложения (альтернативное и др.) рублёвой цены в базе нет: считаем по курсу Antilopay от суммы в $.
    if(offerSel && !ANTILOPAY_USD_RUB_RATE && !state._premiumRubRateAsked){
      state._premiumRubRateAsked = true;
      loadAntilopayRate().then(() => { try { updatePremiumSummary(); } catch(e){} }).catch(() => {});
    }
    const offerRub = offerSel ? usdToRub(price) : null;
    totalSubEl.textContent = offerSel ? (offerRub != null ? `≈ ${fmtNum(offerRub)}₽` : '—₽') : `${fmtNum(priceRub)}₽`;
    const subRow = totalSubEl.closest('.total-sub-row');
    if(subRow) subRow.style.display = (offerSel && offerRub == null) ? 'none' : '';
  }
  btn.textContent = 'Купить за ' + rub(price);
  if(document.getElementById('premiumConsent').checked){
    btn.classList.remove('disabled');
  } else {
    btn.classList.add('disabled');
  }
}

