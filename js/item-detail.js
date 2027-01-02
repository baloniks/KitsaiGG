function renderItemOffers(item){
  const box = document.getElementById('itemOffers');
  if(!box) return;
  const i = state.itemVariantSelected;
  const list = (item && item.variants && i != null) ? offersForVariant(item, i) : [];
  if(!list.length){ box.style.display = 'none'; box.innerHTML = ''; state.itemOfferId = null; return; }
  if(!list.some(o => o.id === String(state.itemOfferId))) state.itemOfferId = list[0].id; // по умолчанию самое дешёвое
  box.style.display = '';
  box.innerHTML = '<div class="offer-title">Выберите предложение</div>' + list.map((o, k) => {
    const meta = offerMetaText(o);
    return `<div class="offer-row${o.id === String(state.itemOfferId) ? ' selected' : ''}" data-offer="${o.id}">
      <span class="op">${k === 0 ? '🔥 ' : ''}${rub(o.price)}${o.title ? `<span class="ot">${escapeHtml(o.title)}</span>` : ''}</span>${offerMetaHtml(meta)}</div>`;
  }).join('');
  box.querySelectorAll('.offer-row').forEach(el => el.addEventListener('click', () => {
    state.itemOfferId = el.dataset.offer;
    renderItemOffers(item);
    updateItemSummary();
  }));
  applyPager(box, '.offer-row', PAGE_ROWS, item.id + ':' + i, 'inside');
}

// Оформление только цифр текущей цены доступного номинала. Используем
// уже отформатированный текст, сохраняя пробелы, запятую, «от» и знак $.
function emphasizeItemPriceDigits(chip){
  // Акционная цена уже крупнее (14–15px), её не уменьшаем.
  const current = chip.querySelector('.sub:not(.stock):not(.sale) > span');
  if(!current) return;
  const match = current.textContent.match(/^(от )?(-?)(\d+(?:[, \u00a0\u202f]\d+)*)( \$)$/);
  if(!match) return;
  const digits = document.createElement('span');
  digits.className = 'item-price-digits';
  digits.textContent = match[3];
  current.textContent = (match[1] || '') + match[2];
  current.appendChild(digits);
  current.appendChild(document.createTextNode(match[4]));
}

// Чипы номиналов. Если у номинала есть альтернативные предложения, пишем «от X $ · предложений: N» и не блокируем чип,
// даже когда нет стандартного остатка.
function renderItemChips(item){
  storePauses.detail('item-detail',item.id,state.itemOfferMap);
  const grid = document.getElementById('itemVariants');
  grid.innerHTML = '';
  clearGridPager(grid);
  if(!item.variants){ grid.style.display = 'none'; renderVarTabs('itemVarTabs', {groups: []}, null); return; }
  grid.style.display = '';
  const vv = variantView(item.variants, state.itemVarGroup,i=>storePauses.visible(item.id,item,item.variants[i],i,state.itemOfferMap));
  state.itemVarGroup = vv.active;
  renderVarTabs('itemVarTabs', vv, g => { state.itemVarGroup = g; renderItemChips(item); updateItemVariantHint(item); });
  // Меняем только порядок отображения. Индексы заказа и остатков остаются исходными.
  const order=vv.order.slice();
  const robux=i=>String(item.variants[i].label||'').trim().match(/^([\d\s]+)\s+Robux$/i);
  if(order.every(i=>robux(i))){
    const amount=i=>Number(robux(i)[1].replace(/\s/g,''));
    order.sort((a,b)=>amount(a)-amount(b));
  }
  order.forEach(i => {
    const v = item.variants[i];
    const offers = offersForVariant(item, i);
    const chip = document.createElement('div');
    chip.dataset.variantIndex=String(i);
    chip.className = 'chip' + (state.itemVariantSelected === i ? ' selected' : '');
    const hasSale = v.old_price != null && !offers.length;
    const sl = offers.length ? '' : stockLabelFor(item.stockInfo, i);
    const priceHtml = offers.length
      ? `<div class="sub"><span>от ${rub(offers[0].price)}</span></div>`
      : chipPriceHtml(chip, variantPrice(v), v.old_price);
    chip.innerHTML = `
      <div class="amt${String(v.label || '').length > 14 ? ' long' : ''}">${v.label}</div>
      ${priceHtml}${offers.length ? `<div class="sub stock">предложений: ${offers.length}</div>` : (sl ? `<div class="sub stock${sl === 'Нет в наличии' ? ' out' : ''}">${sl}</div>` : '')}`;
    if(!offers.length && isOutOfStock(item.stockInfo, i)){
      setupNotifyChip(chip, item.id, i);
    }
    else {
      emphasizeItemPriceDigits(chip);
      saveStockSub(stockSubKey(item.id, i), false);
      chip.addEventListener('click', () => selectItemVariant(i, chip, true));
    }
    grid.appendChild(chip);
  });
  applyPager(grid, '.chip', chipsPerPage(grid), item.id + '|' + (vv.active || ''), 'after');
  const pager = document.getElementById('itemVariantsPager');
  if(pager) pager.addEventListener('click', () => updateItemVariantHint(item));
}

function openItemDetail(item){
  state.itemDetailStack.push(item);
  renderItemDetail(item);
  pushView('item-detail', {sub:true, title:'Оформление'});
}

// Отрисовывает карточку товара в DOM для переданного item, без навигации
// (не трогает navStack/itemDetailStack) — используется как при первом
// открытии карточки, так и при восстановлении предыдущей карточки кнопкой
// "назад" (см. goBack), чтобы не терять данные исходного товара.
function renderItemDetail(item){
  cancelItemNominalMotion();
  state.currentListItem = item;
  state.itemQty = 1;
  state.itemVariantSelected = null; state.itemVarGroup = null;
  state.itemOfferMap = {}; state.itemOfferId = null;
  { const ob = document.getElementById('itemOffers'); if(ob){ ob.style.display = 'none'; ob.innerHTML = ''; } }
  renderRelatedLinks('itemRelatedLinks', item.relatedLinks, {icon: item.selfLinkIcon, label: item.selfLinkLabel, productId: item.id});
  renderWarningBox('itemWarning', 'itemWarningText', item.warningText);
  document.getElementById('itemGlyph').innerHTML = glyphHtml(item.glyph, item.imageUrl);
  document.getElementById('itemTitle').textContent = item.title;
  document.getElementById('itemSubtitle').textContent = item.sub;
  document.getElementById('itemUnitPriceLabel').textContent = item.unitPriceLabel || 'Цена за штуку';
  document.getElementById('itemFieldWrap').style.display = item.needsField ? '' : 'none';
  document.getElementById('itemFieldLabel').textContent = item.fieldLabel;
  document.getElementById('itemUsername').placeholder = item.fieldPlaceholder || '@username или ник в игре';
  document.getElementById('itemUsername').value = '';
  document.getElementById('itemFieldWrap2').style.display = item.needsField2 ? '' : 'none';
  renderExtraFields2('itemFieldWrap2', 'item', item.fields2);
  const itemDesc = document.getElementById('itemDescription');
  itemDesc.innerHTML = renderDescriptionHtml(item.description);
  itemDesc.style.display = item.description ? '' : 'none';
  const itemDescTitle = document.getElementById('itemDescriptionTitle');
  itemDescTitle.innerHTML = renderDescriptionHtml(item.descriptionTitle);
  // Раньше заголовок описания показывался только вместе с самим описанием
  // (description) — а у подарочных карт (gift) description_title часто
  // заполнен отдельно, без основного текста description, и заголовок
  // из-за этого условия просто не появлялся. Условие должно зависеть
  // только от того, задан ли сам заголовок.
  itemDescTitle.style.display = item.descriptionTitle ? '' : 'none';
  renderFaqBlock('item', item.faqTitle, item.faqItems);
  const itemDesc2 = document.getElementById('itemDescription2');
  document.getElementById('itemDescription2Text').innerHTML = renderDescriptionHtml(item.description2);
  kgProduct('item',item.id,item);
  itemDesc2.style.display = item.description2 ? '' : 'none';

  // Товар с несколькими номиналами (variants) — рисуем чипы выбора,
  // как у Telegram Premium; без variants блок просто скрыт.
  // Если у конкретного номинала задан old_price — показываем его цену красным
  // и зачёркнутую старую цену рядом, прямо на самой кнопке-варианте.
  const itemCached = (item.variants && item.id) ? peekOfferMap(item.id) : null;
  if(itemCached) state.itemOfferMap = itemCached;
  const itemGrid = document.getElementById('itemVariants');
  renderItemChips(item);
  if(item.variants && item.id && !itemCached){
    itemGrid.style.visibility = 'hidden';   // кэша нет вообще: прячем чипы до ответа
    offersWithTimeout(fetchOfferMap(item.id)).then(m => {
      if(state.currentListItem !== item) return;
      state.itemOfferMap = m;
      renderItemChips(item); renderItemOffers(item);
      itemGrid.style.visibility = '';
      updateItemSummary();
    });
  } else {
    itemGrid.style.visibility = '';
    if(itemCached) revalidateOffers(item.id, itemCached, m => {
      if(state.currentListItem !== item) return;
      state.itemOfferMap = m;
      renderItemChips(item); renderItemOffers(item); updateItemSummary();
    });
  }

  // Строку "Количество" показываем только если у товара явно задан max_qty (>1) —
  // то есть админ сам включает возможность купить несколько штук, просто заполнив
  // max_qty у нужного товара в Supabase. Если max_qty пустой — количество скрыто
  // и жёстко равно 1.
  const qtyWrap = document.getElementById('itemQtyWrap');
  const hasQty = item.maxQty != null && item.maxQty > 1;
  if(qtyWrap) qtyWrap.style.display = hasQty ? '' : 'none';

  setupConsent('item', item.title, !!item.description, updateItemSummary, item.consentText);
  updateItemSummary();
}

// Presentation only: a first manual choice replaces the prompt with
// the now-synchronous summary. Keep no CSS class on the reused order bar.
let itemNominalMotion = [];
let itemNominalMotionSelection = null;
function cancelItemNominalMotion(){
  itemNominalMotion.forEach(a => a.cancel());
  itemNominalMotion = [];
  itemNominalMotionSelection = null;
}
function itemNominalPromptVisible(el){
  const hint = document.getElementById('itemVariantHint');
  const grid = document.getElementById('itemVariants');
  return state.itemVariantSelected == null && !!hint.textContent &&
    hint.style.display !== 'none' && grid.style.visibility !== 'hidden' &&
    grid.style.display !== 'none' && el.style.display !== 'none' &&
    !el.classList.contains('disabled') &&
    !!el.closest('.view.active[data-view="item-detail"]') && !document.hidden &&
    !document.querySelector('.auth-overlay.show,.sub-overlay.show,.ns-wrap.show,.nb-wrap.show');
}
function playItemNominalMotion(){
  if(!window.matchMedia || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for(const id of ['itemUnitPriceRow','itemTotalRow']){
    const row = document.getElementById(id);
    if(row.style.display === 'none' || typeof row.animate !== 'function') continue;
    try{
      itemNominalMotion.push(row.animate([
        {opacity:.65, transform:'translateY(3px)'},
        {opacity:1, transform:'translateY(0)'}
      ], {duration:180, easing:'ease-out'}));
    }catch(e){} // Older WebViews simply display the finished summary.
  }
  if(itemNominalMotion.length) itemNominalMotionSelection = {item:state.currentListItem, variant:state.itemVariantSelected};
}
function selectItemVariant(i, el, manual = false){
  const appear = manual && itemNominalPromptVisible(el);
  document.querySelectorAll('#itemVariants .chip').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  state.itemVariantSelected = i;
  state.itemOfferId = null;
  renderItemOffers(state.currentListItem);
  // Выбор номинала чипом — самостоятельное действие с товаром (актуально
  // прежде всего для gift-карт: у них часто нет поля получателя, а значит
  // initConsentReveal через itemUsername вообще не сработает), поэтому
  // блок согласия должен раскрываться и здесь, а не только при вводе текста.
  revealConsent('item');
  updateItemSummary();
  if(appear) playItemNominalMotion();
}

function changeItemQty(d){
  const item = state.currentListItem;
  const max = (item?.maxQty != null && item.maxQty > 1) ? item.maxQty : 1;
  state.itemQty = Math.max(1, Math.min(max, state.itemQty + d));
  revealConsent('item');
  updateItemSummary();
}

// Подсказка только при реальном выборе доступного номинала на открытой
// вкладке и странице. Режим загрузки, отсутствие товара и рассчитанные
// итоги сохраняют исходное отображение.
function updateItemVariantHint(item){
  const grid = document.getElementById('itemVariants');
  const hasVisibleChoice = item.variants && grid.style.display !== 'none' &&
    grid.style.visibility !== 'hidden' &&
    [...grid.querySelectorAll('.chip:not(.disabled)')].some(chip => chip.style.display !== 'none');
  const show = !!hasVisibleChoice &&
    !(state.itemVariantSelected != null && item.variants[state.itemVariantSelected]);
  const hint = document.getElementById('itemVariantHint');
  const message = show ? 'Выберите номинал' : '';
  if(hint.textContent !== message) hint.textContent = message;
  hint.style.display = show ? '' : 'none';
  document.getElementById('itemUnitPriceRow').style.display = show ? 'none' : '';
  document.getElementById('itemTotalRow').style.display = show ? 'none' : '';
}

function updateItemSummary(){
  // Supplier/rate refresh for the same selection must not interrupt the
  // first 180ms. Cancel only if the animated choice has actually changed.
  if(itemNominalMotionSelection && (itemNominalMotionSelection.item !== state.currentListItem ||
    itemNominalMotionSelection.variant !== state.itemVariantSelected)) cancelItemNominalMotion();
  kgTime('item');
  const item = state.currentListItem;
  const max = (item?.maxQty != null && item.maxQty > 1) ? item.maxQty : 1;
  const hasVariants = !!item.variants;
  const selectedVariant = hasVariants && state.itemVariantSelected != null
    ? item.variants[state.itemVariantSelected]
    : null;
  const offerSel = selectedOffer(item);
  const unitPrice = offerSel ? offerSel.price : (hasVariants ? (selectedVariant ? variantPrice(selectedVariant) : null) : item.price);
  // Настоящая рублёвая цена за штуку — для варианта берём его собственную
  // "сырую" колонку price (без приоритета rate_usd/price_usd, см. variants в
  // buildProductConfigs), для товара без вариантов — item.priceRub. Раньше
  // тут просто заново использовался unitPrice ($), из-за чего строка
  // "Примерная сумма в ₽" дублировала долларовую сумму под другим знаком.
  const unitPriceRub = offerSel ? null : hasVariants
    ? (selectedVariant ? (Number(selectedVariant.price) || 0) : null)
    : item.priceRub;
  // Акция (old_price) — у выбранного номинала, либо у самого товара, если у него
  // нет номиналов (variants — объект-пометка, см. saleOldPrice).
  const saleOldPrice = offerSel ? null : hasVariants
    ? (selectedVariant && selectedVariant.old_price != null ? Number(selectedVariant.old_price) : null)
    : (item.saleOldPrice != null ? item.saleOldPrice : null);

  document.getElementById('itemQty').textContent = state.itemQty;
  const unitPriceEl = document.getElementById('itemUnitPrice');
  // Если подпись строки задана вручную через qty_label (например "Вы получите"
  // у подарочных карт, вместо дефолтной "Цена за штуку") — справа должно быть
  // название выбранного номинала (что именно получит покупатель), а не цена:
  // цена и так продублирована строкой "Итого" сразу под этим блоком. Раньше
  // тут при любой подписи всегда подставлялась цена, из-за чего "Вы получите"
  // показывало сумму того же товара вместо его наименования.
  const isCustomUnitLabel = !!(item.unitPriceLabel && item.unitPriceLabel !== 'Цена за штуку');
  if(isCustomUnitLabel){
    // Товар с номиналами — показываем выбранный номинал; товар без номиналов —
    // собственное название товара (у него и так одна фиксированная цена).
    unitPriceEl.textContent = hasVariants ? (selectedVariant ? selectedVariant.label : '—') : item.title;
  } else {
    unitPriceEl.innerHTML = unitPrice == null ? '—' : renderPriceCell(rub(unitPrice), saleOldPrice != null ? { oldPrice: saleOldPrice } : null);
  }
  document.getElementById('itemTotalVal').textContent = unitPrice != null ? rub(unitPrice * state.itemQty) : '— $';
  // Под "Итого" в $ — примерная сумма в ₽, посчитанная из настоящего
  // рублёвого значения (unitPriceRub), а не из долларового unitPrice.
  // Показываем эту строку, только если рублёвое значение реально ОТЛИЧАЕТСЯ
  // от долларового — то есть у товара/номинала заполнен отдельный
  // rate_usd/price_usd (курсовая цена в $), а price — настоящая цена в
  // рублях. У многих gift-карт цена сразу задана в $ без отдельного
  // рублёвого номинала, и тогда unitPriceRub совпадает с unitPrice —
  // раньше строка в этом случае просто дублировала цену в $ под видом ₽.
  const totalSubEl = document.getElementById('itemTotalSub');
  const totalSubRow = totalSubEl ? totalSubEl.closest('.total-sub-row') : null;
  const hasDistinctRub = unitPriceRub != null && unitPrice != null && Math.abs(unitPriceRub - unitPrice) > 1e-9;
  // Предложение (альтернативное и др.): рублёвой цены в базе нет, поэтому считаем её по тому же курсу,
  // что и в Antilopay (usdToRub) от итоговой суммы в $.
  if(offerSel && !ANTILOPAY_USD_RUB_RATE && !state._itemRubRateAsked){
    state._itemRubRateAsked = true;
    loadAntilopayRate().then(() => { try { updateItemSummary(); } catch(e){} }).catch(() => {});
  }
  const offerRubTotal = offerSel ? usdToRub(offerSel.price * state.itemQty) : null;
  const showRub = offerSel ? offerRubTotal != null : hasDistinctRub;
  updateItemVariantHint(item);
  if(totalSubRow) totalSubRow.style.display = showRub ? '' : 'none';
  if(totalSubEl) totalSubEl.textContent = offerSel
    ? (offerRubTotal != null ? `≈ ${fmtNum(offerRubTotal)}₽` : '—₽')
    : (hasDistinctRub ? `${fmtNum(unitPriceRub * state.itemQty)}₽` : '—₽');
  const plusBtn = document.getElementById('btnQtyPlus');
  if(plusBtn) plusBtn.disabled = state.itemQty >= max;

  const buyBtn = document.getElementById('btnItemBuy');
  const variantOk = !hasVariants || selectedVariant != null;
  const consentOk = document.getElementById('itemConsent').checked;
  if(!variantOk){
    buyBtn.textContent = item.selectPrompt;
    buyBtn.classList.add('disabled');
  } else if(consentOk){
    buyBtn.textContent = 'Купить';
    buyBtn.classList.remove('disabled');
  } else {
    buyBtn.textContent = 'Купить';
    buyBtn.classList.add('disabled');
  }
}

