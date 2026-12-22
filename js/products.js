let CATALOG_ITEMS = [];

// Экранирует спецсимволы HTML, чтобы текст из базы нельзя было случайно
// (или специально) превратить в произвольную разметку/скрипт.
function escapeHtml(str){
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// Рендерит описание товара (description/description2) в безопасный HTML:
// текст экранируется целиком, а затем в нём распознаётся markdown-синтаксис
// ссылки вида [нужное слово](https://ссылка) и превращается в кликабельную
// ссылку, открывающуюся в новой вкладке. Всё остальное остаётся обычным
// текстом. Перенос строк сохраняется за счёт white-space:pre-line у
// .product-description в CSS — сами \n сохранять не нужно.
// Пример в поле description в Supabase:
//   Подробнее в нашем канале: [подпишитесь здесь](https://t.me/kitsaigg)
function renderDescriptionHtml(text){
  const escaped = escapeHtml(text || '');
  const withLinks = escaped.replace(/\[([^\[\]]+)\]\((https?:\/\/[^\s()]+)\)/g,
    (match, label, url) => `<a href="${url}" target="_blank" rel="noopener noreferrer">${label}</a>`);
  // **текст** → <strong>текст</strong>. Работает поверх уже экранированного
  // текста, поэтому безопасно для любого пользовательского ввода из Supabase.
  return withLinks.replace(/\*\*([^*]+)\*\*/g, (match, bold) => `<strong>${bold}</strong>`);
}

// Разбирает текст из колонки faq в список вопрос/ответ для блока FAQ на
// карточке товара. Формат в Supabase: вопрос и ответ — это один "абзац",
// вопрос — первая строка абзаца, всё остальное до пустой строки — ответ.
// Абзацы (то есть отдельные вопросы) разделяются между собой пустой строкой.
// Поддерживается тот же markdown-синтаксис ссылок [текст](https://...), что
// и в description/description_2 (см. renderDescriptionHtml).
// Пример в поле faq в Supabase:
//   Как быстро придёт товар?
//   Обычно от 5 до 15 минут после оплаты, в редких случаях — до 24 часов.
//
//   Нужен ли пароль от аккаунта?
//   Нет, эту информацию мы никогда не запрашиваем.
function parseFaqItems(text){
  if(!text || !String(text).trim()) return [];
  return String(text).split(/\n\s*\n/).map(block => {
    const lines = block.split('\n');
    const question = (lines.shift() || '').trim();
    const answer = lines.join('\n').trim();
    return question ? { question, answer } : null;
  }).filter(Boolean);
}

// Отрисовывает блок «Частые вопросы» на карточке товара (общий для карточек
// rate/more-item/list-item). prefix — 'rate' | 'premium' | 'item', ожидает в
// разметке элементы <prefix>Faq (обёртка), <prefix>FaqTitle (заголовок),
// <prefix>FaqItems (контейнер вопросов). Заголовок берётся из колонки
// faq_title (свой текст для каждого товара), если она пуста — используется
// заголовок по умолчанию. Если вопросов нет (колонка faq пуста) — блок
// целиком скрыт, а следующий за ним блок description_2 (если он есть)
// становится первым, то есть занимает освободившееся место.
// Открыт может быть только один вопрос за раз — открытие следующего
// закрывает предыдущий (обычное поведение аккордеона).
function renderFaqBlock(prefix, faqTitle, faqItems){
  const wrap = document.getElementById(prefix + 'Faq');
  const titleEl = document.getElementById(prefix + 'FaqTitle');
  const itemsEl = document.getElementById(prefix + 'FaqItems');
  if(!faqItems || !faqItems.length){
    wrap.style.display = 'none';
    itemsEl.innerHTML = '';
    return;
  }
  wrap.style.display = '';
  titleEl.innerHTML = renderDescriptionHtml((faqTitle && faqTitle.trim()) ? faqTitle : 'Частые вопросы');
  itemsEl.innerHTML = faqItems.map(item => `
    <div class="faq-item">
      <div class="faq-question">
        <span>${renderDescriptionHtml(item.question)}</span>
        <span class="faq-arrow"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span>
      </div>
      <div class="faq-answer"><div class="faq-answer-inner">${renderDescriptionHtml(item.answer)}</div></div>
    </div>
  `).join('');
  itemsEl.querySelectorAll('.faq-item').forEach(el => {
    el.querySelector('.faq-question').addEventListener('click', () => {
      const wasOpen = el.classList.contains('open');
      itemsEl.querySelectorAll('.faq-item.open').forEach(o => o.classList.remove('open'));
      if(!wasOpen) el.classList.add('open');
    });
  });
}

function shuffleArray(arr){
  const result = arr.slice();
  for(let i = result.length - 1; i > 0; i--){
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

// Строка из таблицы products → внутренние структуры RATE_CONFIG/MORE_ITEM_CONFIG/
// LIST_CONFIG/CATALOG_ITEMS, которые использует остальной код приложения.
// Ожидаемые колонки таблицы products (все, кроме id/type/title/category, могут
// быть NULL — используются только для своего типа товара):
//   id            text   — уникальный идентификатор товара (например 'valorant-1000')
//   type          text   — 'rate' | 'more-item' | 'list-item' | 'gift'
//                          'gift' — подарочные карты: технически обрабатывается
//                          точно так же, как 'list-item' (фиксированная цена
//                          или номиналы через variants, поле получателя и т.д.),
//                          это просто отдельная явная метка типа товара в базе.
//                          Обычно у таких товаров group_key='giftcards' и
//                          category='giftcards' (см. ниже), но это не обязательно.
//   group_key     text   — для type='rate': ключ группы (например 'stars'/'robux');
//                          для type='list-item' и type='gift': ключ группы для
//                          группировки (например 'keys'/'giftcards')
//   title         text   — название
//   sub           text   — подзаголовок/описание
//   glyph         text   — эмодзи-иконка
//   category      text   — 'games' | 'services' | 'giftcards' (верхнеуровневая
//                          категория; 'giftcards' — категория "Подарочные
//                          карты", у неё свои подкатегории 'games'/'services',
//                          см. CATALOG_SUBCATEGORIES.giftcards выше)
//   subcats       text[] — массив id подкатегорий (см. CATALOG_SUBCATEGORIES выше)
//   price         numeric — для type='list-item' и type='gift': рублёвая цена
//                          товара (когда у него нет вариантов/номиналов).
//                          Если также заполнена rate_usd (или price_usd) —
//                          именно она показывается как цена ("Итого", $), а
//                          price используется только для строки "Примерная
//                          сумма в ₽" внизу карточки (см. variantPrice и
//                          updateItemSummary). Если rate_usd/price_usd не
//                          заполнены — обе строки покажут одно и то же число,
//                          просто в разных валютах;
//                          для type='rate': необязательное переопределение
//                          цены в каталоге (если NULL — считается как
//                          мин. количество × rate, см. catalogItemPrice)
//   unit          text    — единица измерения (только для type='rate', например '⭐')
//   rate          numeric — цена за 1 единицу (только для type='rate'); если
//                          у товара также заполнена колонка rate_usd (или
//                          price_usd), используется она — см. функцию
//                          variantPrice и tiers ниже, rate остаётся
//                          резервным/старым вариантом
//   options       numeric[] — доступные объёмы для покупки (только для type='rate')
//   field_label   text    — подпись поля получателя (только для type='rate')
//   hint          text    — подсказка под полем получателя; для type='rate' —
//                          обычный текст, для type='more-item' — тоже подсказка
//                          под полем получателя (по умолчанию "Активация без
//                          пароля и без кода подтверждения.", пустая строка её уберёт)
//   qty_label     text    — для type='rate' — подпись количества; для
//                          type='more-item' — подпись строки над ценой
//                          (по умолчанию "Подписка", можно поставить "Тариф" и т.п.)
//   variants      jsonb   — если МАССИВ {label, price[, ...]}: для type='more-item' —
//                          тарифы/планы (label, months, price), для type='list-item' —
//                          номиналы/варианты товара (label, price). Цена каждого
//                          варианта берётся по приоритету: rate_usd -> price_usd ->
//                          price (см. функцию variantPrice) — так что можно указывать
//                          цену варианта в поле rate_usd или price_usd, а price
//                          оставить как старый/резервный вариант. Любой объект внутри
//                          такого массива может дополнительно содержать old_price —
//                          тогда именно у этого варианта/тарифа цена красится в красный,
//                          а old_price показывается рядом зачёркнутым (см. ниже).
//                          Если ОБЪЕКТ (не массив), например {"old_price": 1990}: это
//                          не список вариантов на выбор, а просто пометка «акция» —
//                          применяется к обычной (единственной) цене товара: для
//                          type='list-item' — к колонке price, для type='rate' — к
//                          отображаемой цене "от". Цена красится в красный, old_price
//                          показывается рядом зачёркнутым. Ничего дополнительно
//                          настраивать/мигрировать не нужно — это та же колонка variants.
//   sort_order    int     — порядок сортировки
//   active        bool    — показывать ли товар (используется и в SQL-фильтре, и здесь на всякий случай)
//   username_format text[] — включает проверку формата поля получателя перед
//                          покупкой. Массив из значений: 'telegram' —
//                          Telegram-юзернейм (@ + латиница/цифры/_, 5-32 символа);
//                          'digits' — только цифры; 'ru' — только русские буквы;
//                          'en' — только латинские буквы; 'url' — только ссылка
//                          (http:// или https://); 'email' — просто проверка,
//                          что где-то в строке есть "@" (не в начале/конце),
//                          без полноценной валидации email. Можно указать несколько сразу,
//                          например '{digits,en}' — тогда подходит любое значение,
//                          соответствующее хотя бы одному из форматов (условие "ИЛИ").
//                          Пустой массив '{}' или NULL — без проверки, любой текст.
//                          Работает для любого товара с полем получателя
//                          (field_label заполнен), любого type.
//   select_prompt text    — текст на кнопке покупки ДО того, как выбрана сумма/
//                          срок/вариант. По умолчанию: 'Выберите сумму' для
//                          type='rate', 'Выберите срок' для type='more-item',
//                          'Выберите вариант' для type='list-item' с вариантами.
//                          Задайте свой текст, если нужна другая формулировка
//                          (например, 'Выберите пакет', 'Укажите номинал').
//   field_label_2 text     — подпись ВТОРОГО поля ввода (например, "Сервер",
//                          "Пароль от аккаунта", "ID транзакции"). Второе поле
//                          — необязательное: показывается только если это
//                          поле заполнено; оставьте NULL/пустым, если товару
//                          нужно только одно поле получателя.
//   field_placeholder_2 text — плейсхолдер второго поля (необязательно)
//   username_format_2 text[] — проверка формата ВТОРОГО поля, работает точно
//                          так же и с теми же значениями, что и username_format
//                          (см. выше), но применяется отдельно ко второму полю
//                          и не зависит от того, что выбрано в первом.
//                          СПЕЦЗНАЧЕНИЕ: если элемент начинается с "select:",
//                          например "select:Европа,Азия,Америка,SEA" — поле
//                          с этим индексом становится выпадающим списком
//                          (а не текстовым инпутом), варианты — через запятую
//                          прямо в этой строке. Ничего мигрировать не нужно —
//                          та же колонка, что и раньше (см. parseExtraFields2).
//   description_2 text     — доп. описание, которое показывается отдельным
//                          блоком с подписью «Описание» в самом низу карточки
//                          товара, ПОСЛЕ кнопки покупки (обычный description
//                          остаётся на прежнем месте, до чекбокса согласия —
//                          это независимое поле, заполняйте только если нужно).
//   faq_title     text    — свой заголовок блока «Частые вопросы» для этого
//                          товара (например «Вопросы о доставке»). Если
//                          оставить пустым — используется заголовок по
//                          умолчанию «Частые вопросы». Заголовок показывается,
//                          только если заполнена колонка faq (см. ниже).
//   faq           text    — сами вопросы и ответы для блока FAQ (аккордеон:
//                          при клике на вопрос раскрывается ответ, при этом
//                          ранее открытый вопрос автоматически закрывается).
//                          Показывается СРАЗУ ПОСЛЕ кнопки покупки, перед
//                          блоком description_2 — если description_2 у
//                          товара не заполнен, FAQ просто занимает его место.
//                          Формат: вопрос — первая строка, всё до пустой
//                          строки — ответ; следующий вопрос отделяется от
//                          предыдущего пустой строкой. Можно использовать тот
//                          же markdown для ссылок [текст](https://...), что
//                          и в description. Пример значения колонки faq:
//                            Как быстро придёт товар?
//                            Обычно от 5 до 15 минут после оплаты.
//
//                            Нужен ли пароль от аккаунта?
//                            Нет, эту информацию мы не запрашиваем.
function buildProductConfigs(rows, merges){
  kg.rows=new Map(rows.map(r=>[r.id,r]));
  if(state.navStack.at(-1)==='reviews')rvRender();
  RATE_CONFIG = {};
  MORE_ITEM_CONFIG = {};
  LIST_CONFIG = {};
  CATALOG_ITEMS = [];
  PRODUCTS_BY_ID = {};

  rows.forEach(row => {
    if(row.active === false) return;

    if(row.type === 'rate'){
      // Если в колонке variants лежит МАССИВ, но ни у одного элемента нет
      // min_qty — это не тарифная сетка (tiers), а базовая ставка,
      // заданная через variants вместо/вместе с колонками rate/rate_usd
      // самой строки (например {"rate":1.06,"rate_usd":0.0118}). Раньше
      // такой элемент молча отбрасывался фильтром tiers ниже, и реальная
      // рублёвая ставка из него никогда не использовалась — rateRub
      // брался из колонки rate строки, из-за чего "Примерная сумма в ₽"
      // могла задваивать долларовую сумму, если в rate строки случайно
      // оказывалось то же значение, что и в rate_usd. Теперь такой
      // единственный "безномерной" элемент variants приоритетнее колонок
      // строки для базовой ставки (и в $, и в ₽).
      const variantsArr = Array.isArray(row.variants) ? row.variants : null;
      const tierEntries = variantsArr ? variantsArr.filter(t => t && t.min_qty != null && t.rate != null) : [];
      const baseOverride = (variantsArr && variantsArr.length && tierEntries.length === 0) ? variantsArr[0] : null;
      RATE_CONFIG[row.id] = {
        title: row.title,
        // Приоритет: rate_usd -> price_usd -> rate (см. variantPrice) — так
        // цена за 1 единицу может быть задана в долларах отдельной колонкой
        // rate_usd, а rate остаётся рублёвым резервным вариантом. Если задан
        // baseOverride (см. выше) — берём именно из него.
        rate: baseOverride ? variantPrice(baseOverride, 'rate') : variantPrice(row, 'rate'),
        // Настоящая рублёвая ставка. Используется для поля "Примерная сумма
        // в ₽" (см. updateRateSummary). Тоже приоритет baseOverride, иначе —
        // колонка rate строки как есть, БЕЗ приоритета rate_usd/price_usd.
        rateRub: baseOverride ? (Number(baseOverride.rate) || 0) : (Number(row.rate) || 0),
        unit: row.unit || '',
        // Остаток у поставщика (products.stock_info)
        stockInfo: row.stock_info || null,
        glyph: row.glyph || '',
        // Категория товара из Supabase ('games' | 'services') — источник
        // правды для категории заказа в чеке (см. orderCategoryFromProduct
        // и attemptBuy ниже). Раньше категория заказа бралась только из
        // жёстко заданного словаря RATE_ORDER_CAT, из-за чего для товаров,
        // которых там не было (например MLBB), она всегда падала на 'game',
        // даже если сам товар в базе размечен как 'services'.
        category: row.category || '',
        options: Array.isArray(row.options) ? row.options : [],
        // Поле получателя показывается, только если в таблице products
        // заполнен field_label. Оставьте его пустым/NULL у товара, если
        // получатель не нужен (например, зачисление идёт по покупателю).
        fieldLabel: row.field_label || '',
        fieldPlaceholder: row.field_placeholder || '',
        needsField: !!(row.field_label && String(row.field_label).trim()),
        description: row.description || '',
        description2: row.description_2 || '',
        faqTitle: row.faq_title || '',
        faqItems: parseFaqItems(row.faq),
        consentText: row.consent_text || '',
        hint: row.hint || '',
        qtyLabel: row.qty_label || 'Количество',
        minQty: row.min_qty != null ? Number(row.min_qty) : null,
        maxQty: row.max_qty != null ? Number(row.max_qty) : null,
        // Шаг количества: 1 — любое число (по умолчанию), 2 — только чётные,
        // 10 — только кратные десяти и т.д. Задаётся колонкой qty_step.
        qtyStep: row.qty_step != null && Number(row.qty_step) > 0 ? Number(row.qty_step) : 1,
        inputMode: row.input_mode === 'input' ? 'input' : 'chips',
        selectPrompt: (row.select_prompt && String(row.select_prompt).trim()) ? row.select_prompt : 'Выберите сумму',
        fields2: parseExtraFields2(row.field_label_2, row.field_placeholder_2, row.username_format_2),
        needsField2: parseExtraFields2(row.field_label_2, row.field_placeholder_2, row.username_format_2).length > 0,
        usernameFormat: normalizeUsernameFormat(row.username_format),
        relatedLinks: parseRelatedLinks(row.related_links),
        // Бейдж "ЧЕМ БОЛЬШЕ - ТЕМ ВЫГОДНЕЕ" над сеткой сумм. Показывается
        // по умолчанию (как и раньше), но можно отключить для конкретного
        // товара, поставив в колонке show_rate_badge значение false —
        // тогда бейдж не рисуется вообще.
        showRateBadge: row.show_rate_badge !== false,
        // Как эта карточка выглядит САМА, когда показывается первой (слева,
        // подсвечена синим) в своей же панели переходов — см. колонку
        // related_self в таблице products (jsonb {"icon":"...","label":"..."}).
        // Если не заполнена — берём иконку из glyph и подпись из title.
        selfLinkIcon: parseSelfLink(row.related_self).icon || row.glyph || '',
        selfLinkLabel: parseSelfLink(row.related_self).label || row.title || '',
        // Оранжевое предупреждение над товаром (между переходами и сеткой
        // сумм). Показывается, только если заполнена колонка warning_text —
        // иначе баннер просто не рисуется.
        warningText: row.warning_text || '',
        // Оранжевая надпись над первым описанием (description). Показывается,
        // только если заполнена колонка description_title.
        descriptionTitle: row.description_title || '',
        // Акция: variants — НЕ массив (то есть не список номиналов на выбор), а
        // объект вида {"old_price": 1990} — тогда отображаемая цена "от" красится
        // в красный, а old_price показывается рядом зачёркнутым.
        saleOldPrice: (row.variants && !Array.isArray(row.variants) && row.variants.old_price != null)
          ? Number(row.variants.old_price) : null,
        // Ручная цена в каталоге: если в колонке price у товара с type='rate'
        // что-то указано — в каталоге показывается именно это число вместо
        // автоматического расчёта (минимальное количество × rate). Оставьте
        // price пустым (NULL), чтобы цена считалась по умолчанию.
        overridePrice: row.price != null && row.price !== '' ? Number(row.price) : null,
        // Ступенчатые цены (оптовые скидки): если в колонке variants записан
        // МАССИВ вида [{"min_qty":2,"rate":32.5,"rate_usd":0.36},{"min_qty":10,
        // "rate":29,"rate_usd":0.32}] — цена за 1 единицу берётся из тарифа с
        // наибольшим min_qty, который не превышает выбранное количество;
        // приоритет полей тот же, что и у variantPrice: rate_usd -> price_usd
        // -> rate. Если массив не задан (variants пуст/объект-акция) —
        // всегда используется обычный rate (тоже с приоритетом rate_usd).
        // Сортируем по возрастанию min_qty, чтобы искать снизу вверх.
        tiers: tierEntries.length
          // Приоритет: rate_usd -> price_usd -> rate (см. variantPrice) —
          // раньше здесь всегда брался только t.rate (рубли), из-за чего
          // rate_usd у ступенчатых тарифов игнорировался и цена не
          // переключалась на доллары.
          // rubRate — настоящая рублёвая ставка тарифа (колонка rate как
          // есть, без приоритета rate_usd/price_usd) для "Примерной суммы в ₽".
          ? tierEntries
              .map(t => ({ minQty: Number(t.min_qty), rate: variantPrice(t, 'rate'), rubRate: Number(t.rate) || 0 }))
              .sort((a, b) => a.minQty - b.minQty)
          : null
      };
      CATALOG_ITEMS.push({
        title: row.title, sub: row.sub || '', glyph: row.glyph || '', imageUrl: row.image_url || '',
        category: row.category, subcats: row.subcats || [],
        type: 'rate', key: row.id, sortOrder: row.sort_order
      });
      PRODUCTS_BY_ID[row.id] = { type: 'rate', key: row.id };

    } else if(row.type === 'more-item'){
      // Словарь по id — так несколько товаров этого типа (Premium, Steam Gift Card
      // и т.п.) не перетирают данные друг друга.
      MORE_ITEM_CONFIG[row.id] = {
        title: row.title,
        glyph: row.glyph || '',
        // См. комментарий у RATE_CONFIG.category выше — тот же принцип.
        category: row.category || '',
        plans: Array.isArray(row.variants) ? row.variants : [],
        stockInfo: row.stock_info || null,
        fieldLabel: row.field_label || '',
        fieldPlaceholder: row.field_placeholder || '',
        needsField: !!(row.field_label && String(row.field_label).trim()),
        description: row.description || '',
        description2: row.description_2 || '',
        faqTitle: row.faq_title || '',
        faqItems: parseFaqItems(row.faq),
        consentText: row.consent_text || '',
        // Название строки над ценой в блоке "Итого" (по умолчанию "Подписка").
        // Задаётся через колонку qty_label — для type='more-item' она больше
        // ничем не используется, так что можно свободно писать сюда своё слово
        // (например "Тариф" или "Срок").
        planLabel: (row.qty_label && String(row.qty_label).trim()) ? row.qty_label : 'Подписка',
        // Текст подсказки под полем получателя (по умолчанию — про активацию
        // без пароля/кода). Задаётся через колонку hint — для type='more-item'
        // она больше ничем не используется. Оставьте пустой строкой в таблице,
        // чтобы подсказка вообще не показывалась.
        hint: row.hint != null ? row.hint : 'Активация без пароля и без кода подтверждения.',
        usernameFormat: normalizeUsernameFormat(row.username_format),
        selectPrompt: (row.select_prompt && String(row.select_prompt).trim()) ? row.select_prompt : 'Выберите срок',
        fields2: parseExtraFields2(row.field_label_2, row.field_placeholder_2, row.username_format_2),
        needsField2: parseExtraFields2(row.field_label_2, row.field_placeholder_2, row.username_format_2).length > 0,
        relatedLinks: parseRelatedLinks(row.related_links),
        selfLinkIcon: parseSelfLink(row.related_self).icon || row.glyph || '',
        selfLinkLabel: parseSelfLink(row.related_self).label || row.title || '',
        warningText: row.warning_text || '',
        descriptionTitle: row.description_title || ''
      };
      CATALOG_ITEMS.push({
        title: row.title, sub: row.sub || '', glyph: row.glyph || '', imageUrl: row.image_url || '',
        category: row.category, subcats: row.subcats || [],
        type: 'more-item', key: row.id, sortOrder: row.sort_order
      });
      PRODUCTS_BY_ID[row.id] = { type: 'more-item', key: row.id };

    } else if(row.type === 'list-item' || row.type === 'gift'){
      // 'gift' (подарочные карты) обрабатывается идентично 'list-item' —
      // та же структура LIST_CONFIG, та же карточка товара и та же покупка,
      // просто в базе это отдельное, явное значение type.
      const groupKey = row.group_key || (row.type === 'gift' ? 'giftcards' : 'other');
      if(!LIST_CONFIG[groupKey]){
        LIST_CONFIG[groupKey] = { title: GROUP_TITLES[groupKey] || groupKey, items: [] };
      }
      LIST_CONFIG[groupKey].items.push({
        id: row.id, glyph: row.glyph || '', imageUrl: row.image_url || '', title: row.title,
        sub: row.sub || '',
        // price — отображаемая цена в $ ("Итого"). Приоритет: rate_usd -> price_usd
        // -> price (см. variantPrice), тот же принцип, что и у type='rate'/'more-item'.
        price: variantPrice(row, 'price'),
        // priceRub — настоящая рублёвая цена (колонка price как есть, БЕЗ
        // приоритета rate_usd/price_usd). Используется ТОЛЬКО для строки
        // "Примерная сумма в ₽" под "Итого" — раньше эта строка просто
        // дублировала price в $ под видом ₽, вместо того чтобы брать
        // отдельное рублёвое значение (см. updateItemSummary).
        priceRub: Number(row.price) || 0,
        variants: Array.isArray(row.variants) && row.variants.length ? row.variants : null,
        stockInfo: row.stock_info || null,
        fieldLabel: row.field_label || '',
        fieldPlaceholder: row.field_placeholder || '',
        needsField: !!(row.field_label && String(row.field_label).trim()),
        description: row.description || '',
        description2: row.description_2 || '',
        faqTitle: row.faq_title || '',
        faqItems: parseFaqItems(row.faq),
        consentText: row.consent_text || '',
        maxQty: row.max_qty != null ? Number(row.max_qty) : null,
        // Подпись строки "Цена за штуку" в блоке итогов на карточке товара —
        // раньше была жёстко зашита в HTML и не менялась из Supabase, теперь
        // берётся из колонки qty_label (по тому же принципу, что qtyLabel у
        // type='rate' и planLabel у type='more-item'). Пусто/NULL в qty_label
        // → остаётся значение по умолчанию "Цена за штуку".
        unitPriceLabel: (row.qty_label && String(row.qty_label).trim()) ? row.qty_label : 'Цена за штуку',
        usernameFormat: normalizeUsernameFormat(row.username_format),
        selectPrompt: (row.select_prompt && String(row.select_prompt).trim()) ? row.select_prompt : 'Выберите вариант',
        fields2: parseExtraFields2(row.field_label_2, row.field_placeholder_2, row.username_format_2),
        needsField2: parseExtraFields2(row.field_label_2, row.field_placeholder_2, row.username_format_2).length > 0,
        // Кросс-ссылки на другие товары для панели вверху карточки товара.
        // Колонка related_links в Supabase — jsonb-массив объектов вида
        // {"icon": "🎁", "label": "Подарочная карта", "product_id": "<id другого товара>"}.
        // Если колонка пустая/NULL — панель просто не показывается. Ссылки на
        // товар, которого нет или который выключен (active=false), тихо
        // пропускаются при отрисовке.
        relatedLinks: parseRelatedLinks(row.related_links),
        selfLinkIcon: parseSelfLink(row.related_self).icon || row.glyph || '',
        selfLinkLabel: parseSelfLink(row.related_self).label || row.title || '',
        warningText: row.warning_text || '',
        descriptionTitle: row.description_title || '',
        // Акция: если variants — НЕ массив, а объект {"old_price": 1990}, то цена
        // (колонка price) красится в красный, а old_price — рядом зачёркнутым.
        // Если у товара есть настоящие номиналы (variants — массив), пометка
        // акции ставится персонально на нужный номинал через его собственное
        // поле old_price внутри массива — см. комментарий у колонки variants выше.
        saleOldPrice: (row.variants && !Array.isArray(row.variants) && row.variants.old_price != null)
          ? Number(row.variants.old_price) : null
      });
      CATALOG_ITEMS.push({
        title: row.title, sub: row.sub || '', glyph: row.glyph || '', imageUrl: row.image_url || '',
        category: row.category, subcats: row.subcats || [],
        type: 'list-item', listKey: groupKey, itemId: row.id, sortOrder: row.sort_order
      });
      PRODUCTS_BY_ID[row.id] = { type: 'list-item', listKey: groupKey, itemId: row.id };
    }
  });

  // Порядок товаров: группируем по значению sort_order (у кого оно задано —
  // ставим согласно нему по возрастанию, значение поменьше — выше), а внутри
  // одной и той же группы (одинаковый sort_order, включая товары без явного
  // приоритета) — перемешиваем случайно. Так конкретный товар со своим
  // уникальным/низким sort_order (например 1) всегда оказывается наверху и
  // на том же месте при поиске и в любой категории, а остальные товары —
  // в случайном порядке, который заново перемешивается при каждом заходе.
  applyProductMerges(merges || {});
  CATALOG_ITEMS = randomizeWithPinnedOrder(CATALOG_ITEMS);
}

// См. комментарий выше buildProductConfigs. sort_order без значения (null/
// undefined) считается "без приоритета" и группируется вместе — такие
// товары всегда идут после тех, у кого sort_order задан явно.
function randomizeWithPinnedOrder(items){
  const groups = new Map();
  items.forEach(item => {
    const key = (item.sortOrder === null || item.sortOrder === undefined) ? Infinity : Number(item.sortOrder);
    if(!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  });
  const orderedKeys = Array.from(groups.keys()).sort((a, b) => a - b);
  const result = [];
  orderedKeys.forEach(key => {
    result.push(...shuffleArray(groups.get(key)));
  });
  return result;
}

// ---- Объединение одинаковых объявлений (товаров) в одну карточку каталога ----
// В таблице products есть колонки merge_id (общий код группы), merge_main (главная карточка группы)
// и merge_title (своё название карточки в каталоге). Товары с одинаковым merge_id показываются в каталоге
// ОДНОЙ карточкой (главной); остальные доступны внутри неё через переключатель «Регион».
// Данные отдаёт RPC product_merge_info(). Если его нет или он упал, всё работает как раньше.
async function fetchProductMerges(){
  if(!supabaseClient) return {};
  try {
    const { data, error } = await supabaseClient.rpc('product_merge_info');
    if(error) throw error;
    const m = {};
    (data || []).forEach(r => { if(r.id != null && r.merge_id != null && String(r.merge_id).trim() !== '') m[String(r.id)] = r; });
    return m;
  } catch(e){ console.warn('product_merge_info', e); return {}; }
}
function productCfgById(id){
  const ref = PRODUCTS_BY_ID[id];
  if(!ref) return null;
  if(ref.type === 'rate') return RATE_CONFIG[id] || null;
  if(ref.type === 'more-item') return MORE_ITEM_CONFIG[id] || null;
  const g = LIST_CONFIG[ref.listKey];
  return g ? (g.items.find(i => i.id === id) || null) : null;
}
function applyProductMerges(merges){
  const groups = {};
  Object.keys(merges).forEach(id => {
    if(!PRODUCTS_BY_ID[id]) return;   // выключенные товары пропускаем
    (groups[String(merges[id].merge_id).trim()] = groups[String(merges[id].merge_id).trim()] || []).push(id);
  });
  const hidden = new Set();
  Object.keys(groups).forEach(gk => {
    const ids = groups[gk];
    if(ids.length < 2) return;
    const mainId = ids.find(id => merges[id].merge_main) || ids[0];
    const titleRow = merges[mainId].merge_title ? merges[mainId] : ids.map(id => merges[id]).find(r => r.merge_title);
    // каждому товару группы добавляем ссылки на остальных (в переключатель «Регион»)
    ids.forEach(id => {
      const cfg = productCfgById(id);
      if(!cfg) return;
      cfg.relatedLinks = cfg.relatedLinks || [];
      const have = new Set(cfg.relatedLinks.map(l => l.productId));
      [mainId].concat(ids.filter(x => x !== mainId)).forEach(oid => {
        if(oid === id || have.has(oid)) return;
        const oc = productCfgById(oid);
        if(!oc) return;
        cfg.relatedLinks.push({ icon: oc.selfLinkIcon || oc.glyph || '🔗', label: oc.selfLinkLabel || oc.title || oid, productId: oid });
      });
    });
    ids.forEach(id => { if(id !== mainId) hidden.add(id); });
    const entry = CATALOG_ITEMS.find(e => (e.itemId || e.key) === mainId);
    if(entry && titleRow && titleRow.merge_title) entry.title = String(titleRow.merge_title);
  });
  if(hidden.size) CATALOG_ITEMS = CATALOG_ITEMS.filter(e => !hidden.has(e.itemId || e.key));
}

// Загружает товары из таблицы products в Supabase и перестраивает каталог.
// Вызывается один раз при старте приложения; при ошибке/отсутствии сети
// каталог просто останется пустым и покажет empty-state с подсказкой.
// Подпись остатка у поставщика для i-го варианта (products.stock_info).
// Пусто, если данных нет, они старше 3 часов или у варианта нет привязки (null).
function isOutOfStock(info, i){ return stockLabelFor(info, i) === 'Нет в наличии'; }
// Можно ли показывать СТАНДАРТНОЕ предложение (своя автовыдача через GAMEAU) рядом с
// альтернативными (GEngine и др.). Раньше оно показывалось всегда, кроме случая
// «точно 0 в наличии», поэтому появлялось и тогда, когда остаток неизвестен:
// у варианта нет привязки к поставщику (null), stock-sync давно не обновлялся
// (данные старше 3 часов) или stock_info пустой. Теперь, если у товара вообще
// ведётся учёт остатка (stock_info заполнен), стандартное предложение
// показывается только при свежем и положительном остатке у поставщика.
// Товары без stock_info (ручная выдача) работают как раньше.
function stdOfferAvailable(info, i){
  if(!info) return true;
  if(!info.updated_at) return false;
  if(Date.now() - new Date(info.updated_at).getTime() > 3*60*60*1000) return false;
  const raw = (info.variants || [])[i];
  if(raw == null){
    // null: у fixed-номиналов остаток не ведётся (0 = нет в наличии). Если в stock_info есть записи о закупе (costs),
    // считаем позицию доступной только когда у неё есть привязка к поставщику; иначе (costs нет) доверяем null.
    const costs = info.costs;
    if(costs && typeof costs === 'object' && Object.keys(costs).length) return costs[i] != null;
    return true;
  }
  const n = Number(raw);
  return Number.isFinite(n) && n > 0;
}
