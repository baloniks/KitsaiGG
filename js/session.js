function getTelegramInitData(){
  return (window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData) || '';
}

// На Telegram Desktop объект Telegram.WebApp создаётся сразу, а вот
// initData иногда подтягивается с небольшой задержкой (десятки—сотни мс)
// после этого. Из-за этого мгновенная разовая проверка getTelegramInitData()
// в момент клика по кнопке могла ошибочно решить, что приложение открыто
// вне бота, хотя initData появлялся буквально через мгновение.
// Эта функция недолго опрашивает initData перед тем как сдаться.
// Вне Telegram: если на сайте выполнен вход, вместо init_data отдаём "web:<JWT сессии>".
// Серверные функции, которые умеют веб-сессию, распознают префикс "web:".
async function getWebInitData(){
  try{
    if(!supabaseClient) return '';
    const { data } = await supabaseClient.auth.getSession();
    const t = data && data.session && data.session.access_token;
    return t ? 'web:' + t : '';
  }catch(e){ return ''; }
}
// Нет ни Telegram, ни входа на сайте: предлагаем войти вместо тупиковой подсказки
function needLoginForTopup(){
  const inTg = !!(window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.initData);
  if(!inTg && typeof authUI !== 'undefined' && authUI && typeof authUI.open === 'function'){
    showToast('Войдите в аккаунт, чтобы пополнить баланс');
    try{ authUI.open('authStepMain'); }catch(e){}
    return;
  }
  showToast('Откройте приложение через Telegram-бота, чтобы пополнить баланс');
}
async function waitForTelegramInitData(timeoutMs = 2000, stepMs = 100){
  const tgData = await waitForTelegramInitDataTg(timeoutMs, stepMs);
  if(tgData) return tgData;
  return await getWebInitData();
}
async function waitForTelegramInitDataTg(timeoutMs = 2000, stepMs = 100){
  let initData = getTelegramInitData();
  if(initData) return initData;
  // Вне Telegram SDK сообщает платформу 'unknown' — ждать нечего
  if(window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.platform === 'unknown') return '';

  // Если самого объекта Telegram.WebApp нет вообще — приложение точно
  // открыто вне Telegram, ждать нечего.
  if(!(window.Telegram && window.Telegram.WebApp)) return '';

  const start = Date.now();
  while(Date.now() - start < timeoutMs){
    await new Promise(r => setTimeout(r, stepMs));
    initData = getTelegramInitData();
    if(initData) return initData;
  }
  return '';
}

const sleepMs = ms => new Promise(r => setTimeout(r, ms));

