/* ---------------- Сбор ошибок с клиентов (таблица client_errors, RPC log_client_error) ---------------- */
const CLIENT_ERR = { sent: 0, max: 8, seen: new Set() };
function logClientError(kind, details){
  try {
    if(!supabaseClient || CLIENT_ERR.sent >= CLIENT_ERR.max) return;
    const msg = String((details && details.message) || details || '').slice(0, 300);
    const key = kind + '|' + msg;
    if(CLIENT_ERR.seen.has(key)) return;          // одинаковые ошибки не шлём повторно
    CLIENT_ERR.seen.add(key); CLIENT_ERR.sent++;
    const n = navigator, c = n.connection || {}, tg = (window.Telegram && window.Telegram.WebApp) || {};
    const ctx = {
      ua: String(n.userAgent || '').slice(0, 200), mem: n.deviceMemory || null, cores: n.hardwareConcurrency || null,
      net: c.effectiveType || null, saveData: !!c.saveData, online: n.onLine, lite: !!window.__LITE,
      tgPlatform: tg.platform || null, tgVersion: tg.version || null, path: location.pathname
    };
    supabaseClient.rpc('log_client_error', {
      p_kind: kind, p_message: msg, p_context: ctx,
      p_telegram_id: (typeof state !== 'undefined' && state.telegramId) ? state.telegramId : null   // без проверки подписи, только для диагностики
    }).then(() => {}, () => {});
  } catch(e){}
}
window.addEventListener('error', e => {
  const m = String(e.message || '');
  if(!m || m === 'Script error.' || m.includes('ResizeObserver')) return;
  logClientError('js_error', m + ' @' + String(e.filename || '').split('/').pop() + ':' + (e.lineno || 0));
});
window.addEventListener('unhandledrejection', e => {
  const r = e.reason;
  logClientError('promise_rejection', (r && r.message) || String(r));
});

/* Обновляем баланс с сервера */
async function loadBalance(){
  if(!supabaseClient) return;
  // Ждём initData, а не проверяем мгновенно: на macOS/Linux Desktop-клиенте
  // initData может подтянуться позже, чем срабатывает loadBalance() при
  // старте страницы — из-за мгновенной проверки баланс и профиль ошибочно
  // оставались в демо-режиме, хотя приложение было открыто через бота.
  const initData = await waitForTelegramInitData();
  if(!initData) return; // открыто вне Telegram — баланс останется 0 (демо-режим)

  try {
    const { data, error } = await invokeFast('get-profile', {
      body: { init_data: getTelegramInitData()?(await kgAdminGate.identity()||initData):initData }
    });

    if(error){
      // Раньше ошибка молча проглатывалась — теперь она хотя бы видна в консоли,
      // это помогает отличить сетевую/серверную ошибку от отсутствия данных.
      console.error('get-profile error:', error);
      return;
    }

    // ВАЖНО: numeric/decimal-колонки в Postgres часто приходят из Supabase
    // строкой ("1250.00"), а не числом — из-за этого строгая проверка
    // typeof data.balance !== 'number' раньше всегда была true и функция
    // тихо выходила, даже если баланс на сервере уже обновился.
    const rawBalance = data?.balance;
    const parsedBalance = Number(rawBalance);

    if(rawBalance == null || Number.isNaN(parsedBalance)){
      console.warn('get-profile: некорректный balance в ответе:', rawBalance);
      return;
    }

    state.balance = parsedBalance;
    state.kcoinBalance = Number(data?.kcoin_balance) || 0;
    if(data?.account_created_at){
      const ts = new Date(data.account_created_at).getTime();
      if(!Number.isNaN(ts)) state.accountCreatedAt = ts;
    }
    renderBalance();
    updateAntilopayLock();
  } catch(e){
    console.error('get-profile error:', e);
  }
}

/* После открытия счёта CryptoBot периодически проверяем баланс,
   пока пользователь не вернётся в мини-апп и оплата не подтвердится
   вебхуком на сервере. Останавливаемся, как только баланс реально
   изменится, — незачем достукивать все 20 вызовов get-profile, если
   вебхук отработал уже на первой-второй попытке. */
let balancePollTimer = null;
function watchForBalanceUpdate(){
  clearInterval(balancePollTimer);
  const balanceBefore = state.balance;
  let ticks = 0;
  balancePollTimer = setInterval(async () => {
    ticks++;
    await loadBalance();
    if(state.balance !== balanceBefore || ticks >= 10){
      clearInterval(balancePollTimer); // баланс обновился, либо ждали максимум ~1 минуту
    }
  }, 6000);
}


