// Private admin view. Load only on explicit open, never cache in browser storage.
const profitPanel=(()=>{
 const $=id=>document.getElementById(id);
 const clock=new Intl.DateTimeFormat('ru-RU',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Moscow'});
 function msk(value){
  const date=new Date(value);
  return value&&Number.isFinite(+date)?clock.format(date)+' МСК':'—'
 }
 const rowTime=r=>r.hidden_at||r.updated_at||r.used_at||r.synced||r.created_at;
 let seq=0, offset=0, days=30, test=false, total=0;
 const usd=n=>n==null?'—':Number(n).toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:8})+' $';
 const sign=n=>n==null?'—':(n>0?'+':'')+usd(n);
 const node=(tag,text,css='')=>{const e=document.createElement(tag);e.className=css;if(text!=null)e.textContent=text;return e};
 const line=(title,value,css='')=>{const e=node('div',null,'pfLine');e.append(node('span',title),node('b',value,css));return e};
 const color=n=>n==null?'':n<0?'pfRed':'pfGreen';
 const statuses={completed:'Выполнен',processing:'В работе',cancelled:'Отменён',refunded:'Возврат',pending:'Ожидает'};
 const sources={manual:'Введено вручную',supplier:'По данным поставщика',unknown:'Нет данных о закупе',fx_missing:'Нет курса на дату закупа',multiple:'Несколько списаний · нужна сверка',review:'Нужно проверить выдачу',invalid:'Нужно проверить сумму'};
 async function call(payload){
  const init_data=getTelegramInitData()||await getWebInitData();
  if(!init_data)throw Error('Войди в аккаунт администратора.');
  const {data,error}=await invokeRegion('admin-profit',{body:{init_data,...payload}});
  if(error||!data||data.error){
   const s=error?.context?.status;
   throw Error(s===409?'Данные изменились. Обнови список.':s===403?'Нет доступа или истекла сессия. Открой мини-приложение заново.':'Не удалось подтвердить данные. Обнови список.');
  }
  return data
 }
 function renderOrder(r){
  const box=node('details',null,'pfOrder'),sum=node('summary'),done=r.status==='completed';
  const name=r.provider==='manual'?'Поставщик не указан':r.provider==='multiple'?'Сверка списаний':r.provider;
  const label=r.profit==null?'—':sign(r.profit);
  sum.append(node('small',msk(r.created_at)),line(r.title||'Заказ',usd(r.sale)),line(name+' · Закуп '+usd(r.cost),label,color(r.profit)),
    node('small',(statuses[r.status]||r.status)+' · '+(r.profit==null?(done?sources[r.source]:'Вне итога'):(!done?'Прогноз':r.fee==null?'До комиссии':'С учётом комиссии'))+'  ›'));
  box.append(sum);
  const body=node('div',null,'pfBreakdown');
  body.append(node('small',r.id),line('Сумма заказа',usd(r.sale)),line('Списано KCoin',usd(r.used)),line('Закуп',usd(r.cost)),node('small',sources[r.source]));
  if(r.rub!=null)body.append(line('Списано HoldBoost',r.rub+' ₽'),line('Курс ₽/$',r.fx??'—'));
  body.append(line(done?'Кешбэк':'Ожидаемый кешбэк',usd(r.reward)),line('Реферальный бонус',usd(r.bonus)),line('Комиссия',r.fee==null?'Не указана':usd(r.fee)),line(done?'Результат заказа':'Прогноз',label,color(r.profit)));
  if(r.profit!=null&&r.sale>0)body.append(line('Маржа от цены продажи',(100*r.profit/r.sale).toLocaleString('ru-RU',{maximumFractionDigits:2})+'%'));
  if(can("cost")&&done&&['manual','supplier','unknown','fx_missing'].includes(r.source)){
   const edit=node('button',r.source==='supplier'?'Указать комиссию':'Указать расходы','btn-ghost');
   edit.type='button';body.append(edit);
   edit.onclick=()=>{
    edit.hidden=true;
    const form=node('form'),input=(text,val)=>{
     const l=node('label',text),f=node('input');f.inputMode='decimal';f.maxLength=17;f.value=val==null?'':String(val).replace('.',',');f.placeholder='Не указано';l.append(f);form.append(l);return f
    };
    const cost=r.source==='supplier'?null:input('Полный закуп за заказ, $',r.cost);
    const fee=input('Комиссия за заказ, $',r.fee),msg=node('p','Пустое поле сохранит прежнее значение. Введи 0 только при отсутствии расходов. Баланс клиента не изменится.');
    const submit=node('button','Проверить','btn-primary');submit.type='submit';
    const cancel=node('button','Отмена','btn-ghost');cancel.type='button';
    form.append(msg,submit,cancel);body.append(form);
    let ready=false;
    cancel.onclick=()=>{form.remove();edit.hidden=false};
    form.oninput=()=>{ready=false;submit.textContent='Проверить';msg.textContent='Изменения ещё не сохранены.'};
    form.onsubmit=async e=>{
     e.preventDefault();if(submit.disabled)return;
     const raw=f=>f?.value.trim().replace(',','.')||null;
     const c=raw(cost),f=raw(fee);
     if((c===null&&f===null)||[c,f].some(x=>x!==null&&(!/^\d{1,8}(\.\d{1,8})?$/.test(x)||Number(x)>1e7))){msg.textContent='Укажи сумму от 0 до 10 000 000, максимум 8 знаков после запятой.';return}
     if(!ready){msg.textContent='Закуп '+usd(c??r.cost)+' · комиссия '+usd(f??r.fee)+(test?' · тестовый заказ':'');submit.textContent='Подтвердить запись';ready=true;return}
     submit.disabled=cancel.disabled=fee.disabled=true;if(cost)cost.disabled=true;
     const id=seq;
     try{await call({action:'save',id:r.id,version:r.version,cost:c,fee:f});if(id===seq){showToast('Расходы сохранены');load()}}
     catch(err){msg.textContent=err.message;cancel.disabled=false}
    };
    (cost||fee).focus()
   }
  }
  box.append(body);return box
 }
 async function load(){
  const id=++seq,out=$('pfRows'),head=$('pfSum');head.replaceChildren();out.textContent='Загрузка заказов…';$('pfPager').hidden=true;
  try{
   const cached=snapshot;snapshot=null;
   const res=!test&&!offset&&cached?.days===days&&Date.now()-cached.at<30000?cached.res:await call({action:'list',days,test,offset});
   if(seq!==id)return;
   const s=res.stats;total=res.total;
   head.append(node('small',test?'Тестовые заказы · отдельно от продаж':'Только выполненные заказы'),node('strong',usd(s.profit),color(s.profit)),node('span','Прибыль по '+s.known+' из '+s.completed+' выполненных'),line('Оплачено без KCoin',usd(s.received)));
   if(s.no_fee)head.append(node('small','Без учёта комиссии у '+s.no_fee+' из '+s.known+' рассчитанных заказов.'));
   if(s.completed>s.known)head.append(node('small','Вне расчёта из-за неполных данных — '+(s.completed-s.known)));
   out.replaceChildren(...res.rows.map(renderOrder));if(!total)out.textContent='За этот период заказов нет.';
   $('pfPager').hidden=total<=20;$('pfPrev').disabled=!offset;$('pfNext').disabled=offset+20>=total;
   $('pfPages').textContent=(offset+1)+'–'+Math.min(offset+20,total)+' из '+total;
  }catch(e){if(id===seq)out.textContent=e.message}
 }
 function clear(){seq++;$('pfRows').replaceChildren();$('pfSum').replaceChildren();$('pfPager').hidden=true}
 let homeDays=1, homeSeq=0, snapshot=null;
 const hubActive=()=>document.querySelector('.view.active[data-view="admin-panel"]');
 function resetHome(){
  homeSeq++;snapshot=null;
  $('pfOverview').replaceChildren();document.querySelector('.deskRecent')?.remove();
 }
 function drawHome(res){
  const host=$('pfOverview'),s=res.stats;
  const stats=node('div',null,'pfTotals');
  const money=v=>v==null?'—':Number(v).toLocaleString('ru-RU',{minimumFractionDigits:2,maximumFractionDigits:2})+' $';
  for(const [caption,value,cls] of [['Оплачено',money(s.received),''],['Прибыль',money(s.profit),color(s.profit)],['Выполнено',s.completed,'']]){
   const k=node('div');k.append(node('small',caption),node('strong',value,cls));stats.append(k);
  }
  host.replaceChildren(stats);
  const sample=res.rows.filter(r=>r.status==='completed'&&r.sale!=null&&r.used!=null).reverse();
  if(sample.length>1){
   const graph=node('div',null,'pfTrend'), caption=node('small',res.total>res.rows.length?'Оплаты выполненных среди 20 последних заказов':'Оплаты по выполненным заказам');
   const values=sample.map(r=>Number(r.sale)-Number(r.used));
   const max=Math.max(.01,...values);
   const S=(tag,attrs)=>{
    const shape=document.createElementNS('http://www.w3.org/2000/svg',tag);
    for(const [key,v] of Object.entries(attrs))shape.setAttribute(key,v);
    return shape;
   };
   const svg=S('svg',{viewBox:'0 0 400 76',preserveAspectRatio:'none','aria-hidden':'true'});
   const points=values.map((v,i)=>[i*400/(values.length-1),70-v*64/max]);
   const path='M'+points.map(p=>p.join(' ')).join(' L');
   const defs=S('defs',{}),gradient=S('linearGradient',{id:'pfFade',x2:'0',y2:'1'});
   gradient.append(S('stop',{offset:'0%','stop-color':'#689fff','stop-opacity':'.45'}),S('stop',{offset:'100%','stop-color':'#689fff','stop-opacity':'0'}));
   defs.append(gradient);
   svg.append(defs,S('path',{d:'M0 10H400M0 40H400M0 70H400',stroke:'#ffffff26','stroke-dasharray':'4 5'}),S('path',{d:path+' V76 H0 Z',fill:'url(#pfFade)'}),S('path',{d:path,fill:'none',stroke:'#83b4ff','stroke-width':2.6,'stroke-linejoin':'round','vector-effect':'non-scaling-stroke'}));
   graph.append(svg);
   sample.forEach((r,i)=>{
    const hit=node('button');hit.type='button';
    const txt=msk(r.moment)+' · '+usd(values[i]);
    hit.setAttribute('aria-label',txt);hit.style.left=(100*i/(sample.length-1))+'%';
    const label=caption.textContent;
    hit.onmouseenter=hit.onfocus=hit.onclick=()=>{caption.textContent=txt};
    hit.onmouseleave=hit.onblur=()=>{caption.textContent=label};graph.append(hit);
   });
   host.append(graph,caption);
  }
  if(!s.completed)host.append(node('small','Выполненных продаж за период пока нет.'));
  else{
   const info=['Прибыль по '+s.known+' из '+s.completed+' заказов'];
   if(s.no_fee)info.push('комиссия не указана — '+s.no_fee);
   if(s.known<s.completed)info.push('нет расчёта — '+(s.completed-s.known));
   host.append(node('small',info.join(' · ')));
  }
 }
 let alertSeq=0, alertTime=0;
 async function refreshAlerts(force=false){
  const buttons=document.querySelectorAll('.pfMenu [data-admtab="sys"] .r,#deskRail [data-key="sys"]');
  if(!can('sys')){
   alertSeq++;alertTime=0;
   for(const badge of document.querySelectorAll('.issueBadge'))badge.hidden=true;
   return
  }
  if(!force&&Date.now()-alertTime<30000)return;
  const id=++alertSeq;
  alertTime=Date.now();
  let count=null;
  try{
   const res=await call({action:'browse',tab:'issueCount',offset:0,query:''});
   if(Number.isSafeInteger(res.count)&&res.count>=0)count=res.count
  }catch{}
  if(id!==alertSeq||!can('sys'))return;
  if(count===null)alertTime=0;
  for(const host of buttons){
   let b=host.querySelector('.issueBadge');
   if(!b){b=node('span','','issueBadge');host.append(b)}
   b.hidden=count===0;b.textContent=count===null?'?':count>99?'99+':String(count);
   b.title=count===null?'Счётчик выдачи недоступен':'Ошибки и задержки выдачи — '+count;
   b.setAttribute('aria-label',b.title)
  }
 }
 async function home(){
  const n=++homeSeq,tg=!!(getTelegramInitData()||await getWebInitData());if(n!==homeSeq)return;
  $('admBills').hidden=!tg;$('pfHero').hidden=!tg;$('pfOpen').hidden=!tg;
  for(const b of document.querySelectorAll('[data-admtab]'))b.hidden=!tg;
  restrict();if(tg)refreshAlerts();if(!tg||!can('orders')){resetHome();return}
  for(const button of $('pfHero').querySelectorAll('[data-days]'))button.setAttribute('aria-pressed',String(+button.dataset.days===homeDays));
  document.querySelector('.deskRecent')?.remove();$('pfOverview').textContent='Загружаем сводку…';
  try{
   const result=snapshot?.days===homeDays&&Date.now()-snapshot.at<30000?snapshot.res:await call({action:'list',days:homeDays,test:false,offset:0});
   if(n!==homeSeq||!hubActive())return;
   if(getTelegramInitData()){isOwner=result.owner===true;restrict()}
   snapshot={days:homeDays,res:result,at:Date.now()};drawHome(result);recent(result);
  }catch(e){if(n===homeSeq){if(getTelegramInitData()){isOwner=false;restrict()}snapshot=null;$('pfOverview').textContent='Сводка недоступна. '+e.message}}
 }
 function leaveHome(next){
  homeSeq++;$('pfOverview').replaceChildren();document.querySelector('.deskRecent')?.remove();
  if(next!=='admin-profit')snapshot=null;
 }
 let pageSeq=0,tab='',pageOffset=0,user=null,query='',busy=false;
 const groups={users:['users'],pay:['pay','ton','crypto','lave','top'],goods:['goods'],promo:['promo','uses'],refs:['refs','due','bonus'],fraud:['fraud','moderated','held','flags'],send:['send'],sys:['issues','hiddenIssues','sys','hold','errors'],log:['log','changes'],history:['history'],bills:['bills']};
 const labels={moderated:'Заказы',hiddenIssues:'Скрытые',issues:'Ошибки выдачи',"users":"Пользователи","pay":"Antilopay","ton":"TON","crypto":"CryptoBot","lave":"LavePay","top":"Пополнения","goods":"Товары","promo":"Промокоды","uses":"Использования","refs":"Рефералы","bonus":"Начисления","fraud":"Антифрод","flags":"Сигналы","held":"На проверке","send":"Рассылки","sys":"Gameau и Gengine","hold":"HoldBoost","errors":"Ошибки сайта","log":"Журнал","history":"Заказы клиента","bills":"Счета","due":"К начислению","changes":"Действия админа"};
 const columns={moderated:['title','telegram_id','provider','price_rub','reasons','blocked','created_at','id'],issues:['provider','title','issue','attempts','status','error_code','purchase_id','created_at','updated_at','next_poll_at','id'],"users":["telegram_id","username","balance","kcoin_balance","created_at"],"pay":["status","amount_usd","telegram_id","op_state","created_at","id"],"ton":["status","amount_usd","credited_usd","telegram_id","created_at","id"],"crypto":["status","amount_rub","telegram_id","created_at","id"],"lave":["status","amount_rub","telegram_id","created_at","id"],"top":["status","amount","telegram_id","created_at","id"],"goods":["title","active","delivery_provider","price_usd","rate_usd","synced","id"],"promo":["code","discount_percent","active","expires_at","max_users","uses_per_user","created_at","id"],"uses":["code","telegram_id","used_at","order_id","id"],"refs":["referrer_id","referred_id","created_at"],"bonus":["referrer_telegram_id","kcoin_bonus","referred_telegram_id","created_at","order_id","id"],"fraud":["telegram_id","status","flags_count","last_flag_code","force_moderation","auto_issue_disabled","updated_at"],"flags":["code","telegram_id","created_at","payment_id","id"],"held":["status","amount_usd","telegram_id","op_state","created_at","id"],"send":["status","sent","failed","preview","created_at","id"],"sys":["provider","status","attempts","error_code","updated_at","purchase_id","id"],"hold":["status","attempts","error_code","created_at","purchase_id","id"],"errors":["kind","created_at","id"],"log":["event","actor","amount","currency","created_at","id"],"history":["title","status","price_rub","telegram_id","created_at","id"],"bills":["title","status","amount_usd","created_at","expires_at","id"],"due":["title","referrer_id","referred_id","profit","bonus_due","created_at","id"],"changes":["event","actor","subject","created_at","id"]};
 columns.hiddenIssues=[...columns.issues,'hidden_at','still_active'];
 const names={reasons:'Причины проверки',blocked:'Ограничение',hidden_at:'Скрыто',still_active:'Ошибка ещё активна',issue:'Причина',next_poll_at:'Следующая проверка',telegram_id:'Telegram ID',username:'Ник',balance:'Баланс',kcoin_balance:'KCoin',created_at:'Дата',status:'Статус',amount_usd:'Сумма',amount_rub:'Сумма по счёту',credited_usd:'Зачислено',op_state:'Операция',amount:'Сумма',active:'Активен',delivery_provider:'Поставщик',price_usd:'Цена',rate_usd:'Курс товара',synced:'Проверка остатков',code:'Код',discount_percent:'Скидка, %',expires_at:'Действует до',max_users:'Лимит клиентов',uses_per_user:'На клиента',used_at:'Применён',order_id:'Заказ',referrer_id:'Пригласил',referred_id:'Клиент',referrer_telegram_id:'Пригласил',referred_telegram_id:'Клиент',kcoin_bonus:'Начислено KCoin',bonus_due:'К начислению KCoin',profit:'Прибыль до бонуса',flags_count:'Сигналы',last_flag_code:'Последний сигнал',force_moderation:'Ручная проверка',auto_issue_disabled:'Автовыдача отключена',updated_at:'Обновлено',payment_id:'Платёж',sent:'Отправлено',failed:'Ошибки',preview:'Текст',provider:'Поставщик',attempts:'Попытки',error_code:'Код ошибки',purchase_id:'Заказ',kind:'Тип',event:'Событие',actor:'Автор',currency:'Валюта',price_rub:'Продажа',subject:'Объект',id:'ID',title:'Название'};
 const states={...statuses,held:'На проверке',credited:'Зачислен',rejected:'Отклонён',failed:'Ошибка',normal:'Обычный',banned:'Заблокирован',suspicious:'Подозрительный',sending:'Отправляется',done:'Готово',paid:'Оплачен',delivered:'Доставлен',manual_review:'Ручная проверка'};
 function val(k,v){
  if(v==null||v==='')return '—';
  if(k==='status')return Object.hasOwn(states,v)?states[v]:v;
  if(typeof v==='boolean')return v?'Да':'Нет';
  if(k.endsWith('_at')||k==='synced')return msk(v);
  if(['price_usd','price_rub','balance','profit','rate_usd','amount_usd','credited_usd'].includes(k))return usd(v);
  return String(v)
 }
 const button=(text,fn,cl='btn-ghost')=>{const b=node('button',text,cl);b.type='button';b.onclick=fn;return b};
 function discard(){pageSeq++;user=null;query='';$('admBody').replaceChildren()}
 function openSection(key,uid=null){
  user=uid;tab=key==='sys'?'issues':key;query='';pageOffset=0;
  pushView('admin-data',{sub:true,title:key==='sys'?'Система':key==='pay'?'Платежи':labels[key]});browse()
 }
 function confirmAction(op,data,msg){
  const area=$('admConfirm');area.replaceChildren();
  const info=node('p',msg),ok=button(op==='send'?'Отправить всем':'Подтвердить',async()=>{
   if(busy)return;
   busy=true;ok.disabled=cancel.disabled=true;const stamp=pageSeq;
   try{
    const res=await call({action:'change',op,data,confirm:true});
    if(op==='approve'&&stamp===pageSeq){
     const outcome=res.delivery==='unknown'?'Заказ одобрен. Запуск не подтверждён. Проверь очередь у поставщика перед любым повтором.':res.delivery==='manual_review'?'Заказ одобрен. Требуется ручная проверка выдачи.':'Заказ одобрен и передан в автовыдачу.';
     const id=pageSeq+1;await browse();if(pageSeq===id)$('admConfirm').append(node('p',outcome+' Заказ '+data.id));return
    }
    if(op==='hide'||op==='restore')refreshAlerts(true);
    if(stamp===pageSeq){showToast(res.duplicate?'Уже запущено':op==='send'?'Рассылка запущена':'Сохранено');pageOffset=0;browse()}
   }catch(e){if(stamp===pageSeq){info.textContent=op==='approve'?'Результат не подтверждён. Обнови список и проверь выдачу перед повтором.':op==='send'?'Статус неизвестен. Проверь список перед повторной отправкой.':e.message;cancel.disabled=false}}
   finally{busy=false}
  },'btn-primary'),cancel=button('Отмена',()=>area.replaceChildren());
  area.append(info,ok,cancel);area.scrollIntoView({block:'center'});cancel.focus()
 }
 function createForm(host){
  const send=tab==='send',form=node('form',null,'admForm');
  function field(name,max,type='text'){
   const l=node('label',name),f=node(send?'textarea':'input');f.required=true;f.maxLength=max;
   if(!send)f.type=type;
   l.append(f);form.append(l);return f
  }
  const first=field(send?'Сообщение всем пользователям':'Код · A–Z, 0–9, дефис или _',send?500:32);
  const pct=send?null:field('Скидка, %',3,'number'),cap=send?null:field('Лимит клиентов',6,'number');
  if(!send){pct.min=cap.min='1';pct.max='100';cap.max='100000';first.pattern='[A-Za-z0-9_\\-]{3,32}'}
  const check=node('button','Проверить','btn-primary');check.type='submit';form.append(check);
  form.oninput=()=>$('admConfirm').replaceChildren();
  form.onsubmit=e=>{
   e.preventDefault();const v=first.value.trim();if(!v)return;
   if(send)confirmAction('send',{text:v},'Отправить всем пользователям?\n\n'+v);
   else confirmAction('create',{code:v.toUpperCase(),percent:+pct.value,limit:+cap.value},'Создать '+v.toUpperCase()+' · скидка '+pct.value+'% · до '+cap.value+' клиентов, один раз на каждого?')
  };
  const details=node('details');details.append(node('summary',send?'Новая рассылка':'Создать промокод'),form);host.append(details)
 }
 function card(r){
  const box=node('details'),keys=columns[tab],summary=node('summary');
  const brief=keys.slice(0,3).map(k=>(['title','status','provider','code','event','kind','username'].includes(k)?'':names[k]+' ')+val(k,r[k]));
  summary.append(node('small',msk(rowTime(r))),node('b',brief[0]),node('small',brief.slice(1).join(' · ')));box.append(summary);
  for(const k of keys)box.append(line(names[k]||k,val(k,r[k])));
  if(tab==='fraud'&&can('lift')){
   const lift=(op,label)=>box.append(button(label,()=>confirmAction(op,{uid:r.telegram_id,at:r.updated_at},label+'?\nTelegram ID '+r.telegram_id+'\nДругие ограничения сохранятся. Выдача заказов не запускается.')));
   if(r.status==='banned')lift('unban','Разблокировать пользователя');
   if(r.status==='suspicious')lift('normal','Снять отметку подозрения');
   if(r.force_moderation)lift('moderation','Снять обязательную модерацию');
   if(r.auto_issue_disabled)lift('enableAuto','Снять запрет автовыдачи')
  }
  if(tab==='moderated'&&can('approve')&&!r.blocked&&r.provider){
   box.append(button('Одобрить и отправить на автовыдачу',()=>confirmAction('approve',{uid:r.telegram_id,id:r.id,provider:r.provider,amount:r.price_rub},
    'Одобрить и отправить заказ поставщику '+r.provider+'?\n'+r.title+' · '+usd(r.price_rub)+'\nTelegram ID '+r.telegram_id+'\nЗаказ '+r.id+'\nВозможны расходы у поставщика. Это действие нельзя отменить.')))
  }
  if(can('manage_issues')&&r.issue_key&&(tab==='issues'||tab==='hiddenIssues'&&r.still_active)){
   const hide=tab==='issues',label=hide?'Скрыть':'Вернуть';
   box.append(button(label,()=>confirmAction(hide?'hide':'restore',{key:r.issue_key,version:r.version},
    label+' для всех администраторов?\n'+r.provider+' · '+r.issue+'\nЗаказ '+(r.purchase_id||r.id)+'\nЗаказ и автовыдача не изменятся.')))
  }
  if(tab==='users'&&can('orders'))box.append(button('История заказов',()=>{user=r.telegram_id;tab='history';query='';pageOffset=0;browse()}));
  if(tab==='promo'&&can('editpromo')&&(r.active||!r.expires_at||Date.parse(r.expires_at)>Date.now())){
   const action=r.active?'Приостановить':'Возобновить';
   box.append(button(action,()=>confirmAction(r.active?'pause':'resume',{code:r.code,id:r.id},action+' '+r.code+'?')))
  }
  if(tab==='due'&&can('award'))box.append(button('Начислить '+r.bonus_due+' KCoin',()=>confirmAction('award',{id:r.id,profit:r.profit,referrer_id:r.referrer_id,bonus_due:r.bonus_due},'Заказ '+r.title+' · '+r.id+'\nНачислить '+r.referrer_id+' бонус '+r.bonus_due+' KCoin (35% прибыли)?')));
  return box
 }
 async function browse(){
  const stamp=++pageSeq,host=$('admBody'),tabs=node('div',null,'admTabs'),filter=node('form',null,'admSearch'),search=node('input');
  const list=node('div','Загрузка…','admList'),confirm=node('div');confirm.id='admConfirm';
  const group=Object.values(groups).find(g=>g.includes(tab));
  if(group.length>1)for(const t of group){if(t==='hiddenIssues'&&!can('manage_issues'))continue;const b=button(labels[t],()=>{tab=t;query='';pageOffset=0;browse()});if(t==='hiddenIssues')b.dataset.hiddenIssues='';b.setAttribute('aria-pressed',String(t===tab));tabs.append(b)}
  host.replaceChildren(tabs);
  if(tab==='history')host.append(button('‹ Все пользователи',()=>{tab='users';user=null;pageOffset=0;query='';browse()}),node('h3','Заказы · '+user));
  if(tab==='moderated')host.append(node('small','На проверке • только заказы без начатой выдачи. Одобрение запускает один заказ. Ограничения профиля сохраняются.'));
  if(tab==='hiddenIssues')host.append(node('small','Вернуть можно только активную ошибку. Если заказ уже завершён или причина изменилась, запись остаётся в истории.'));
  if(tab==='issues')host.append(node('small','Незавершённые выдачи с ошибками и задержками. Раскрой запись, чтобы увидеть номер заказа и время следующей проверки.'));
  if(tab==='due')host.append(node('small','Выполненные заказы с известным закупом и комиссией, без тестов. Бонус 35% от положительной прибыли.'));
  if(tab==='promo'&&can('editpromo')||tab==='send'&&can('broadcast'))createForm(host);
  search.type='search';search.value=query;search.maxLength=60;search.placeholder='Поиск по записям';search.setAttribute('aria-label','Поиск по записям');
  filter.append(search,node('button','Найти','btn-ghost'));filter.onsubmit=e=>{e.preventDefault();pageOffset=0;query=search.value.trim();browse()};
  host.append(confirm,filter,list);$('main').scrollTop=0;
  try{
   const res=await call({action:'browse',tab,offset:pageOffset,query,uid:user});if(stamp!==pageSeq)return;
   if(tab==='fraud'||tab==='moderated'){
    for(const [k,v] of [['lift',res.mayLift],['approve',res.mayApprove]]){if(v)allowed.add(k);else allowed.delete(k)}
   }
   if(tab==='issues'&&getTelegramInitData()){if(res.mayManage)allowed.add('manage_issues');else allowed.delete('manage_issues');if(res.mayManage&&!tabs.querySelector('[data-hidden-issues]')){const b=button('Скрытые',()=>{tab='hiddenIssues';query='';pageOffset=0;browse()});b.dataset.hiddenIssues='';tabs.append(b)}}
   list.replaceChildren(...res.rows.slice(0,20).map(card));gridList(list,res.rows.slice(0,20));if(!res.rows.length)list.textContent=tab==='issues'&&!query?'Активных ошибок выдачи нет.':'Записей нет.';
   const pager=node('div',null,'admTabs');
   if(pageOffset)pager.append(button('‹ Назад',()=>{pageOffset-=20;browse()}));
   pager.append(button('Обновить',()=>{if(tab==='issues')refreshAlerts(true);browse()}));
   if(res.rows.length>20)pager.append(button('Далее ›',()=>{pageOffset+=20;browse()}));
   host.append(pager)
  }catch(e){if(stamp===pageSeq)list.replaceChildren(node('p',e.message),button('Повторить',browse))}
 }


 function desktop(name){
  const main=$('main'),admin=name.startsWith('admin-')||name==='invoice-admin';
  main.classList.toggle('adminDesk',admin&&document.documentElement.classList.contains('web'));
  if(!document.documentElement.classList.contains('web'))return;
  if(name==='profile'&&supabaseClient){
   alertTime=0;
   getWebInitData().then(raw=>{
    if(!raw||getTelegramInitData())return;
    access()
   });
  }
  if(!admin)return;
  let rail=$('deskRail');
  if(!rail){
   rail=node('nav');rail.id='deskRail';rail.setAttribute('aria-label','Админ-панель');main.prepend(rail);
   const controls=[null,...document.querySelectorAll('.pfMenu .list-link')];
   controls.forEach((target,i)=>{
    const links={pfOpen:'admin-profit',linkAdminStats:'admin-stats',linkInvoiceAdmin:'invoice-admin',linkTicketsAdmin:'admin-tickets'};
    const key=target?(links[target.id]||target.dataset.admtab):'admin-panel';
    const txt=target?target.querySelector('.l').textContent.trim():'Обзор';
    const btn=button('',()=>{
     if(btn.hasAttribute('aria-current'))return;
     const idx=state.navStack.indexOf('admin-panel');
     if(idx<0)return;
     state.navStack.length=idx+1;
     if(target)target.click();else showView('admin-panel',{sub:true,title:'Админ-панель'})
    },'deskNav');
    const icon=(target||$('linkAdminPanel')).querySelector('svg').cloneNode(true);
    btn.dataset.key=key;btn.append(icon,node('span',txt));
    if([0,3,9,12].includes(i))rail.append(node('small',({0:'Показатели',3:'Магазин',9:'Общение',12:'Контроль'})[i]));
    rail.append(btn)
   })
  }
  restrict();
  const key=name==='admin-data'?(tab==='bills'?'invoice-admin':tab==='issues'||tab==='hiddenIssues'?'sys':tab):name==='admin-ticket-detail'?'admin-tickets':name;
  for(const btn of rail.querySelectorAll('button')){
   if(btn.dataset.key===key)btn.setAttribute('aria-current','page');else btn.removeAttribute('aria-current')
  }
 }
 function recent(res){
  if(!document.documentElement.classList.contains('web'))return;
  const block=node('div',null,'deskRecent'),head=node('div',null,'deskTitle');
  head.append(node('h2','Последние заказы'),button('Все заказы →',()=>$('pfOpen').click(),'deskMore'));
  block.append(head);
  if(res.rows.length){
   const table=node('table'),header=table.createTHead().insertRow(),body=table.createTBody();
   for(const label of ['Заказ','Статус','Продажа','Закуп','Прибыль'])header.append(node('th',label));
   for(const r of res.rows.slice(0,6)){
    const row=body.insertRow(),title=row.insertCell();
    title.append(node('b',r.title),node('small',msk(r.created_at)+' · '+(r.provider==='manual'?'Вручную':r.provider)));
    row.insertCell().append(node('span',statuses[r.status]||r.status,r.status==='completed'?'deskDone':'deskOther'));
    row.insertCell().textContent=usd(r.sale);row.insertCell().textContent=usd(r.cost);
    const result=row.insertCell();result.textContent=r.status==='completed'?sign(r.profit):'—';result.className=r.status==='completed'?color(r.profit):'';
   }
   block.append(table)
  }else block.append(node('p','За выбранный период новых заказов нет.'));
  $('pfHero').after(block)
 }
 function gridList(host,rows){
  if(!document.documentElement.classList.contains('web')||!rows.length)return;
  const fields=columns[tab].filter(k=>!k.endsWith('_at')&&k!=='synced').slice(0,4),table=node('table',null,'deskRecords'),head=table.createTHead().insertRow(),body=table.createTBody();
  for(const k of fields)head.append(node('th',names[k]||k));
  head.append(node('th','Детали'));
  for(const r of rows){
   const tr=body.insertRow();
   for(const k of fields)tr.insertCell().textContent=val(k,r[k]);
   tr.cells[0].append(node('small',(r.hidden_at?'Скрыто · ':r.synced?'Синхр. · ':'')+msk(rowTime(r))));
   const b=button('Открыть',()=>{extra.hidden=!extra.hidden;b.textContent=extra.hidden?'Открыть':'Скрыть';b.setAttribute('aria-expanded',String(!extra.hidden))},'deskMore');
   b.setAttribute('aria-expanded','false');tr.insertCell().append(b);
   const extra=body.insertRow(),cell=extra.insertCell(),details=card(r);extra.hidden=true;cell.colSpan=fields.length+1;details.open=true;details.querySelector('summary').hidden=true;cell.append(details);
  }
  host.prepend(table)
 }

 const permissions={"stats":"Статистика","orders":"Сводка, заказы и прибыль","cost":"Изменение расходов","users":"Пользователи","pay":"Платежи","goods":"Товары","promo":"Промокоды","editpromo":"Управление промокодами","refs":"Рефералы","award":"Начисление бонусов","fraud":"Антифрод","lift":"Снятие ограничений","approve":"Одобрение выдачи","tickets":"Тикеты","reply":"Ответы на тикеты","bills":"История счетов","invoice":"Выставление счетов","send":"История рассылок","broadcast":"Отправка рассылок","sys":"Система","manage_issues":"Управление ошибками","log":"Журнал"},depends={"lift":"fraud","approve":"fraud","manage_issues":"sys","cost":"orders","editpromo":"promo","award":"refs","reply":"tickets","invoice":"bills","broadcast":"send"};
 let allowed=new Set(),isOwner=false,accessSeq=0;
 const can=k=>['manage_issues','lift','approve'].includes(k)?allowed.has(k):k==='staff'?isOwner:!!getTelegramInitData()||allowed.has(k);
 const keyOf=b=>({pfOpen:'orders',linkAdminStats:'stats',linkInvoiceAdmin:'bills',linkTicketsAdmin:'tickets'})[b.id]||b.dataset.admtab;
 const navKey=k=>({'admin-profit':'orders','admin-panel':'orders','admin-stats':'stats','invoice-admin':'bills','admin-tickets':'tickets'})[k]||k;
 function restrict(){
  for(const b of document.querySelectorAll('.pfMenu .list-link'))b.hidden=!can(keyOf(b));
  for(const b of document.querySelectorAll('#deskRail button'))b.hidden=!can(navKey(b.dataset.key));
  for(const h of document.querySelectorAll('#deskRail small')){
   let n=h.nextElementSibling;
   while(n?.tagName==='BUTTON'&&n.hidden)n=n.nextElementSibling;
   h.hidden=n?.tagName!=='BUTTON'
  }
  $('admBills').hidden=!can('bills');
  $('pfHero').hidden=!can('orders');
  document.querySelector('[data-view="admin-panel"]').classList.toggle('limited',!can('orders'));
  document.querySelector('[data-view="invoice-admin"]').classList.toggle('historyOnly',!can('invoice'));
 }
 async function access(){
  if(getTelegramInitData())return;
  const n=++accessSeq;
  try{
   const res=await call({action:'access'});
   if(n!==accessSeq)return;
   allowed=new Set(res.permissions||[]);if(!allowed.has('sys'))refreshAlerts();isOwner=res.owner===true;
  }catch{if(n!==accessSeq)return;allowed.clear();isOwner=false}
  $('linkAdminPanel').style.display=allowed.size?'':'none';
  if(can('tickets'))initAdminTickets();
  restrict()
 }
 function bindStaff(){
  const staff=button('',()=>{tab='staff';pushView('admin-data',{sub:true,title:'Администраторы'});team()},'list-link');
  staff.dataset.admtab='staff';staff.hidden=true;
  const label=node('span',null,'l'),ic=node('span',null,'ic');
  ic.append($('linkAdminPanel').querySelector('svg').cloneNode(true));label.append(ic,node('span','Администраторы'));staff.append(label,node('span','›','r'));
  document.querySelector('.pfMenu').append(staff);
 }
 async function team(){
  if(!isOwner)return;
  const stamp=++pageSeq,host=$('admBody'),search=node('form',null,'admSearch'),email=node('input'),list=node('div',null,'teamList'),editor=node('div'),notice=node('p','Загрузка…');
  email.type='email';email.required=true;email.maxLength=254;email.placeholder='Почта сотрудника';email.setAttribute('aria-label',email.placeholder);
  search.append(email,node('button','Найти','btn-primary'));host.replaceChildren(node('small','Выбери сотрудника или найди аккаунт по подтверждённой почте.'),search,notice,editor,list);
  function edit(r){
   const panel=node('div',null,'teamEditor'),grid=node('div',null,'teamGrid'),checks={},actions=node('div',null,'admTabs'),msg=node('p');
   for(const [k,title] of Object.entries(permissions)){
    const field=node('label'),box=node('input');box.type='checkbox';box.checked=r.permissions.includes(k);checks[k]=box;
    field.append(box,node('span',title));grid.append(field);
    box.onchange=()=>{
     if(box.checked&&depends[k])checks[depends[k]].checked=true;
     if(!box.checked)for(const [child,parent] of Object.entries(depends))if(parent===k)checks[child].checked=false;
     reset()
    }
   }
   const preset=keys=>{for(const [key,b] of Object.entries(checks))b.checked=keys.includes(key);reset()};
   actions.append(button('Только тикеты',()=>preset(['tickets','reply'])),button('Все разделы',()=>preset(Object.keys(checks))),button('Снять все',()=>preset([])));
   let approved=false;
   const save=button('Проверить права',async()=>{
    const chosen=Object.keys(checks).filter(k=>checks[k].checked);
    if(!chosen.length&&!r.permissions.length){msg.textContent='Выбери права';return}
    if(!approved){
     msg.textContent=(chosen.length?'Выдать '+r.email+' права — '+chosen.map(k=>permissions[k]).join(', '):'Отозвать весь доступ у '+r.email)+'?';
     save.textContent='Подтвердить';approved=true;return
    }
    save.disabled=true;
    try{
     await call({action:'staff',op:'save',confirm:true,data:{id:r.id,email:r.email,revision:r.revision,permissions:chosen}});
     if(stamp===pageSeq){showToast('Права сохранены');team()}
    }catch(e){msg.textContent=e.message;save.disabled=false}
   },'btn-primary');
   function reset(){approved=false;msg.textContent='';save.textContent='Проверить права'}
   panel.append(node('h3',r.email||r.id),actions,grid,msg,save,button('Отмена',()=>editor.replaceChildren()));
   editor.replaceChildren(panel);panel.scrollIntoView({block:'nearest'})
  }
  let searchSeq=0;
  search.onsubmit=async e=>{
   e.preventDefault();const id=++searchSeq;editor.replaceChildren();notice.textContent='Поиск…';
   try{
    const r=await call({action:'staff',op:'lookup',data:{email:email.value.trim()}});
    if(id!==searchSeq||stamp!==pageSeq)return;
    notice.textContent=r.missing?'Нет доступного профиля с подтверждённой почтой.':'';
    if(!r.missing)edit(r)
   }catch(e){if(id===searchSeq)notice.textContent=e.message}
  };
  try{
   const res=await call({action:'staff',op:'list'});
   if(stamp!==pageSeq)return;
   if(!searchSeq)notice.textContent=res.rows.length?'Сотрудники с доступом':'Сотрудников с доступом пока нет.';
   for(const r of res.rows){
    const b=button('',()=>{searchSeq++;edit(r)},'teamMember');
    b.append(node('b',r.email||r.id),node('small','Права изменены · '+msk(r.changed_at)),node('small',r.permissions.map(k=>permissions[k]).join(' · ')));list.append(b)
   }
  }catch(e){notice.textContent=e.message}
 }

 function bindData(){
  $('admBills').onclick=()=>openSection('bills');
  window.addEventListener('pageshow',e=>{if(e.persisted&&$('admData').classList.contains('active'))goBack()});
  for(const b of document.querySelectorAll('[data-admtab]'))b.onclick=()=>openSection(b.dataset.admtab);
  window.addEventListener('pagehide',discard)
 }

 function bind(){
  bindData();bindStaff();
  for(const b of $("pfHero").querySelectorAll("[data-days]"))b.onclick=()=>{homeDays=Number(b.dataset.days);home()};
  $('pfOpen').onclick=()=>{offset=0;days=homeDays;test=false;$('pfDays').value=String(days);$('pfTest').checked=false;pushView('admin-profit',{sub:true,title:'Заказы и прибыль'});load()};
  $('pfDays').onchange=e=>{days=Number(e.target.value);offset=0;load()};
  $('pfTest').onchange=e=>{test=e.target.checked;offset=0;load()};
  $('pfReload').onclick=load;
  $('pfPrev').onclick=()=>{offset=Math.max(0,offset-20);load();$('pfDays').scrollIntoView()};
  $('pfNext').onclick=()=>{if(offset+20<total){offset+=20;load();$('pfDays').scrollIntoView()}};
  $('pfBack').onclick=goBack;
  window.addEventListener('pagehide',()=>{clear();resetHome()});
  window.addEventListener('pageshow',e=>{if(e.persisted&&hubActive())home();if(e.persisted&&$('pfView').classList.contains('active'))load()});
 }
 return {msk,bind,can,desktop,discard,clear,home,leaveHome}
})();
