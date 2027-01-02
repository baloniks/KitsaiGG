/* ---------------- BUY FLOW ---------------- */
// Сопоставление id товара типа 'rate' (например, товары Stars/Robux в Supabase)
// с новой схемой категорий заказов: 'services' | 'game' | 'key'.
// Если в Supabase появятся новые id товаров этого типа — добавьте их сюда.
const RATE_ORDER_CAT = { stars: 'services', robux: 'game' };
// Аналогично — категория для локального отображения заказа сразу после покупки,
// до того как список подтянется с сервера. Держим в синхроне с
// MORE_ITEM_ORDER_CATEGORY в supabase/functions/create-order/index.ts.
const MORE_ITEM_ORDER_CAT = { premium: 'services', 'giftcard-steam': 'key' };

// Переводит категорию товара из Supabase ('games' | 'services') в категорию
// заказа для чека ('game' | 'services'). Это основной источник правды —
// словари выше (RATE_ORDER_CAT / MORE_ITEM_ORDER_CAT) используются только
// как запасной вариант для старых товаров, у которых почему-то не заполнена
// колонка category в таблице products.
function orderCategoryFromProduct(productCategory, fallback){
  if(productCategory === 'games') return 'game';
  if(productCategory === 'services') return 'services';
  return fallback;
}

function attemptBuy(type){
  let purchase;
  if(type === 'rate'){
    if(state.rateSelected == null) return;
    if(rateOutOfStock(RATE_CONFIG[state.currentCategory])){ showToast('Товара нет в наличии'); return; }
    if(!document.getElementById('rateConsent').checked){ showToast('Отметьте согласие с условиями покупки'); return; }
    const cfg = RATE_CONFIG[state.currentCategory];
    let username = null;
    if(cfg.needsField){
      username = document.getElementById('rateUsername').value.trim();
      if(!username){ showToast('Укажите получателя'); return; }
      {
        const check = checkRecipientFormat(username, cfg.usernameFormat);
        if(!check.ok){ showToast(check.msg); return; }
      }
    }
    const field2 = collectExtraFields2('rate', cfg.fields2);
    if(!field2.ok){ showToast(field2.msg); return; }
    const username2 = field2.joined;
    const total = round2(state.rateSelected * rateForQty(cfg, state.rateSelected));
    purchase = {
      cat: orderCategoryFromProduct(cfg.category, RATE_ORDER_CAT[state.currentCategory] || 'game'), glyph: cfg.glyph || (cfg.unit==='⭐'?'⭐':'🟩'),
      title: cfg.title + ' · ' + state.rateSelected.toLocaleString('ru-RU') + ' ' + cfg.unit,
      recipient: username, recipient2: username2, field2Label: fields2LabelJoined(cfg.fields2), price: total,
      // price выше — только для локального отображения чека до ответа сервера;
      // реальную цену на бэкенде считает create-order по product_id + qty.
      product_id: state.currentCategory,
      qty: state.rateSelected
    };
  } else if(type === 'premium'){
    if(state.premiumSelected == null) return;
    if(!document.getElementById('premiumConsent').checked){ showToast('Отметьте согласие с условиями покупки'); return; }
    const moreItemCfg = MORE_ITEM_CONFIG[state.currentCategory];
    let username = null;
    if(moreItemCfg.needsField){
      username = document.getElementById('premiumUsername').value.trim();
      if(!username){ showToast('Укажите получателя'); return; }
      {
        const check = checkRecipientFormat(username, moreItemCfg.usernameFormat);
        if(!check.ok){ showToast(check.msg); return; }
      }
    }
    const field2 = collectExtraFields2('premium', moreItemCfg.fields2);
    if(!field2.ok){ showToast(field2.msg); return; }
    const username2 = field2.joined;
    const plan = moreItemCfg.plans[state.premiumSelected];
    const offerSel = premiumSelectedOffer(moreItemCfg);
    purchase = {
      cat: orderCategoryFromProduct(moreItemCfg.category, MORE_ITEM_ORDER_CAT[state.currentCategory] || 'services'), glyph: moreItemCfg.glyph || '💎', title: moreItemCfg.title + ' · ' + plan.label,
      recipient: username, recipient2: username2, field2Label: fields2LabelJoined(moreItemCfg.fields2),
      price: offerSel ? offerSel.price : variantPrice(plan),
      product_id: state.currentCategory,
      plan_index: state.premiumSelected,
      variant_index: state.premiumSelected,
      offer_provider: offerSel ? offerSel.provider : null,
      listing_id: offerSel && offerSel.provider === 'alt' ? offerSel.listingId : null,
      quoted_price: offerSel ? offerSel.price : null
    };
  } else if(type === 'item'){
    if(!document.getElementById('itemConsent').checked){ showToast('Отметьте согласие с условиями покупки'); return; }
    const item = state.currentListItem;
    if(item.variants && state.itemVariantSelected == null){ showToast('Выберите вариант'); return; }
    let username = null;
    if(item.needsField){
      username = document.getElementById('itemUsername').value.trim();
      if(!username){ showToast('Укажите получателя'); return; }
      {
        const check = checkRecipientFormat(username, item.usernameFormat);
        if(!check.ok){ showToast(check.msg); return; }
      }
    }
    const field2 = collectExtraFields2('item', item.fields2);
    if(!field2.ok){ showToast(field2.msg); return; }
    const username2 = field2.joined;
    const variant = item.variants ? item.variants[state.itemVariantSelected] : null;
    const offerSel = selectedOffer(item);
    const unitPrice = offerSel ? offerSel.price : (variant ? variantPrice(variant) : item.price);
    purchase = {
      cat:'key', glyph:item.glyph,
      title: item.title + (variant ? ' · ' + variant.label : '') + (state.itemQty>1 ? ' × '+state.itemQty : ''),
      recipient: username, recipient2: username2, field2Label: fields2LabelJoined(item.fields2), price: unitPrice * state.itemQty,
      product_id: item.id,
      qty: state.itemQty,
      variant_index: item.variants ? state.itemVariantSelected : null,
      offer_provider: offerSel ? offerSel.provider : null,
      listing_id: offerSel && offerSel.provider === 'alt' ? Number(offerSel.id) : null,
      quoted_price: offerSel ? offerSel.price : null
    };
  }
  if(storePauses.stopped(purchase)){showToast('Предложение временно недоступно. Выбери заново.');return}
  purchase.gift=!kgBy(type+'Gift').hidden&&kgBy(type+'Gift').querySelector('input').checked;
  if(purchase.gift&&!checkTelegramUsername(purchase.recipient||'').ok){showToast('Укажите @username получателя подарка');return}
  purchase.eta=kgTime(type);
  state.pendingPurchase = purchase;
  renderCheckoutReceipt(purchase);
  pushView('checkout', {sub:true, title:'Подтверждение'});
}

// Считаем в копейках, чтобы при точном балансе не возникал дробный долг.
function checkoutAmounts(p, stamped = false){
  const price = stamped ? (p.priceAfterPromoFinal ?? p.price) : promoDiscountedPrice(p);
  const kcoinUsed = stamped ? (p.kcoinUsedFinal ?? 0)
    : Math.max(0, Math.min(roundKcoin(state.pendingKcoinToUse), maxKcoinFor(p)));
  const due = Math.max(0, Math.round(price * 100) - Math.round(kcoinUsed * 100));
  const remaining = spendableCents(state.balance) - due;
  return { kcoinUsed, rubDue: due / 100, balanceAfter: remaining / 100 };
}

function receiptHTML(p, id, stamped){
  const { kcoinUsed, rubDue, balanceAfter } = checkoutAmounts(p, stamped);
  const balanceBefore = state.balance;
  const promoLabel = stamped ? p.promoCodeFinal : state.appliedPromo?.code;
  const promoPercent = stamped ? p.promoDiscountPercentFinal : state.appliedPromo?.discountPercent;
  return `
    <div class="rmain">
    <div class="rhead">
      ${receiptMedalHTML(p, stamped ? 'ok' : '')}
      <div class="k">KitsaiGG</div>
      <div class="id">чек № ${id} · ${fmtDate()}</div>
    </div>
    <div class="receipt-row"><span>Товар</span><span class="fill"></span><span class="value">${p.title}</span></div>
    ${p.recipient ? `<div class="receipt-row"><span>${p.gift?"🎁 Подарок для":"Получатель"}</span><span class="fill"></span><span class="value">${escapeHtml(p.recipient)}</span></div>` : ''}
    ${p.eta&&!stamped?`<div class="receipt-row"><span>Выполнение</span><span class="fill"></span><span class="value">${escapeHtml(p.eta)}</span></div>`:''}
    ${extraFieldRowsHtml(p.recipient2, p.field2Label)}
    ${promoLabel ? `
    <div class="receipt-row"><span>Цена</span><span class="fill"></span><span class="value">${rub(p.price)}</span></div>
    <div class="receipt-row promo-summary"><span>Промокод ${escapeHtml(promoLabel)} · ${promoPercent}%</span><span class="fill"></span><span class="value" style="color:var(--green)">− ${rub(checkoutTotal(p.price - (stamped ? (p.priceAfterPromoFinal ?? p.price) : promoDiscountedPrice(p))))}</span></div>
    ` : ''}
    <div class="receipt-row"><span>Способ оплаты</span><span class="fill"></span><span class="value">${kcoinUsed>0 ? (rubDue>0 ? 'Баланс + KCoin' : 'KCoin') : 'Баланс KitsaiGG'}</span></div>
    ${kcoinUsed>0 ? `
    <div class="receipt-row"><span>${stamped ? 'Оплачено KCoin' : 'Спишется KCoin'}</span><span class="fill"></span><span class="value" style="color:var(--gold)">− ${kcoinUsed.toLocaleString('ru-RU')} KC</span></div>
    ` : ''}
    ${!stamped ? `
    <div class="receipt-row"><span>Баланс сейчас</span><span class="fill"></span><span class="value">${rub(balanceBefore)}</span></div>
    <div class="receipt-row"><span>Спишется с баланса</span><span class="fill"></span><span class="value">− ${rub(rubDue)}</span></div>
    <div class="receipt-row"><span>${balanceAfter<0?'Не хватает':'Останется'}</span><span class="fill"></span><span class="value" style="color:${balanceAfter<0?'var(--danger)':'var(--green)'}">${rub(Math.abs(balanceAfter))}</span></div>
    ` : ''}
    </div>
    <div class="rstub">
      <div class="rtotal"><span class="lbl">Итого к оплате</span><span class="val">${rub(rubDue)}</span></div>
      ${stamped ? '<div class="stamp">✓ ОПЛАЧЕНО · СПИСАНО ТОЧНО</div>' : ''}
      ${barcodeHTML(id)}
    </div>
  `;
}

// Считаем максимум KCoin, которым можно закрыть покупку: не больше цены и не больше баланса KCoin.
// Раньше округлялось до целого (Math.floor), из-за чего минимальным шагом
// списания фактически был 1 KCoin — теперь округляем только до 0.01 (копейки
// KCoin), это и есть минимальная сумма списания.
// Цена товара с учётом применённого промокода (если есть) — используется
// как для расчёта максимума KCoin, так и для "Итого к оплате" в чеке.
// Сохраняем точность тарифа до расчёта всей покупки. Как в create-order.
function checkoutTotal(amount){
  return Math.round(Math.round(amount * 1e8) / 1e6) / 100;
}
function spendableCents(amount){
  // На старых счетах могут оставаться доли цента. Их нельзя округлять вверх.
  return Math.floor(Math.round((Number(amount) || 0) * 1e8) / 1e6);
}
function promoDiscountedPrice(p, percent = state.appliedPromo?.discountPercent || 0){
  const base = round2(Number(p.price));
  return Math.max(0, checkoutTotal(round2(base * (1 - percent / 100))));
}

function maxKcoinFor(p){
  return Math.max(0, Math.min(promoDiscountedPrice(p), spendableCents(state.kcoinBalance) / 100));
}

// Округление суммы KCoin до 0.01 — минимального шага списания.
function roundKcoin(n){
  return checkoutTotal(Number(n) || 0);
}

// Номер чека фиксируем один раз на весь чекаут, чтобы он не "прыгал" при пересчёте KCoin.
function checkoutId(p){
  if(!p.checkoutReceiptId) p.checkoutReceiptId = genId();
  return p.checkoutReceiptId;
}

function renderKcoinBox(p){
  const box = document.getElementById('kcoinBox');
  const avail = document.getElementById('kcoinAvail');
  const toggle = document.getElementById('kcoinToggle');
  const row = document.getElementById('kcoinAmountRow');
  const input = document.getElementById('kcoinAmountInput');
  const max = maxKcoinFor(p);

  if(max <= 0){
    box.style.display = 'none';
    state.pendingKcoinToUse = 0;
    return;
  }

  box.style.display = 'block';
  avail.textContent = fmtNum(state.kcoinBalance);

  // По умолчанию KCoin не списываем — галочка выключена, пока пользователь сам её не включит.
  if(state.pendingKcoinToUse == null){
    state.pendingKcoinToUse = 0;
  }
  state.pendingKcoinToUse = Math.max(0, Math.min(state.pendingKcoinToUse, max));

  toggle.checked = state.pendingKcoinToUse > 0;
  row.style.display = toggle.checked ? 'flex' : 'none';
  input.max = max;
  input.min = 0;
  input.value = state.pendingKcoinToUse;

  const updateAndRerender = () => {
    document.getElementById('checkoutReceipt').innerHTML = receiptHTML(p, checkoutId(p), false);
    updateConfirmButton(p);
  };

  toggle.onchange = () => {
    if(toggle.checked){
      state.pendingKcoinToUse = state.pendingKcoinToUse > 0 ? state.pendingKcoinToUse : max;
      row.style.display = 'flex';
    } else {
      state.pendingKcoinToUse = 0;
      row.style.display = 'none';
    }
    input.value = state.pendingKcoinToUse;
    updateAndRerender();
  };

  input.oninput = () => {
    let v = roundKcoin(Number(input.value) || 0);
    v = Math.max(0, Math.min(v, max));
    state.pendingKcoinToUse = v;
    updateAndRerender();
  };

  // Сохраняем дробный ввод до окончания редактирования.
  const syncKcoinField = () => {
    if (state.pendingPurchase !== p) return;
    const used = checkoutAmounts(p).kcoinUsed;
    state.pendingKcoinToUse = used;
    input.value = String(used);
    toggle.checked = used > 0;
  };
  input.onblur = syncKcoinField;
  input.onkeydown = event => {
    if (event.key === 'Enter') {
      event.preventDefault();
      input.blur();
    }
  };

  document.getElementById('kcoinMinus').onclick = () => {
    state.pendingKcoinToUse = Math.max(0, roundKcoin((state.pendingKcoinToUse||0) - 0.01));
    input.value = state.pendingKcoinToUse;
    toggle.checked = state.pendingKcoinToUse > 0;
    updateAndRerender();
  };
  document.getElementById('kcoinPlus').onclick = () => {
    state.pendingKcoinToUse = Math.min(max, roundKcoin((state.pendingKcoinToUse||0) + 0.01));
    input.value = state.pendingKcoinToUse;
    toggle.checked = state.pendingKcoinToUse > 0;
    updateAndRerender();
  };
  document.getElementById('kcoinMaxBtn').onclick = () => {
    state.pendingKcoinToUse = max;
    input.value = max;
    toggle.checked = true;
    updateAndRerender();
  };
}

function updateConfirmButton(p){
  const btn = document.getElementById('checkoutConfirmBtn');
  const hint = document.getElementById('checkoutHint');
  const {balanceAfter, rubDue, kcoinUsed} = checkoutAmounts(p);
  const pending = Boolean(checkoutPending());
  hint.hidden = !pending || p.checkoutPaid === true || Boolean(p.submitting);
  hint.textContent = hint.hidden ? '' : 'У прошлой оплаты пока нет подтверждения. Кнопка проверит её статус без нового списания.';
  const waiting = promoCheck?.purchase === p;
  const total = promoDiscountedPrice(p);
  const invalid = !Number.isFinite(total) || total <= 0;
  btn.disabled = waiting || Boolean(p.submitting) || (invalid && !checkoutPending() && !p.checkoutPaid);
  if(waiting || p.submitting){
    btn.textContent = waiting ? 'Проверяем промокод…' : 'Обрабатываем…';
    btn.onclick = null;
  } else if(p.checkoutPaid){
    btn.textContent = 'Открыть заказы';
    btn.onclick = () => goTab('orders');
  } else if(pending){
    btn.textContent = 'Проверить статус заказа';
    btn.onclick = confirmPurchase;
  } else if(invalid){
    btn.textContent = 'Проверьте сумму заказа';
    btn.onclick = null;
  } else if(balanceAfter < 0){
    btn.textContent = 'Пополнить баланс · не хватает ' + rub(-balanceAfter);
    btn.onclick = () => openTopup();
  } else {
    btn.textContent = 'Оплатить ' + [rubDue > 0 && rub(rubDue), kcoinUsed > 0 && fmtNum(kcoinUsed) + ' KCoin'].filter(Boolean).join(' + ');
    btn.onclick = confirmPurchase;
  }
}

let promoCheck = null;
function lockCheckoutInputs(locked){
  for(const id of ['checkoutPromoInput','promoApplyBtn','promoRemoveBtn','kcoinToggle',
    'kcoinAmountInput','kcoinMinus','kcoinPlus','kcoinMaxBtn']){
    document.getElementById(id).disabled = locked;
  }
}
function renderCheckoutReceipt(p){
  promoCheck = null;
  lockCheckoutInputs(false);
  document.getElementById('promoApplyBtn').textContent = 'Применить';
  state.pendingKcoinToUse = null; // сбрасываем при заходе на новый чек, дефолт выставит renderKcoinBox
  state.appliedPromo = null; // промокод не переносится между разными покупками
  document.getElementById('checkoutReceipt').innerHTML = receiptHTML(p, checkoutId(p), false);
  renderPromoBox(p);
  renderKcoinBox(p);
  updateConfirmButton(p);
}

// Полный пересчёт чека + блока KCoin + кнопки подтверждения после того, как
// применили/убрали промокод или изменили сумму KCoin к списанию.
function rerenderCheckout(p){
  document.getElementById('checkoutReceipt').innerHTML = receiptHTML(p, checkoutId(p), false);
  renderKcoinBox(p);
  updateConfirmButton(p);
}

function renderPromoBox(p){
  const input = document.getElementById('checkoutPromoInput');
  const applyBtn = document.getElementById('promoApplyBtn');
  const rowInput = document.getElementById('promoRowInput');
  const appliedBox = document.getElementById('promoApplied');
  const appliedText = document.getElementById('promoAppliedText');
  const removeBtn = document.getElementById('promoRemoveBtn');

  input.value = '';
  let errorEl = document.getElementById('promoError');
  if(errorEl) errorEl.remove();
  rowInput.style.display = 'flex';
  appliedBox.style.display = 'none';

  applyBtn.onclick = () => applyCheckoutPromoCode(p);
  input.onkeydown = (e) => { if(e.key === 'Enter') applyCheckoutPromoCode(p); };

  removeBtn.onclick = () => {
    state.appliedPromo = null;
    renderPromoBox(p);
    rerenderCheckout(p);
  };

  if(state.appliedPromo){
    rowInput.style.display = 'none';
    appliedBox.style.display = 'flex';
    appliedText.textContent = `✓ Промокод ${state.appliedPromo.code} применён — скидка ${state.appliedPromo.discountPercent}%`;
  }
}

function showPromoError(msg){
  let errorEl = document.getElementById('promoError');
  if(!errorEl){
    errorEl = document.createElement('div');
    errorEl.id = 'promoError';
    errorEl.className = 'promo-error';
    errorEl.setAttribute('role', 'alert');
    document.getElementById('promoBox').appendChild(errorEl);
  }
  errorEl.textContent = msg;
}

async function applyCheckoutPromoCode(p){
  if(p !== state.pendingPurchase || promoCheck || p.submitting || p.checkoutPaid || state.appliedPromo) return;
  const input = document.getElementById('checkoutPromoInput');
  const code = input.value.trim();
  if(!code){ showPromoError('Введите промокод'); return; }
  const btn = document.getElementById('promoApplyBtn');
  const check = { purchase:p };
  promoCheck = check;
  const current = () => promoCheck === check && state.pendingPurchase === p;
  input.disabled = btn.disabled = true;
  btn.textContent = 'Проверяем…';
  updateConfirmButton(p);
  document.getElementById('promoError')?.remove();
  try {
    const initData = await waitForTelegramInitData();
    if(!current()) return;
    if(!initData){ showPromoError('Войдите в аккаунт, чтобы применить промокод'); return; }
    const { data, error } = await invokeFast('validate-promo', {body:{init_data:initData,code,product_id:p.product_id}});
    if(!current()) return;
    const percent = Number(data?.discount_percent);
    if(error || !data?.valid || !(percent > 0 && percent < 100)){
      showPromoError(data?.message || 'Промокод недействителен');
      return;
    }
    if(!(promoDiscountedPrice(p, percent) > 0)){
      showPromoError('Сумма со скидкой меньше одного цента');
      return;
    }
    state.appliedPromo = { code:(data.code || code).toUpperCase(), discountPercent:percent };
    renderPromoBox(p);
    rerenderCheckout(p);
  } catch(e){
    if(current()) showPromoError('Не удалось проверить промокод. Попробуйте ещё раз.');
  } finally {
    if(promoCheck === check){
      promoCheck = null;
      if(state.pendingPurchase === p){
        input.disabled = btn.disabled = false;
        btn.textContent = 'Применить';
        updateConfirmButton(p);
      }
    }
  }
}

async function confirmPurchase(){
  if(kg.busy)return;
  kg.busy=true;
  try{await kgConfirm()}finally{kg.busy=false;renderOrderRecovery();}
}
// Сохраняем только UUID попытки, без токена и данных получателя.
function checkoutKey(){
  const tg = window.Telegram?.WebApp;
  if(tg?.initData){
    const uid = tg.initDataUnsafe?.user?.id || state.telegramId;
    return uid ? 'kg:checkout:tg:'+uid : null;
  }
  return window.__webUid ? 'kg:checkout:web:'+window.__webUid : null;
}
function checkoutStore(key){
  if(!key) return null;
  let first;
  for(const name of ['localStorage','sessionStorage']){
    try {
      const store=window[name];
      if(store.getItem(key)) return store;
      if(!first) first=store;
    } catch(_) {}
  }
  return first;
}
function checkoutPending(){
  const key=checkoutKey();
  return checkoutStore(key)?.getItem(key);
}
async function checkoutRequest(body){
  let timer;
  try {
    return await Promise.race([
      supabaseClient.functions.invoke('create-order',{body,region:'eu-central-1'}),
      new Promise((_,reject)=>{
        timer=setTimeout(()=>reject(new Error('checkout_timeout')),20000);
      })
    ]);
  } finally { clearTimeout(timer); }
}

// Status-only path: no fresh request_id, recipient, amount or product is sent.
async function resolveSavedOrder(key,store,id,auth){
  if(!key || !store || !id || !auth || checkoutKey()!==key || store.getItem(key)!==id)
    throw new Error('unknown_status');
  const {data,error}=await checkoutRequest({action:'resolve',request_id:id,init_data:auth});
  if(error || !data || checkoutKey()!==key || store.getItem(key)!==id)throw new Error('unknown_status');
  if(data.state==='closed'){
    store.removeItem(key);showToast('Заказ не создан. Деньги не списаны.');return 'closed';
  }
  if(data.state!=='paid'||!data.order_id)throw new Error('unknown_status');
  if(data.balance!=null && Number.isFinite(Number(data.balance)))state.balance=Number(data.balance);
  if(data.kcoin_balance!=null && Number.isFinite(Number(data.kcoin_balance)))state.kcoinBalance=Number(data.kcoin_balance);
  state.ordersLoaded=false;
  store.removeItem(key);
  renderBalance();showToast('Оплата прошла. Заказ в разделе «Заказы».');return 'paid';
}
async function checkOrderFromHistory(){
  if(kg.busy)return;
  const key=checkoutKey(), store=checkoutStore(key), id=store?.getItem(key);
  if(!id){renderOrderRecovery();return;}
  kg.busy=true;renderOrderRecovery();
  try{
    const auth=await waitForTelegramInitData();
    const result=await resolveSavedOrder(key,store,id,auth);
    if(result==='paid'){
      if(state.pendingPurchase?._attemptId===id)state.pendingPurchase.checkoutPaid=true;
      await loadOrders();
    }
  }catch(_){if(checkoutKey()===key)showToast('Статус пока неизвестен. Попробуйте позже: новая оплата не производится.');}
  finally{kg.busy=false;renderOrderRecovery();}
}
function renderOrderRecovery(){
  const box=document.getElementById('orderRecovery'), btn=document.getElementById('orderRecoveryBtn');
  if(!box||!btn)return;
  box.hidden=!checkoutPending();
  btn.disabled=!!kg.busy;btn.textContent=kg.busy?'Проверяем…':'Проверить статус';btn.onclick=checkOrderFromHistory;
}
window.addEventListener('storage',e=>{if(!e.key || e.key===checkoutKey())renderOrderRecovery();});

async function kgConfirm(){
  const p=state.pendingPurchase;
  if(!p || p.checkoutPaid || p.submitting || promoCheck?.purchase === p) return;
  p.submitting = true;
  lockCheckoutInputs(true);
  updateConfirmButton(p);
  const btn=document.getElementById('checkoutConfirmBtn');
  btn.textContent='Обрабатываем...';
  btn.classList.add('disabled');
  let store, key, attemptId, initData;
  let submitted=false;
  function finish(){
    if(store.getItem(key)===attemptId) store.removeItem(key);
  }
  async function resolveAttempt(){
    const result=await resolveSavedOrder(key, store, attemptId, initData);
    if(result==='paid'){
      // A saved attempt can be from a completely different basket after reload.
      if(p._attemptId===attemptId)p.checkoutPaid=true;
      else if(state.pendingPurchase===p)state.pendingPurchase=null; // no accidental second submit
      goTab('orders');
    }
  }
  try {
    initData=await waitForTelegramInitData();
    key=checkoutKey();
    if(!initData || !key){ showToast('Войди в аккаунт и открой заказ заново.'); return; }
    if(state.pendingPurchase!==p) return;
    store=checkoutStore(key);
    if(!store){ showToast('Для оплаты разреши хранение данных в браузере.'); return; }
    attemptId=store.getItem(key);
    if(attemptId){ await resolveAttempt(); return; }
    const available=await storePauses.refresh();
    if(state.pendingPurchase!==p||checkoutKey()!==key||state.navStack.at(-1)!=='checkout'&&document.querySelector('.view.active'))return;
    attemptId=store.getItem(key);
    if(attemptId){await resolveAttempt();return}
    if(!available){showToast('Не удалось проверить доступность. Повтори позже.');return}
    if(storePauses.stopped(p)){
      goBack();showToast('Предложение отключено. Выбери заново.');return
    }
    const expectedTotal=promoDiscountedPrice(p);
    if(!(expectedTotal>0) || !Number.isFinite(expectedTotal)) { showToast('Проверьте сумму заказа'); return; }
    const kcoinToUse=checkoutAmounts(p).kcoinUsed;
    const promoCode=state.appliedPromo?.code || null;
    attemptId=crypto.randomUUID();
    store.setItem(key,attemptId);
    if(store.getItem(key)!==attemptId) throw new Error('checkout_storage');
    p._attemptId=attemptId;
    submitted=true;
    const {data,error}=await checkoutRequest({
        request_id:attemptId,
        expected_total:expectedTotal,
        gift: !!p.gift,
        init_data: initData,
        product_id: p.product_id,
        qty: p.qty,
        plan_index: p.plan_index,
        variant_index: p.variant_index,
        offer_provider: p.offer_provider,
        listing_id: p.listing_id,
        quoted_price: p.quoted_price,
        recipient: p.recipient,
        recipient2: p.recipient2,
        kcoin_to_use: kcoinToUse,
        promo_code: promoCode
    });
    if(checkoutKey()!==key) return;
    if(error || data?.error){
      let code = data?.error;
      // supabase-js при ответе не-2xx отдаёт data = null, а тело лежит в error.context
      if(!code && error && error.context && typeof error.context.json === 'function'){
        try { code = (await error.context.json())?.error; } catch(_){}
      }
      console.error('create-order failed:', code, error);
      if(!['insufficient_funds','shop_paused','provider_paused'].includes(code)) logClientError('order_failed', String(code || (error && error.message) || 'unknown'));
      const messages = {
        gift_unavailable: 'Проверьте @username. Получатель должен открыть бота и обновить профиль. Дарить себе нельзя.',
        insufficient_funds: 'Недостаточно средств',
        offer_unavailable: 'Выбранное предложение больше недоступно, выберите другое',
        shop_paused:'Покупки временно приостановлены. Средства не списаны.',
        provider_paused:'Поставщик на паузе. Средства не списаны.',
        price_changed: 'Цена предложения изменилась, откройте товар заново',
        unauthorized: 'Не удалось подтвердить пользователя Telegram',
        invalid_params: 'Некорректные данные заказа',
        profile_not_found: 'Профиль не найден',
        invalid_promo: 'Промокод недействителен или уже использован',
        invalid_price: 'Проверьте сумму заказа и промокод',
        banned: 'Аккаунт заблокирован. Обратитесь в поддержку',
        recipient_banned: 'Заказ для этого получателя невозможен',
        not_subscribed: 'Подпишитесь на наш канал, чтобы оформить заказ'
      };
      if(!Object.hasOwn(messages,code)) throw new Error('unknown_status');
      finish();
      showToast(messages[code]);
      return;
    }

    if(!data?.order_id || data.state!=='paid') throw new Error('unknown_status');
    if(state.pendingPurchase!==p || data.replayed){
      submitted=false;
      await resolveAttempt();
      return;
    }
    // Баланс и KCoin теперь берём из ответа сервера, а не считаем сами —
    // это единственный источник правды.
    state.balance = Number(data.balance);
    state.kcoinBalance = Number(data.kcoin_balance);
    renderBalance();

    const id = data.order_id;
    const kcoinUsedFinal = Number(data.kcoin_used || 0);
    const cashbackFinal = Number(data.cashback || 0);
    p.kcoinUsedFinal = kcoinUsedFinal; // сколько реально списал сервер — источник правды для чека
    // Итоговая цена/промокод — берём из ответа сервера, если он их прислал
    // (после обновления create-order), иначе показываем то, что посчитали
    // на клиенте, чтобы чек не сломался, пока функция ещё не обновлена.
    p.priceAfterPromoFinal = data.price != null ? Number(data.price) : promoDiscountedPrice(p);
    p.promoCodeFinal = data.promo_code || promoCode || null;
    p.promoDiscountPercentFinal = data.promo_discount_percent != null ? Number(data.promo_discount_percent) : state.appliedPromo?.discountPercent || null;
    state.pendingKcoinToUse = 0;
    state.appliedPromo = null;
    state.orders.unshift({
      id, gift:!!data.gift, processingMinutes:Number(data.processing_minutes)||kgEta(p.product_id), cat:p.cat, productId:p.product_id || null, glyph:p.glyph, title:p.title, recipient:p.recipient,
      recipient2:p.recipient2, field2Label:p.field2Label,
      price:p.priceAfterPromoFinal, kcoinUsed:kcoinUsedFinal, cashback:cashbackFinal,
      status:'processing', reviewDismissed:false, createdAt:new Date().toISOString(), date:fmtDate(),
      variantIndex:p.variant_index ?? null
    });
    const newOrder = state.orders[0];
    // Настоящее состояние (в т.ч. статус/возврат) подтянется из Supabase
    // при следующем открытии вкладки «Заказы» — форсируем перезапрос.
    state.ordersLoaded = false;

    const successReceipt = document.getElementById('successReceipt');
    successReceipt.innerHTML = receiptHTML(p, id, true) + repeatCardHtml(newOrder);
    void showPaidGuide(successReceipt,newOrder);
    successReceipt.querySelector('.repeat-card')?.addEventListener('click', () => {
      goTab('catalog'); // чтобы «Назад» вело в каталог, а не на экран успеха
      repeatOrder(newOrder);
    });
    state.navStack = ['catalog','success'];
    state.itemDetailStack = [];
    state.categoryStack = [];
    kgBy('kgSuccess').textContent=(data.moderation==='pending'?'Заказ на проверке. Срок может увеличиться.':(data.gift?'Подарок в обработке. ':'Заказ принят. ')+'Обычно до '+fmtEtaMinutes(newOrder.processingMinutes)+'.')+' Чек в разделе «Заказы».';
    kgCelebrate(cashbackFinal);
    showView('success', {sub:true, title:'Готово'});
    renderReviewBanner();

    const boughtGuide = GUIDES.some(g => g.productId && g.productId === p.product_id);
    if(boughtGuide && data.moderation !== 'pending'){
      showToast('Инструкция придёт в чат с ботом в течение минуты');
    } else if(data.moderation === 'pending'){
      showToast('Заказ отправлен на проверку модератору — выдача может занять больше времени');

    }

    p.checkoutPaid=true;
    finish();
  } catch(e){
    if(submitted && checkoutKey()===key){
      try { await resolveAttempt(); return; } catch(_) {}
    }
    showToast(checkoutPending() ? 'Статус неизвестен. Проверь его после восстановления связи.'
      : 'Не удалось проверить оплату. Проверь раздел «Заказы».');
  } finally {
    p.submitting=false;
    btn.classList.remove('disabled');
    if(state.pendingPurchase===p) lockCheckoutInputs(false);
    if(state.pendingPurchase) updateConfirmButton(state.pendingPurchase);
  }
}
