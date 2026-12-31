'use strict';
// Real application HTML and JS bootstrap with synthetic public data and an
// explicitly mocked Supabase client. No external resources are loaded by jsdom.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const {JSDOM,VirtualConsole}=require('jsdom');
const base=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(base,f),'utf8');
const tick=(ms=15)=>new Promise(r=>setTimeout(r,ms));
async function until(fn,name,ms=4500){const attempts=Math.ceil(ms/15);for(let i=0;i<attempts;i++){if(fn())return;await tick();}throw Error('Timed out: '+name)}
const order={id:'00000000-0000-4000-8000-000000000001',category:'game',product_id:'fixture-product',title:'Fixture Roblox purchase',price_rub:12,kcoin_used:0,cashback:1,status:'completed',created_at:'2026-01-01T12:00:00Z'};
const session={user:{id:'fixture-account',email:'fixture@example.invalid',user_metadata:{login_name:'Fixture User'}},access_token:'local-fake-token'};
const row={id:'fixture-product',type:'gift',group_key:'giftcards',title:'Fixture card',price_usd:7,category:'games',active:true,sort_order:1,glyph:'🎁'};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{resolve,promise};}
async function launch(opts={}){
 const control={session:opts.signed?session:null,orders:opts.orders||[],ordersError:null,hold:null,sessionHold:null,signouts:0};
 if(opts.holdOrders)control.hold=deferred();
 if(opts.holdSession)control.sessionHold=deferred();
 if(opts.sessionError)control.sessionError=true;
 if(opts.ordersError)control.ordersError=opts.ordersError;
 const calls=[],warnings=[],scrolls=[],authListeners=[];
 const dom=new JSDOM(read('index.html'),{url:'https://fixture.invalid/',runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole().on('jsdomError',e=>warnings.push(e.message))});
 const w=dom.window,d=w.document,ctx=dom.getInternalVMContext(),run=s=>vm.runInContext(s,ctx);
 w.matchMedia=q=>({matches:opts.mobile!==true&&!opts.tg&&q.includes('min-width'),addListener(){},addEventListener(){},removeEventListener(){}});
 w.scrollTo=(_,y)=>{w.scrollY=y;};w.HTMLElement.prototype.scrollIntoView=function(o){scrolls.push([this.id,o]);};
 w.fetch=async()=>{throw Error('Network prohibited');};
 const sdk={platform:opts.tg?'android':'unknown',initData:'',initDataUnsafe:{},ready(){},expand(){},isVersionAtLeast(){return false;}};
 w.Telegram={WebApp:sdk};
 const setInit=()=>{sdk.initData='fixture-tg';sdk.initDataUnsafe={user:{id:423,first_name:'TG Fixture',username:'fixture_tg'}};};
 if(opts.tg&&!opts.delayedTG)setInit();
 d.documentElement.classList.add(opts.tg?'tg':'web');
 // Exercise visibility rules from bundled CSS; jsdom has no CSS media/layout engine,
 // so viewport branching is mocked via matchMedia and DOM structure only.
 const style=d.createElement('style');style.textContent=read('bundles/shop.min.css');d.head.append(style);
 const variants=Array.from({length:24},(_,i)=>({label:(50*(i+1))+' Robux',price_usd:2*(i+1)}));variants[2].old_price=10;variants[4].price_usd=1234567.89;const variantRow={...row,id:'fixture-robux',title:'Fixture Robux variants',sort_order:2,qty_label:'Вы получите',variants,stock_info:{updated_at:new Date().toISOString(),variants:Array.from({length:24},(_,i)=>i===1?0:100)}};const soldRow={...variantRow,id:'fixture-sold',title:'Fixture Sold Out',sort_order:3,variants:variants.slice(0,2),stock_info:{updated_at:new Date().toISOString(),variants:[0,0]}};const tables={products_public:[row,variantRow,soldRow],catalog_sections:[{id:'topup',title:'Пополнение',active:true,sort_order:1},{id:'guides',title:'Инструкции',active:true,sort_order:2},{id:'custom',title:'Услуги',active:true,sort_order:3}],catalog_filters:[],guides:[],offers:[],stock_notifications:[]};
 if(opts.searchFixture){
  row.subcats=['mobile'];
  tables.products_public.push({...row,id:'search-linked',title:'Beacon linked raw',sort_order:10},{...row,id:'search-main',title:'Beacon merged main',sort_order:11},{...row,id:'search-secondary',title:'Beacon merged secondary',sort_order:12},{...row,id:'search-disabled',title:'Beacon inactive raw',sort_order:13,active:false});
  tables.guides=[{id:'beacon-guide',title:'Beacon instruction',description:'Beacon description',active:true,sort_order:1,product_id:'search-linked',subcats:[]}];
  tables.offers=[{id:'beacon-service',title:'Beacon service',description:'Service fixture',active:true,sort_order:1,subcats:[]}];
  if(opts.hiddenOffers)tables.catalog_sections.find(x=>x.id==='custom').active=false;
 }
 function query(n){
  let filters={};const get=async()=>({data:(tables[n]||[]).filter(x=>Object.entries(filters).every(([k,v])=>x[k]===v)),error:null});
  return {select(){return this},eq(k,v){filters[k]=v;return this},order(){return this},limit(){return this},then(a,b){return get().then(a,b)}};
 }
 const invoke=async(name,options)=>{
  if(name==='get-profile'&&options?.body?.probe)return {data:{admin:false,verified:false}};
  calls.push({name,body:options?.body});
  if(name==='get-orders'){
   const current=control.hold,orders=control.orders;if(current)await current.promise;
   if(control.ordersError==='unauthorized')return {data:{error:'unauthorized'},error:null};
   if(control.ordersError==='network')return {data:null,error:new Error('simulated network failure')};
   if(control.ordersError==='malformed')return {data:{},error:null};
   return {data:{orders,loyalty:null},error:null};
  }
  if(name==='get-profile')return {data:{balance:'19.25',kcoin_balance:'3.5'},error:null};
  if(name==='get-referral-stats')return {data:{referral_count:2,kcoin_earned:4},error:null};
  if(name==='invoice')return {data:{admin:false},error:null};
  if(name==='tickets')return {data:{tickets:[],unread:0},error:null};
  if(options?.body?.warm===true)return {data:{ok:true},error:null};
  throw Error('Unexpected simulated Edge function '+name);
 };
 const mockClient={from:query,rpc:async(name,args)=>{if(name==='market_offers_public'&&control.holdSupplier)await control.holdSupplier.promise;return {data:name==='market_offers_public'?(control.supplierRows?.[args?.p_product_id]||[]):name==='product_merge_info'&&opts.searchFixture?[{id:'search-main',merge_id:'fixture-group',merge_main:true,merge_title:'Beacon merged primary'},{id:'search-secondary',merge_id:'fixture-group',merge_main:false}]:name==='antilopay_public_rate'?89:name==='catalog_offer_prices_v1'?Object.fromEntries((args?.p_product_ids||[]).map(id=>[id,[]])):[],error:null};},
  functions:{invoke},auth:{
   getSession:async()=>{if(control.sessionHold)await control.sessionHold.promise;if(control.sessionError)return {data:{session:null},error:new Error('unavailable')};return {data:{session:control.session},error:null};},
   getUser:async()=>({data:{user:control.session?.user||null},error:null}),
   signOut:async()=>{control.signouts++;control.session=null;return {error:null};},
   onAuthStateChange:fn=>{authListeners.push(fn);return {data:{subscription:{unsubscribe(){}}}}}
  }};
 w.supabase={createClient:()=>mockClient};
 if(opts.pending)w.localStorage.setItem('kg:checkout:web:'+session.user.id,'fixture-recovery-id');
 run(read('bundles/shop.min.js'));if(opts.delayedTG)w.setTimeout(setInit,180);
 await tick();
 const $=id=>d.getElementById(id),q=s=>d.querySelector(s);
 const profile=()=>q('.view[data-view="profile"]');
 const access=()=>q('#ordersList .orders-access-state')?.dataset.ordersState;
 function visible(el){if(!el)return false;while(el&&el.nodeType===1){if(el.hidden||w.getComputedStyle(el).display==='none'||w.getComputedStyle(el).visibility==='hidden')return false;el=el.parentElement;}return true;}
 function open(tab){q('.tabbar [data-tab="'+tab+'"]').click();}
 async function close(){// Allow outstanding mocked promises to settle before jsdom destroys document.
  await tick(120);try{if(run('state.ordersLoading'))await until(()=>!run('state.ordersLoading'),'settle order loader before teardown',2500);}catch(_){}await tick(50);dom.window.close();}
 return {w,d,run,$,q,profile,access,visible,open,close,control,calls,warnings,scrolls,emitAuth:(event,value)=>authListeners.forEach(fn=>fn(event,value)),view:()=>q('.view.active')?.dataset.view};
}
function authOpen(a){assert(a.$('authOverlay').classList.contains('show'));assert(a.$('authStepMain').classList.contains('show'));}
async function guest(mobile){
 const a=await launch({mobile});
 try{
  await until(()=>a.profile().dataset.profileAuth==='guest','confirmed guest profile');
  assert.equal(a.$('webTgLink').href,'https://t.me/KitsaiGGRobot');
  assert.equal(a.d.querySelectorAll('#webHero .wh-btn').length,0);assert(!a.$('whBot'));assert(!a.$('whCatalog'));assert(!a.q('#webHero .wh-cta'));assert(!a.q('#webHero a, #webHero button'));
  assert.equal(a.d.querySelectorAll('#webHero .wh-feat').length,3,'benefits unchanged');assert(a.$('subOverlay'),'channel promo retained');

  const tabbar=a.$('tabbar');assert.equal(a.$('mainHeader').contains(tabbar),!mobile,'expected responsive nav DOM branch');
  a.open('profile');assert(a.visible(a.$('guestCard')));
  for(const s of ['#profileHead','.pf-main','.pf-ref','#linkMyTickets','#linkAdminPanel'])assert(!a.visible(a.q(s)),'guest sees '+s);
  assert(!a.visible(a.q('#linkSupport'))&&!a.visible(a.q('#linkReviews')),'guest sees private profile sections');
  a.$('guestLoginBtn').focus();assert.equal(a.d.activeElement,a.$('guestLoginBtn'));a.$('guestLoginBtn').click();authOpen(a);a.$('authClose').click();
  a.open('orders');await until(()=>a.access()==='guest','guest orders');
  assert(!a.visible(a.$('ordersFilterRow')));assert.equal(a.$('ordersGuestLogin')?.tagName,'BUTTON');assert.match(a.$('ordersGuestLogin').textContent,/Войти/);
  a.$('ordersGuestLogin').focus();assert.equal(a.d.activeElement,a.$('ordersGuestLogin'));a.$('ordersGuestLogin').click();authOpen(a);
  assert.equal(a.calls.filter(x=>x.name==='get-orders').length,0,'guest called private order API');
 }finally{await a.close();}
}
async function account(){
 const a=await launch({signed:true,holdOrders:true});
 try{
  await until(()=>a.profile().dataset.profileAuth==='account','signed profile');
  a.open('profile');assert(!a.visible(a.$('guestCard')));
  for(const s of ['#profileHead','.pf-main','.pf-ref','#linkMyTickets'])assert(a.visible(a.q(s)),'signed profile hides '+s);
  await until(()=>a.$('balanceProfile').textContent.includes('19'),'real profile balance mock');assert.match(a.$('kcoinVal').textContent,/3[,\.]5/);
  assert.match(a.$('userName').textContent,/Fixture User/);assert(a.$('profileLogout'));
  a.open('orders');await until(()=>a.access()==='pending'||/Загружаем/.test(a.$('ordersList').textContent),'orders pending');
  assert(!a.$('ordersGuestLogin')&&!a.$('ordersGoCatalog'),'loading falsely guest or empty');
  a.control.hold.resolve();a.control.hold=null;
  await until(()=>a.access()==='empty','successful no orders');
  assert(!a.visible(a.$('ordersFilterRow')));assert(a.$('ordersGoCatalog'));a.$('ordersGoCatalog').click();assert.equal(a.view(),'catalog');
  a.control.orders=[order];await a.run('loadOrders()');a.open('orders');
  await until(()=>!!a.q('#ordersList .order-item'),'actual order');
  assert(a.visible(a.$('ordersFilterRow')));
  const filter=a.q('#ordersFilterRow [data-f="invoice"]');filter.click();
  assert(!a.$('ordersGuestLogin'));assert(!a.$('ordersGoCatalog'),'no matching filter treated as globally empty');
  assert(a.visible(a.$('ordersFilterRow')));
  a.q('#ordersFilterRow [data-f="all"]').click();
  const item=a.q('#ordersList .order-item');assert(item);item.focus();item.dispatchEvent(new a.w.KeyboardEvent('keydown',{key:'Enter',bubbles:true}));assert.equal(a.view(),'order-detail');
  a.open('profile');a.$('profileLogout').click();await until(()=>a.control.signouts===1,'logout SDK called');await tick(40);
  // jsdom navigation/reload is intentionally not implemented. Relaunch in a
  // new guest fixture to exercise the post-reload branch (guest() above).
 }finally{await a.close();}
}
async function errorCase(kind='unauthorized'){
 const a=await launch({signed:true,ordersError:kind});
 try{
  await until(()=>a.profile().dataset.profileAuth==='account','authenticated error fixture');
  a.open('orders');await until(()=>['denied','error'].includes(a.access()),'authorization error');
  assert(!a.$('ordersGoCatalog'),'error is not successful empty');assert.notEqual(a.access(),'guest','authorized error is not guest');
  a.control.ordersError=null;
  const retry=a.$('ordersRetry');if(retry){retry.focus();retry.click();}else await a.run('loadOrders()');
  await until(()=>a.access()==='empty','retry successful empty');
 }finally{await a.close();}
}
async function recovery(){
 const a=await launch({signed:true,pending:true});
 try{
  await until(()=>a.profile().dataset.profileAuth==='account','pending signed fixture');
  a.open('orders');await until(()=>a.visible(a.$('orderRecovery')),'recovery remains visible');
  assert(!a.$('ordersGuestLogin'));assert(a.$('orderRecoveryBtn'));
  assert.equal(a.w.localStorage.getItem('kg:checkout:web:'+session.user.id),'fixture-recovery-id');
  assert.equal(a.calls.filter(c=>c.name==='create-order').length,0);
 }finally{await a.close();}
}
async function telegram(delayed){
 const a=await launch({tg:true,delayedTG:delayed,mobile:true,orders:[order]});
 try{
  if(delayed)assert.notEqual(a.profile().dataset.profileAuth,'guest','delayed Telegram must not be treated as guest');
  await until(()=>a.profile().dataset.profileAuth==='telegram','Telegram profile');
  await until(()=>a.$('userName').textContent==='TG Fixture','Telegram SDK profile');
  a.open('profile');assert.equal(a.view(),'profile');assert(a.visible(a.$('profileHead')));assert(!a.visible(a.$('guestCard')));
  a.open('orders');await until(()=>!!a.q('#ordersList .order-item'),'Telegram simulated order');
  assert(a.visible(a.$('ordersFilterRow')));assert(!a.$('ordersGuestLogin'));
 }finally{await a.close();}
}
async function unresolved(){
 const a=await launch({holdSession:true});
 try{
  a.open('profile');assert.equal(a.profile().dataset.profileAuth,'pending');assert(!a.visible(a.$('guestCard')));assert(!a.visible(a.$('profileHead')));
  a.open('orders');assert.equal(a.access(),'pending');assert(!a.$('ordersGuestLogin'));
  a.control.sessionHold.resolve();a.control.sessionHold=null;
  await until(()=>a.profile().dataset.profileAuth==='guest','guest after pending auth');
  await until(()=>a.access()==='guest','guest orders after pending auth');
 }finally{await a.close();}
 const b=await launch({sessionError:true});
 try{
  await until(()=>b.profile().dataset.profileAuth==='error','auth error profile');b.open('profile');assert(!b.visible(b.$('guestCard')));assert(!b.visible(b.$('profileHead')));assert(b.$('profileAuthStatus').querySelector('button'));
  b.open('orders');await until(()=>['denied','error'].includes(b.access()),'auth lookup error orders');
  assert.notEqual(b.access(),'guest');
 }finally{await b.close();}
}
async function ownerChanges(){
 const a=await launch({signed:true,holdOrders:true,orders:[order]});
 try{
  await until(()=>a.calls.some(c=>c.name==='get-orders'),'held owner request');
  a.open('orders');a.control.session={...session,access_token:'rotated-token'};a.emitAuth('TOKEN_REFRESHED',a.control.session);
  a.control.hold.resolve();a.control.hold=null;await until(()=>a.q('#ordersList .order-item'),'token rotation does not drop same owner');
  a.control.hold=deferred();const refresh=a.run('loadOrders()');await until(()=>a.calls.filter(c=>c.name==='get-orders').length>=2,'held refresh');
  a.control.session=null;a.control.orders=[];a.emitAuth('SIGNED_OUT',null);
  a.control.hold.resolve();a.control.hold=null;await refresh;
  await until(()=>a.access()==='guest','logout clears cached orders');assert(!a.q('#ordersList .order-item'));await tick(100);
 }finally{await a.close();}
}
async function nominal(){
 const a=await launch({});
 const motions=[];
 let reduced=false;
 const originalMatchMedia=a.w.matchMedia;
 a.w.matchMedia=q=>q==='(prefers-reduced-motion: reduce)'?{matches:reduced}:originalMatchMedia(q);
 a.w.Element.prototype.animate=function(frames,options){
  const record={id:this.id,frames,options,cancelled:false};
  motions.push(record);return{cancel(){record.cancelled=true}};
 };
 try{
  const product=id=>a.q('#catalogList [href$="product='+id+'"]');
  await until(()=>product('fixture-robux'),'variant fixture catalog');
  a.control.supplierRows={'fixture-robux':[{variant_index:3,price_usd:5.25,listing_id:871,delivery_seconds:60}]};a.control.holdSupplier=deferred();product('fixture-robux').click();
  assert.equal(a.view(),'item-detail');assert.equal(a.$('itemVariants').style.visibility,'hidden');assert.equal(motions.length,0);
  assert(!a.visible(a.$('itemVariantHint')));assert(a.visible(a.$('itemUnitPriceRow'))&&a.visible(a.$('itemTotalRow')));assert(a.$('btnItemBuy').classList.contains('disabled'));
  a.control.holdSupplier.resolve();a.control.holdSupplier=null;
  await until(()=>a.$('itemVariantHint').textContent.includes('Выберите номинал'),'variant hint ready');
  assert(a.visible(a.$('itemVariantHint')));assert(!a.visible(a.$('itemUnitPriceRow')));assert(!a.visible(a.$('itemTotalRow')));assert(a.$('btnItemBuy').classList.contains('disabled'));
  assert.equal(a.d.querySelectorAll('#itemVariants .chip').length,24);
  const sold=a.q('#itemVariants .chip[data-variant-index="1"]');assert(sold?.classList.contains('notify')||sold?.classList.contains('disabled'));
  // Current-price digits alone carry the visual change; symbols, labels,
  // strike-through, offer count and total remain outside the wrapper.
  const chip=i=>a.q('#itemVariants .chip[data-variant-index="'+i+'"]');
  const digits=i=>chip(i).querySelector('.item-price-digits');
  for(const i of [0,3,4]){
   const n=digits(i);assert(n,'missing numeric wrapper '+i);assert.match(n.textContent,/^[0-9, .  ]+$/u);assert(!n.textContent.includes('$'));
   assert.equal(a.w.getComputedStyle(n).fontSize,'13px','numeric size CSS');
   assert(chip(i).querySelector('.sub').textContent.includes('$'));
  }
  assert.equal(digits(0).textContent,'2');assert.equal(digits(3).textContent,'5,25');assert.equal(digits(4).textContent.replace(/[\s  ]/g,''),'1234567,89');
  assert(!digits(1),'out of stock price styling changed');
  assert(!digits(2),'sale current sizing must remain unchanged');assert(chip(2).querySelector('.price-old'));assert(!chip(2).querySelector('.price-old .item-price-digits'));assert(chip(2).querySelector('.sale-badge'));assert(!chip(2).querySelector('.sale-badge .item-price-digits'));
  assert.match(chip(3).querySelector('.sub').textContent,/от\s*5,25\s*\$/);assert(chip(3).querySelector('.sub.stock'));assert(!chip(3).querySelector('.sub.stock .item-price-digits'));
  assert([...a.d.querySelectorAll('.item-price-digits')].every(n=>!!n.closest('#itemVariants')));

  assert.equal(motions.length,0,'opening and supplier readiness must not animate');
  const choice=a.q('#itemVariants .chip[data-variant-index="0"]');
  choice.click();
  assert.equal(motions.length,2,'first manual selection animates two summary rows');
  assert.deepEqual(motions.map(m=>m.id),['itemUnitPriceRow','itemTotalRow']);
  assert(motions.every(m=>m.options.duration===180&&m.frames[0].transform==='translateY(3px)'&&m.frames[1].opacity===1));
  assert(!a.visible(a.$('itemVariantHint')));assert(a.visible(a.$('itemUnitPriceRow'))&&a.visible(a.$('itemTotalRow')));
  assert.match(a.$('itemUnitPrice').textContent,/50 Robux/);assert.match(a.$('itemTotalVal').textContent,/2/);
  assert(a.$('btnItemBuy').classList.contains('disabled'),'cannot buy before terms');
  a.run('updateItemSummary()');assert.equal(motions.length,2,'background summary update must not replay');assert(motions.every(m=>!m.cancelled),'same-selection refresh must not cancel motion');
  chip(3).click();assert.equal(motions.length,2,'switching variant must not replay');assert(motions.every(m=>m.cancelled),'previous motion cancelled');
  a.$('itemConsent').checked=true;a.$('itemConsent').dispatchEvent(new a.w.Event('change'));assert(!a.$('btnItemBuy').classList.contains('disabled'),'original CTA enabled after terms (not clicked)');a.run('state.itemVariantSelected=null;updateItemSummary()');assert(a.visible(a.$('itemVariantHint')));assert(a.$('btnItemBuy').classList.contains('disabled'));assert.equal(motions.length,2,'summary render alone must not animate');
  a.$('btnBack').click();await until(()=>a.view()==='catalog','back from variant');
  product('fixture-robux').click();await until(()=>a.$('itemVariantHint').textContent.includes('Выберите номинал'),'variant selection reset');assert(!a.$('itemConsent').checked);assert.equal(motions.length,2);
  chip(0).click();
  assert.equal(motions.length,4,'first click after reopening animates');assert.match(a.$('itemUnitPrice').textContent,/50 Robux/);
  a.$('btnBack').click();await until(()=>a.view()==='catalog','back after selecting');
  product('fixture-robux').click();await until(()=>a.$('itemVariantHint').textContent.includes('Выберите номинал'),'reduced motion fixture');
  reduced=true;chip(0).click();assert.match(a.$('itemUnitPrice').textContent,/50 Robux/);
  assert.equal(motions.length,4,'prefers-reduced-motion suppresses motion');assert(motions.every(m=>m.cancelled));
  a.$('btnBack').click();await until(()=>a.view()==='catalog','back to fixed fixture');
  product('fixture-product').click();assert(!a.visible(a.$('itemVariantHint')));assert(a.visible(a.$('itemUnitPriceRow'))&&a.visible(a.$('itemTotalRow')));assert.match(a.$('itemTotalVal').textContent,/7/);
  a.$('btnBack').click();await until(()=>a.view()==='catalog','back to sold fixture');product('fixture-sold').click();
  await until(()=>a.$('itemVariants').style.visibility!=='hidden','all nominal stock zero ready');assert(!a.visible(a.$('itemVariantHint')));assert(a.visible(a.$('itemUnitPriceRow'))&&a.visible(a.$('itemTotalRow')));assert(a.$('btnItemBuy').classList.contains('disabled'));
  assert.equal(motions.length,4,'fixed/sold-out products never animate');
  assert.equal(a.calls.filter(c=>c.name==='create-order').length,0);
 }finally{await a.close();}
}
async function globalSearch(mobile,tg,hiddenOffers){
 const a=await launch({mobile,tg,searchFixture:true,hiddenOffers});
 const titles=()=>[...a.d.querySelectorAll('#catalogList .prod-row h4')].map(n=>n.textContent);
 const search=async(text)=>{const input=a.$('catalogSearch');input.value=text;input.dispatchEvent(new a.w.Event('input',{bubbles:true}));await tick(250)};
 try{
  if(mobile||tg){await until(()=>a.q('#catalogHub .hub-card'),'initial hub');a.q('#catalogHub .hub-card').click();}
  else await until(()=>a.q('#catalogList .prod-row'),'desktop catalog');
  const game=[...a.d.querySelectorAll('#categoryRow .filter-pill')].find(n=>n.textContent.includes('Игры'));game?.click();
  const sub=[...a.d.querySelectorAll('#subcategoryRow .filter-pill')].find(n=>n.textContent.includes('Мобильные'));sub?.click();
  const saved=a.run('[state.catalogSection,state.catalogCategory,state.catalogSubcategory].join("|")');
  assert.equal(saved,'topup|games|mobile');
  await search('Beacon');await until(()=>titles().includes('Beacon instruction'),'query across sections');
  assert(titles().includes('Beacon merged primary'));assert(!titles().some(t=>/linked raw|secondary|inactive/.test(t)));
  assert.equal(titles().includes('Beacon service'),!hiddenOffers);
  if(mobile||tg){assert(!a.visible(a.$('catalogSectionBar')));assert(!a.visible(a.$('categoryRow')));assert(!a.visible(a.$('subcategoryRow')));}
  if(!hiddenOffers){const offer=[...a.d.querySelectorAll('#catalogList .prod-row')].find(r=>r.querySelector('h4')?.textContent==='Beacon service');offer.click();assert.equal(a.view(),'offer-detail');assert(a.$('offerBackBtn'));a.$('btnBack').click();await until(()=>a.view()==='catalog','offer return');}
  const guide=[...a.d.querySelectorAll('#catalogList .prod-row')].find(r=>r.querySelector('h4')?.textContent==='Beacon instruction');guide.click();assert.equal(a.view(),'guide-detail');
  assert(!a.$('guideBackBtn'));assert(a.$('btnBack'));assert(a.$('guideAskBtn'));assert(a.$('guideBuyBtn'));a.$('btnBack').click();await until(()=>a.view()==='catalog','guide upper back');
  assert.match(a.$('catalogSearch').value,/Beacon/);
  a.$('catalogSearchClear').click();await tick(80);if(mobile||tg)assert.equal(a.run('[state.catalogSection,state.catalogCategory,state.catalogSubcategory].join("|")'),saved,'restores section/category/subcategory');
  if(mobile||tg){a.run('backToCatalogHub()');await search('Beacon');assert(titles().includes('Beacon instruction'));a.$('catalogSearchClear').click();assert(a.visible(a.$('catalogHub')));}
 }finally{await a.close();}
}
async function main(){for(const [name,f] of [['mobile search',()=>globalSearch(true,false,false)],['TG search',()=>globalSearch(true,true,true)],['desktop search',()=>globalSearch(false,false,false)],['nominal',nominal],['auth pending/error',unresolved],['owner changes',ownerChanges],['guest desktop',()=>guest(false)],['guest mobile',()=>guest(true)],['account',account],['order denied',()=>errorCase()],['order network error',()=>errorCase('network')],['recovery',recovery],['Telegram',()=>telegram(false)],['Telegram delayed',()=>telegram(true)]]){console.log('RUN '+name);await f();console.log('PASS '+name)}console.log('PASS all synthetic UX states');}
main().catch(e=>{console.error(e);process.exitCode=1});
