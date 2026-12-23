const kgBy=id=>document.getElementById(id);
const kgId=e=>e.itemId||e.key;
const kg={statsReady:false,stats:new Map(), rows:new Map(), loyalty:null, enabled:false, tab:'', sig:'',loaded:0};
function kgRating(id){
 const s=kg.stats.get(id);
 return s?.votes>0?'★ '+Number(s.rating).toFixed(1).replace('.',',')+' · '+s.votes:'';
}
const KG_STATS_KEY = 'kg_storefront_v1';
function readShelfStats(){
 try{
  const cached=JSON.parse(localStorage.getItem(KG_STATS_KEY));
  if(catalogCacheFresh(cached?.at) && Array.isArray(cached.rows) &&
     cached.rows.every(row=>typeof row?.pid==='string')) return cached.rows;
 }catch{}
 return null;
}
async function kgStats(force=false){
 if(!supabaseClient){kg.statsReady=true;kgShelf();return}
 try{
  const cached=force ? null : readShelfStats();
  const {data,error}=cached ? {data:cached} : await Promise.race([
   supabaseClient.rpc('kg_storefront'),
   sleepMs(8000).then(()=>({error:true}))
  ]);
  if(error||!Array.isArray(data))return;
  kg.stats=new Map(data.map(x=>[x.pid,x]));
  if(!cached){
   try{localStorage.setItem(KG_STATS_KEY,JSON.stringify({at:Date.now(),rows:data}))}catch{}
  }
  if(catalogHasQuery()||state.catalogSection)renderCatalogList();
  const active=document.querySelector('.view.active')?.dataset.view;
  const prefix={'rate-product':'rate','premium-product':'premium','item-detail':'item'}[active];
  if(prefix)kgTime(prefix);
  document.querySelectorAll('[data-kg-stars]').forEach(n=>n.innerHTML=rvScore(n.dataset.kgStars));
  if(active==='reviews')rvRender();
 }catch(e){console.warn('Нет статистики витрины',e)}
 finally{kg.statsReady=true;kgShelf()}
}
function kgDiscount(e){
 const id=kgId(e), cfg=productCfgById(id), sale=catalogItemSale(e);
 if(!cfg)return 0;
 const pct=(old,now)=>now>0&&old>now?Math.min(99,Math.round(100*(1-now/old))):0;
 if(sale)return pct(sale.oldPrice,catalogItemPrice(e));
 const offers=catalogOfferMap(id)||{};
 return Math.max(0,...(cfg.variants||cfg.plans||[]).map((v,i)=>offers[i]?.length||isOutOfStock(cfg.stockInfo,i)?0:pct(v.old_price,variantPrice(v))));
}
function kgShelf(){
 const box=kgBy('kgShelf');
 const web=document.documentElement.classList.contains('web')&&matchMedia('(min-width:860px)').matches;
 box.hidden=true;
 if(catalogHasQuery()||(state.catalogSection&&(!web||state.catalogSection!=='topup'||state.catalogCategory!=='all'))||!CATALOG_SECTIONS.some(s=>s.id==='topup'))return;
 const all=CATALOG_ITEMS.filter(e=>!LINKED_PRODUCT_IDS.has(kgId(e))&&!catalogEntryOut(e));
 if(!kg.statsReady){
  if(all.length){
   box.hidden=false;
   box.setAttribute('aria-busy','true');
   box.innerHTML='<div class="kgWaiting" role="status">Загружаем подборки…</div>';
   kg.sig='';
  }
  return;
 }
 box.removeAttribute('aria-busy');
 const seen=new Map(all.map(x=>[kgId(x),x]));
 const recent=[...new Set(state.orders.filter(o=>o.status==='completed').map(o=>o.productId))].map(id=>seen.get(id)).filter(Boolean);
 const count=e=>Number(kg.stats.get(kgId(e))?.popularity)||0;
 const popular=all.filter(count).sort((a,b)=>count(b)-count(a));
 const sale=all.filter(kgDiscount).sort((a,b)=>kgDiscount(b)-kgDiscount(a));
 const groups=[['Популярное',popular],['Акции',sale],['Вы покупали ранее',recent]].filter(x=>x[1].length);
 if(!groups.length&&all.length)groups.push(['Подборка магазина',all]);
 if(!groups.length)return;
 const [active,items]=groups.find(x=>x[0]===kg.tab)||groups[0];
 box.hidden=false;
 const shown=items.slice(0,10);
 const markup='<div class="kgTabs">'+groups.map(([title])=>'<button type="button" aria-pressed="'+(title===active)+'">'+title+'</button>').join('')+'</div><div class="kgStrip">'+shown.map((e,i)=>{
  const pct=kgDiscount(e), stars=kgRating(kgId(e));
  const tag=active==='Акции'?(catalogItemSale(e)?'−':'до −')+pct+'%':active==='Популярное'?'№ '+(i+1):'';
  const href=catalogWebRouting()?catalogLink('product',kgId(e)):'';
  return (href?'<a class="kgTile" href="'+escapeHtml(href)+'">':'<button class="kgTile" type="button">')+tileHtml(e.glyph,e.imageUrl,['blue','green','gold'][i%3],40)+(tag?'<em>'+tag+'</em>':'')+'<b>'+escapeHtml(e.title)+'</b><span>'+escapeHtml(catalogItemPriceLabel(e))+'</span>'+(stars?'<small>'+stars.split(' ·')[0]+'</small>':'')+(href?'</a>':'</button>');
 }).join('')+'</div>';
 const sig=JSON.stringify(shown.map(kgId))+markup;
 if(sig===kg.sig)return;
 kg.sig=sig;box.innerHTML=markup;
 box.querySelectorAll('.kgTabs button').forEach(b=>b.onclick=()=>{kg.tab=b.textContent;kgShelf()});
 box.querySelectorAll('.kgTile').forEach((b,i)=>b.onclick=e=>catalogEntryClick(e,b.getAttribute('href'),()=>openCatalogItem(shown[i])));
}
function kgProgress(){
 const box=kgBy('kgProgress'), l=kg.loyalty;
 box.hidden=!l;
 if(!l)return;
 const paid=Number(l.spent),next=paid<50?50:paid<150?150:0;
 const percent=paid<50?paid:Math.min(100,50+(paid-50)/2);
 box.innerHTML='<div><b>'+String(l.rate).replace('.',',')+'% кешбэка</b><span>Покупки на '+rub(paid)+'</span></div><div class="kgTrack"><i style="width:'+percent+'%"></i></div><div><span>1% · 0 $</span><span>1,5% · 50 $</span><span>2% · 150 $</span></div><p>'+(next?'До '+(next===50?'1,5':'2')+'% осталось '+rub(Math.ceil((next-paid)*100-1e-7)/100):'У вас максимальный кешбэк')+'</p><details><summary>Как начисляются KCoin</summary>Уровень зависит от выполненных покупок за всё время без возвратов и части, оплаченной KCoin. Новая ставка действует со следующей покупки. Кешбэк начисляется за полные доллары и округляется до 0,01 KC.</details>';
}
function kgEta(id){
 return Number(kg.stats.get(id)?.minutes)||Number(kg.rows.get(id)?.processing_minutes)||ORDER_ETA_DEFAULT_MIN;
}
function kgTime(prefix){
 const el=kgBy(prefix+'Time');
 if(!el)return;
 const id=prefix==='item'?state.currentListItem?.id:state.currentCategory;
 const cfg=productCfgById(id);
 if(!cfg)return;
 const offer=prefix==='item'?selectedOffer(cfg):prefix==='premium'&&state.premiumSelected!=null?premiumSelectedOffer(cfg):null;
 const label=offer?.sec>0?'Около '+(offer.sec<60?Math.ceil(offer.sec)+' с':fmtEtaMinutes(Math.ceil(offer.sec/60))):'Обычно до '+fmtEtaMinutes(kgEta(id));
 el.textContent=label;
 return label;
}
