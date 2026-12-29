'use strict';
(()=>{
 const endpoint='https://laseqzvdjbofjgdpsmai.supabase.co/functions/v1/kg-recovery-v1';
 const el=id=>document.getElementById(id);
 let token='',step;
 const screens={
  request:['Забыли пароль?','Укажи почту своего аккаунта. Ссылка на смену пароля действует 15 минут.','Получить ссылку',1],
  sent:['Проверь почту','Если адрес привязан к аккаунту с паролем, письмо придёт в течение нескольких минут. Проверь также папку «Спам».','Запросить ещё раз',2],
  change:['Новый пароль','Минимум 8 символов. После смены пароля потребуется снова войти в аккаунт.','Сохранить пароль',3],
  expired:['Ссылка недействительна','Срок действия истёк или ссылка уже использована. Запроси новое письмо.','Получить новую ссылку',3],
  weak_link:['Нужен другой пароль','Выбери пароль, который отличается от логина и старого пароля. Понадобится новое письмо.','Запросить новую ссылку',3],
  retry:['Не удалось подтвердить смену','Попробуй войти. Если пароль не подходит, запроси новую ссылку.','Запросить новую ссылку',3],
  done:['Пароль обновлён','Войди в KitsaiGG с новым паролем.','',3]
 };
 function show(s){
  step=s;
  const [title,text,action,n]=screens[s];
  el('error').textContent='';el('hint').textContent=text;
  el('next').hidden=!action;el('next').textContent=action;
  el('back').textContent=s==='done'?'Войти с новым паролем':'Вернуться ко входу';
  el('address').hidden=s!=='request';el('secret').hidden=s!=='change';
  for(const id of ['email','pw','repeat']){
   const enabled=id==='email'?s==='request':s==='change';
   el(id).disabled=!enabled;el(id).required=enabled;
  }
  if(s!=='change')token='';
  el('pw').value=el('repeat').value='';el('pw').type=el('repeat').type='password';el('reveal').checked=false;
  document.querySelectorAll('i').forEach((elem,i)=>elem.classList.toggle('on',i<n));
  const h=document.querySelector('h1');h.textContent=title;h.focus()
 }
 el('reveal').onchange=()=>{el('pw').type=el('repeat').type=el('reveal').checked?'text':'password'};
 el('form').onsubmit=async e=>{
  e.preventDefault();if(el('next').disabled||step==='done')return;
  if(step!=='change'&&step!=='request')return show('request');
  const change=step==='change',pass=el('pw').value,err=el('error');
  err.textContent='';
  if(change&&pass!==el('repeat').value){err.textContent='Пароли не совпадают.';return}
  if(change&&new TextEncoder().encode(pass).length>72){err.textContent='Пароль слишком длинный. Максимум 72 байта.';return}
  el('next').disabled=true;
  const timeout=new AbortController(),timer=setTimeout(()=>timeout.abort(),45000);
  try{
   const response=await fetch(endpoint,{method:'POST',credentials:'omit',cache:'no-store',redirect:'error',
    signal:timeout.signal,headers:{'Content-Type':'application/json'},
    body:JSON.stringify(change?{action:'finish',token,password:pass}:{action:'request',email:el('email').value.trim()})});
   const data=await response.json();
   if(data.error==='disabled'){err.textContent='Восстановление временно недоступно. Вернись ко входу и выбери вход по коду из письма.';return}
   if(response.ok&&data.ok===true)return show(change?'done':'sent');
   if(data.error==='limit'){err.textContent='Слишком много попыток. Попробуй позже.';return}
   if(data.error==='weak'){err.textContent='Выбери другой пароль длиной от 8 символов.';return}
   if(change)return show(['expired','weak_link'].includes(data.error)?data.error:'retry');
   err.textContent=data.error==='email'?'Проверь адрес почты.':'Сейчас отправка недоступна. Попробуй позже.'
  }catch{
   if(change)show('retry');else err.textContent='Не удалось связаться с магазином. Попробуй позже.'
  }finally{clearTimeout(timer);el('next').disabled=false}
 };
 window.addEventListener('pagehide',()=>{if(step==='change')show('expired')});
 function openLink(){
  token=location.hash.slice(1);
  if(token)history.replaceState(null,'',location.pathname);
  show(token?(/^[A-Za-z0-9_-]{32,256}$/.test(token)?'change':'expired'):'request');
 }
 window.addEventListener('hashchange',()=>{if(el('next').disabled)location.reload();else openLink()});
 openLink()
})();
