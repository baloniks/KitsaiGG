const rvSvg=(path,size=18)=>`<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${path}</svg>`;
const rvStar=rvSvg('<path fill="currentColor" stroke-width="1.1" d="M12 2.1l3 6.4 7 .9-5.1 4.9 1.3 7-6.2-3.4-6.2 3.4 1.3-7-5.1-4.9 7-.9z"/>',20);
const rvCheck=rvSvg('<circle cx="12" cy="12" r="9"/><path d="m8 12 2.7 2.7L16 9"/>',15);
const rvDown='<span class="rvDown">'+rvSvg('<path d="m6 9 6 6 6-6"/>')+'</span>';
const rvClock=rvSvg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',17);
function rvCount(n){
 const suffix=n%100>=11&&n%100<=14?'ов':n%10===1?'':n%10>=2&&n%10<=4?'а':'ов';
 return n.toLocaleString('ru-RU')+' отзыв'+suffix;
}
function rvScore(id){
 const s=kg.stats.get(id);
 return s?.votes>0?'<b>'+rvStar+Number(s.rating).toFixed(1).replace('.',',')+'</b><small>'+rvCount(Number(s.votes))+'</small>':'<b>Отзывы</b><small>Пока нет оценок</small>';
}
// Только публичные страницы отзывов. Данные не сохраняются на диске.
const rvPages = new Map();
let rvLegacyAt = null;
async function rvFetchPage(args){
 const age = Date.now() - rvLegacyAt;
 const legacy = rvLegacyAt!==null && age>=0 && age<300000;
 if(!legacy){
  const result = await supabaseClient.rpc('kg_comments_v2',args);
  if(!['PGRST202','42883'].includes(result.error?.code)) return result;
 }
 try{
  const result = await supabaseClient.rpc('kg_comments',args);
  if(result.error || !Array.isArray(result.data)) rvLegacyAt=null;
  else if(!legacy) rvLegacyAt=Date.now();
  return result;
 }catch(e){rvLegacyAt=null;throw e}
}
function rvReadPage(id,offset){
 const key=JSON.stringify([id,offset]), now=Date.now();
 for(const [k,entry] of rvPages){
  if(entry.at!==null && (now<entry.at || now-entry.at>=60000)) rvPages.delete(k);
 }
 if(rvPages.has(key))return rvPages.get(key).promise;
 const entry={at:null};
 entry.promise=rvFetchPage({pid:id,skip_count:offset}).then(result=>{
  if(result.error || !Array.isArray(result.data))throw Error('reviews_unavailable');
  entry.at=Date.now();
  return result.data;
 }).catch(e=>{
  if(rvPages.get(key)===entry)rvPages.delete(key);
  throw e;
 });
 if(rvPages.size>=40)rvPages.delete(rvPages.keys().next().value);
 rvPages.set(key,entry);
 return entry.promise;
}
function rvList(details,id){
 const list=details.querySelector('.kgComments');
 let offset=0,loading=false;
 async function read(){
  if(loading)return;
  loading=true;
  list.querySelector('button')?.remove();
  const info=document.createElement('div');info.className='rvStatus';list.append(info);info.textContent='Загружаем отзывы…';
  let failed=false;
  try{
   const data=await rvReadPage(id,offset);
   if(!list.contains(info))return;
   info.remove();
   if(!offset&&!data.length)list.innerHTML='<div class="rvStatus"><strong>Здесь появится первый отзыв</strong>После выполнения заказа оценку можно оставить в чеке.</div>';
   if(!offset&&data.length){
    const stats=kg.stats.get(id);
    if(stats?.votes){
     const summary=document.createElement('div');
     summary.className='rvSummary';
     summary.innerHTML=`<strong>${Number(stats.rating).toFixed(1).replace('.',',')}</strong><div>${rvStars(stats.rating)}<small>${rvCount(Number(stats.votes))}</small></div>`;
     list.append(summary);
    }
   }
   data.forEach(r=>{
    const article=document.createElement('article');
    const date=new Date(r.day+'T00:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'numeric'});
    const name=r.public_label||'Покупатель';
    article.innerHTML=`<div class="rvByline">${rvAvatar(name)}<div><bdi>${escapeHtml(name)}</bdi>${rvStars(r.stars)}</div><time>${date}</time></div>${r.body?'<p>'+escapeHtml(r.body)+'</p>':''}<div class="rvVerified">${rvCheck}Покупка подтверждена</div>`;
    list.append(article);
   });
   offset+=data.length;
   if(data.length<5||offset>=Number(kg.stats.get(id)?.votes??Infinity))return;
  }catch{if(!list.contains(info))return;failed=true;info.textContent='Не удалось загрузить отзывы.'}
  finally{loading=false}
  const more=document.createElement('button');more.type='button';more.textContent=failed?'Повторить':'Показать ещё';more.onclick=()=>{info.remove();read()};list.append(more);
 }
 details.ontoggle=()=>{if(details.open&&!list.childNodes.length)read()};
}
function rvGuideInfo(g){
 const box=kgBy('guideInfo');
 box.hidden=!g?.productId;
 if(box.hidden){box.replaceChildren();return}
 const id=g.productId;
 box.innerHTML=`<details><summary><span class="rvScore" data-kg-stars="${escapeHtml(id)}">${rvScore(id)}</span><span>Отзывы об инструкции</span>${rvDown}</summary><div class="kgComments" aria-live="polite"></div></details><div id="guideRate" hidden></div>`;
 rvList(box.firstChild,id);
 rvGuidePrompt();
}
function rvGuideOrder(id,orders){
 return id ? orders.find(o=>o.productId===id&&o.status==='completed'&&!o.reviewed) : undefined;
}
function rvGuidePrompt(){
 const rate=kgBy('guideRate'), id=state.currentGuide?.productId;
 if(!rate||!id)return;
 const order=rvGuideOrder(id,state.orders);
 rate.hidden=!order||!kg.enabled;
 if(rate.hidden){rate.replaceChildren();return}
 rate.innerHTML='<b>Как вам инструкция?</b><div class="rvRate"></div>';
 rvPrompt(rate.querySelector('.rvRate'),order);
}
function rvRender(){
 const out=kgBy('rvProducts');
 const rows=new Map(kg.rows);
 for(const g of GUIDES)if(g.productId)rows.set(g.productId,{title:g.title,glyph:g.glyph,image_url:g.imageUrl});
 const products=[...kg.stats.entries()].filter(([id,s])=>s.votes>0&&rows.has(id)).sort((a,b)=>b[1].votes-a[1].votes);
 out.replaceChildren();
 if(!products.length){
  out.innerHTML='<div class="rvStatus"><strong>Пока нет отзывов о товарах</strong>После покупки можно оставить отзыв в чеке заказа.</div>';
  return;
 }
 for(const [id] of products){
  const item=rows.get(id),d=document.createElement('details');
  d.className='rvProduct';
  d.innerHTML=`<summary>${tileHtml(item.glyph,item.image_url,'blue',40)}<span class="rvName">${escapeHtml(item.title)}</span><span class="rvScore">${rvScore(id)}</span>${rvDown}</summary><div class="kgComments" aria-live="polite"></div>`;
  out.append(d);rvList(d,id);
 }
}
function rvOpen(){
 if(state.navStack.at(-1)!=='reviews')pushView('reviews',{sub:true,title:'Отзывы'});
 rvRender();
 if(!kg.stats.size)kgStats();
}

function kgProduct(prefix,id,cfg){
 const box=kgBy(prefix+'Info'), gift=kgBy(prefix+'Gift');
 const oldTime=kgBy(prefix+'Time')?.closest('.rvTime');
 if(oldTime&&!box.contains(oldTime))box.append(oldTime);
 const canGift=cfg.needsField&&cfg.usernameFormat.includes('telegram');
 gift.hidden=!canGift||!kg.enabled;
 const check=gift.querySelector('input'), field=kgBy(prefix+'Username');
 check.checked=false;
 check.onchange=()=>{
  field.value='';field.dispatchEvent(new Event('input',{bubbles:true}));field.focus();
 };
 box.innerHTML=`<details><summary><span class="rvScore" data-kg-stars="${escapeHtml(id)}">${rvScore(id)}</span><span class="rvTime"><b>${rvClock}<span id="${prefix}Time"></span></b><small>Время выполнения</small></span>${rvDown}</summary><div class="kgComments" aria-live="polite"></div></details>`;
 kgTime(prefix);
 rvList(box.firstChild,id);
 rvPlaceReviews(prefix);
}

// На телефоне отзывы раскрываются под покупкой, срок остаётся у названия.
function rvPlaceReviews(prefix){
 const box=kgBy(prefix+'Info'), view=box?.closest('.view');
 const card=view?.querySelector('.buy-card');
 if(!card||!box.firstElementChild)return;
 const mobile=!document.documentElement.classList.contains('web')||!matchMedia('(min-width:860px)').matches;
 const time=kgBy(prefix+'Time')?.closest('.rvTime');
 const warning=kgBy(prefix+'Warning');
 if(!time||!warning)return;
 if(mobile){
  if(time.parentNode!==view)warning.before(time);
  if(box.previousElementSibling!==card)card.after(box);
 }else{
  box.querySelector('.rvDown').before(time);
  warning.before(box);
 }
}
function rvStars(score){
 const stars=[1,2,3,4,5].map(n=>'<i class="'+(n<=Math.round(score)?'lit':'')+'">'+rvStar+'</i>').join('');
 return `<span class="rvFive" role="img" aria-label="${Number(score)} из 5">${stars}</span>`;
}
function rvAvatar(name){
 const color=['#274a8f','#654891','#236562','#914b44'][name.codePointAt(0)%4];
 return `<span class="rvAvatar" style="background:${color}" aria-hidden="true">${escapeHtml(Array.from(name)[0].toUpperCase())}</span>`;
}
function rvPicker(el,choose){
 el.innerHTML='<div class="rvPicker" role="group" aria-label="Оценка товара">'+[1,2,3,4,5].map(i=>
  `<button type="button" aria-label="${i} из 5" aria-pressed="false">${rvStar}</button>`).join('')+'</div>';
 const buttons=el.querySelectorAll('button');
 function paint(n){
  buttons.forEach((b,i)=>{b.classList.toggle('lit',i<n);b.setAttribute('aria-pressed',String(i+1===n))});
 }
 buttons.forEach((b,i)=>b.onclick=()=>choose(i+1));
 return paint;
}
function rvPrompt(el,o){
 rvPicker(el,score=>rvCompose(o,score));
}
function kgReview(o){
 const box=kgBy('kgReview');
 box.hidden=!(o.status==='completed'&&o.productId&&kg.enabled);
 if(box.hidden)return;
 if(o.reviewed){box.innerHTML='<div class="rvDone" role="status">'+rvCheck+'Спасибо за вашу оценку!</div>';return}
 box.innerHTML='<b>Как прошла покупка?</b><div class="rvRate"></div>';
 rvPrompt(box.querySelector('.rvRate'),o);
}
function rvSignature(names,hidden){
 return !hidden && names?.full ? {name_mode:'full',preview:names.full} : {};
}
async function rvCompose(order,start){
 if(order.reviewed||kgBy('rvDialog'))return;
 const modal=document.createElement('dialog');
 modal.id='rvDialog';
 modal.setAttribute('aria-labelledby','rvTitle');
 modal.innerHTML=`<div class="rvPane">
  <button type="button" class="rvClose" aria-label="Закрыть">${rvSvg('<path d="m6 6 12 12M18 6 6 18"/>')}</button>
  <h2 id="rvTitle">Ваш отзыв</h2><div class="rvItem">${escapeHtml(order.title)}</div>
  <div class="rvControls"></div><div class="rvChoice" aria-live="polite"></div>
  <label class="rvText"><textarea maxlength="500" aria-label="Текст отзыва" placeholder="Поделитесь впечатлениями (необязательно)"></textarea><span>0 / 500</span></label>
  <label class="rvPrivacy"><span class="rvBadge"></span><span class="rvCopy"><b>Скрыть ник</b><small aria-live="polite"></small></span><input type="checkbox" role="switch" aria-label="Скрыть ник"></label>
  <div role="status" class="rvMessage"></div>
  <button type="button" class="rvSubmit" disabled>Опубликовать отзыв</button>
 </div>`;
 document.body.append(modal);
 const $=q=>modal.querySelector(q);
 const input=$('textarea'),hide=$('input'),post=$('.rvSubmit'),message=$('.rvMessage');
 let score=start,names=null,label='Покупатель',sending=false;
 const paint=rvPicker($('.rvControls'),select);
 function select(n){
  score=n;paint(n);
  $('.rvChoice').textContent=['Очень плохо','Плохо','Нормально','Хорошо','Отлично'][n-1];
 }
 select(start);
 input.oninput=()=>$('.rvText span').textContent=input.value.length+' / 500';
 function preview(){
  label=rvSignature(names,hide.checked).preview;
  label=label||'Покупатель';
  $('.rvBadge').innerHTML=rvAvatar(label);
  $('.rvCopy small').textContent='Другие увидят '+label;
  $('.rvCopy b').textContent=names?.full?'Скрыть ник':'Без имени';
  hide.disabled=!names?.full;
  hide.hidden=!names?.full;
 }
 hide.onchange=preview;
 hide.disabled=true;
 $('.rvCopy small').textContent='Загружаем подпись…';
 const close=()=>{if(!sending)modal.close()};
 $('.rvClose').onclick=close;
 modal.oncancel=e=>{if(sending)e.preventDefault()};
 modal.onclick=e=>{if(e.target===modal)close()};
 modal.onclose=()=>modal.remove();
 modal.showModal();
 try{
  if(kg.reviewNames){
   const {data}=await invokeFast('get-orders',{body:{action:'review_preview',init_data:await waitForTelegramInitData()}});
   names=data?.names||null;
  }
 }catch{ /* При недоступном профиле разрешаем только отзыв без подписи. */ }
 if(!modal.open)return;
 preview();post.disabled=false;
 post.onclick=async()=>{
  if(sending)return;
  sending=true;message.textContent='';
  const buttons=modal.querySelectorAll('button,input,textarea');
  buttons.forEach(el=>el.disabled=true);post.textContent='Публикуем…';
  const payload={action:'review',order_id:order.id,stars:score,body:input.value.trim()};
  Object.assign(payload,rvSignature(names,hide.checked));
  try{
   const {data,error}=await invokeFast('get-orders',{body:{...payload,init_data:await waitForTelegramInitData()}});
   if(error||!data?.saved){
    message.textContent=data?.error==='name_changed'?'Ник изменился. Откройте форму заново.':data?.error==='not_eligible'?'Этот заказ уже оценён или недоступен.':'Не удалось отправить отзыв. Повторите позже.';
    return;
   }
   rvPages.clear(); // После публикации меняются и первая страница, и смещения следующих.
   order.reviewed=true;
   const current=state.orders.find(o=>o.id===order.id);
   if(current)current.reviewed=true;
   modal.close();
   if(state.currentOrderId===order.id)kgReview(order);
   renderReviewBanner();
   rvGuidePrompt();
   document.querySelectorAll('.kgInfo details').forEach(d=>{if(d.querySelector('[data-kg-stars]')?.dataset.kgStars===order.productId){
    d.open=false;d.querySelector('.kgComments').replaceChildren();rvList(d,order.productId);
   }});
   showToast('Спасибо за отзыв!');
   kgStats(true);
  }catch{message.textContent='Нет связи. Попробуйте ещё раз.'}
  finally{
   sending=false;buttons.forEach(el=>el.disabled=false);
   hide.disabled=!names?.full;post.textContent='Опубликовать отзыв';
  }
 };
}
