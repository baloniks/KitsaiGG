// Account linking is independent from administrative authorization.
const kgSecurity=(()=>{
 const messages={
  expired:'Открой мини-приложение заново или повтори вход через Telegram на сайте.',
  web_first:'Сначала войди на kitsai.shop через Telegram, затем снова открой раздел.',
  blocked:'Привязка недоступна. Проверь адрес и аккаунт.',
  mismatch:'Почта профиля и аккаунта не совпадает. Обратись в поддержку.',
  admin_address:'Для администратора нужен адрес, разрешённый владельцем.',
  bad_email:'Проверь адрес почты.',limited:'Подожди минуту. После четырёх писем за час попробуй позже.',
  bad_code:'Неверный или истёкший код. После пяти попыток запроси новый.',
  configuration:'Привязка почты пока не настроена.',send_failed:'Письмо не отправлено. Проверь адрес и повтори позже.',
  sync:'Открой раздел заново и проверь статус привязки.',
  web_mfa:'Войди на kitsai.shop через Telegram и Google Authenticator. Привяжи почту в профиле сайта.'
 };
 function el(tag,text){
  const n=document.createElement(tag);if(text)n.textContent=text;return n
 }
 async function open(entry=false,linkedCallback){
  if(document.querySelector('.kgSecurity'))return;
  const tg=getTelegramInitData(),d=el('dialog'),form=el('form'),title=el('h2','Проверяем аккаунт…'),copy=el('p'),box=el('div'),alert=el('div'),submit=el('button'),cancel=el('button','Закрыть');
  d.className='kgMfa kgSecurity';d.setAttribute('aria-label','Безопасность аккаунта');
  alert.setAttribute('role','alert');box.className='kgSecurityFields';submit.type='submit';submit.hidden=true;
  cancel.type='button';cancel.onclick=()=>d.close();
  form.append(el('small','KITSAIGG / БЕЗОПАСНОСТЬ'),title,copy,box,alert,submit,cancel);
  d.append(form);document.body.append(d);d.showModal();
  let action,busy=false,raw,info,email,client;
  d.onclose=()=>{box.replaceChildren();d.remove()};
  function page(head,desc,label,fn){
   title.textContent=head;copy.textContent=desc;box.replaceChildren();alert.textContent='';
   action=fn;submit.hidden=!fn;submit.textContent=label||'';
  }
  function input(label,type,autocomplete,max){
   const i=el('input');i.placeholder=label;i.setAttribute('aria-label',label);
   i.type=type;i.autocomplete=autocomplete;i.required=true;i.maxLength=max;
   box.append(i);if(box.children.length===1)i.focus();return i
  }
  function extra(label,fn){
   const b=el('button',label);b.type='button';b.onclick=()=>run(fn);box.append(b)
  }
  function warn(msg){if(d.open)alert.textContent=msg}
  async function run(fn){
   if(!d.open||!fn||busy)return;
   busy=true;submit.disabled=true;alert.textContent='';
   try{await fn()}catch{warn('Не удалось завершить запрос. Проверь подключение и повтори.')}
   finally{busy=false;submit.disabled=false}
  }
  form.onsubmit=e=>{e.preventDefault();run(action)};
  async function call(op,code){
   if(!raw||getTelegramInitData()!==tg){warn(messages.expired);return}
   const r=await fnCall('kg-link-email',{op,init_data:raw,email,code});
   if(!d.open)return;
   if(!r?.ok){warn(messages[r?.error]||'Сервис привязки недоступен. Повтори позже.');return}
   return r
  }
  function address(){
   page('Привязать почту','Введи адрес для входа в этот же аккаунт. На него придёт код подтверждения.','Получить код',async()=>{
    email=field.value.trim().toLowerCase();
    if(!await call('send'))return;
    page('Подтверди привязку','Письмо отправлено на '+email+'. Введи 8 цифр в течение 10 минут.','Подтвердить',async()=>{
     if(!await call('verify',pin.value.trim()))return;
     page('Почта привязана',entry?'Теперь получи отдельный код входа на этот адрес.':tg?'Войди по коду с почты, чтобы задать логин и пароль сайта.':'Обнови страницу и открой «Профиль → Безопасность», чтобы задать логин и пароль сайта.',entry?'Перейти ко входу':tg?'Продолжить':'Обновить',()=>{
      if(entry){d.close();linkedCallback(email)}
      else if(tg)mailLogin();
      else location.reload()
     })
    });
    const pin=input('Код из письма','text','one-time-code',8);pin.inputMode='numeric';pin.pattern='[0-9]{8}';
    extra('Изменить адрес или запросить код заново',address)
   });
   const field=input('Электронная почта','email','email',254)
  }
  function mailLogin(){
   page('Подтверди вход','Укажи привязанную почту. Если письмо только что пришло, подожди минуту.','Получить код',async()=>{
    const addr=mail.value.trim();
    client=window.supabase.createClient(SUPABASE_URL,SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false,storageKey:'kg-credentials'}});
    const r=await client.auth.signInWithOtp({email:addr,options:{shouldCreateUser:false}});
    if(!d.open)return;
    if(r.error)return warn('Проверь адрес и повтори через минуту.');
    page('Код входа','Введи код из нового письма.','Продолжить',async()=>{
     const v=await client.auth.verifyOtp({email:addr,token:pin.value.trim(),type:'email'});
     if(!d.open)return;
     if(v.error||v.data.session?.user?.id!==info.account)return warn('Проверь код и почту этого профиля.');
     credentials()
    });
    const pin=input('Код входа','text','one-time-code',10);pin.inputMode='numeric';pin.pattern='[0-9]{6,10}'
   });
   const mail=input('Электронная почта','email','email',254);mail.value=email||''
  }
  function credentials(){
   page('Логин и пароль сайта','Логин от 3 до 20 символов. Пароль от 8 символов. Пароль админки останется прежним.','Сохранить',async()=>{
    if(pw.value!==again.value)return warn('Пароли не совпадают.');
    if(new TextEncoder().encode(pw.value).length>72)return warn('Пароль длиннее 72 байт.');
    const session=client?(await client.auth.getSession()).data.session:null;
    const proof=client?'web:'+session?.access_token:await kgAdminGate.identity();
    if(!proof?.startsWith('web:')||getTelegramInitData()!==tg||!d.open)return warn(messages.expired);
    const token=proof.slice(4);
    const check=await fnCall('kg-link-email',{init_data:proof,op:'state'});
    if(!d.open||!check?.linked||check.account!==info.account||check.configured)return warn(messages.expired);
    if(!token)return warn(messages.expired);
    const {data,error}=await supabaseClient.functions.invoke('set-credentials',{body:{username:name.value.trim(),password:pw.value},headers:{Authorization:'Bearer '+token},region:'eu-central-1'});
    pw.value=again.value='';
    if(!d.open)return;
    if(!data?.ok){
     const detail=await error?.context?.json().catch(()=>null);
     return warn(authMsg(detail?.error||data?.error))
    }
    page('Пароль сохранён','Теперь можно войти на сайте по логину и паролю. Открой аккаунт заново.','Обновить',()=>location.reload())
   });
   const name=input('Логин','text','username',20);name.pattern='[a-zA-Z][a-zA-Z0-9_]{2,19}';
   const pw=input('Пароль сайта','password','new-password',72),again=input('Повтори пароль','password','new-password',72);
   pw.minLength=again.minLength=8
  }
  await run(async()=>{
   raw=tg||await getWebInitData();
   info=await call('state');if(!info){title.textContent='Безопасность';return}
   if(!info.linked){address();return}
   if(entry){page('Почта уже привязана','Используй адрес этого аккаунта для входа.');return}
   const status=['Почта подтверждена.',info.configured?'Пароль сайта задан.':'Можно задать пароль сайта.'];
   if(info.admin)status.push(info.totp?'Google Authenticator подключён.':'Google Authenticator подключается при входе.');
   page('Безопасность',status.join(' '),info.configured?'':'Задать логин и пароль',info.configured?null:tg&&!info.admin?mailLogin:credentials);
   if(info.admin&&!info.totp)extra('Подключить Google Authenticator',async()=>{d.close();await kgAdminGate.setupFactor()})
  })
 }
 document.addEventListener('DOMContentLoaded',()=>document.getElementById('kgSecurityOpen')?.addEventListener('click',()=>open()));
 return {open}
})();
