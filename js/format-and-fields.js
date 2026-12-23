/* ---------------- HELPERS ---------------- */
const rub = n => fmtNum(n) + ' $';

// Возвращает цену конкретного номинала/тарифа (одного объекта внутри
// массива variants в таблице products в Supabase, либо самой строки товара
// для базовой ставки type='rate'). Приоритет полей: rate_usd -> price_usd ->
// fallbackField (по умолчанию 'price'; для базовой ставки и ступенчатых
// тарифов передаём 'rate' — см. использование в buildProductConfigs). Такой
// приоритет и есть обратная совместимость со старыми записями, где ещё нет
// rate_usd/price_usd.
function variantPrice(v, fallbackField){
  if(!v) return 0;
  if(v.rate_usd != null && v.rate_usd !== '') return Number(v.rate_usd) || 0;
  if(v.price_usd != null && v.price_usd !== '') return Number(v.price_usd) || 0;
  return Number(v[fallbackField || 'price']) || 0;
}

// Список допустимых значений колонки username_format (text[]) в таблице
// products. Любые прочие/неизвестные значения из массива отбрасываются.
const USERNAME_FORMATS = ['telegram', 'digits', 'ru', 'en', 'url', 'email'];
const USERNAME_FORMAT_LABELS = {
  telegram: 'Telegram-юзернейм (@username)',
  digits: 'только цифры',
  ru: 'только русские буквы',
  en: 'только латинские буквы',
  url: 'ссылка (http:// или https://)',
  email: 'email (должен содержать @)'
};
// Приводит значение колонки (ожидается массив, но подстрахуемся от строки/NULL)
// к чистому массиву известных форматов. Пустой массив = без проверки.
function normalizeUsernameFormat(v){
  const arr = Array.isArray(v) ? v : (v ? [v] : []);
  return arr.filter(f => USERNAME_FORMATS.includes(f));
}

// Разбирает "доп. поля" товара из СУЩЕСТВУЮЩИХ колонок field_label_2 /
// field_placeholder_2 / username_format_2 — без добавления новых колонок в
// Supabase. Можно указать сколько угодно полей:
//   field_label_2:       "Сервер\nПароль от аккаунта\nID транзакции"
//   field_placeholder_2: "например EU\nминимум 6 символов\n"
//   username_format_2 (text[]): ['en', 'digits,en', '']
// Каждая СТРОКА в field_label_2 — отдельное поле (в том порядке, в каком
// написаны). Плейсхолдер и формат для поля N берутся по тому же индексу N
// (плейсхолдер — N-я строка field_placeholder_2, формат — N-й элемент
// массива username_format_2, где несколько форматов внутри одного элемента
// перечисляются через запятую — работает как "ИЛИ", как и раньше).
// Значения, которые пользователь введёт в эти поля при покупке, склеиваются
// через перенос строки в ту же колонку recipient2, что и была.
function parseExtraFields2(labelRaw, placeholderRaw, formatRaw){
  const labels = String(labelRaw || '').split('\n').map(s => s.trim()).filter(Boolean);
  if(!labels.length) return [];
  const placeholders = String(placeholderRaw || '').split('\n').map(s => s.trim());
  const formatsArr = Array.isArray(formatRaw) ? formatRaw : [];
  return labels.map((label, i) => {
    const rawFormat = String(formatsArr[i] || '').trim();
    // "select:Вариант1,Вариант2,..." в username_format_2 — поле становится
    // выпадающим списком с этими вариантами вместо текстового инпута.
    // Варианты задаются прямо в этой же (уже существующей) колонке, без
    // добавления новых колонок в Supabase — например для товара с полем
    // "Сервер": username_format_2[i] = "select:Европа,Азия,Америка,SEA".
    if(rawFormat.toLowerCase().startsWith('select:')){
      const options = rawFormat.slice('select:'.length).split(',').map(s => s.trim()).filter(Boolean);
      return { label, type: 'select', options, placeholder: placeholders[i] || label };
    }
    return {
      label,
      type: 'text',
      placeholder: placeholders[i] || '',
      formats: normalizeUsernameFormat(rawFormat.split(',').map(s => s.trim()))
    };
  });
}

// Закрывает все открытые кастомные select'ы (кроме переданного, если он есть).
// Вызывается и глобальным кликом по документу (клик вне списка), и при
// открытии одного select'а — чтобы одновременно был открыт только один.
function closeAllKgSelects(except){
  document.querySelectorAll('.kg-select.open').forEach(other => {
    if(other !== except){
      other.classList.remove('open');
      const l = other.querySelector('.kg-select-list');
      if(l) l.hidden = true;
      other.querySelector('.kg-select-trigger[aria-expanded]')?.setAttribute('aria-expanded','false');
    }
  });
}
document.addEventListener('click', () => closeAllKgSelects(null));

// Проверка юзернейма по правилам Telegram: начинается с @, дальше только
// латиница/цифры/подчёркивание, первый символ после @ — буква, длина 5-32.
function checkTelegramUsername(raw){
  if(!raw.startsWith('@')){
    return { ok:false, msg:'Юзернейм должен начинаться с @, например @username' };
  }
  const body = raw.slice(1);
  if(!/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(body)){
    return { ok:false, msg:'Юзернейм — латиницей, 5–32 символа (буквы/цифры/_), первый символ буква' };
  }
  return { ok:true };
}

// Проверка одного конкретного формата (без учёта того, что их может быть
// несколько на товаре — эту логику см. в checkRecipientFormat ниже).
function checkSingleFormat(raw, format){
  switch(format){
    case 'telegram':
      return checkTelegramUsername(raw);
    case 'digits':
      return /^[0-9]+$/.test(raw) ? { ok:true } : { ok:false };
    case 'ru':
      return /^[А-Яа-яЁё\s-]+$/.test(raw) ? { ok:true } : { ok:false };
    case 'en':
      return /^[A-Za-z\s-]+$/.test(raw) ? { ok:true } : { ok:false };
    case 'url':
      try {
        const u = new URL(raw);
        return (u.protocol === 'http:' || u.protocol === 'https:') ? { ok:true } : { ok:false };
      } catch(e){
        return { ok:false };
      }
    case 'email':
      // Простейшая проверка: просто наличие "@" где-то не в начале и не в
      // конце строки — без полноценной проверки формата email, как и просили.
      return (raw.includes('@') && !raw.startsWith('@') && !raw.endsWith('@')) ? { ok:true } : { ok:false };
    default:
      return { ok:true };
  }
}

// Универсальная проверка поля получателя по формату(ам), выбранным в товаре
// (колонка username_format, массив). Пустой массив/undefined — без проверки.
// Если форматов несколько — достаточно совпадения хотя бы с одним из них
// (условие "ИЛИ"), например {digits,en} пропустит и "12345", и "JohnDoe".
function checkRecipientFormat(raw, formats){
  if(!formats || !formats.length) return { ok:true };
  for(const f of formats){
    if(checkSingleFormat(raw, f).ok) return { ok:true };
  }
  const labels = formats.map(f => USERNAME_FORMAT_LABELS[f] || f).join(' или ');
  return { ok:false, msg:'Разрешённый формат текста: (' + labels + ')' };
}
function fmtDate(){
  const d = new Date();
  return d.toLocaleDateString('ru-RU',{day:'2-digit',month:'short'}) + ', ' + d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
}
function genId(){ return 'KG-' + Math.floor(70000+Math.random()*29999); }

function renderBalance(){
  document.getElementById('balanceTop').textContent = rub(state.balance);
  document.getElementById('balanceProfile').textContent = rub(state.balance);
  const kcoinEl = document.getElementById('kcoinVal');
  if(kcoinEl) kcoinEl.textContent = state.kcoinBalance.toLocaleString('ru-RU') + ' KC';
  if(typeof renderInvoice === 'function' && state.invoice) renderInvoice();
}

