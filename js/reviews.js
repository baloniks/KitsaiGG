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
   const {data,error}=await supabaseClient.rpc('kg_comments',{pid:id,skip_count:offset});
   if(error||!Array.isArray(data))throw Error();
   info.remove();
   if(!offset&&!data.length)list.innerHTML='<div class="rvStatus"><strong>Здесь появится первый отзыв</strong>После выполнения заказа оценку можно оставить в чеке.</div>';
   data.forEach(r=>{
    const article=document.createElement('article');
    const date=new Date(r.day+'T00:00:00').toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:'numeric'});
    article.innerHTML=`<div class="rvLine"><span class="rvFive" role="img" aria-label="${Number(r.stars)} из 5">${[1,2,3,4,5].map(i=>'<i class="'+(i<=r.stars?'lit':'')+'">'+rvStar+'</i>').join('')}</span><time>${date}</time></div>${r.body?'<p>'+escapeHtml(r.body)+'</p>':''}<div class="rvVerified">${rvCheck}Покупка подтверждена</div>`;
    list.append(article);
   });
   offset+=data.length;
   if(data.length<5||offset>=Number(kg.stats.get(id)?.votes??Infinity))return;
  }catch{failed=true;info.textContent='Не удалось загрузить отзывы.'}
  finally{loading=false}
  const more=document.createElement('button');more.type='button';more.textContent=failed?'Повторить':'Показать ещё';more.onclick=()=>{info.remove();read()};list.append(more);
 }
 details.ontoggle=()=>{if(details.open&&!list.childNodes.length)read()};
}
function rvRender(){
 const out=kgBy('rvProducts');
 const products=[...kg.stats.entries()].filter(([id,s])=>s.votes>0&&kg.rows.has(id)).sort((a,b)=>b[1].votes-a[1].votes);
 out.replaceChildren();
 if(!products.length){
  out.innerHTML='<div class="rvStatus"><strong>Пока нет отзывов о товарах</strong>После покупки можно оставить отзыв в чеке заказа.</div>';
  return;
 }
 for(const [id] of products){
  const item=kg.rows.get(id),d=document.createElement('details');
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
}
function rvDone(form){
 form.innerHTML='<div class="rvDone" role="status">'+rvCheck+'Спасибо за вашу оценку!</div>';
}
function kgReview(o){
 const form=kgBy('kgReview');
 form.hidden=!(o.status==='completed'&&o.productId&&kg.enabled);
 if(form.hidden)return;
 if(o.reviewed){rvDone(form);return}
 form.innerHTML=`<div class="rvFormTitle"><span class="rvEmblem">${rvStar}</span><b>Как вам товар?<small>${escapeHtml(o.title)}</small></b></div>
 <div class="kgStars" role="group" aria-label="Оценка товара">${[1,2,3,4,5].map(n=>'<button type="button" aria-pressed="false" aria-label="Оценка '+n+' из 5">'+rvStar+'</button>').join('')}</div>
 <div class="rvHint" aria-live="polite">Выберите оценку</div>
 <textarea maxlength="500" placeholder="Поделитесь впечатлениями (необязательно)" aria-label="Текст отзыва"></textarea>
 <div class="rvCaption"><p role="status">Отзыв публикуется без имени. Не указывайте личные данные.</p><span>0 / 500</span></div>
 <button type="button" class="kgPost" disabled>Опубликовать отзыв</button>`;
 const stars=form.querySelectorAll('.kgStars button'),post=form.querySelector('.kgPost'),msg=form.querySelector('p'),input=form.querySelector('textarea');
 input.oninput=()=>form.querySelector('.rvCaption span').textContent=input.value.length+' / 500';
 let score=0;
 stars.forEach((b,i)=>b.onclick=()=>{
  score=i+1;stars.forEach((a,j)=>{a.classList.toggle('on',j<=i);a.setAttribute('aria-pressed',j===i)});
  form.querySelector('.rvHint').textContent=['Очень плохо','Плохо','Нормально','Хорошо','Отлично'][i];
  post.disabled=false;
 });
 post.onclick=async()=>{
  post.disabled=true;input.disabled=true;post.textContent='Публикуем…';stars.forEach(b=>b.disabled=true);
  try{
   const body=form.querySelector('textarea').value.trim();
   const {data,error}=await invokeFast('get-orders',{body:{action:'review',init_data:await waitForTelegramInitData(),order_id:o.id,stars:score,body}});
   if(error||!data?.saved){
    msg.textContent=data?.error==='not_eligible'?'Заказ уже оценён или недоступен. Обновите заказы.':'Не удалось опубликовать. Повторите позже.';return;
   }
   o.reviewed=true;if(post.isConnected)rvDone(form);
   renderReviewBanner();kgStats();
  }catch{msg.textContent='Нет связи. Попробуйте ещё раз.'}
  finally{post.disabled=false;input.disabled=false;post.textContent='Опубликовать отзыв';stars.forEach(b=>b.disabled=false)}
 };
}
