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
// Previous branding stays available for rollback without loading it on the site.
const legacyBrand=new Set(['logo.png','favicon.png','apple-touch-icon.png']);
for(const [name,size] of [['logo',160],['favicon',128],['apple-touch-icon',180]]){
  const path='assets/fox-'+name+'.png';
  assert.ok(html.includes('./'+path),path);
  const png=readFileSync(new URL('../'+path,import.meta.url));
  assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a',path);
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[size,size],path);
}
for(const file of readdirSync(new URL('../assets/',import.meta.url))){
  if(legacyBrand.has(file))continue;
  if(file==='catalog-v1'){
    const images=readdirSync(new URL('../assets/catalog-v1/',import.meta.url));
    const code=read(bundled?'bundles/shop.min.js':'js/catalog-data.js');
    const used=[...new Set(code.match(/\/assets\/catalog-v1\/[a-f0-9]{20}\.webp/g))].map(x=>x.split('/').pop());
    assert.ok(used.length);assert.deepEqual(used.sort(),images.sort());
    for(const name of images){
      const data=readFileSync(new URL('../assets/catalog-v1/'+name,import.meta.url));
      assert.equal(data.toString('ascii',8,12),'WEBP');
      assert.ok(data.length<1000000);
    }
    continue;
  }
  assert.ok((html+styles.map(read).join('')).includes('assets/'+file),file);
}
const noop=()=>{};
const handlers={};const listen=(name,fn)=>(handlers[name]??=[]).push(fn);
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
const doc={...node(),addEventListener:listen,documentElement:node(),getElementById:by,createElement:node};
const ctx=createContext({
  document:doc,localStorage:storage,sessionStorage:storage,navigator:{userAgent:''},location:{search:'',hash:''},
  URL,URLSearchParams,console,performance,matchMedia:()=>({matches:false,addEventListener:noop}),
  setInterval:noop,setTimeout:noop,clearTimeout:noop,clearInterval:noop,addEventListener:listen,
  supabase:{createClient:()=>({auth:{getSession:async()=>({data:{session:null}})}})}
});
ctx.window=ctx;
// Запуск всех классических скриптов в общей области видимости до DOMContentLoaded.
for(const path of (bundled ? [tags[1]] : scripts))new Script(read(path),{filename:path}).runInContext(ctx);
const evaluate=code=>runInContext(code,ctx);
// Карточки кешируются отдельно от остатков. Сервер определяет состав и порядок.
{
  const card=(id,price)=>JSON.stringify({id,active:true,title:'Товар '+id,price});
  const first=evaluate('decodeCatalogItems')([['a',null,card('a',1)],['b',null,card('b',2)],['c',null,card('c',3)]]);
  const next=evaluate('decodeCatalogItems')([['b',{variants:[5]},null],['a',null,card('a',4)],['d',null,card('d',6)]],first.items);
  assert.deepEqual(Array.from(next.rows,r=>r.id),['b','a','d']);
  assert.equal(next.rows[0].stock_info.variants[0],5);
  assert.equal(next.rows[1].price,4);
  assert.equal(first.rows[0].price,1);
  assert.equal(first.rows[1].stock_info,null);
  const decode=evaluate('decodeCatalogItems');
  assert.throws(()=>decode([['x',null,null]],first.items));
  assert.throws(()=>decode([['a',null,card('b',1)]]));
  assert.throws(()=>decode([['b',null,null],['b',null,null]],first.items));
  assert.throws(()=>decode([['a',null,'{']]));
  assert.equal(decode([],first.items).rows.length,0);
  Object.assign(ctx,{TextEncoder,btoa,crypto:(await import('node:crypto')).webcrypto});
  const known=await evaluate('catalogVersions')(first.items);
  const {createHash}=await import('node:crypto');
  assert.equal(known.b,createHash('sha256').update(card('b',2)).digest('base64'));
  const original=ctx.localStorage;
  let value='';
  ctx.localStorage={getItem:()=>value,setItem:(_,v)=>{value=v}};
  evaluate('saveProductsCache')({...next,merges:{}});
  assert.equal(evaluate('readProductsCache()').rows[1].price,4);
  value=JSON.stringify({items:[['a',null,null]]});
  assert.equal(evaluate('readProductsCache()'),null);
  ctx.localStorage=original;
}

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
  const receipt = evaluate("receiptHTML({price:100,title:'Test'},'123',false)");
  assert.equal(receipt.includes('Не хватает'),remaining<0);
  if(remaining<0)assert.ok(by('checkoutConfirmBtn').textContent.includes(evaluate('rub(0.01)')));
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
assert.equal(requests[0].expected_total,90);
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
// «Заказы» проверяют старую попытку отдельно от корзины, в том числе после reload.
evaluate('state.pendingPurchase=null; loadOrders=async()=>{}');
const key='kg:checkout:web:web-customer', prior=String(sequence);
attempts.set(key,'saved-id');
evaluate('renderOrderRecovery()');
assert.equal(by('orderRecovery').hidden,false);
const beforeCheck=requests.length;
let resolveReply;
evaluate('supabaseClient').functions.invoke=async(_, {body})=>{
  requests.push(body);
  return await new Promise(resolve=>{resolveReply=resolve;});
};
const checkOld=()=>by('orderRecoveryBtn').onclick();
const firstCheck=checkOld();await new Promise(resolve=>setImmediate(resolve));await checkOld();
assert.equal(requests.length,beforeCheck+1);
assert.deepEqual({...requests.at(-1)},{action:'resolve',request_id:'saved-id',init_data:'web:example'});
assert.equal(by('orderRecoveryBtn').disabled,true);
resolveReply({data:{state:'unknown'}});await firstCheck;assert.equal(attempts.get(key),'saved-id');
assert.equal(by('orderRecoveryBtn').disabled,false);
let switched=checkOld();await new Promise(resolve=>setImmediate(resolve));ctx.__webUid='other';
const oldBalance=evaluate('state.balance');
resolveReply({data:{state:'paid',order_id:'another',balance:3,kcoin_balance:0}});await switched;
assert.equal(evaluate('state.balance'),oldBalance);assert.equal(attempts.get(key),'saved-id');assert.equal(by('orderRecovery').hidden,true);
ctx.__webUid='web-customer';
let recovered=checkOld();await new Promise(resolve=>setImmediate(resolve));resolveReply({data:{state:'paid',order_id:'saved',balance:22,kcoin_balance:4}});await recovered;
assert.equal(evaluate('state.balance'),22);assert.equal(by('orderRecovery').hidden,true);assert(!attempts.has(key));
attempts.set(key,'closed-id');let closed=checkOld();await new Promise(resolve=>setImmediate(resolve));resolveReply({data:{state:'closed'}});await closed;
assert(!attempts.has(key));assert.equal(String(sequence),prior);
assert(requests.slice(beforeCheck).every(body=>body.action==='resolve' && !('product_id' in body)));

// Старый кэш виден, но не мешает перегрузить каталог при возвращении сети.
const records={products_cache_v1:JSON.stringify({rows:[{id:'one',title:'Старый'}],merges:{}}),catalog_extras_v1:'{}'};
ctx.localStorage={getItem:k=>records[k]||null,setItem:(k,v)=>{records[k]=v;}};
ctx.mockFresh=null;ctx.lastRows=null;ctx.catalogCalls=0;
evaluate(`fetchProductsWithRetry=async()=>{window.catalogCalls++;if(!window.mockFresh)throw Error('test-offline');return window.mockFresh;};
  window.realLoadExtras=loadCatalogExtras;loadCatalogExtras=async()=>false;buildProductConfigs=(rows)=>{window.lastRows=rows;};
  renderCatalogView=()=>{};prefetchCatalogOffers=async()=>{};logClientError=()=>{};`);
ctx.navigator.onLine=false; const savedError=ctx.console;ctx.console={...console,error:noop};
await evaluate('loadProducts()');assert.equal(ctx.lastRows[0].title,'Старый');assert.equal(evaluate('PRODUCTS_LOADED'),false);
assert.match(by('catalogConnection').textContent,/сохранённого/);const beforeOnline=ctx.catalogCalls;
let scheduled;ctx.setTimeout=(fn,delay)=>{scheduled={fn,delay};return 1};ctx.clearTimeout=()=>{scheduled=null};
ctx.navigator.onLine=true;ctx.mockFresh={rows:[{id:'one',title:'Новый'}],merges:{}};
handlers.online.forEach(fn=>fn());assert.equal(scheduled.delay,0);scheduled.fn();await new Promise(resolve=>setImmediate(resolve));
assert.equal(ctx.catalogCalls,beforeOnline+1);assert.equal(ctx.lastRows[0].title,'Новый');
assert.equal(evaluate('PRODUCTS_LOADED'),true);assert.equal(by('catalogConnection').hidden,true);
handlers.online.forEach(fn=>fn());assert.equal(ctx.catalogCalls,beforeOnline+1);ctx.console=savedError;
// Публичный URL содержит только тип и id, а не query/hash текущей сессии.
ctx.location={pathname:'/shop/',search:'?debug=1',hash:''};
assert.equal(evaluate("catalogLink('product','карта&1')"),'/shop/?product=%D0%BA%D0%B0%D1%80%D1%82%D0%B0%261');
let intercepted=0,opened=0;
ctx.tap={button:0,ctrlKey:true,preventDefault:()=>intercepted++};ctx.openCard=()=>opened++;
evaluate("catalogEntryClick(tap,true,openCard)");assert.equal(opened,0);assert.equal(intercepted,0);
ctx.tap.ctrlKey=false;evaluate("catalogEntryClick(tap,true,openCard)");assert.equal(opened,1);assert.equal(intercepted,1);
doc.documentElement.classList.contains=v=>v==='web';ctx.history={state:null};
ctx.location.search='?inv=abcd&product=p';assert.equal(evaluate('catalogWebRouting()'),false);
ctx.location.search='?product=p';ctx.Telegram={WebApp:{initData:'mini-app'}};assert.equal(evaluate('catalogWebRouting()'),false);
ctx.Telegram=undefined;assert.equal(evaluate('catalogLocation().id'),'p');
ctx.location.hash='#access_token=placeholder';assert.equal(evaluate('catalogWebRouting()'),false);
// Границы цента, дробные остатки, скидки и гонка ответов validate-promo.
for(const [price,kc,balance,total,due,remaining] of [
  [2.76,0,2.48,2.48,2.48,0],
  [2.76,2.48,0,2.48,0,0],
  [2.75,0.48,2,2.48,2,0],
  [2.75,2.48,0,2.48,0,0],
  [0.62,0,0.558,0.56,0.56,-0.01],
  [0.62,0.559,0,0.56,0.01,-0.01]
]){
  Object.assign(evaluate('state'),{balance,kcoinBalance:kc,pendingKcoinToUse:kc,
    appliedPromo:{code:'TEST',discountPercent:10}});
  assert.equal(evaluate('promoDiscountedPrice')({price}),total);
  const amount=evaluate('checkoutAmounts')({price});
  assert.equal(amount.rubDue,due);
  assert.equal(amount.balanceAfter,remaining);
  assert.ok(amount.kcoinUsed<=kc);
}
assert.equal(evaluate('checkoutTotal(1.005)'),1.01);
assert.equal(evaluate('checkoutTotal(10.075)'),10.08);
assert.equal(evaluate('checkoutTotal(1.00499999)'),1);
by('promoError').remove=noop;
const promoReplies=[];
ctx.pendingPromo=()=>new Promise(resolve=>promoReplies.push(resolve));
evaluate("invokeFast=pendingPromo;waitForTelegramInitData=async()=>'test';state.balance=10;state.kcoinBalance=1");
const openPromoTest=price=>{
  const p=evaluate('state.pendingPurchase={price:'+price+',title:"Test",product_id:"test"}');
  evaluate('renderCheckoutReceipt')(p);
  by('checkoutPromoInput').value='TEST';
  return p;
};
const apply=evaluate('applyCheckoutPromoCode');
const first=openPromoTest(2.75);
const slow=apply(first);
await apply(first);
assert.equal(by('checkoutConfirmBtn').disabled,true);
const sequenceBefore=sequence;
await pay();
assert.equal(sequence,sequenceBefore);
assert.equal(promoReplies.length,1);
const second=openPromoTest(2.76);
const fast=apply(second);
await Promise.resolve();
promoReplies[0]({data:{valid:true,discount_percent:25}});
await slow;
assert.equal(evaluate('state.appliedPromo'),null);
assert.equal(by('checkoutConfirmBtn').disabled,true);
promoReplies[1]({data:{valid:true,discount_percent:10}});
await fast;
assert.equal(evaluate('state.appliedPromo.discountPercent'),10);
assert.equal(by('checkoutConfirmBtn').disabled,false);
assert.equal(evaluate('promoDiscountedPrice(state.pendingPurchase)'),2.48);
by('promoRemoveBtn').onclick();
assert.equal(evaluate('promoDiscountedPrice(state.pendingPurchase)'),2.76);
// Публичный кеш не продлевается при повторном входе или ошибке сети.
{
  const requests=[];
  ctx.trackRequest=name=>requests.push(name);
  ctx.localStorage={getItem:k=>records[k]??null,setItem:(k,v)=>{records[k]=v;}};
  evaluate(`
    loadCatalogExtras=window.realLoadExtras;
    kgShelf=()=>{};
    catalogHasQuery=()=>false;
    state.catalogSection='';
    loadAntilopayRate=async()=>{};
    applyCatalogExtras=()=>{};
    fetchActiveRows=async name=>{trackRequest(name);return []};
    supabaseClient.rpc=async name=>{trackRequest(name);return {data:[{pid:'item',popularity:2}]}};
  `);
  const refresh=async()=>{requests.length=0;await evaluate('Promise.all([kgStats(),loadCatalogExtras()])');return requests.slice().sort()};
  const all=['catalog_filters','catalog_sections','guides','kg_storefront','offers'];
  records.kg_storefront_v1='{';
  records.catalog_extras_v1=JSON.stringify({sec:[],fil:[],gui:[],off:[]});
  assert.deepEqual(await refresh(),all);
  const saved=records.catalog_extras_v1;
  evaluate('kg.stats.clear()');
  assert.deepEqual(await refresh(),['guides','offers']);
  assert.equal(evaluate("kg.stats.get('item').popularity"),2);
  assert.equal(records.catalog_extras_v1,saved);
  requests.length=0;
  await evaluate('kgStats(true)');
  assert.deepEqual(requests,['kg_storefront']);
  const old=Date.now()-301000;
  records.catalog_extras_v1=JSON.stringify({...JSON.parse(saved),secAt:old,filAt:old});
  records.kg_storefront_v1=JSON.stringify({at:old,rows:[]});
  evaluate("fetchActiveRows=async name=>{trackRequest(name);return name==='catalog_filters'?null:[]}");
  assert.deepEqual(await refresh(),all);
  assert.deepEqual(await refresh(),['catalog_filters','guides','offers']);
  ctx.localStorage={getItem(){throw Error('blocked')},setItem(){throw Error('blocked')}};
  assert.deepEqual(await refresh(),all);
}
console.log('OK',bundled?'bundle':'sources',scripts.length,'скриптов,',styles.length,'таблиц стилей, ресурсы и базовые сценарии');
