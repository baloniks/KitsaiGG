// node tests/check.mjs • Работает без сети и зависимостей.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createContext, Script, runInContext } from 'node:vm';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('index.html');
const {js:scripts,css:styles}=JSON.parse(read('bundles.json'));
const bundled=process.argv.includes('--bundle');
const tags=[...html.matchAll(/(?:src|href)="\.\/((?:bundles|css|js)\/[^"?]+)(?:\?v=[a-f0-9]+)?"/g)].map(m=>m[1]);
assert.deepEqual(tags,['bundles/shop.min.css','bundles/shop.min.js']);
assert.match(html,/<script defer src="\.\/bundles\/shop\.min\.js\?v=[a-f0-9]+"><\/script>/);
assert.match(html,/<link rel="stylesheet" href="\.\/bundles\/shop\.min\.css\?v=[a-f0-9]+">/);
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
for(const path of (bundled ? [tags[1]] : scripts))new Script(read(path),{filename:path}).runInContext(ctx);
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

// Только товары, для которых альтернативы влияют на цену, скидку или остаток.
assert.equal(evaluate('catalogNeedsOffers([{price:2}],null)'),false);
assert.equal(evaluate('catalogNeedsOffers([{price:0}],null)'),true);
assert.equal(evaluate('catalogNeedsOffers([{price:2,old_price:4}],null)'),true);
assert.equal(evaluate('catalogNeedsOffers([{price:2}],{updated_at:new Date(),variants:[0]})'),true);
const offerCalls=[];
const offerRows=[{listing_id:81,variant_index:0,price_usd:1},{listing_id:82,variant_index:0,price_usd:2}];
evaluate('supabaseClient').rpc=async(name,args)=>{
  offerCalls.push([name,args]);
  if(name==='market_offer_groups')return {data:[{listing_id:81,group_id:9},{listing_id:82,group_id:9,is_primary:true}]};
  if(name==='catalog_offer_prices_v1')return {data:{sample:offerRows,empty:[]}};
  return {data:offerRows.map(r=>({...r,delivery_seconds:60}))};
};
await evaluate("fetchCatalogOffers(['sample','empty','partial'])");
assert.equal(evaluate("minVariantPrice('sample',[{}])"),2);
assert.equal(evaluate("anyAltOffer('empty',1)"),false);
assert.equal(evaluate("anyAltOffer('sample',1)"),true);
assert.equal(evaluate("peekOfferMap('sample')"),null);
assert.equal(offerCalls.filter(([name])=>name==='catalog_offer_prices_v1').length,1);
assert.deepEqual(offerCalls.filter(([name])=>name==='market_offers_public').map(([,args])=>args.p_product_id),['partial']);
await evaluate("Promise.all([fetchOfferMap('sample'),fetchOfferMap('sample')])");
assert.equal(evaluate("peekOfferMap('sample')[0][0].delivery_seconds"),60);
assert.equal(offerCalls.filter(([name])=>name==='market_offers_public').length,2);
// Инструкции и подписи отзывов. Скрытая подпись не отправляет имя.
const signature=evaluate('rvSignature');
assert.equal(signature({full:'Reviewer'},false).preview,'Reviewer');
assert.deepEqual(Object.keys(signature({full:'Reviewer'},true)),[]);
assert.deepEqual(Object.keys(signature(null,false)),[]);
const guideOrder=evaluate('rvGuideOrder');
const guideOrders=[
  {productId:'guide',status:'processing'},
  {productId:'guide',status:'completed',reviewed:true},
  {productId:'other',status:'completed'},
  {productId:'guide',status:'completed',id:'allowed'}
];
assert.equal(guideOrder('guide',guideOrders).id,'allowed');
assert.equal(guideOrder('guide',guideOrders.slice(0,3)),undefined);
assert.equal(guideOrder('',guideOrders),undefined);
console.log('OK',bundled?'bundle':'sources',scripts.length,'скриптов,',styles.length,'таблиц стилей, ресурсы и базовые сценарии');
