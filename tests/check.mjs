// node tests/check.mjs • Работает без сети и зависимостей.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createContext, Script, runInContext } from 'node:vm';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('index.html');
const scripts=[...html.matchAll(/<script defer src="\.\/(js\/[^"]+)"><\/script>/g)].map(m=>m[1]);
const styles=[...html.matchAll(/<link rel="stylesheet" href="\.\/(css\/[^"]+)">/g)].map(m=>m[1]);
for(const [dir,files] of [['css',styles],['js',scripts]]){
  assert.deepEqual([...files].sort(),readdirSync(new URL('../'+dir,import.meta.url)).filter(f=>f.endsWith('.'+dir)).map(f=>dir+'/'+f).sort());
}
for(const path of styles){
  const css=read(path).replace(/\/\*[\s\S]*?\*\//g,'');
  assert.equal(css.split('{').length,css.split('}').length,path);
}
for(const file of readdirSync(new URL('../assets/',import.meta.url))){
  assert.ok((html+styles.map(read).join('')).includes('assets/'+file),file);
}
const noop=()=>{};
const node=()=>({
  style:{setProperty:noop},dataset:{},children:[],classList:{contains:()=>false,add:noop,remove:noop,toggle:noop},
  addEventListener:noop,querySelector:()=>null,querySelectorAll:()=>[],closest:()=>null,
  append:noop,replaceChildren:noop,setAttribute:noop
});
const nodes=new Map();
function by(id){
  if(!nodes.has(id))nodes.set(id,node());
  return nodes.get(id);
}
const storage={getItem:()=>null,setItem:noop};
const doc={...node(),documentElement:node(),getElementById:by,createElement:node};
const ctx=createContext({
  document:doc,localStorage:storage,sessionStorage:storage,navigator:{userAgent:''},location:{search:'',hash:''},
  URL,URLSearchParams,console,performance,matchMedia:()=>({matches:false,addEventListener:noop}),
  setInterval:noop,setTimeout:noop,clearTimeout:noop,clearInterval:noop,addEventListener:noop,
  supabase:{createClient:()=>({auth:{getSession:async()=>({data:{session:null}})}})}
});
ctx.window=ctx;
// Запуск всех классических скриптов в общей области видимости до DOMContentLoaded.
for(const path of scripts)new Script(read(path),{filename:path}).runInContext(ctx);
const evaluate=code=>runInContext(code,ctx);
assert.equal(await evaluate('waitForTelegramInitData()'),'');
evaluate("supabaseClient.auth.getSession=async()=>({data:{session:{access_token:'example'}}})");
assert.equal(await evaluate('waitForTelegramInitData()'),'web:example');
ctx.Telegram={WebApp:{initData:'example-mini-app'}};
assert.equal(await evaluate('waitForTelegramInitData()'),'example-mini-app');
assert.equal(evaluate("Number.isFinite(kgRank('telgeram','Telegram'))"),true);
assert.equal(evaluate("Number.isFinite(kgRank('тг звёзды','Telegram Stars'))"),true);
assert.equal(evaluate('rvCount(21)'),'21 отзыв');
assert.equal(evaluate('fmtEtaMinutes(90)'),'1 ч 30 мин');
// При оплате с KCoin чек и кнопка должны одинаково определять нехватку средств.
for(const [balance, kc, discount, due, remaining] of [
  [91.96, 8.04, 0, 91.96, 0],
  [91.95, 8.04, 0, 91.96, -0.01],
  [81.96, 8.04, 10, 81.96, 0],
  [0, 100, 0, 0, 0],
  [100, 0, 0, 100, 0]
]){
  Object.assign(evaluate('state'), {
    balance, kcoinBalance:100, pendingKcoinToUse:kc,
    appliedPromo:discount ? {code:'TEST', discountPercent:discount} : null
  });
  const amounts=evaluate('checkoutAmounts({price:100})');
  assert.equal(amounts.rubDue,due);
  assert.equal(amounts.balanceAfter,remaining);
  evaluate('updateConfirmButton({price:100})');
  assert.equal(by('checkoutConfirmBtn').onclick===evaluate('confirmPurchase'),remaining>=0);
  assert.equal(evaluate("receiptHTML({price:100,title:'Test'},'123',false)").includes('не хватает'),remaining<0);
}
// Имитируем потерю ответа и перезагрузку с тем же хранилищем.
const attempts = new Map(), requests = [], tabs = [];
ctx.localStorage = {
  getItem:key=>attempts.get(key) ?? null,
  setItem:(key,value)=>attempts.set(key,value),
  removeItem:key=>attempts.delete(key)
};
ctx.Telegram.WebApp.initDataUnsafe={user:{id:101}};
let sequence=0, outcome='offline';
ctx.crypto={randomUUID:()=> '00000000-0000-4000-8000-'+String(++sequence).padStart(12,'0')};
ctx.recordTab=tab=>tabs.push(tab);
evaluate('showToast=()=>{};renderBalance=()=>{};goTab=recordTab');
evaluate('supabaseClient').functions={invoke:async(name,{body})=>{
  requests.push(body);
  if(!body.action || outcome==='offline') throw new Error('offline');
  if(outcome==='closed') return {data:{state:'closed'}};
  return {data:{state:'paid',order_id:'one',balance:10,kcoin_balance:1,replayed:true}};
}};
const begin=()=>evaluate("state.pendingPurchase={price:90,title:'Test',product_id:'p'}");
const pay=()=>evaluate('confirmPurchase()');
begin();
await Promise.all([pay(),pay()]);
assert.equal(requests.length,2);
assert.equal(requests[0].action,undefined);
assert.equal(requests[1].action,'resolve');
assert.equal(requests[1].request_id,requests[0].request_id);
assert.equal(attempts.size,1);
assert.equal(by('checkoutConfirmBtn').textContent,'Проверить статус заказа');
ctx.Telegram.WebApp.initDataUnsafe.user.id=202;
assert.ok(!evaluate('checkoutPending()'));
ctx.Telegram.WebApp.initDataUnsafe.user.id=101;
begin();
outcome='paid';
await pay();
assert.equal(requests[2].action,'resolve');
assert.equal(requests[2].request_id,requests[0].request_id);
assert.equal(requests[2].product_id,undefined);
assert.equal(attempts.size,0);
assert.deepEqual(tabs,['orders']);
assert.equal(evaluate('state.balance'),10);
await pay();
assert.equal(requests.length,3);
evaluate('state.balance=100');
begin();
outcome='closed';
await pay();
assert.notEqual(requests[3].request_id,requests[0].request_id);
assert.equal(requests[4].action,'resolve');
assert.equal(attempts.size,0);
assert.equal(by('checkoutConfirmBtn').onclick,evaluate('confirmPurchase'));
// Обычная оплата на сайте остаётся одной покупкой с чеком.
ctx.Telegram=undefined;
ctx.__webUid='web-customer';
evaluate('kgCelebrate=()=>{};showView=()=>{};renderReviewBanner=()=>{}');
evaluate('supabaseClient').functions.invoke=async(name,{body})=>{
  requests.push(body);
  return {data:{state:'paid',order_id:'web-order',price:90,balance:10,kcoin_balance:1,
    processing_minutes:5,replayed:false,cashback:0,kcoin_used:0}};
};
begin();
await pay();
assert.equal(requests.length,6);
assert.equal(requests[5].init_data,'web:example');
assert.equal(evaluate('state.orders[0].id'),'web-order');
assert.equal(evaluate('state.pendingPurchase.checkoutPaid'),true);
assert.equal(attempts.size,0);
assert.match(by('successReceipt').innerHTML,/web-order/);
console.log('OK',scripts.length,'скриптов,',styles.length,'таблиц стилей, ресурсы и базовые сценарии');
