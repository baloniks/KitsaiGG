function renderRateProduct(cat){
  storePauses.detail('rate-product',cat);
  const cfg = RATE_CONFIG[cat];
  state.rateSelected = null;
  renderRelatedLinks('rateRelatedLinks', cfg.relatedLinks, {icon: cfg.selfLinkIcon, label: cfg.selfLinkLabel, productId: cat});
  renderWarningBox('rateWarning', 'rateWarningText', cfg.warningText);
  document.getElementById('rateFieldWrap').style.display = cfg.needsField ? '' : 'none';
  document.getElementById('rateFieldLabel').textContent = cfg.fieldLabel;
  document.getElementById('rateUsername').placeholder = cfg.fieldPlaceholder || '@username';
  document.getElementById('rateHint').innerHTML = renderDescriptionHtml(cfg.hint);
  document.getElementById('rateFieldWrap2').style.display = cfg.needsField2 ? '' : 'none';
  renderExtraFields2('rateFieldWrap2', 'rate', cfg.fields2);
  const rateDesc = document.getElementById('rateDescription');
  rateDesc.innerHTML = renderDescriptionHtml(cfg.description);
  rateDesc.style.display = cfg.description ? '' : 'none';
  const rateDescTitle = document.getElementById('rateDescriptionTitle');
  rateDescTitle.innerHTML = renderDescriptionHtml(cfg.descriptionTitle);
  rateDescTitle.style.display = (cfg.description && cfg.descriptionTitle) ? '' : 'none';
  renderFaqBlock('rate', cfg.faqTitle, cfg.faqItems);
  const rateDesc2 = document.getElementById('rateDescription2');
  document.getElementById('rateDescription2Text').innerHTML = renderDescriptionHtml(cfg.description2);
  rateDesc2.style.display = cfg.description2 ? '' : 'none';
  kgProduct('rate',cat,cfg);
  setupConsent('rate', cfg.title, !!cfg.description, updateRateSummary, cfg.consentText);
  document.getElementById('rateUsername').value = '';
  document.getElementById('rateQtyLabel').textContent = cfg.qtyLabel;
  // Бейдж "ЧЕМ БОЛЬШЕ - ТЕМ ВЫГОДНЕЕ" скрываем целиком, если у товара
  // явно выключен show_rate_badge (см. buildProductConfigs).
  document.getElementById('rateBadgeBox').style.display = cfg.showRateBadge ? '' : 'none';
  const stockEl = document.getElementById('rateStock');
  const stockText = stockLabelFor(cfg.stockInfo, 0);
  const rateOut = rateOutOfStock(cfg);
  const effMax = rateMaxQty(cfg);
  stockEl.textContent = stockText;
  stockEl.className = 'rate-stock' + (rateOut ? ' out' : '');
  stockEl.style.display = stockText ? '' : 'none';
  {
    // Шкала цен: информационный список (не кнопки). Активная строка подсвечивается по выбранному количеству.
    const tiersBox = document.getElementById('rateRateVal');
    const unit = cfg.unit || '';
    if(cfg.tiers && cfg.tiers.length){
      const base = cfg.tiers[0].rate;
      tiersBox.innerHTML = cfg.tiers.map((t, i) => {
        const next = cfg.tiers[i + 1];
        const range = next
          ? `${t.minQty.toLocaleString('ru-RU')}–${(next.minQty - 1).toLocaleString('ru-RU')}`
          : `от ${t.minQty.toLocaleString('ru-RU')}`;
        // Точный процент (без округления до целого): 0,016 → 0,0158 это −1,3%, а не −1%
        const savePct = base > 0 ? (1 - t.rate / base) * 100 : 0;
        const saveTxt = savePct <= 0 ? '' : (() => {
          const r = savePct >= 10 ? Math.round(savePct) : Math.round(savePct * 10) / 10;
          return r <= 0 ? '<0,1' : String(r).replace('.', ',');
        })();
        const isBest = i === cfg.tiers.length - 1 && cfg.tiers.length > 1;
        const badge = i > 0 && saveTxt ? `<span class="rt-save">−${saveTxt}%</span>` : `<span class="rt-save base">база</span>`;
        return `<div class="rate-tier${isBest ? ' best' : ''}" data-min="${t.minQty}" data-max="${next ? next.minQty - 1 : ''}">
          <span class="rt-mark"></span>
          <span class="rt-range">${range} ${escapeHtml(unit)}</span>
          <span class="rt-price">${rub(t.rate)}<i>/ 1 ${escapeHtml(unit)}</i></span>
          ${badge}
        </div>`;
      }).join('');
    } else {
      tiersBox.innerHTML = `<div class="rate-tier single">
        <span class="rt-mark"></span>
        <span class="rt-range">Цена за 1 ${escapeHtml(unit)}</span>
        <span class="rt-price">${rub(cfg.rate)}</span>
      </div>`;
    }
  }

  const grid = document.getElementById('rateChips');
  grid.innerHTML = '';
  const customWrap = document.getElementById('rateCustomWrap');
  const customInput = document.getElementById('rateCustomInput');

  if(cfg.inputMode === 'input'){
    // Сразу поле ввода, без сетки готовых сумм и без промежуточного клика.
    grid.style.display = 'none';
    customWrap.style.display = '';
    customInput.value = '';
    customInput.min = cfg.minQty || 1;
    customInput.step = cfg.qtyStep || 1;
    customInput.disabled = rateOut;
    if(Number.isFinite(effMax)) customInput.max = effMax; else customInput.removeAttribute('max');
    document.getElementById('rateCustomLabel').textContent = cfg.qtyLabel
      + (cfg.minQty ? ' (минимум ' + cfg.minQty.toLocaleString('ru-RU') + ' ' + cfg.unit + ')' : ' (' + cfg.unit + ')')
      + (Number.isFinite(effMax) ? ', максимум ' + effMax.toLocaleString('ru-RU') : '')
      + (cfg.qtyStep > 1 ? ', кратно ' + cfg.qtyStep.toLocaleString('ru-RU') : '');
    updateRateSummary();
    return;
  }

  grid.style.display = '';
  customInput.disabled = rateOut;
  cfg.options
    .filter(opt => opt <= effMax)
    .forEach(opt => {
    const price = round2(opt * rateForQty(cfg, opt));
    const chip = document.createElement('div');
    chip.className = 'chip';
    chip.innerHTML = `<div class="amt">${opt.toLocaleString('ru-RU')} ${cfg.unit}</div><div class="sub">${rub(price)}</div>`;
    if(rateOut) chip.classList.add('disabled');
    else chip.addEventListener('click', () => selectRate(opt, chip));
    grid.appendChild(chip);
  });

  // Чип "своё количество" — открывает поле ручного ввода ниже сетки.
  const customChip = document.createElement('div');
  customChip.className = 'chip';
  customChip.id = 'rateCustomChip';
  customChip.innerHTML = `<div class="amt">✏️ Своё</div><div class="sub">количество</div>`;
  if(rateOut) customChip.classList.add('disabled');
  else customChip.addEventListener('click', () => selectCustomChip(cfg));
  grid.appendChild(customChip);

  customWrap.style.display = 'none';
  document.getElementById('rateCustomLabel').textContent = 'Своё количество (' + cfg.unit + ')'
    + (cfg.minQty ? ', минимум ' + cfg.minQty.toLocaleString('ru-RU') : '')
    + (Number.isFinite(effMax) ? ', максимум ' + effMax.toLocaleString('ru-RU') : '')
    + (cfg.qtyStep > 1 ? ', кратно ' + cfg.qtyStep.toLocaleString('ru-RU') : '');
  customInput.value = '';
  customInput.min = cfg.minQty || 1;
  customInput.step = cfg.qtyStep || 1;
  if(Number.isFinite(effMax)) customInput.max = effMax; else customInput.removeAttribute('max');

  updateRateSummary();
}

function selectRate(opt, el){
  document.querySelectorAll('#rateChips .chip').forEach(c => c.classList.remove('selected'));
  el.classList.add('selected');
  document.getElementById('rateCustomWrap').style.display = 'none';
  state.rateSelected = opt;
  // Выбор готовой суммы кликом по чипу — тоже действие пользователя с
  // товаром, поэтому блок согласия должен показываться и в этом случае,
  // а не только при вводе текста в username/своё количество (см.
  // initConsentReveal выше — там этот сценарий не покрывался).
  revealConsent('rate');
  updateRateSummary();
}

function selectCustomChip(cfg){
  document.querySelectorAll('#rateChips .chip').forEach(c => c.classList.remove('selected'));
  document.getElementById('rateCustomChip').classList.add('selected');
  document.getElementById('rateCustomWrap').style.display = '';
  const input = document.getElementById('rateCustomInput');
  input.focus();
  revealConsent('rate');
  applyCustomRateInput(cfg);
}

function applyCustomRateInput(cfg){
  const input = document.getElementById('rateCustomInput');
  const val = parseInt(input.value, 10);
  const min = cfg.minQty || 1;
  const max = rateMaxQty(cfg);
  const step = cfg.qtyStep || 1;
  // Кратность шагу считаем от min (а не от нуля), чтобы min не обязательно
  // сам было кратен step — просто следующие значения идут с этим шагом.
  const isValidStep = step <= 1 || Number.isFinite(val) && (val - min) % step === 0;
  state.rateSelected = (Number.isFinite(val) && val >= min && val <= max && isValidStep) ? val : null;
  updateRateSummary();
}

function markActiveRateTier(){
  const q = state.rateSelected;
  document.querySelectorAll('#rateRateVal .rate-tier[data-min]').forEach(el => {
    const min = Number(el.dataset.min);
    const max = el.dataset.max === '' ? Infinity : Number(el.dataset.max);
    el.classList.toggle('active', q != null && q >= min && q <= max);
  });
}
function updateRateSummary(){
  kgTime('rate');
  markActiveRateTier();
  const cfg = RATE_CONFIG[state.currentCategory];
  const btn = document.getElementById('rateBuyBtn');
  const totalSubEl = document.getElementById('rateTotalSub');
  if(rateOutOfStock(cfg)){
    state.rateSelected = null;
    document.getElementById('rateQtyVal').textContent = '—';
    document.getElementById('rateTotalVal').textContent = '— $';
    if(totalSubEl) totalSubEl.textContent = '— ₽';
    btn.textContent = 'Нет в наличии';
    btn.classList.add('disabled');
    return;
  }
  if(state.rateSelected == null){
    document.getElementById('rateQtyVal').textContent = '—';
    document.getElementById('rateTotalVal').textContent = '— $';
    if(totalSubEl) totalSubEl.textContent = '— ₽';
    btn.textContent = cfg.selectPrompt;
    btn.classList.add('disabled');
    return;
  }
  const unitRate = rateForQty(cfg, state.rateSelected);
  const total = round2(state.rateSelected * unitRate);
  document.getElementById('rateQtyVal').textContent = state.rateSelected.toLocaleString('ru-RU') + ' ' + cfg.unit;
  document.getElementById('rateTotalVal').textContent = rub(total);
  // Под "Итого" в $ — примерная сумма в ₽. Считается ОТДЕЛЬНО от долларовой
  // суммы выше: берётся настоящая рублёвая ставка (колонка rate, см.
  // rateForQtyRub/cfg.rateRub), а не rate_usd/price_usd, которые уже
  // использованы для total.
  const totalRub = round2(state.rateSelected * rateForQtyRub(cfg, state.rateSelected));
  if(totalSubEl) totalSubEl.textContent = `${fmtNum(totalRub)}₽`;
  btn.textContent = 'Купить за ' + rub(total);
  if(document.getElementById('rateConsent').checked){
    btn.classList.remove('disabled');
  } else {
    btn.classList.add('disabled');
  }
}

