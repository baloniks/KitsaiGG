/* ---------------- TOAST ---------------- */
let toastTimer;
function showToast(msg){
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  // Длинные сообщения (например, про разрешённый формат поля) держим на экране
  // дольше, чтобы их успели дочитать — от 2.2с до 5с в зависимости от длины.
  const duration = Math.min(5000, Math.max(2200, msg.length * 55));
  toastTimer = setTimeout(() => t.classList.remove('show'), duration);
}

/* ---------------- EVENT LISTENERS ATTACHMENT ---------------- */
document.addEventListener('DOMContentLoaded', async () => {
  if(!(await kgAdminGate.ready()))return;
  // Копирование ID заказа по тапу на чеке (делегируем, т.к. чек вставляется динамически)
  document.addEventListener('click', (e) => {
    const el = e.target.closest('.copy-id');
    if(el) copyToClipboard(el.dataset.copy, 'ID заказа скопирован');
  });
  // Инициализация Telegram WebApp. Скрипт telegram-web-app.js создаёт объект Telegram.WebApp и в обычном
  // браузере (platform === 'unknown', initData пуст), поэтому проверяем, что мы реально внутри Telegram.
  const _tgw = window.Telegram && window.Telegram.WebApp;
  const IN_TELEGRAM = !!(_tgw && (_tgw.initData || (_tgw.platform && _tgw.platform !== 'unknown')));
  if (IN_TELEGRAM) {
    try {
      window.Telegram.WebApp.ready();
      window.Telegram.WebApp.expand();
      // Красим «рамку» окна Telegram в цвет приложения — чтобы по бокам на ПК не было чёрных полос.
      // Методы вызываем только там, где версия клиента их поддерживает (иначе Telegram пишет предупреждения в консоль).
      const _tgv = (v) => { try { return window.Telegram.WebApp.isVersionAtLeast(v); } catch(e){ return false; } };
      if(_tgv('6.1')){
        try { window.Telegram.WebApp.setBackgroundColor('#0F1116'); } catch(e){}
        try { window.Telegram.WebApp.setHeaderColor('#0F1116'); } catch(e){}
      }
      if(_tgv('7.10')){
        try { window.Telegram.WebApp.setBottomBarColor('#171A21'); } catch(e){}
      }

      // На Windows (WebView2) initDataUnsafe обычно уже готов к этому моменту,
      // но на macOS (WKWebView) и особенно на Linux (WebKitGTK) заполнение
      // initData/initDataUnsafe может занять ещё несколько десятков-сотен мс
      // после создания Telegram.WebApp (см. waitForTelegramInitData ниже по
      // коду). Раньше здесь было одноразовое мгновенное чтение — на таких
      // платформах оно часто попадало "в пустоту", и профиль не показывался,
      // хотя приложение было открыто корректно через бота. Поэтому сначала
      // недолго ждём появления initData, и только потом читаем пользователя.
      await waitForTelegramInitData();

      // Подставляем реальные данные пользователя из Telegram
      const tgUser = window.Telegram.WebApp.initDataUnsafe?.user;

      if (tgUser) {
        state.telegramId = tgUser.id;

        const fullName = [tgUser.first_name, tgUser.last_name].filter(Boolean).join(' ');
        document.getElementById('userName').textContent = fullName || 'Пользователь';

        const handleParts = [];
        if (tgUser.username) handleParts.push('@' + tgUser.username);
        if (tgUser.id) handleParts.push('ID: ' + tgUser.id);
        document.getElementById('userHandle').textContent = handleParts.join(' · ');

        const avatarEl = document.getElementById('userAvatar');
        if (tgUser.photo_url) {
          // Показываем фото профиля, если Telegram его прислал
          avatarEl.style.backgroundImage = `url('${tgUser.photo_url}')`;
          avatarEl.textContent = '';
        } else {
          // Фоллбэк на инициалы, если фото недоступно (частый случай на Desktop-клиенте)
          const initials = (tgUser.first_name?.[0] || '') + (tgUser.last_name?.[0] || '');
          avatarEl.textContent = initials.toUpperCase() || 'Ki';
        }
      } else {
        // Данные о пользователе не пришли вообще — сообщаем об этом явно,
        // чтобы не гадать, почему профиль пустой (частый случай на Desktop-клиенте)
        showToast('Telegram не передал данные профиля (id/ник). Обновите Telegram Desktop');
        console.warn('tgUser отсутствует — initDataUnsafe.user пуст. Возможно, устаревший клиент Telegram Desktop или мини-апп открыт вне бота.');
      }
    } catch(e) {}
  }

  // Счета: проверяем админа и открываем счёт, если приложение запущено по ссылке/кнопке из бота
  if(supabaseClient && window.Telegram?.WebApp?.initData){
    checkInvoiceAdmin().catch(() => {});
    const invCode = invoiceCodeFromLaunch();
    if(invCode) setTimeout(() => openInvoiceByCode(invCode).catch(() => {}), 400);
  }

  // Нижняя панель (Табы)
  document.querySelectorAll('.tabbar .tab').forEach(tabEl => {
    tabEl.addEventListener('click', () => {
      const tabName = tabEl.getAttribute('data-tab');
      // Тап по уже открытому «Каталогу» возвращает на экран выбора раздела.
      const onCatalog = document.querySelector('.view.active')?.dataset.view === 'catalog';
      if(tabName === 'catalog' && onCatalog && state.catalogSection){ backToCatalogHub(); return; }
      goTab(tabName);
    });
  });

  // Кнопка назад в шапке
  document.getElementById('btnBack').addEventListener('click', goBack);

  // Кнопка баланса в шапке
  document.getElementById('btnHeaderBalance').addEventListener('click', openTopup);

  // Поиск по каталогу услуг
  const catalogSearchInput = document.getElementById('catalogSearch');
  const catalogSearchClear = document.getElementById('catalogSearchClear');
  let catalogSearchTimer = null;
  catalogSearchInput.addEventListener('input', () => {
    state.catalogQuery = catalogSearchInput.value;
    catalogSearchClear.style.display = state.catalogQuery ? 'flex' : 'none';
    clearTimeout(catalogSearchTimer);   // не перерисовываем каталог на каждую букву
    catalogSearchTimer = setTimeout(renderCatalogView, window.__LITE ? 200 : 100);
  });
  catalogSearchClear.addEventListener('click', () => {
    catalogSearchInput.value = '';
    state.catalogQuery = '';
    catalogSearchClear.style.display = 'none';
    renderCatalogView();
    catalogSearchInput.focus();
  });

  // Раздел каталога: «назад» к списку разделов
  document.getElementById('catalogSectionBack').addEventListener('click', backToCatalogHub);

  // Экраны услуги и инструкции
  // Поле пожеланий растёт само по мере ввода (ручное растягивание убрано, чтобы его нельзя было «схлопнуть»)
  document.getElementById('offerComment').addEventListener('input', function(){
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight + 2, 220) + 'px';
  });
  document.getElementById('offerOrderBtn').addEventListener('click', () => { if(state.currentOffer) orderOffer(state.currentOffer); });
  document.getElementById('offerBackBtn').addEventListener('click', goBack);
  document.getElementById('invoiceBackBtn').addEventListener('click', goBack);
  document.getElementById('invoicePayBtn').addEventListener('click', payInvoice);
  document.getElementById('invAdminBackBtn').addEventListener('click', goBack);
  profitPanel.bind();
  for(const id of ['linkInvoiceAdmin','linkAdminStats'])document.getElementById(id).addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' '){e.preventDefault();e.currentTarget.click()}
  });
  document.getElementById('linkAdminPanel').addEventListener('click', kgAdminGate.open);
  document.getElementById('admPanelBackBtn').addEventListener('click', goBack);
  document.getElementById('linkAdminStats').addEventListener('click', openAdminStats);
  document.getElementById('asBackBtn').addEventListener('click', goBack);
  document.getElementById('asRefresh').addEventListener('click', asLoad);
  document.querySelectorAll('#asSeg .as-pill').forEach(b => b.addEventListener('click', () => asSetPeriod(b.dataset.p)));
  document.getElementById('invCreateBtn').addEventListener('click', createInvoiceFromForm);
  document.getElementById('linkInvoiceAdmin').addEventListener('click', () => {
    document.getElementById('invResult').style.display = 'none';
    pushView('invoice-admin', {sub:true, title:'Выставить счёт'});
  });
  document.getElementById('guideBuyBtn').addEventListener('click', () => { if(state.currentGuide) buyGuide(state.currentGuide); });
  document.getElementById('guideAskBtn').addEventListener('click', () => {
    if(state.currentGuide) messageManager(`Здравствуйте! Вопрос по инструкции: «${state.currentGuide.title}».`);
  });

  // Фильтры заказов
  document.querySelectorAll('#ordersFilterRow .filter-pill').forEach(pill => {
    pill.addEventListener('click', () => {
      const filter = pill.getAttribute('data-f');
      filterOrders(filter);
    });
  });

  // Кнопки покупок на экранах товаров
  document.getElementById('rateBuyBtn').addEventListener('click', () => attemptBuy('rate'));
  document.getElementById('rateCustomInput').addEventListener('input', () => {
    applyCustomRateInput(RATE_CONFIG[state.currentCategory]);
  });
  // Показ блока согласия только после начала ввода в поля товара
  initConsentReveal();
  document.getElementById('premiumBuyBtn').addEventListener('click', () => attemptBuy('premium'));
  document.getElementById('btnItemBuy').addEventListener('click', () => attemptBuy('item'));
  document.getElementById('btnCheckoutCancel').addEventListener('click', goBack);
  document.getElementById('btnSuccessCatalog').addEventListener('click', () => goTab('catalog'));

  // Кнопки количества (+ / -)
  document.getElementById('btnQtyMinus').addEventListener('click', () => changeItemQty(-1));
  document.getElementById('btnQtyPlus').addEventListener('click', () => changeItemQty(1));

  // Профиль и пополнение
  document.getElementById('btnProfileTopup').addEventListener('click', openTopup);
  document.getElementById('topupCustom').addEventListener('input', selectTopupCustom);
  document.getElementById('topupBtn').addEventListener('click', confirmTopup);
  document.querySelectorAll('#topupMethods .method-card').forEach(card => {
    card.addEventListener('click', () => selectTopupMethod(card.dataset.method));
  });
  // Автопополнение снова включено: кнопка вызывает confirmTopup(), которая
  // создаёт счёт через create-invoice (Edge Function) и открывает оплату в CryptoBot.

  // Ссылки в профиле
  const how=document.getElementById('linkHow');
  how.onclick=()=>pushView('how',{sub:true,title:'Как мы работаем'});
  how.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();how.click()}};
  document.getElementById('howReviews').onclick=rvOpen;
  document.getElementById('howSupport').onclick=()=>document.getElementById('linkSupport').click();
  document.getElementById('howRefund').onclick=()=>document.getElementById('linkRefundPolicy').click();
  document.getElementById('linkSupport').addEventListener('click', () => pushView('support', {sub:true, title:'Поддержка'}));
  document.getElementById('btnOrderSupport').addEventListener('click', () => {
    document.getElementById('ticketOrder').value = orderNumber(state.currentOrderId);
    pushView('support', {sub:true, title:'Поддержка'});
  });
  kgBy('linkReviews').addEventListener('click',rvOpen);
  kgBy('linkReviews').onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();rvOpen()}};
  kgBy('rvTelegram').addEventListener('click',()=>openExternalLink(REVIEW_GROUP_URL));
  document.getElementById('linkOurChannel').addEventListener('click', () => openExternalLink('https://t.me/KitsaiGG'));

  // Ссылка на менеджера в плашке про комиссию CryptoBot (экран пополнения).
  // Плашка временно убрана из HTML — элемента может не быть в DOM, проверяем перед подпиской.
  document.getElementById('topupManagerLink')?.addEventListener('click', (e) => {
    e.preventDefault();
    openExternalLink('https://t.me/Manager_KitsaiGG');
  });
  // Страница оплаты USDT (TON): копирование по тапу, переход в Tonkeeper, «Отправил»
  document.querySelectorAll('#tonPayAddress, #tonPayAmount, #tonPayComment').forEach(el => {
    el.closest('.ton-pay-row').addEventListener('click', () => {
      copyToClipboard(el.dataset.copy || el.textContent, 'Скопировано');
    });
  });
  document.getElementById('tonPayOpenBtn').addEventListener('click', () => {
    const t = state.tonTopup;
    if(!t || !t.comment){
      showToast('Заявка не найдена. Вернитесь назад и создайте её заново');
      return;
    }
    openExternalLink(buildTonkeeperLink(t.amount, t.comment));
  });
  document.getElementById('tonPaySentBtn').addEventListener('click', sendTonPaid);
  document.getElementById('tonPayManagerLink').addEventListener('click', (e) => {
    e.preventDefault();
    openExternalLink('https://t.me/Manager_KitsaiGG');
  });
  document.getElementById('linkTerms')?.addEventListener('click', () => pushView('terms', {sub:true, title:'Пользовательское соглашение'}));
  document.getElementById('linkPrivacy')?.addEventListener('click', () => pushView('privacy', {sub:true, title:'Политика конфиденциальности'}));
  document.getElementById('linkRefundPolicy')?.addEventListener('click', () => pushView('refund-policy', {sub:true, title:'Политика возвратов'}));
  document.getElementById('btnSupportBack').addEventListener('click', goBack);
  document.getElementById('btnRulesBack').addEventListener('click', goBack);
  document.getElementById('btnTermsBack').addEventListener('click', goBack);
  document.getElementById('btnPrivacyBack').addEventListener('click', goBack);
  document.getElementById('btnRefundPolicyBack').addEventListener('click', goBack);

  // Открыть чат поддержки в Telegram
  document.getElementById('btnTgSupport').addEventListener('click', () => {
    openExternalLink('https://t.me/Manager_KitsaiGG');
  });

  // Перейти к созданию тикета из экрана поддержки
  document.getElementById('btnGoTicket').addEventListener('click', () => {
    pushView('ticket', {sub:true, title:'Новый тикет'});
  });

  // Кастомный выпадающий список «Тема обращения» (вместо нативного select)
  (function initTicketTopic(){
    const sel = document.getElementById('ticketTopic');
    if(!sel) return;
    const trigger = sel.querySelector('.kg-select-trigger');
    const list = sel.querySelector('.kg-select-list');
    const setOpen = (open) => {
      if(open) closeAllKgSelects(sel);
      sel.classList.toggle('open', open);
      list.hidden = !open;
    };
    trigger.addEventListener('click', (e) => { e.stopPropagation(); setOpen(!sel.classList.contains('open')); });
    list.querySelectorAll('.kg-select-option').forEach(opt => {
      opt.addEventListener('click', (e) => {
        e.stopPropagation();
        sel.dataset.value = opt.dataset.value;
        list.querySelectorAll('.kg-select-option').forEach(o => o.classList.toggle('selected', o === opt));
        sel.querySelector('.kg-select-value').textContent = opt.dataset.value;
        sel.querySelector('.kg-opt-ico').innerHTML = opt.querySelector('svg').innerHTML;
        setOpen(false);
      });
    });
    sel.addEventListener('keydown', (e) => { if(e.key === 'Escape'){ setOpen(false); trigger.focus(); } });
  })();

  // Отправка тикета — реально шлёт тикет в Edge Function create-ticket,
  // которая пересылает его тем же ботом в тот же Telegram-чат, куда падают
  // уведомления о заказах (см. supabase/functions/create-ticket/index.ts).
  let tkBusy = false;
  document.getElementById('btnTicketSubmit').addEventListener('click', async () => {
    if (tkBusy) return;
    tkBusy = true;
    try { await submitTicket(); } finally { tkBusy = false; }
  });
  async function submitTicket() {
    const msg = document.getElementById('ticketMsg').value.trim();
    if (!msg) { showToast('Опишите проблему'); return; }

    if (!supabaseClient) {
      showToast('Supabase не настроен — впишите SUPABASE_URL и ключ в коде');
      return;
    }
    const initData = await waitForTelegramInitData();
    if (!initData) {
      showToast('Откройте приложение через Telegram-бота, чтобы отправить тикет');
      return;
    }

    const topic = document.getElementById('ticketTopic').dataset.value;
    const orderNum = document.getElementById('ticketOrder').value.trim();

    const btn = document.getElementById('btnTicketSubmit');
    const prevText = btn.textContent;
    btn.textContent = 'Отправляем...';
    btn.classList.add('disabled');

    try {
      const { data, error } = await invokeRegion('create-ticket', {
        body: {
          init_data: initData,
          topic: topic,
          order_number: orderNum || null,
          message: msg
        }
      });

      // Ожидаемые отказы сервера (статус 200 с полем error)
      if (data?.error === 'active_ticket_exists') {
        showToast('У вас уже есть открытый тикет. Дождитесь ответа — новый можно создать после «Решено».');
        if (data.active?.id) { goBack(); setTimeout(() => openTicket(data.active.id), 50); }
        return;
      }
      if (data?.error === 'daily_limit_reached') {
        showToast('Лимит: не более ' + (data.limit || 2) + ' тикетов в сутки. Попробуйте позже.');
        return;
      }

      if (error || data?.error) {
        throw new Error(error?.message || data?.error || 'unknown_error');
      }

      document.getElementById('ticketOrder').value = '';
      document.getElementById('ticketMsg').value = '';
      showToast('Тикет отправлен' + (data?.ticket_number ? ` · ${data.ticket_number}` : ''));
      tkHasOpen = true; // тикет создан, включаем опрос ответа; сам список загрузится при открытии «Мои тикеты»
      goBack();
    } catch (e) {
      console.error('create-ticket error:', e);
      showToast('Не удалось отправить тикет. Попробуйте ещё раз');
    } finally {
      btn.textContent = prevText;
      btn.classList.remove('disabled');
    }
  }

  // Промокод
  document.getElementById('btnPromoApply').addEventListener('click', () => applyPromoCode());

  // Баннер "оставить отзыв" над поиском в каталоге
  document.getElementById('reviewBannerClose').addEventListener('click', dismissReviewBanner);
  // Копировать реферальную ссылку — используем общий copyToClipboard с
  // фолбэком через execCommand('copy') для WebView без navigator.clipboard
  // (например старый Telegram Desktop) или без безопасного контекста.
  // Раньше здесь копирование шло напрямую через navigator.clipboard.writeText
  // без фолбэка и без обработки ошибки — если API было недоступно или падало,
  // ссылка не копировалась, а тост "Ссылка скопирована" всё равно показывался.
  document.getElementById('btnCopyRef').addEventListener('click', () => {
    const link = document.getElementById('refLinkText').textContent;
    copyToClipboard(link, 'Ссылка скопирована');
  });

  document.getElementById('foxOpen').onclick=()=>pushView('foxes',{sub:true,title:'Мои лисички'});
  // Топ по рефералам (кнопка под реферальной ссылкой)
  document.getElementById('btnRefTop').addEventListener('click', openRefTop);

  // Начальная отрисовка
  startCatalogRoutes();
  kgStats();
  loadProducts(); // подтягиваем товары из таблицы products в Supabase и строим каталог
  renderBalance();
  renderReferral();
  loadBalance(); // подтягиваем реальный баланс из Supabase, если открыто в Telegram
  // Статистика приглашений нужна только при открытии профиля.
  loadOrders(); // подтягиваем историю заказов, чтобы сразу показать баннер "оставить отзыв", если есть недавний выполненный заказ
});
