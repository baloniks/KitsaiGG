// Only administrative requests may use the isolated Mini App session.
const kgAdminGate=(()=>{
 let telegram=null,opening=false,pass='',boot;
 async function identity(){
  const raw=getTelegramInitData();
  if(!raw)return getWebInitData();
  if(telegram?.raw!==raw)return '';const session=(await telegram.client.auth.getSession()).data?.session;return session?.access_token?'web:'+session.access_token:'';
 }
 async function access(token,tg){
  const {data,error}=await invokeRegion('admin-profit',{body:{action:'access',init_data:token,...(tg?{telegram_proof:tg}:{})}});
  if(error||!data?.admin)throw Error('Нужен подтверждённый аккаунт администратора, привязанный к этому профилю.');
  return data
 }
 function el(tag,text){
  const n=document.createElement(tag);if(text)n.textContent=text;return n
 }
 function second(client){
  return new Promise((resolve,reject)=>{
  const tg=getTelegramInitData(),d=el('dialog'),form=el('form'),head=el('h2'),desc=el('p'),field=el('input'),error=el('div'),next=el('button'),cancel=el('button','Закрыть'),media=el('div');
  d.className='kgMfa';head.id='kgMfaTitle';d.setAttribute('aria-labelledby',head.id);
  error.setAttribute('role','alert');cancel.type='button';cancel.onclick=()=>d.close();next.type='submit';
  const link=el('button','Привязать почту');link.type='button';link.hidden=true;
  link.onclick=()=>{if(!busy)kgSecurity.open(true,addr=>{
   if(d.open&&step==='email'){field.value=addr;error.textContent='';desc.textContent='Почта привязана. Получи код входа.';next.focus()}
  })};
  form.append(el('small','KITSAIGG  /  АДМИН-ПАНЕЛЬ'),head,desc,media,field,error,next,link,cancel);d.append(form);
  document.body.append(d);d.onclose=()=>{reject(Error('Вход отменён'));field.value='';media.replaceChildren();d.remove()};
  let email='',factor='',step='',busy=false,token='';
  function screen(key,title,copy,btn){
   link.hidden=!tg||key!=='email';step=key;head.textContent=title;desc.textContent=copy;next.textContent=btn;
   field.value='';field.required=true;field.type=key==='email'?'email':'text';
   field.inputMode=key==='email'?'email':'numeric';
   field.autocomplete=key==='email'?'email':'one-time-code';
   field.placeholder=key==='email'?'Почта администратора':key==='totp'?'6 цифр':'Код из письма';
   field.setAttribute('aria-label',field.placeholder);field.maxLength=key==='email'?254:key==='totp'?6:10;
   field.pattern=key==='email'?'.+':key==='totp'?'[0-9]{6}':'[0-9]{6,10}';
   field.hidden=next.hidden=false;field.focus()
  }
  function finish(info){
   if(!d.open||getTelegramInitData()!==tg)return;
   if(!info.verified)throw Error('Подтверждение входа не получено.');
   if(tg)telegram={raw:tg,client};
   resolve(true);d.close()
  }
  async function inspect(fresh=false){
   const s=(await client.auth.getSession()).data?.session;
   if(!s?.access_token)throw Error('Войди в аккаунт заново.');
   token='web:'+s.access_token;
   const info=await access(token,tg);
   if(!d.open)return;
   if(info.verified&&!fresh){finish(info);return}
   const factors=await client.auth.mfa.listFactors();
   if(factors.error)throw Error('Не удалось проверить привязку приложения.');
   const found=factors.data.totp.find(f=>f.status==='verified');
   if(found){
    factor=found.id;
    screen('totp','Google Authenticator','Введи код для KitsaiGG из приложения.','Подтвердить вход')
   }else{
    screen('setup','Подключи Google Authenticator','Открой приложение и нажми «+». На телефоне можно ввести ключ вручную.','Показать QR-код');
    field.hidden=true;field.required=false
   }
  }
  async function run(fn){
   if(busy)return;busy=true;next.disabled=true;error.textContent='';
   try{await fn()}catch(e){
    error.textContent=e.message||'Попробуй ещё раз.';
    if(!step||step==='loading'){field.hidden=next.hidden=true}
   }finally{busy=false;next.disabled=false}
  }
  form.onsubmit=e=>{
   e.preventDefault();const value=field.value.trim();
   run(async()=>{
    if(step==='email'){
     email=value;
     const result=await client.auth.signInWithOtp({email,options:{shouldCreateUser:false}});
     if(result.error?.code==='otp_disabled')throw Error('Проверь адрес. Если у тебя только Telegram, нажми «Привязать почту».');
     if(result.error)throw Error('Не удалось отправить код. Проверь почту и повтори позже.');
     screen('mail','Подтверди почту','Введи код из письма для входа в мини-приложение.','Продолжить')
    }else if(step==='mail'){
     const r=await client.auth.verifyOtp({email,token:value,type:'email'});
     if(r.error||!r.data.session)throw Error('Код из письма неверный или истёк.');
     if(!d.open)return;
     step='loading';field.value='';await inspect()
    }else if(step==='setup'){
     const r=await client.auth.mfa.enroll({factorType:'totp',issuer:'KitsaiGG',friendlyName:'KitsaiGG '+Date.now()});
     if(!d.open)return;
     if(r.error||!r.data?.totp)throw Error('Не удалось создать ключ. Проверь настройки MFA в Supabase.');
     factor=r.data.id;
     const img=el('img');img.alt='QR-код для Google Authenticator';
     const src=r.data.totp.qr_code;
     if(/^data:image\/svg\+xml[;,]/.test(src)){img.src=src;media.append(img)}
     const details=el('details');details.append(el('summary','Ключ для ручного ввода'),el('code',r.data.totp.secret));media.append(details);
     screen('totp','Подтверди подключение','Добавь ключ в Google Authenticator. Никому не отправляй QR-код и ключ.','Подключить и войти')
    }else if(step==='totp'){
     const result=await client.auth.mfa.challengeAndVerify({factorId:factor,code:value});
     field.value='';
     if(result.error)throw Error('Проверь код и время на устройстве. Попробуй новый код.');
     if(!d.open)return;
     media.replaceChildren();step='loading';
     const s=(await client.auth.getSession()).data?.session;
     if(!s?.access_token)throw Error('Сессия истекла.');
     token='web:'+s.access_token;
     finish(await access(token,tg))
    }
   })
  };
  head.textContent='Вход администратора';field.hidden=next.hidden=true;d.showModal();
  run(async()=>{
   if(tg){
    const saved=(await client.auth.getSession()).data?.session;
    if(saved?.access_token){
     try{await inspect(true);return}catch{if(!d.open)return}
    }
    screen('email','Вход в аккаунт','Укажи почту, привязанную к этому Telegram.','Получить код')
   }else await inspect()
  })
  })
 }
 function isolated(remember=false){
  const id=String(window.Telegram?.WebApp?.initDataUnsafe?.user?.id||"");
  const persist=remember&&/^[1-9][0-9]{0,15}$/.test(id);
  return window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:persist,autoRefreshToken:persist,detectSessionInUrl:false,storageKey:persist?'kg-tg-admin-v3-'+id:'kg-admin-tg'}})
 }
 async function probe(raw){
  const {data,error}=await invokeRegion('get-profile',{body:{init_data:raw,probe:true}});
  if(error||typeof data?.admin!=='boolean')throw Error('Не удалось проверить вход. Повтори позже.');
  return data.admin&&!data.verified
 }
 async function beforeSignIn(s){
  pass='';
  if(!await probe('web:'+s.access_token))return s;
  const client=isolated();
  const result=await client.auth.setSession({access_token:s.access_token,refresh_token:s.refresh_token});
  if(result.error)throw Error('Проверь вход заново.');
  await second(client);
  const updated=(await client.auth.getSession()).data.session;
  if(!updated)throw Error('Войди заново.');
  return updated
 }
 async function start(done){
  if(!supabaseClient)return;
  const raw=await waitForTelegramInitData(2000);
  if(!raw)return;
  if(await probe(raw)){
   done();
   await second(raw.startsWith('web:')?supabaseClient:isolated(true))
  }
 }
 async function gate(){
  let wait;
  const show=setTimeout(()=>{
   wait=el('dialog');
   wait.className='kgMfa kgLoginWait';
   wait.setAttribute('aria-label','Вход');
   wait.oncancel=e=>e.preventDefault();
   const title=el('h2','Вход занимает больше времени');
   title.setAttribute('role','status');
   wait.append(title);
   document.body.append(wait);
   if(wait.showModal)wait.showModal();else wait.open=true;
  },5900);
  const retry=setTimeout(()=>{
   if(!wait)return;
   const again=el('button','Повторить вход');
   again.onclick=()=>location.reload();
   wait.append(el('p','Можно подождать или попробовать ещё раз.'),again);
  },6000);
  function done(){
   clearTimeout(show);clearTimeout(retry);
   wait?.remove();wait=null;
  }
  try{await start(done);done();return true}
  catch(e){
   done();
   const d=el('dialog'),form=el('form'),again=el('button','Повторить вход');
   d.className='kgMfa';d.oncancel=e=>e.preventDefault();
   form.append(el('h2','Вход не завершён'),el('p','Для продолжения нужно подтвердить аккаунт.'),again);
   form.onsubmit=e=>{e.preventDefault();location.reload()};
   if(!getTelegramInitData()){
    const leave=el('button','Выйти из аккаунта');leave.type='button';
    leave.onclick=async()=>{await supabaseClient.auth.signOut({scope:'local'});location.reload()};form.append(leave)
   }
   d.append(form);document.body.append(d);d.showModal();return false
  }
 }
 async function open(){
  if(opening)return;opening=true;pass='';
  const d=el('dialog'),form=el('form'),title=el('h2','Вход в админку'),desc=el('p','Проверяем доступ…'),pw=el('input'),repeat=el('input'),msg=el('div'),btn=el('button','Войти'),cancel=el('button','Закрыть');
  d.className='kgMfa';d.setAttribute('aria-label','Вход в админку');msg.setAttribute('role','alert');
  for(const x of [pw,repeat]){x.type='password';x.placeholder=x===pw?'Пароль админки':'Повтори пароль';x.setAttribute('aria-label',x.placeholder);x.autocomplete='new-password';x.hidden=true}
  btn.type='submit';btn.hidden=true;cancel.type='button';cancel.onclick=()=>d.close();
  form.append(el('small','KITSAIGG  /  ЛИЧНЫЙ ДОСТУП'),title,desc,pw,repeat,msg,btn,cancel);
  d.append(form);document.body.append(d);d.onclose=()=>{opening=false;pw.value=repeat.value='';d.remove()};d.showModal();
  let setup=false,ready=false;
  async function request(op,password){
   const token=await identity();
   if(!token)throw Error();
   const {error,data}=await invokeRegion('admin-profit',{body:{action:'panel',op,init_data:token,password}});
   if(error||!data)throw Error();return data
  }
  form.onsubmit=async e=>{
   e.preventDefault();if(!ready||btn.disabled)return;
   const value=pw.value;
   if(Array.from(value).length<8||!value.trim()||new TextEncoder().encode(value).length>72){msg.textContent='Минимум 8 символов, максимум 72 байта.';return}
   if(setup&&value!==repeat.value){msg.textContent='Пароли не совпадают.';return}
   btn.disabled=true;msg.textContent='';
   try{
    const res=await request(setup?'setup':'enter',value);if(!d.open)return;
    if(!res.ok||!res.pass){msg.textContent=res.locked?'Слишком много попыток. Подожди 15 минут.':setup?'Не удалось задать пароль. Открой панель заново.':'Неверный пароль.';return}
    pass=res.pass;d.close();profitPanel.authorize(res);pushView('admin-panel',{sub:true,title:'Админ-панель'})
   }catch{msg.textContent='Повтори вход в аккаунт.'}finally{btn.disabled=false;pw.value=repeat.value=''}
  };
  try{
   const res=await request('state');if(!d.open)return;
   if(!res.ok||typeof res.configured!=='boolean')throw Error();
   setup=!res.configured;
   title.textContent=setup?'Создай пароль админки':'Вход в админку';
   desc.textContent=setup?'Выбери отдельную фразу от 8 символов. Не используй пароль от аккаунта.':'Введи свой личный пароль администратора.';
   pw.autocomplete=setup?'new-password':'current-password';
   repeat.required=setup;repeat.hidden=!setup;pw.required=true;btn.textContent=setup?'Сохранить и войти':'Войти';
   ready=true;pw.hidden=btn.hidden=false;pw.focus()
  }catch{desc.textContent='Не удалось подтвердить доступ. Войди в аккаунт заново.'}
 }
 return {open,identity,setupFactor:()=>second(getTelegramInitData()?isolated():supabaseClient).catch(()=>false),beforeSignIn,ready:()=>boot??=gate(),proof:()=>pass,lock(){pass=''}}
})();
