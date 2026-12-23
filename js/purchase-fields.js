/* ---------------- CONSENT CHECKBOX (согласие с описанием / отсутствием возврата) ---------------- */
function consentText(title, hasDescription){
  return hasDescription
    ? `Я ознакомился с выбранным способом доставки «${title}» и его описанием. Понимаю, что после оплаты возврат средств невозможен.`
    : `Я ознакомился с условиями покупки «${title}». Понимаю, что после оплаты возврат средств невозможен.`;
}

// Настраивает чекбокс согласия под конкретный товар: подставляет текст,
// сбрасывает отметку при каждом открытии и вешает пересчёт кнопки при клике.
// customText — значение поля consent_text из таблицы products; если задано,
// используется как есть (плейсхолдер {title} подставляется автоматически),
// иначе текст собирается по стандартному шаблону.
function setupConsent(prefix, title, hasDescription, onChange, customText){
  const text = customText && customText.trim()
    ? customText.replace(/\{title\}/g, title)
    : consentText(title, hasDescription);
  document.getElementById(prefix + 'ConsentText').textContent = text;
  const checkbox = document.getElementById(prefix + 'Consent');
  checkbox.checked = false;
  checkbox.onchange = onChange;
  // Блок согласия скрыт, пока пользователь не начал что-то вводить в поля
  // этого товара (юзернейм/количество) — см. revealConsent/initConsentReveal ниже.
  const wrap = document.getElementById(prefix + 'ConsentWrap');
  if(wrap) wrap.style.display = 'none';
}

// Показывает блок согласия для указанного префикса ('rate' | 'premium' | 'item'),
// как только пользователь начал вводить что-то в одно из полей этого товара.
function revealConsent(prefix){
  const wrap = document.getElementById(prefix + 'ConsentWrap');
  if(wrap) wrap.style.display = '';
}

// Вешает разовые обработчики на текстовые/числовые поля указанных префиксов —
// при первом же вводе символа показывается соответствующий блок согласия.
function initConsentReveal(){
  // rateUsername2/premiumUsername2/itemUsername2 больше не фиксированные —
  // сколько их и есть ли они вообще, зависит от товара (см. fields2 /
  // renderExtraFields2 ниже), поэтому слушатель на них вешается прямо там,
  // в момент создания полей, а не здесь по фиксированному списку id.
  const fieldsByPrefix = {
    rate: ['rateCustomInput', 'rateUsername'],
    premium: ['premiumUsername'],
    item: ['itemUsername']
  };
  Object.keys(fieldsByPrefix).forEach(prefix => {
    fieldsByPrefix[prefix].forEach(id => {
      const el = document.getElementById(id);
      if(el) el.addEventListener('input', () => revealConsent(prefix));
    });
  });
}

// Строит N доп. полей получателя (label+input) внутри контейнера
// containerId, по массиву fields (см. parseExtraFields2 — {label,
// placeholder, formats}). Инпуты получают id вида `${prefix}Username2_0`,
// `${prefix}Username2_1` и т.д. — по порядку, в том же порядке, в каком
// строки перечислены в field_label_2 у товара. Если полей 0 — контейнер
// просто остаётся пустым (никаких лишних отступов, т.к. у самого
// контейнера нет класса field — margin даёт только каждое созданное поле).
function renderExtraFields2(containerId, prefix, fields){
  const container = document.getElementById(containerId);
  if(!container) return;
  container.innerHTML = '';
  fields.forEach((f, i) => {
    const wrap = document.createElement('div');
    wrap.className = 'field';
    const label = document.createElement('label');
    label.textContent = f.label;
    wrap.appendChild(label);

    if(f.type === 'select'){
      // Кастомный выпадающий список (см. .kg-select в CSS) — выбранное
      // значение хранится в data-value на самом контейнере, а не в input,
      // поэтому collectExtraFields2 читает его именно оттуда.
      const sel = document.createElement('div');
      sel.className = 'kg-select product-select';
      sel.id = prefix + 'Field2Select_' + i;
      sel.dataset.value = '';
      sel.innerHTML =
        '<button type="button" class="kg-select-trigger">' +
          '<span class="kg-select-value kg-select-placeholder">' + escapeHtml(f.placeholder) + '</span>' +
          '<span class="kg-select-chevron">⌄</span>' +
        '</button>' +
        '<div class="kg-select-list" hidden>' +
          f.options.map(o => '<button type="button" class="kg-select-option" aria-pressed="false" data-value="' + escapeHtml(o) + '">' + escapeHtml(o) + '</button>').join('') +
        '</div>';
      wrap.appendChild(sel);

      const trigger = sel.querySelector('.kg-select-trigger');
      trigger.id = sel.id + '_trigger';
      label.htmlFor = trigger.id;
      label.id = sel.id + '_label';
      const value = sel.querySelector('.kg-select-value');
      value.id = sel.id + '_value';
      trigger.setAttribute('aria-labelledby', label.id + ' ' + value.id);
      const list = sel.querySelector('.kg-select-list');
      const options = Array.from(list.querySelectorAll('.kg-select-option'));
      list.id = sel.id + '_options';
      trigger.setAttribute('aria-controls', list.id);
      trigger.setAttribute('aria-expanded', 'false');
      function setOpen(open){
        if(open) closeAllKgSelects(sel);
        sel.classList.toggle('open', open);
        list.hidden = !open;
        trigger.setAttribute('aria-expanded', String(open));
      }
      trigger.addEventListener('click', e=>{
        e.stopPropagation();
        setOpen(list.hidden);
      });
      sel.addEventListener('keydown', e=>{
        if(e.key === 'Escape' && !list.hidden){
          e.preventDefault();
          e.stopPropagation();
          setOpen(false);
          trigger.focus({preventScroll:true});
          return;
        }
        if(!options.length || !['ArrowDown','ArrowUp','Home','End'].includes(e.key)) return;
        e.preventDefault();
        if(list.hidden) setOpen(true);
        const current = options.indexOf(e.target);
        const step = e.key === 'ArrowUp' ? -1 : 1;
        const index = current < 0 ? (step < 0 ? options.length-1 : 0)
          : (current + step + options.length) % options.length;
        options[e.key === 'Home' ? 0 : e.key === 'End' ? options.length-1 : index].focus();
      });
      sel.addEventListener('focusout', e=>{
        if(e.relatedTarget && !sel.contains(e.relatedTarget)) setOpen(false);
      });
      options.forEach(opt=>{
        opt.addEventListener('click', e=>{
          e.stopPropagation();
          sel.dataset.value = opt.dataset.value;
          options.forEach(o=>{
            o.classList.toggle('selected', o === opt);
            o.setAttribute('aria-pressed', String(o === opt));
          });
          value.textContent = opt.dataset.value;
          value.classList.remove('kg-select-placeholder');
          setOpen(false);
          trigger.focus({preventScroll:true});
          revealConsent(prefix);
        });
      });
    } else {
      const input = document.createElement('input');
      input.type = 'text';
      input.id = prefix + 'Username2_' + i;
      label.htmlFor = input.id;
      input.name = input.id;
      input.placeholder = f.placeholder || '';
      input.addEventListener('input', () => revealConsent(prefix));
      wrap.appendChild(input);
    }
    container.appendChild(wrap);
  });
}

// Собирает и валидирует значения полей, созданных renderExtraFields2.
// Возвращает { ok:true, joined:'знач1\nзнач2\n...' } или { ok:false, msg }.
// joined — то, что уходит в recipient2 (склеено переносом строки, в том же
// порядке, что и подписи в field_label_2 — так бэкенд разбирает обратно).
function collectExtraFields2(prefix, fields){
  if(!fields.length) return { ok:true, joined:null };
  const values = [];
  for(let i=0; i<fields.length; i++){
    const f = fields[i];
    if(f.type === 'select'){
      const sel = document.getElementById(prefix + 'Field2Select_' + i);
      const val = sel ? sel.dataset.value : '';
      if(!val){ return { ok:false, msg:'Выберите «' + f.label + '»' }; }
      values.push(val);
      continue;
    }
    const el = document.getElementById(prefix + 'Username2_' + i);
    const val = el ? el.value.trim() : '';
    if(!val){ return { ok:false, msg:'Заполните поле «' + f.label + '»' }; }
    const check = checkRecipientFormat(val, f.formats);
    if(!check.ok){ return { ok:false, msg:check.msg }; }
    values.push(val);
  }
  return { ok:true, joined: values.join('\n') };
}

// Склеенные подписи доп. полей для сохранения в заказе (field2Label) — те же
// строки, что были в field_label_2 у товара, в том же порядке, что и
// значения из collectExtraFields2 (recipient2). Бэкенд трактует их как
// пары по индексу строки.
function fields2LabelJoined(fields){
  return fields.map(f => f.label).join('\n');
}

// Строки чека/уведомления для доп. полей — каждая пара label/значение своей
// строкой. recipient2 и field2Label — оба склеены переносом строки, в одном
// порядке (см. fields2LabelJoined/collectExtraFields2 выше).
function extraFieldRowsHtml(recipient2, field2Label){
  if(!recipient2) return '';
  const labels = String(field2Label || '').split('\n').map(s => s.trim());
  const values = String(recipient2).split('\n');
  return values.map((v, i) => `<div class="receipt-row"><span>${labels[i] || 'Доп. поле'}</span><span class="fill"></span><span class="value">${v}</span></div>`).join('');
}

// То же самое, но в одну компактную строку через " · " — для карточки
// заказа в списке (там и так ellipsis подрежет, если не влезет).
function extraFieldSummaryLine(recipient2, field2Label){
  if(!recipient2) return '';
  const labels = String(field2Label || '').split('\n').map(s => s.trim());
  const values = String(recipient2).split('\n');
  return values.map((v, i) => (labels[i] || 'Доп. поле') + ': ' + v).join(' · ');
}

