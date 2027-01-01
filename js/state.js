/* ---------------- STATE ---------------- */
let savedGuestId = null;
try {
  savedGuestId = localStorage.getItem('kitsaigg_guest_id');
  if (!savedGuestId) {
    savedGuestId = 'guest_' + Math.floor(100000 + Math.random() * 900000);
    localStorage.setItem('kitsaigg_guest_id', savedGuestId);
  }
} catch (e) {
  // Некоторые встроенные браузеры Telegram блокируют localStorage —
  // без этого catch скрипт падал здесь и ни один обработчик кнопок
  // не успевал навеситься (DOMContentLoaded ниже просто не срабатывал)
  savedGuestId = 'guest_' + Math.floor(100000 + Math.random() * 900000);
}

const state = {
  userId: savedGuestId,
  telegramId: null, // реальный telegram_id из initDataUnsafe.user, если открыто в Telegram
  balance: 0,
  kcoinBalance: 0,
  // Когда аккаунт впервые зашёл в бота (мс, из get-profile → account_created_at).
  // null, пока не подгружено (вне Telegram, до первого loadBalance и т.п.) —
  // в этом случае клиентская блокировка Antilopay не применяется, но
  // серверная проверка в create-antilopay-invoice работает в любом случае.
  accountCreatedAt: null,
  pendingKcoinToUse: null, // сколько KCoin списываем в текущем оформлении заказа
  orders: [],
  ordersLoaded: false, // грузили ли уже историю заказов из Supabase хоть раз
  ordersLoading: false,
  currentOrderId: null, // id открытого сейчас чека (для кнопки "в поддержку")
  referral: { count: 0, earned: 0, code: '' },
  referralId: null, // id для реферальной ссылки у входа по почте (служебный id из get-referral-stats)
  loginName: null,  // логин с сайта (задаётся в set-credentials) — если есть, используем его в реф. ссылке вместо id
  referrerId: null,
  currentCategory: null,
  catalogQuery: '',
  catalogSection: null, // null = экран выбора раздела; 'topup' | 'guides' | 'custom'
  catalogCategory: 'all',
  catalogSubcategory: null,
  rateSelected: null,
  premiumSelected: null,
  premiumVarGroup: null,
  itemVarGroup: null,
  premiumOfferMap: {},   // variant_index -> альтернативные предложения для товара more-item
  premiumOfferId: null,  // 'std' или listing_id выбранного предложения
  currentListItem: null,
  // Стек товаров, открытых на экране item-detail (первый показ + переходы
  // по related-links внутри самой карточки). Нужен, чтобы кнопка "назад"
  // восстанавливала данные именно предыдущего товара, а не оставляла на
  // экране данные того, с которого только что ушли — см. goBack().
  itemDetailStack: [],
  // Тот же самый механизм, что и itemDetailStack, но для карточек
  // rate-product / premium-product / list-product (Stars, Robux, Telegram
  // Premium и т.п.). У них нет отдельного объекта товара, только ключ
  // категории (currentCategory), поэтому здесь хранится история этих
  // ключей — иначе переход по related-links с одной такой карточки на
  // другую необратимо затирал currentCategory, и кнопка "назад" не могла
  // ни узнать, ни перерисовать предыдущую карточку — см. goBack().
  categoryStack: [],
  itemQty: 1,
  itemVariantSelected: null,
  itemOfferMap: {},      // variant_index -> альтернативные предложения
  itemOfferId: null,     // 'std' или listing_id выбранного предложения
  topupAmount: null,
  // Выбранный способ автоматического пополнения — 'cryptobot' или 'lavepay'.
  // Определяет и наценку (см. PAYMENT_METHODS), и то, какую Edge Function
  // дёрнет confirmTopup().
  topupMethod: 'cryptobot',
  pendingPurchase: null,
  // Промокод, применённый к текущему оформляемому заказу. null, пока не
  // введён/не подтверждён. { code, discountPercent } после успешной проверки
  // через Edge Function validate-promo — см. applyCheckoutPromoCode().
  appliedPromo: null,
  navStack: ['catalog']
};

/* ---------------- PRODUCT CONFIG (загружается из таблицы products в Supabase) ---------------- */
// Эти переменные раньше были захардкожены, теперь их заполняет loadProducts()
// на основе строк из таблицы products.
let RATE_CONFIG = {};
// MORE_ITEM_CONFIG — словарь по id товара (как RATE_CONFIG), а не одиночные
// переменные, потому что товаров типа 'more-item' может быть несколько
// (например Telegram Premium и Steam Gift Card одновременно).
let MORE_ITEM_CONFIG = {};
let LIST_CONFIG = {};
// Плоский словарь id товара (row.id из таблицы products, любого type) -> запись CATALOG_ITEMS.
// Нужен, чтобы по product_id из related_links находить, какую карточку открыть.
let PRODUCTS_BY_ID = {};

// Человеко-читаемые заголовки для групп list-item товаров (используются как
// заголовок экрана и в старом списочном представлении). Добавляя новую
// группу через group_key в таблице products, впишите её название и сюда.
const GROUP_TITLES = {
  keys: 'Игровые ключи и валюта',
  giftcards: 'Подарочные карты',
};

const TOPUP_AMOUNTS = [1,5,10,25,50,100];
// ---- Пополнение через Tonkeeper (USDT в сети TON) ----
const TON_RECEIVER_ADDRESS = 'UQAuVEI2mpXC84tvluB5NpfKb624-9CPjQC0b2y07CulN3uE';
// Мастер-контракт USDT в сети TON (официальный Tether jetton).
const TON_USDT_JETTON = 'EQCxE6mUtQJKFnGfaROTKOt1lZbDiiX1kCixRv7Nw2Id_sDs';
const TON_MIN_USDT = 0.1;
// Комментарий случайный (10 символов), его выдаёт сервер: edge-функция ton-topup
// создаёт заявку в таблице ton_topups и привязывает комментарий к клиенту.
const TON_TOPUP_FUNCTION = 'ton-topup';
function buildTonkeeperLink(amountUsdt, comment){
  const units = Math.round(amountUsdt * 1e6); // у USDT 6 знаков после запятой
  return 'https://app.tonkeeper.com/transfer/' + TON_RECEIVER_ADDRESS +
    '?amount=' + units +
    '&jetton=' + TON_USDT_JETTON +
    '&text=' + encodeURIComponent(comment);
}


// Курс $ → ₽ для отображения суммы к оплате через Antilopay (СБП). Только для UI.
// Приходит с сервера (RPC antilopay_public_rate): курс Antilopay на вывод + ваша наценка.
// null — курс сейчас недоступен. Реальная сумма всегда считается на сервере.
let ANTILOPAY_USD_RUB_RATE = null;
let antilopayRateLoadedAt = 0;
let antilopayRateRequest = null;
async function loadAntilopayRate(force = false){
  if(!supabaseClient) return;
  if(antilopayRateRequest) return antilopayRateRequest;
  const age = Date.now() - antilopayRateLoadedAt;
  if(!force && ANTILOPAY_USD_RUB_RATE && age >= 0 && age < 5 * 60 * 1000) return;
  antilopayRateRequest = requestAntilopayRate().finally(()=>{ antilopayRateRequest = null; });
  return antilopayRateRequest;
}
async function requestAntilopayRate(){
  try{
    const { data, error } = await supabaseClient.rpc('antilopay_public_rate');
    const r = Number(data);
    ANTILOPAY_USD_RUB_RATE = (!error && Number.isFinite(r) && r > 0) ? r : null;
    antilopayRateLoadedAt = Date.now();
  }catch(e){
    console.error('antilopay rate error:', e);
    ANTILOPAY_USD_RUB_RATE = null;
  }
  const rateLabel = document.getElementById('antilopayRateLabel');
  if(rateLabel){
    rateLabel.textContent = ANTILOPAY_USD_RUB_RATE
      ? ANTILOPAY_USD_RUB_RATE.toLocaleString('ru-RU', {minimumFractionDigits:2, maximumFractionDigits:2})
      : 'обновляется…';
  }
  updateTopupBtn();
}

// Комиссия эквайринга Antilopay (3%). Удерживается самим банком, мы её не добавляем — только показываем пользователю итоговую сумму в ₽.
const ANTILOPAY_ACQUIRING_FEE = 0.03;

// Минимальная сумма пополнения через Antilopay (СБП), в $. Только для UI — сервер должен проверять то же самое.
const ANTILOPAY_MIN_AMOUNT_USD = 0.12;

// Мин. возраст аккаунта (часов с первого захода в бота) для оплаты через
// Antilopay (карта/СБП). ТОЛЬКО для UI (чтобы заранее скрыть недоступный
// способ и не заставлять ждать ответа сервера) — реальная проверка и
// единственная точка правды всегда на сервере, в create-antilopay-invoice
// (см. antilopay_min_account_age_hours в antifraud_settings). Если поменяете
// значение в базе, поменяйте и здесь, иначе UI и сервер разойдутся.
const ANTILOPAY_MIN_ACCOUNT_AGE_HOURS = 72;

// Способы автоматического пополнения. feeRate — наша наценка сверх суммы,
// которая зачислится на баланс (см. комментарий в confirmTopup). functionName —
// какую Supabase Edge Function дёргать при подтверждении.
const PAYMENT_METHODS = {
  // Ручное пополнение USDT (TON) через Tonkeeper — без комиссии. Счёт создаётся не через confirmTopup, а в openTonPay (функция ton-topup).
  ton:       { functionName: null,                     feeRate: 0 },
  cryptobot: { functionName: 'create-invoice',         feeRate: 0.035 },
  lavepay:   { functionName: 'create-lavepay-invoice',  feeRate: 0.014 },
  // Эквайринг Antilopay (карта / СБП). Комиссию 3% добавляет сам банк-эквайринг на своей странице оплаты,
  // поэтому наша наценка = 0 (см. ANTILOPAY_ACQUIRING_FEE — она нужна только для показа суммы в рублях).
  antilopay: { functionName: 'create-antilopay-invoice', feeRate: 0 },
};

