/* ---------------- CORE ROUTING (VIEW MANAGEMENT) ---------------- */
function showView(name, {sub=false, title=''} = {}){
  if(name!=='admin-data' && document.getElementById('admData')?.classList.contains('active'))profitPanel.discard();
  if(name!=='admin-profit' && document.getElementById('pfView')?.classList.contains('active')) profitPanel.clear();
  if(name!=='admin-panel' && document.querySelector('.view.active[data-view="admin-panel"]')) profitPanel.leaveHome(name);
  if(name==='profile' && ordersOwner?.startsWith('tg:') && ordersOwner!==ordersTelegramOwner())renderOrders();
  if(name==='profile' && ordersOwner && ordersAccess==='ready' && !state.ordersLoaded)renderRecentOrders(state.orders.length>0);
  if(name==='profile'){kgInvite.ensureLink();profileStats()}
  if(name==='foxes')foxHub.open();else foxHub.exit();
  catalogRouteBefore(name);
  closeStockSheet();
  const views = document.querySelectorAll('.view');
  views.forEach(v => v.classList.remove('active'));

  const targetView = document.querySelector(`.view[data-view="${name}"]`);
  if (targetView) {
    profitPanel.desktop(name);
    targetView.classList.add('active');
    if(name==='guide-detail')storePauses.detail(name,state.currentGuide?.productId);
    if(name==='offer-detail')storePauses.detail(name,state.currentOffer?.productId);
    if(['item-detail','premium-product','rate-product','guide-detail','offer-detail'].includes(name))storePauses.refresh();
    if(name==='admin-panel')profitPanel.home();
  }

  document.getElementById('mainHeader').style.display = sub ? 'none' : 'flex';
  document.getElementById('subHeader').classList.toggle('product-header',['item-detail','rate-product','premium-product'].includes(name));
  document.getElementById('subHeader').style.display = sub ? 'flex' : 'none';
  if(sub) document.getElementById('subHeaderTitle').textContent = title;
  document.getElementById('main').scrollTop = 0;
  if(document.documentElement.classList.contains('web')) window.scrollTo(0, 0);
}

function markActiveTab(tab){
  document.querySelectorAll('.tab').forEach(t=>{
    const selected = t.dataset.tab === tab;
    t.classList.toggle('active', selected);
    if(selected) t.setAttribute('aria-current','page');
    else t.removeAttribute('aria-current');
  });
}

function goTab(tab){
  state.navStack = [tab];
  state.itemDetailStack = [];
  state.categoryStack = [];
  markActiveTab(tab);
  showView(tab);
  if(state.ordersLoading) return;
  if(tab==='orders'){ loadOrders(); return; }
  if(!kg.enabled || (tab!=='profile' && tab!=='catalog')) return;
  // Увеличиваем интервал только для успешно загруженной истории без активных заказов.
  const age = Date.now() - kg.loaded;
  const settled = state.ordersLoaded && ordersAccess==='ready' &&
    state.orders.every(o=>['completed','cancelled','refunded'].includes(o.status));
  if(!state.ordersLoaded || !Number.isFinite(age) || age<0 || (settled ? age>=120000 : age>30000)) loadOrders();
}

function pushView(name, opts){
  state.navStack.push(name);
  showView(name, opts);
}

const CATEGORY_VIEWS = ['rate-product', 'premium-product', 'list-product'];

function renderCategoryView(view, cat){
  if(view === 'rate-product') renderRateProduct(cat);
  else if(view === 'premium-product') renderPremiumProduct(cat);
  else if(view === 'list-product') renderListProduct(cat);
}

function goBack(){
  if(catalogRouteGoBack())return;
  if (state.navStack.length > 1) {
    const leaving = state.navStack.pop();
    // Уходя с item-detail, снимаем этот товар со стека — иначе после
    // возврата на предыдущую карточку товара она останется отрисованной
    // данными того товара, с которого мы уходим (см. renderItemDetail).
    if(leaving === 'item-detail' && state.itemDetailStack.length){
      state.itemDetailStack.pop();
    }
    // То же самое для rate-product/premium-product/list-product: уходя с
    // такой карточки, снимаем её категорию со стека, иначе после возврата
    // на предыдущую такую же по типу карточку currentCategory останется
    // указывать на ту, с которой мы уходим (см. ниже и openCategory).
    if(CATEGORY_VIEWS.includes(leaving) && state.categoryStack.length){
      state.categoryStack.pop();
    }
  }
  const prev = state.navStack[state.navStack.length-1] || 'catalog';
  const isTab = ['catalog','orders','profile'].includes(prev);
  if(isTab){
    markActiveTab(prev);
    showView(prev);
  } else {
    // Возвращаемся на item-detail — перерисовываем карточку тем товаром,
    // который был там до перехода по related-links, а не оставляем на
    // экране данные товара, с которого только что ушли.
    if(prev === 'item-detail' && state.itemDetailStack.length){
      renderItemDetail(state.itemDetailStack[state.itemDetailStack.length-1]);
    } else if(CATEGORY_VIEWS.includes(prev) && state.categoryStack.length){
      // Аналогично: восстанавливаем currentCategory предыдущей карточки
      // этого типа и перерисовываем её заново, а не оставляем на экране
      // данные той, с которой только что ушли.
      state.currentCategory = state.categoryStack[state.categoryStack.length-1];
      renderCategoryView(prev, state.currentCategory);
    }
    showView(prev, {sub:true, title: viewTitle(prev)});
  }
}

function viewTitle(v){
  const map = {
    'rate-product': RATE_CONFIG[state.currentCategory]?.title || '',
    'premium-product': MORE_ITEM_CONFIG[state.currentCategory]?.title || '',
    'list-product': LIST_CONFIG[state.currentCategory]?.title || '',
    'item-detail': state.currentListItem?.title || '',
    'offer-detail': state.currentOffer?.title || '',
    'guide-detail': state.currentGuide?.title || '',
    'invoice-detail': 'Счёт',
    'invoice-admin': 'Выставить счёт',
    'checkout': 'Подтверждение заказа',
    'how':'Как мы работаем', 'reviews': 'Отзывы',
    'order-detail': 'Чек заказа',
    'foxes': 'Мои лисички',
    'tickets': 'Мои тикеты',
    'ticket-detail': 'Тикет',
    'admin-profit': 'Заказы и прибыль',
    'admin-panel': 'Админ-панель',
    'admin-stats': 'Статистика и заработок',
    'admin-tickets': 'Тикеты клиентов',
    'admin-ticket-detail': 'Тикет клиента',
    'topup': 'Пополнение баланса',
    'ton-pay': 'Пополнение USDT (TON)'
  };
  return map[v] || '';
}

/* ---------------- CATEGORY & PRODUCT RENDERING ---------------- */
function openCategory(cat){
  state.currentCategory = cat;
  state.categoryStack.push(cat);
  if(RATE_CONFIG[cat]){
    renderRateProduct(cat);
    pushView('rate-product', {sub:true, title:RATE_CONFIG[cat].title});
  } else if(MORE_ITEM_CONFIG[cat]){
    renderPremiumProduct(cat);
    pushView('premium-product', {sub:true, title: MORE_ITEM_CONFIG[cat].title});
  } else if(LIST_CONFIG[cat]){
    renderListProduct(cat);
    pushView('list-product', {sub:true, title:LIST_CONFIG[cat].title});
  }
}

