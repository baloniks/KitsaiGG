// Public storefront routes for GitHub Pages (no server rewrite). Telegram keeps
// its existing navigation/launch data. A copied link contains only the item ID.
const catalogRouteKinds=['product','guide','offer'];
let catalogRouteApplying=false, catalogRouteStarted=false, catalogRouteWaiting=null;
let catalogOriginControl=null;
function catalogWebRouting(){
  return !!(window.history && document.documentElement.classList.contains('web') &&
    !window.Telegram?.WebApp?.initData && !/[#&](tgWebAppData|access_token|refresh_token|type=recovery)/i.test(location.hash||'') &&
    !new URLSearchParams(location.search).has('inv'));
}
function catalogLink(kind,id){
  if(!catalogRouteKinds.includes(kind) || id==null || id==='')return '';
  return (location.pathname||'/')+'?'+new URLSearchParams({[kind]:String(id)});
}
function catalogLocation(){
  if(!catalogWebRouting())return null;
  const q=new URLSearchParams(location.search);
  for(const kind of catalogRouteKinds)if(q.get(kind))return {kind,id:q.get(kind)};
  return null;
}
function catalogCardForView(view){
  if(view==='item-detail')return {kind:'product',id:state.currentListItem?.id};
  if(view==='rate-product'||view==='premium-product')return {kind:'product',id:state.currentCategory};
  if(view==='guide-detail')return {kind:'guide',id:state.currentGuide?.id};
  if(view==='offer-detail')return {kind:'offer',id:state.currentOffer?.id};
  return null;
}
function catalogSnapshot(){
  return {query:state.catalogQuery,section:state.catalogSection,category:state.catalogCategory,
    sub:state.catalogSubcategory,prev:state.webPrevSection||null,
    scroll:window.scrollY||0, main:document.getElementById('main').scrollTop||0};
}
function catalogHistory(push,entry,url){
  try{history[push?'pushState':'replaceState']({...history.state,kgRoute:entry},'',url);}
  catch(_){/* Sandboxed WebViews can forbid the History API. In-app Back still works. */}
}
// Called before screen switching resets the scroll position.
function catalogRouteBefore(view){
  if(!catalogRouteStarted || catalogRouteApplying || !catalogWebRouting())return;
  const previous=document.querySelector('.view.active')?.dataset.view, old=history.state?.kgRoute;
  if(catalogRouteWaiting && view!=='catalog')catalogRouteWaiting=null;
  const card=catalogCardForView(view);
  if(card?.id!=null && card.id!==''){
    const url=catalogLink(card.kind,card.id);
    if(old?.type==='card' && old.url===url && previous===view)return;
    const base=location.pathname||'/';
    if(previous==='catalog')catalogHistory(false,{type:'catalog',snapshot:catalogSnapshot(),focus:url,focusZone:(catalogOriginControl||document.activeElement)?.closest('#kgShelf')?'shelf':'list'},base);
    else if(old?.type!=='card')return; // From a receipt/support keep its private in-app return stack.
    // Region changes replace the active product, matching switchRelatedItem().
    const replacing=previous && catalogCardForView(previous)?.kind==='product' && card.kind==='product' && old?.type==='card';
    catalogHistory(!replacing,{type:'card',url,back:replacing?old.back:true},url);
  }else if(old?.type==='card' && previous!==view){
    catalogHistory(true,view==='catalog'?{type:'catalog',snapshot:catalogSnapshot()}:{type:'other',screen:view},
      location.pathname||'/');
  }
}
function catalogRouteGoBack(){
  if(!catalogRouteStarted || catalogRouteApplying || !catalogWebRouting())return false;
  const current=history.state?.kgRoute, top=state.navStack.at(-1);
  if((current?.type==='card' && current.back && catalogCardForView(top)) ||
     (current?.type==='other' && current.screen===top && catalogCardForView(state.navStack.at(-2)))){
    history.back();return true;
  }
  // A copied URL has no previous shop page in this tab. In-app Back goes to
  // the catalog; the native Back button is intentionally left to the browser.
  if(current?.type==='card' && !current.back && catalogCardForView(top)){
    catalogHistory(false,{type:'catalog'},location.pathname||'/');
  }
  return false;
}
// A browser Back within this document can reuse the public catalog DOM if
// exactly the same data/filter revision was fully rendered. No cached HTML is
// persisted; this is only a reference to the current DOM's render state.
let catalogLastPaint=null,catalogPriceRevision=0;
function catalogGuestReuse(){
  return catalogWebRouting()&&window.__webUid===0&&!state.webLoggedIn&&!state.telegramId&&
    !state.orders.length&&!state.ordersLoaded&&!state.ordersLoading;
}
function catalogPaintState(){
  return [state.catalogQuery,state.catalogSection,state.catalogCategory,state.catalogSubcategory,
    state.webPrevSection||null,CATALOG_ITEMS,CATALOG_SECTIONS,CATALOG_CATEGORIES,CATALOG_SUBCATEGORIES,
    CATALOG_FILTERS,GUIDES,OFFERS,LINKED_PRODUCT_IDS,kg.stats,kg.statsReady,kg.sig,kg.tab,
    state.orders,catalogPriceRevision,ANTILOPAY_USD_RUB_RATE,window.matchMedia('(min-width:860px)').matches];
}
function rememberCatalogPaint(){
  catalogLastPaint=catalogGuestReuse()?{at:Date.now(),state:catalogPaintState()}:null;
}
function canReuseCatalogPaint(snapshot){
  if(!snapshot||!catalogLastPaint||!catalogGuestReuse()||PRODUCTS_LOADING||!PRODUCTS_LOADED)return false;
  const painted=catalogLastPaint,current=catalogPaintState();
  if(!current.every((value,i)=>value===painted.state[i]))return false;
  const now=Date.now();
  if(now<painted.at)return false;
  // Stock freshness can change without a network response when its 3h
  // lifetime expires. Fall back to the existing full renderer in that case.
  for(const row of kg.rows.values()){
    const expires=Date.parse(row.stock_info?.updated_at||'')+3*60*60*1000;
    if(expires>=painted.at&&expires<=now)return false;
  }
  return true;
}
window.addEventListener('pageshow',e=>{if(e.persisted)catalogLastPaint=null;});
window.addEventListener('pagehide',()=>{catalogLastPaint=null;});

function catalogRestore(snapshot,focus,focusZone){
  if(snapshot){
    state.catalogQuery=snapshot.query||'';state.catalogSection=snapshot.section||null;
    state.catalogCategory=snapshot.category||'all';state.catalogSubcategory=snapshot.sub||null;
    state.webPrevSection=snapshot.prev||null;
    for(const id of ['catalogSearch','webSearch']){const inp=document.getElementById(id);if(inp)inp.value=state.catalogQuery;}
    const clear=document.getElementById('catalogSearchClear');if(clear)clear.style.display=state.catalogQuery?'flex':'none';
    document.getElementById('webSearchBox')?.classList.toggle('has-q',!!state.catalogQuery);
  }
  goTab('catalog');if(!canReuseCatalogPaint(snapshot))renderCatalogView();
  const restore=()=>{
    if(document.querySelector('.view.active')?.dataset.view!=='catalog')return;
    if(focus){
      const list=[...document.querySelectorAll('#catalogList a.prod-row')];
      const shelf=document.getElementById('kgShelf');
      const recommendations=shelf&&!shelf.hidden?[...shelf.querySelectorAll('a.kgTile')]:[];
      const choices=focusZone==='shelf'?[...recommendations,...list]:[...list,...recommendations];
      choices.find(a=>a.getAttribute('href')===focus)?.focus({preventScroll:true});
    }
    if(snapshot){document.getElementById('main').scrollTop=snapshot.main||0;window.scrollTo(0,snapshot.scroll||0);}
  };
  restore();if(window.requestAnimationFrame)window.requestAnimationFrame(restore);
}
function catalogOpenLocation(final=false){
  if(!catalogRouteStarted || !catalogRouteWaiting || !catalogWebRouting())return;
  const {kind,id}=catalogRouteWaiting,now=catalogLocation();
  if(!now||now.kind!==kind||now.id!==id){catalogRouteWaiting=null;return;}
  const item=kind==='product'?Object.hasOwn(PRODUCTS_BY_ID,id)&&PRODUCTS_BY_ID[id]:
    (kind==='guide'?GUIDES:OFFERS).find(x=>String(x.id)===id);
  if(!item && !final)return;
  catalogRouteWaiting=null;catalogRouteApplying=true;
  try{
    if(!item){
      catalogHistory(false,{type:'catalog'},location.pathname||'/');
      catalogRestore(null);showToast('Карточка не найдена в каталоге.');return;
    }
    const url=catalogLink(kind,id);
    if(history.state?.kgRoute?.type!=='card')catalogHistory(false,{type:'card',url,back:false},url);
    // Rebuild just a public catalog/card stack. Never recreate a purchase from a URL.
    state.navStack=['catalog'];state.itemDetailStack=[];state.categoryStack=[];
    if(kind==='product')openCatalogItem(item);else if(kind==='guide')openGuide(item);else openOffer(item);
  }finally{catalogRouteApplying=false;}
}
function startCatalogRoutes(){
  if(!catalogWebRouting())return;
  catalogRouteStarted=true;catalogRouteWaiting=catalogLocation();
  window.addEventListener('popstate',()=>{
    if(!catalogWebRouting())return;
    const entry=history.state?.kgRoute;
    catalogRouteWaiting=catalogLocation();
    if(catalogRouteWaiting){catalogOpenLocation(PRODUCTS_LOADED);return;}
    if(!entry)return;
    catalogRouteApplying=true;
    try{
      // Never restore confidential, transient checkout state on Forward.
      catalogRestore(entry.type==='catalog'?entry.snapshot:null,entry.focus,entry.focusZone);
    }finally{catalogRouteApplying=false;}
  });
}
function catalogEntryClick(e,href,open){
  if(href&&(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0))return;
  e.preventDefault();
  const previous=catalogOriginControl;catalogOriginControl=e.currentTarget||null;
  try{open();}finally{catalogOriginControl=previous;}
}
function catalogEntryControl(kind,id,open){
  const href=catalogWebRouting()?catalogLink(kind,id):'';
  const node=document.createElement(href?'a':'button');
  if(href)node.setAttribute('href',href);else node.type='button';
  node.addEventListener('click',e=>catalogEntryClick(e,href,open));
  return node;
}
