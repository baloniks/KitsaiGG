/* ---------------- SUPABASE ---------------- */
// Публичные параметры клиента Supabase. Секреты остаются на сервере.
const SUPABASE_URL = 'https://laseqzvdjbofjgdpsmai.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_H93rZs5we8bkNvr6WAKHzw_3dfZT6RR';
const supabaseClient = (window.supabase && SUPABASE_URL.includes('YOUR_PROJECT_REF') === false)
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

// Вызов Edge Function в регионе базы (Франкфурт) — так функция работает быстрее.
// Только для запросов, которые безопасно повторить. Если у функции в CORS нет заголовка x-region,
// браузер блокирует запрос (FunctionsFetchError): тогда повторяем без региона и дальше регион не используем.
// Для операций, которые нельзя повторять (счета, тикеты, заявки): регион без автоповтора.
// В CORS каждой такой функции обязательно должен быть заголовок x-region.
async function invokeRegion(name, options){
  const op=options?.body?.action;
  if(name==='invoice'&&op==='is_admin'&&getTelegramInitData()){
   const verified=await kgAdminGate.identity();
   if(verified)return {data:{admin:true},error:null};
  }
  if((name==='admin-profit'&&!['access','panel'].includes(op))||(name==='tickets'&&String(op).startsWith('admin_'))||(name==='invoice'&&['create','admin_analytics'].includes(op))){
    if(!kgAdminGate.proof())throw Error('Войди в админку заново.');
    const init_data=await kgAdminGate.identity();
    if(!init_data)throw Error('Войди в админку заново.');
    options={...options,body:{...options.body,init_data,panel_pass:kgAdminGate.proof()}};
  }
  return supabaseClient.functions.invoke(name, { ...options, region: 'eu-central-1' });
}
let FN_REGION_OK = true;
async function invokeFast(name, options){
  if(!FN_REGION_OK) return supabaseClient.functions.invoke(name, options);
  const res = await supabaseClient.functions.invoke(name, { ...options, region: 'eu-central-1' });
  if(res.error && res.error.name === 'FunctionsFetchError'){
    FN_REGION_OK = false;
    return supabaseClient.functions.invoke(name, options);
  }
  return res;
}

// Реферальные ссылки. BOT_USERNAME — юзернейм бота без @.
// ВАЖНО: реферальная ссылка теперь ведёт НЕ на мини-апп (?startapp=...), а
// на самого бота (?start=...) — телеграм при переходе шлёт боту сообщение
// "/start <referrer_id>", и именно вебхук бота (telegram-order-webhook,
// обработчик /start) фиксирует referred_by в Supabase через RPC
// upsert_profile_with_referral, ещё до того как человек вообще откроет
// мини-апп. Мини-апп при первом заходе (get-profile) просто увидит уже
// проставленного реферера — ничего специально делать не нужно.
const BOT_USERNAME = 'KitsaiGGRobot';

