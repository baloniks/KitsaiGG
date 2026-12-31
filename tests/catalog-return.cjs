'use strict';
// Real index.html and generated JS entry point in a DOM. All network calls are
// deterministic in-memory responses. No real authentication, payment or DB.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {JSDOM,VirtualConsole}=require('jsdom');
const root=path.join(__dirname,'..');
const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const baseline=process.argv.includes('--baseline'),source=process.argv.includes('--source');
const sourcePaths=JSON.parse(fs.readFileSync(path.join(root,'bundles.json'),'utf8')).js;
const bundle=baseline?require('child_process').execFileSync('git',['show','HEAD:bundles/shop.min.js'],{cwd:root,encoding:'utf8'}):sourcePaths.map(p=>fs.readFileSync(path.join(root,p),'utf8')).join('\n;\n');
const emitted=fs.readFileSync(path.join(root,'bundles/shop.min.js'),'utf8');
const tick=(ms=15)=>new Promise(r=>setTimeout(r,ms));
async function until(fn,label){for(let i=0;i<100;i++){if(fn())return;await tick();}assert.fail('Timed out: '+label);}
const products=[
 {id:'giftA',type:'gift',group_key:'giftcards',title:'Test card Alpha',sub:'First',category:'games',active:true,sort_order:1,price_usd:7,glyph:'🎁',description:'Fresh full description A',description_title:'Title A',warning_text:'Fresh warning A',consent_text:'Explicit consent A',related_links:[]},
 {id:'giftB',type:'gift',group_key:'giftcards',title:'Test card Beta',sub:'Second',category:'games',active:true,sort_order:2,price_usd:9,glyph:'🎁',description:'Fresh full description B',description_title:'Title B',warning_text:'Fresh warning B',consent_text:'Explicit consent B',related_links:[]},
 {id:'linked',type:'gift',group_key:'giftcards',title:'Linked product must not leak',category:'services',active:true,sort_order:3,price_usd:2,glyph:'🎁',description:'Linked details',description_title:'Linked title',warning_text:'Linked warning',consent_text:'Linked consent'},
 {id:'archived',type:'gift',group_key:'giftcards',title:'Inactive product',category:'services',active:false,sort_order:4,price_usd:2,glyph:'🎁'}
];
products[0].image_url='https://fixture.invalid/a.jpg';
products[1].image_url='https://fixture.invalid/b.jpg';
const extras={catalog_sections:[{id:'topup',title:'Пополнение',active:true,sort_order:1},{id:'guides',title:'Инструкции',active:true,sort_order:2},{id:'custom',title:'Услуги',active:false,sort_order:3}],catalog_filters:[],guides:[{id:'guide-1',title:'Guide',product_id:'linked',active:true,sort_order:1,description:'Guide long text'}],offers:[]};
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return{resolve,promise}};
function clone(x){return JSON.parse(JSON.stringify(x));}
function projection(x,col){return !col||col==='*'?clone(x):Object.fromEntries(col.split(',').map(s=>s.trim()).filter(k=>Object.hasOwn(x,k)).map(k=>[k,clone(x[k])]));}
async function launch(options={}){
 const rows=clone(products),tables=clone(extras),calls=[],hold={},fail=new Set(),warnings=[];
 const dom=new JSDOM(html,{url:'https://fixture.invalid'+(options.url||'/'),runScripts:'outside-only',pretendToBeVisual:true,virtualConsole:new VirtualConsole().on('jsdomError',err=>warnings.push(err.message))});
 const w=dom.window,d=w.document,ctx=dom.getInternalVMContext(),run=s=>vm.runInContext(s,ctx);
 w.scrollTo=(_,y)=>{w.scrollY=y;};w.matchMedia=q=>({matches:options.desktop!==false&&q.includes('min-width'),addEventListener(){},addListener(){}});
 d.documentElement.classList.add(options.env==='tg'?'tg':'web');w.localStorage.setItem('kitsaigg_channel_prompt_seen','1');
 w.fetch=async()=>{throw Error('Unexpected network')};
 if(options.env==='tg')w.Telegram={WebApp:{initData:'local-only',initDataUnsafe:{user:{id:12}},platform:'android',ready(){},expand(){},isVersionAtLeast(){return false;}}};
 function query(n){
  let col='*',where={},take=Infinity;
  const exec=async()=>{
   const item=where.id!==undefined&&n==='products_public';
   const key=item?'detail:'+where.id:n+':'+col;
   calls.push({table:n,col,where:{...where},item});
   let pause=hold[key]||hold[item?'detail':n];if(pause)await pause.promise;
   if(fail.has(key)||fail.has(item?'detail':n))return {data:null,error:new Error('fixture unavailable')};
   let list=n==='products_public'?rows:(tables[n]||[]);
   return {data:list.filter(r=>Object.entries(where).every(([k,v])=>r[k]===v)).slice(0,take).map(r=>projection(r,col)),error:null}
  };
  return {select(x){col=x;return this},eq(k,v){where[k]=v;return this},order(){return this},limit(n){take=n;return this},then(a,b){return exec().then(a,b)}};
 }
 w.supabase={createClient:()=>({from:query,rpc:async(n,o)=>{calls.push({rpc:n});return {data:n==='antilopay_public_rate'?89:n==='catalog_offer_prices_v1'?Object.fromEntries((o?.p_product_ids||[]).map(k=>[k,[]])):[],error:null}},functions:{invoke:async(n,o)=>{if(n==='get-profile'&&o?.body?.probe)return {data:{admin:false,verified:false}};calls.push({edge:n,body:o?.body});throw Error('Unexpected Edge function/payment')}},auth:{getSession:async()=>({data:{session:null}}),onAuthStateChange:()=>({data:{}})}})};
 if(options.setup)options.setup({w,rows,tables,hold,fail});
 run(baseline||source?bundle:emitted);
 run('logClientError=()=>{};loadOrders=async()=>{};loadBalance=async()=>{};loadReferralStats=async()=>{};tkCheckReplies=async()=>{};');
 await tick();
 return {w,d,run,rows,tables,hold,fail,calls, warnings,view:()=>d.querySelector('.view.active')?.dataset.view,close:()=>w.close(),card:id=>d.querySelector(`#catalogList .prod-row[href*="product=${id}"]`),details:id=>calls.filter(c=>c.item&&c.where.id===id)};
}



async function scenarios(){
 const a=await launch();const {d,w,run,rows,card}=a;
 try{
  await until(()=>card('giftA')&&run('!PRODUCTS_LOADING'),'initial catalog');
  // Real browser routing via clicks and History API. Use the actual rendered
  // search control and original DOM; no fake catalog renderer.
  const input=d.getElementById('webSearch');
  input.value='Test card';input.dispatchEvent(new w.Event('input',{bubbles:true}));
  await until(()=>d.querySelector('#catalogSectionLabel').textContent.includes('Результаты'),'search');
  const samples=[];
  for(let i=0;i<7;i++){
   const row=card('giftA');row.focus();w.scrollY=80;d.getElementById('main').scrollTop=50;
   row.click();await until(()=>a.view()==='item-detail','open product');
   const before=a.calls.length,stamp=performance.now();
   d.getElementById('btnBack').click();
   await until(()=>a.view()==='catalog','browser Back');
   samples.push(performance.now()-stamp);
   assert.equal(input.value,'Test card');assert.equal(w.scrollY,80);assert.equal(d.getElementById('main').scrollTop,50);
   if(!baseline)await until(()=>d.activeElement===card('giftA'),'restored focus');assert.equal(card('giftA')===row,!baseline);
   assert.equal(a.calls.length,before,'Back performed unexpected read');
   w.history.forward();await until(()=>a.view()==='item-detail','Forward');w.history.back();await until(()=>a.view()==='catalog','Back again');
  }
  // Changed source must always force the old full rendering path.
  const row=card('giftA');row.click();await until(()=>a.view()==='item-detail','open before data update');
  rows[0].price_usd=25;w.fixtureRows=rows;
  run('buildProductConfigs(window.fixtureRows,{})');
  d.getElementById('btnBack').click();await until(()=>a.view()==='catalog','back after new data');
  assert.notEqual(card('giftA'),row);assert.match(card('giftA').textContent,/25/);
  // Changed owner cannot reuse public DOM. Account transition itself remains unmodified.
  const guest=card('giftA');guest.click();await until(()=>a.view()==='item-detail','open before session transition');
  w.__webUid='another-account';d.getElementById('btnBack').click();await until(()=>a.view()==='catalog','back after owner change');
  assert.notEqual(card('giftA'),guest);
  if(!baseline)w.__webUid=0;
  samples.sort((x,y)=>x-y);console.log(baseline?'baseline':'candidate',source?'sources':'bundle','real Back ms',samples.map(x=>Math.round(x*100)/100),'median',samples[3]);
 }finally{a.close();}
}
async function freshness(){
 if(baseline)return;
 const a=await launch();try{
  const {run,d,w,card}=a;
  await until(()=>card('giftA')&&run('!PRODUCTS_LOADING'),'freshness fixture');
  const fallback=async change=>{
   run('renderCatalogView()');const row=card('giftA');
   row.click();await until(()=>a.view()==='item-detail','open before change');
   change();d.getElementById('btnBack').click();await until(()=>a.view()==='catalog','return after change');
   assert.notEqual(card('giftA'),row);
  };
  await fallback(()=>run('catalogPriceRevision++'));
  await fallback(()=>run('ANTILOPAY_USD_RUB_RATE=123'));
  await fallback(()=>run("kg.stats=new Map([['giftA',{rating:5,votes:3}]])"));
  await fallback(()=>w.dispatchEvent(new w.PageTransitionEvent('pageshow',{persisted:true})));
  // Fix the clock at precise 3h stock boundaries; wall-clock pauses between
  // Date.now() calls must not move the expiry before the paint timestamp.
  const originalNow=w.Date.now, base=originalNow(), ttl=3*60*60*1000;
  try{
   for(const offset of [-1,0,1]){
    const expiry=base+1000;
    w.Date.now=()=>base;
    run("kg.rows.get('giftA').stock_info={updated_at:new Date("+String(expiry-ttl)+").toISOString(),variants:[0]}");
    run('renderCatalogView()');
    const before=card('giftA');before.click();await until(()=>a.view()==='item-detail','open before fixed stock boundary');
    w.Date.now=()=>expiry+offset;
    assert.equal(run("stockLabelFor(kg.rows.get('giftA').stock_info,0)"),offset<=0?'Нет в наличии':'');
    d.getElementById('btnBack').click();await until(()=>a.view()==='catalog','return at fixed stock boundary');
    // Reuse remains safe before expiry; the guard conservatively repaints at
    // the exact boundary and afterwards, even though stock TTL itself is inclusive.
    if(offset<0)assert.equal(card('giftA'),before);else assert.notEqual(card('giftA'),before);
   }
  }finally{w.Date.now=originalNow;}
  // Several sequential Back/Forward cycles were exercised above; emulate a
  // rapid repeat while still inside this page's two local history entries.
  const row=card('giftA');row.click();await until(()=>a.view()==='item-detail','rapid repeat card');
  d.getElementById('btnBack').click();d.getElementById('btnBack').click();
  await until(()=>a.view()==='catalog','rapid repeated back');assert(card('giftA'));
 }finally{a.close();}
}
async function duplicateFocus(){
 if(baseline)return;
 const a=await launch();try{
  const {d,w,run,card}=a;
  await until(()=>card('giftA')&&run('!PRODUCTS_LOADING'),'duplicate fixture');
  // Fallback shelf picks the first available products, so giftA appears twice.
  const shelf=d.querySelector('#kgShelf a.kgTile[href*="product=giftA"]'),list=card('giftA');
  assert(shelf&&list);assert(!d.getElementById('kgShelf').hidden);
  // Even a pointer activation without focus must record the actual origin.
  shelf.focus();list.click();await until(()=>a.view()==='item-detail','list activation');
  d.getElementById('btnBack').click();await until(()=>a.view()==='catalog'&&d.activeElement===card('giftA'),'list restored');
  card('giftA').focus();d.querySelector('#kgShelf a.kgTile[href*="product=giftA"]').click();await until(()=>a.view()==='item-detail','shelf activation');
  d.getElementById('btnBack').click();await until(()=>a.view()==='catalog'&&d.activeElement===d.querySelector('#kgShelf a.kgTile[href*="product=giftA"]'),'shelf restored');
 }finally{a.close();}
}
async function benchmark(){
 const a=await launch({setup:({rows})=>{for(let i=3;i<26;i++)rows.push({...rows[0],id:'fixture'+i,title:'Test item '+i,sort_order:i+10});}});
 try{
  const {d,w,run,card}=a;
  await until(()=>card('giftA')&&run('!PRODUCTS_LOADING'),'load 25 cards');
  const times=[];let replaced=0;
  for(let i=0;i<9;i++){
   const before=[...d.querySelectorAll('#catalogList .prod-row')];
   run('window.returnSnapshot=catalogSnapshot()');
   before[0].click();
   await until(()=>a.view()==='item-detail','large fixture open');
   const stamp=performance.now();run("catalogRouteApplying=true;try{catalogRestore(window.returnSnapshot)}finally{catalogRouteApplying=false}");
   times.push(performance.now()-stamp);
   replaced+=before.filter(row=>!row.isConnected).length;
  }
  times.sort((a,b)=>a-b);console.log(baseline?'baseline':'candidate',source?'sources':'bundle','25-card sync restore ms',times.map(v=>v.toFixed(2)),'median',times[4].toFixed(2),'replaced rows',replaced);
  assert.equal(replaced,baseline?25*9:0);
 }finally{a.close();}
}
async function telegram(){
 const a=await launch({desktop:false,env:'tg'});const {d,run}=a;
 try{
  await until(()=>run('!PRODUCTS_LOADING')&&d.querySelector('#catalogHub .hub-card'),'Telegram hub');
  run("selectCatalogSection('topup')");
  const first=d.querySelector('#catalogList button.prod-row');assert(first);first.click();await until(()=>a.view()==='item-detail','Telegram card');
  d.getElementById('btnBack').click();await until(()=>a.view()==='catalog','Telegram back');
  assert.equal(d.querySelector('#catalogList button.prod-row'),first);
  first.click();run("goTab('catalog')");assert.equal(d.querySelector('#catalogList button.prod-row'),first);
 }finally{a.close();}
}
(async()=>{await scenarios();await freshness();await duplicateFocus();await benchmark();await telegram();console.log('PASS Back/Forward, focus/scroll/filter, source/account fallback, Telegram unchanged')})().catch(e=>{console.error(e);process.exitCode=1});
