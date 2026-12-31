/* ПК (≥860px, сайт): шапка товара переезжает в правую карточку «Ваш заказ»; регион остаётся сверху слева */
(function(){
  var mq = window.matchMedia('(min-width:860px)');
  function place(){
    ['item','premium','rate'].forEach(rvPlaceReviews);
    var h = document.getElementById('itemHeader'); if(!h) return;
    var view = h.closest('.view[data-view="item-detail"]') || document.querySelector('.view[data-view="item-detail"]');
    var card = view && view.querySelector('.buy-card'); if(!card) return;
    var desk = mq.matches && document.documentElement.classList.contains('web');
    if(desk){ if(h.parentNode !== card) card.insertBefore(h, card.firstChild); }
    else if(h.parentNode === card){ var w = view.querySelector(':scope > .rvTime') || view.querySelector('#itemInfo'); view.insertBefore(h, w); }
  }
  place();
  if(mq.addEventListener) mq.addEventListener('change', place); else mq.addListener(place);
  window.addEventListener('load', place);
})();

document.addEventListener('DOMContentLoaded',()=>{
 if(typeof MutationObserver==='undefined'||typeof matchMedia==='undefined'||!document.getElementById('subHeader'))return;
(()=>{
const head=document.querySelector('#subHeader'),hero=document.createElement('div');
const names={'guide-detail':'Инструкция','offer-detail':'Услуга','item-detail':'Товар','rate-product':'Пополнение','premium-product':'Подписка'};
const side=matchMedia('(min-width:860px)');
hero.className='kgHero';
for(const v of document.querySelectorAll('.view')){
 if(!names[v.dataset.view])continue;
 v.classList.add('kgDetail');
 const offer=v.dataset.view==='offer-detail';
 if(!offer&&v.dataset.view!=='guide-detail')continue;
 const panel=document.createElement('aside');panel.className='kgSide';
 const nodes=[v.querySelector('.detail-hero'),...v.querySelectorAll(offer?'#offerOrderBtn,#offerBackBtn':'#guideBuyBtn,#guideAskBtn')],anchors=nodes.map(x=>{const marker=document.createComment('summary');x.before(marker);return marker});
 const arrange=()=>{if(side.matches && document.documentElement.classList.contains('web')){v.append(panel);panel.append(...nodes)}else{nodes.forEach((x,i)=>anchors[i].after(x));panel.remove()}};
 arrange();side.addEventListener?.('change',arrange);
}
function update(){
const a=document.querySelector('.view.active'),kind=a?.dataset.view;
head.classList.toggle('kgPage',!!names[kind]);hero.remove();
if(!names[kind])return;
const item=kind==='item-detail',detail=kind==='offer-detail'||kind==='guide-detail',row=detail?null:kg.rows.get(item?state.currentListItem?.id:state.currentCategory);
const source=a.querySelector('.detail-hero img,.detail-hero svg,#itemGlyph img,#itemGlyph svg');
const label=document.createElement('div'),title=document.createElement('b'),hint=document.createElement('small');
title.textContent=(item?document.querySelector('#itemTitle').textContent:a.querySelector('.detail-hero h2')?.textContent)||row?.title||document.querySelector('#subHeaderTitle').textContent;
hint.textContent=(item?document.querySelector('#itemSubtitle').textContent:'')||row?.sub||names[kind];
const stats=kg.stats.get(row?.id);
if(stats?.votes>0 && stats.rating){const score=document.createElement('span');score.className='heroRating';score.textContent='  ★ '+Number(stats.rating).toLocaleString('ru-RU');hint.append(score)}
label.append(title,hint);
const src=row?.image_url||source?.getAttribute('src');
hero.replaceChildren();
let url;
try{if(src)url=new URL(kgCoverUrl(src),document.baseURI)}catch{}
if(url && ['https:','http:'].includes(url.protocol)){
 const pic=new Image();
 pic.alt='';pic.onerror=()=>{if(pic.src===url.href)pic.remove()};pic.src=url.href;
 hero.append(pic);head.style.setProperty('--cover','url('+JSON.stringify(url.href)+')');
}
else{head.style.setProperty('--cover','radial-gradient(circle at center,#3f72ce,transparent 68%)');if(source?.tagName.toLowerCase()==='svg')hero.append(source.cloneNode(true))}
hero.append(label);head.append(hero);
}
const watch=new MutationObserver(update);
document.querySelectorAll('.view').forEach(v=>watch.observe(v,{attributes:true,attributeFilter:['class']}));
for(const id of ['itemTitle','subHeaderTitle','guideTitle','offerTitle'])watch.observe(document.getElementById(id),{childList:true,subtree:true,characterData:true});
update();
})();
 if(typeof ResizeObserver==='undefined')return;
(()=>{
const bar=document.getElementById('tabbar'),glide=document.createElement('span'),reduce=matchMedia('(prefers-reduced-motion:reduce)');
glide.className='a9Glide';glide.setAttribute('aria-hidden','true');bar.prepend(glide);
let last;
function place(move){
 const tab=bar.querySelector('.tab.active'),target=document.documentElement.classList.contains("web")&&matchMedia('(min-width:860px)').matches?tab:tab?.querySelector('.ic');
 if(!target?.offsetWidth||reduce.matches){bar.classList.remove('a9Ready');last=null;return}
 const b=bar.getBoundingClientRect(),r=target.getBoundingClientRect(),x=r.left-b.left-bar.clientLeft,y=r.top-b.top-bar.clientTop;
 glide.style.transition=move&&last&&last!==tab?'transform 280ms cubic-bezier(.22,.82,.22,1),width 280ms ease':'none';
 Object.assign(glide.style,{width:r.width+'px',height:r.height+'px',transform:'translate3d('+x+'px,'+y+'px,0)'});
 bar.classList.add('a9Ready');last=tab;
}
const watch=new MutationObserver(()=>place(true)),resize=new ResizeObserver(()=>place(false));
bar.querySelectorAll('.tab').forEach(t=>{watch.observe(t,{attributes:true,attributeFilter:['class']});resize.observe(t)});
resize.observe(bar);reduce.addEventListener?.('change',()=>place(false));place(false);
document.addEventListener('click',e=>{
 const btn=e.target.closest('.homeLike');
 if(!btn||reduce.matches||btn.getAttribute('aria-pressed')==='true')return;
 requestAnimationFrame(()=>{if(btn.getAttribute('aria-pressed')==='true'){btn.classList.add('a9Liked');setTimeout(()=>btn.classList.remove('a9Liked'),450)}});
},true);
})();
(()=>{
const shelf=document.querySelector('#kgShelf'),desktop=matchMedia('(min-width:860px)'),motion=matchMedia('(prefers-reduced-motion:reduce)');
let disconnect=()=>{};
function attach(){
 disconnect();
 const strip=shelf.querySelector('.kgStrip'),tabs=shelf.querySelector('.kgTabs');
 if(!strip||!tabs?.querySelector('[data-group][aria-pressed=true]'))return;
 strip.classList.add('a9Popular');
 if(!desktop.matches||!document.documentElement.classList.contains('web'))return;
 strip.classList.add('a9Rail');
 if(strip.children.length<=4)return;
 const controls=document.createElement('span');controls.className='a9Buttons';
 strip.id='a9PopularRow';let goal=0;
 const step=()=>strip.children[1].getBoundingClientRect().left-strip.children[0].getBoundingClientRect().left;
 const max=()=>strip.scrollWidth-strip.clientWidth;
 for(const dir of [-1,1]){
 const btn=document.createElement('button');btn.type='button';btn.setAttribute('aria-controls',strip.id);btn.setAttribute('aria-label',dir<0?'Предыдущий товар':'Следующий товар');
 btn.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="'+(dir<0?'M15 5l-7 7 7 7':'M9 5l7 7-7 7')+'"/></svg>';
 btn.onclick=()=>{goal=Math.max(0,Math.min(max(),goal+dir*step()));strip.scrollTo({left:goal,behavior:motion.matches?'instant':'smooth'})};
 controls.append(btn)}
 tabs.append(controls);
 const sync=()=>{controls.hidden=max()<2;controls.firstChild.disabled=strip.scrollLeft<1;controls.lastChild.disabled=strip.scrollLeft>=max()-1};
 const settle=()=>{goal=strip.scrollLeft;sync()};
 strip.addEventListener('scroll',sync,{passive:true});strip.addEventListener('scrollend',settle);
 const ro=new ResizeObserver(settle);ro.observe(strip);settle();
 disconnect=()=>{ro.disconnect();strip.removeEventListener('scroll',sync);strip.removeEventListener('scrollend',settle);controls.remove();strip.classList.remove('a9Rail');disconnect=()=>{}};
}
new MutationObserver(attach).observe(shelf,{childList:true});
desktop.addEventListener?.('change',attach);attach();
})();
});
