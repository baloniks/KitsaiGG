/* ---------------- TICKET HISTORY ---------------- */
const TK_STATUS = { open:'Ожидает ответа', resolved:'Решено', closed:'Закрыт' };
const TK_MAX_PENDING = 2; // сколько сообщений клиент может отправить подряд до ответа поддержки (включая первое)
const TK_MANAGER_URL = 'https://t.me/Manager_KitsaiGG';
function tkPendingCount(t, msgs){
  let boundary = 0;
  (msgs||[]).forEach(m=>{ if(m.sender==='support'){ const x=new Date(m.created_at).getTime(); if(x>boundary) boundary=x; } });
  if(t.status==='resolved' && t.finished_at){ const x=new Date(t.finished_at).getTime(); if(x>boundary) boundary=x; }
  return (msgs||[]).filter(m=>m.sender==='user' && new Date(m.created_at).getTime()>boundary).length;
}
state.tickets = [];
async function ticketsCall(payload){
  const initData = await waitForTelegramInitData();
  if(!initData || !supabaseClient) throw new Error('no_auth');
  const { data, error } = await invokeRegion('tickets', { body: { init_data: initData, ...payload } });
  if(error || data?.error) throw new Error(error?.message || data?.error || 'unknown_error');
  return data;
}
function setTicketBadges(n){
  document.querySelectorAll('[data-tk-badge]').forEach(b=>{
    if(n>0){ b.textContent = n>9 ? '9+' : String(n); b.hidden = false; }
    else b.hidden = true;
  });
}
let tkLastRefresh = 0;
const tkPendingReads = { list: 0, unread: 0 };
let tkHasOpen = true; // пока не знаем: первый запрос после запуска выполняется всегда
async function refreshTicketsUnread(full){
  const onList = !!document.querySelector('.view.active[data-view="tickets"]');
  // Нет открытого тикета, ответа ждать не от кого: фоновый опрос вообще не вызывает функцию
  if(full !== true && !onList && !tkHasOpen) return;
  // Фоновый таймер и возврат во вкладку могут совпасть. Явные обновления после действий не пропускаем.
  const read = full === true || onList ? 'list' : 'unread';
  const age = Date.now() - tkLastRefresh;
  if(full !== true && (tkPendingReads[read] || (tkLastRefresh && age >= 0 && age < 30000))) return;
  tkPendingReads[read]++;
  tkLastRefresh = Date.now();
  try{
    if(full === true || onList){
      const d = await ticketsCall({ action:'list' });
      const prevSig = tkRenderSig;
      state.tickets = d.tickets || [];
      tkHasOpen = state.tickets.some(x=>x.status==='open');
      setTicketBadges(d.unread || 0);
      if(onList && JSON.stringify(state.tickets) !== prevSig){
        // Список уже показан. Если данные не изменились, перерисовывать нечего (раньше из-за этого
        // карточки пересоздавались и анимация открытия проигрывалась второй раз).
        const lb = document.getElementById('ticketsList');
        if(prevSig === '[]'){
          // раньше было пусто, карточки появляются впервые: анимируем один раз
          lb.classList.add('tk-anim'); setTimeout(()=>lb.classList.remove('tk-anim'), 900);
        }else{
          lb.classList.remove('tk-anim'); // данные поменялись после показа: без повторной анимации
        }
        renderTicketsList();
      }
    }else{
      // фоновый опрос: только счётчик для красного кружка, без списка и сообщений
      const d = await ticketsCall({ action:'unread' });
      setTicketBadges(d.unread || 0);
      tkHasOpen = (d.open || 0) > 0;
    }
  }catch(e){ /* тихо: функция может быть ещё не задеплоена */ }
  finally { tkPendingReads[read]--; }
}
function tkTime(iso){
  const d = new Date(iso), now = new Date();
  const hm = d.toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit'});
  if(d.toDateString()===now.toDateString()) return hm;
  return d.toLocaleDateString('ru-RU',{day:'numeric',month:'short'}) + ', ' + hm;
}
const TK_ICONS = {
  open:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  resolved:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg>',
  closed:'<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
};
state.tkFilter = 'all';
function startNewTicket(){
  const act = state.tickets.find(x=>x.status==='open');
  if(act){ showToast('У вас уже есть открытый тикет. Новый можно создать после «Решено».'); openTicket(act.id); return; }
  pushView('ticket',{sub:true,title:'Новый тикет'});
}
let tkRenderSig = null; // снимок данных, которые сейчас показаны в списке
function renderTicketsList(){
  const box = document.getElementById('ticketsList');
  tkRenderSig = JSON.stringify(state.tickets);
  if(!state.tickets.length){
    box.innerHTML = '<div class="tk-empty"><div class="tile tone-gold" style="width:64px;height:64px"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7.9 20A9 9 0 1 0 4 16.1L2 22z"/></svg></div><h4>Обращений пока нет</h4><p>Здесь появятся ваши тикеты и ответы поддержки.</p><button class="btn-primary" id="btnTkEmptyNew">Создать тикет</button></div>';
    document.getElementById('btnTkEmptyNew').addEventListener('click',startNewTicket);
    return;
  }
  const all = state.tickets;
  const active = all.filter(t=>t.status==='open');
  const done = all.filter(t=>t.status!=='open');
  const f = state.tkFilter;
  const list = f==='active' ? active : f==='done' ? done : all;
  const seg = (id,label,n)=>'<button type="button" data-f="'+id+'" class="'+(f===id?'on':'')+'">'+label+'<span class="n">'+n+'</span></button>';
  const chev = '<svg class="tk-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
  const cards = list.map((t,i)=>{
    const lm = t.last_message;
    const prev = lm ? '<span class="who '+(lm.sender==='support'?'support':'')+'">'+(lm.sender==='support'?'Поддержка':'Вы')+':</span> '+escapeHtml(lm.body) : '';
    const st = TK_ICONS[t.status] ? t.status : 'open';
    return '<div class="tk-card '+st+(t.user_unread?' unread':'')+'" style="--i:'+i+'" tabindex="0" role="button" data-id="'+escapeHtml(t.id)+'">'
      +'<div class="tk-ic">'+TK_ICONS[st]+(t.user_unread?'<span class="tk-dot" aria-label="Новый ответ"></span>':'')+'</div>'
      +'<div class="tk-body">'
        +'<div class="tk-eyebrow"><span class="tk-id">'+escapeHtml(t.ticket_number||'')+'</span><span class="tk-time">'+tkTime(t.updated_at)+'</span></div>'
        +'<div class="tk-card-top"><span class="tk-topic">'+escapeHtml(t.topic)+'</span></div>'
        +'<div class="tk-prev">'+prev+'</div>'
        +'<div class="tk-card-bot"><span class="tk-pill '+escapeHtml(st)+'">'+(TK_STATUS[st]||'')+'</span></div>'
      +'</div>'+chev+'</div>';
  }).join('');
  box.innerHTML =
    '<div class="tk-toolbar"><div class="tk-seg" role="tablist">'
      +seg('all','Все',all.length)+seg('active','Активные',active.length)+seg('done','Завершённые',done.length)
    +'</div><button type="button" class="tk-new" id="btnTkNew" aria-label="Новый тикет"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button></div>'
    +(cards || '<div class="tk-none">В этом разделе пока ничего нет</div>')
    +(done.length ? '<div class="tk-foot">Решённые и закрытые тикеты удаляются через 7 дней</div>' : '');
  box.querySelectorAll('.tk-seg button').forEach(b=>b.addEventListener('click',()=>{ state.tkFilter=b.dataset.f; renderTicketsList(); }));
  document.getElementById('btnTkNew').addEventListener('click',startNewTicket);
  box.querySelectorAll('.tk-card').forEach(c=>{
    const go=()=>openTicket(c.dataset.id);
    c.addEventListener('click',go);
    c.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); go(); } });
  });
}
function openTicketsList(){
  pushView('tickets',{sub:true,title:'Мои тикеты'});
  const lb = document.getElementById('ticketsList');
  lb.classList.add('tk-anim'); setTimeout(()=>lb.classList.remove('tk-anim'), 900);
  renderTicketsList();
  refreshTicketsUnread(true);
}
let currentTicketId = null;
async function openTicket(id){
  currentTicketId = id;
  pushView('ticket-detail',{sub:true,title:'Тикет'});
  document.getElementById('tkHead').innerHTML = '';
  document.getElementById('tkThread').innerHTML = '<div class="tk-closed-note">Загрузка…</div>';
  document.getElementById('tkFooter').innerHTML = '';
  try{
    const d = await ticketsCall({ action:'get', ticket_id:id });
    if(currentTicketId!==id) return;
    renderTicketThread(d.ticket, d.messages);
    const t = state.tickets.find(x=>x.id===id); if(t) t.user_unread=false;
    setTicketBadges(state.tickets.filter(x=>x.user_unread).length);
  }catch(e){
    document.getElementById('tkThread').innerHTML = '<div class="tk-closed-note">Не удалось загрузить тикет</div>';
  }
}
function tkBubble(m){
  return '<div class="tk-msg '+(m.sender==='support'?'support':'user')+'"><span class="tk-who">'+(m.sender==='support'?'Поддержка':'Вы')+'</span>'+escapeHtml(m.body)+'<time>'+tkTime(m.created_at)+'</time></div>';
}
function renderTicketThread(t, msgs){
  document.getElementById('tkHead').innerHTML =
    '<span class="tk-topic">'+escapeHtml(t.topic)+'</span><span class="tk-pill '+escapeHtml(t.status)+'">'+(TK_STATUS[t.status]||'')+'</span>'
    +(t.ticket_number?'<span class="tk-num">'+escapeHtml(t.ticket_number)+'</span>':'')
    +(t.order_number?'<span class="tk-num">· заказ '+escapeHtml(t.order_number)+'</span>':'')
    +(t.status==='open'?'<button type="button" class="tk-close" id="tkCloseBtn"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"/></svg>Закрыть тикет</button>':'');
  const th = document.getElementById('tkThread');
  th.innerHTML = msgs.length ? msgs.map(tkBubble).join('') : '<div class="tk-closed-note">В тикете нет сообщений.</div>';
  const f = document.getElementById('tkFooter');
  if(t.status==='closed'){ f.innerHTML='<div class="tk-closed-note">Тикет закрыт — писать в него больше нельзя. Нужна помощь — создайте новый тикет. Закрытые тикеты удаляются через 7 дней.</div>'; return; }
  const limited = tkPendingCount(t, msgs) >= TK_MAX_PENDING;
  const resolvedNote = t.status==='resolved' ? '<div class="tk-closed-note">Вопрос отмечен решённым. Остались вопросы? Напишите — тикет откроется снова.</div>' : '';
  const waitNote = '<div class="tk-closed-note" id="tkWaitNote"'+(limited?'':' hidden')+'>Вы уже отправили '+TK_MAX_PENDING+' сообщения. Дождитесь ответа оператора или <a href="#" id="tkPmLink">напишите ему в личные сообщения</a>.</div>';
  const dis = limited ? ' disabled' : '';
  f.innerHTML = resolvedNote + waitNote + '<div class="tk-compose"><textarea id="tkReplyText" rows="1" maxlength="2000" placeholder="Ваше сообщение…" aria-label="Сообщение"'+dis+'></textarea><button class="tk-send" id="tkSendBtn" aria-label="Отправить"'+dis+'><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg></button></div>';
  const ta=document.getElementById('tkReplyText');
  ta.addEventListener('input',()=>{ ta.style.height='auto'; ta.style.height=Math.min(ta.scrollHeight,120)+'px'; });
  document.getElementById('tkSendBtn').addEventListener('click',()=>sendTicketReply(t));
  document.getElementById('tkPmLink').addEventListener('click',(e)=>{ e.preventDefault(); openExternalLink(TK_MANAGER_URL); });
  const cb=document.getElementById('tkCloseBtn');
  if(cb) cb.addEventListener('click',()=>toggleCloseConfirm(t,msgs));
  setTimeout(()=>{ th.lastElementChild && th.lastElementChild.scrollIntoView({block:'end'}); },0);
}
function toggleCloseConfirm(t, msgs){
  const f = document.getElementById('tkFooter');
  const ex = document.getElementById('tkCloseConfirm');
  if(ex){ ex.remove(); return; }
  f.insertAdjacentHTML('afterbegin',
    '<div class="tk-confirm" id="tkCloseConfirm" role="alertdialog" aria-labelledby="tkCfTitle"><b id="tkCfTitle">Закрыть тикет?</b><p>'
    +'Тикет закроется, писать в него будет нельзя. Поддержка увидит пометку «закрыт клиентом», переписка сохранится на 7 дней.'
    +'</p><div class="tk-confirm-row"><button type="button" class="tk-confirm-no" id="tkCfNo">Отмена</button><button type="button" class="tk-confirm-yes" id="tkCfYes">Закрыть</button></div></div>');
  document.getElementById('tkCfNo').addEventListener('click',()=>document.getElementById('tkCloseConfirm').remove());
  document.getElementById('tkCfYes').addEventListener('click',()=>closeTicket(t));
  document.getElementById('tkCfNo').focus();
}
async function closeTicket(t){
  const yes=document.getElementById('tkCfYes'), no=document.getElementById('tkCfNo');
  if(yes) yes.disabled=true; if(no) no.disabled=true;
  try{
    const d = await ticketsCall({ action:'close', ticket_id:t.id });
    const lt = state.tickets.find(x=>x.id===t.id);
    if(lt){ lt.status='closed'; lt.user_unread=false; lt.updated_at=new Date().toISOString(); }
    tkHasOpen = state.tickets.some(x=>x.status==='open');
    setTicketBadges(state.tickets.filter(x=>x.user_unread).length);
    currentTicketId = null;
    showToast('Тикет закрыт');
    goBack();
    renderTicketsList();
  }catch(e){
    if(String(e.message).includes('not_found')){ showToast('Тикет не найден'); refreshTicketsUnread(true); goBack(); return; }
    showToast('Не удалось закрыть тикет');
    if(yes) yes.disabled=false; if(no) no.disabled=false;
  }
}
async function sendTicketReply(t){
  const ta=document.getElementById('tkReplyText'), btn=document.getElementById('tkSendBtn');
  const text=ta.value.trim(); if(!text||btn.disabled) return;
  btn.disabled=true;
  const lock=()=>{ const n=document.getElementById('tkWaitNote'); if(n) n.hidden=false; ta.disabled=true; btn.disabled=true; };
  try{
    const d = await ticketsCall({ action:'reply', ticket_id:t.id, message:text });
    ta.value=''; ta.style.height='auto';
    try{
      // перерисовываем тикет: обновится статус (решён → открыт) и лимит сообщений
      const g = await ticketsCall({ action:'get', ticket_id:t.id });
      renderTicketThread(g.ticket, g.messages);
      // список «Мои тикеты» обновляем на месте: ещё один запрос list не нужен
      const lt = state.tickets.find(x=>x.id===t.id);
      if(lt){
        lt.status = g.ticket.status; lt.user_unread = false; lt.updated_at = new Date().toISOString();
        lt.last_message = { sender:'user', body:text, created_at: lt.updated_at };
        tkHasOpen = state.tickets.some(x=>x.status==='open');
        setTicketBadges(state.tickets.filter(x=>x.user_unread).length);
      }else if(g.ticket.status==='open'){ tkHasOpen = true; }
    }catch(_){
      const th=document.getElementById('tkThread');
      th.insertAdjacentHTML('beforeend', tkBubble(d.message));
      th.lastElementChild.scrollIntoView({block:'end',behavior:'smooth'});
      refreshTicketsUnread(true);
    }
  }catch(e){
    const m=String(e.message);
    if(m.includes('wait_for_support')){ lock(); showToast('Дождитесь ответа оператора или напишите ему в личные сообщения'); return; }
    if(m.includes('other_open_ticket')) showToast('У вас уже есть другой открытый тикет. Сначала дождитесь ответа по нему');
    else if(m.includes('ticket_closed')){ showToast('Тикет закрыт — писать в него нельзя'); openTicket(t.id); }
    else if(m.includes('too_many')) showToast('Слишком часто, подождите минуту');
    else showToast('Не удалось отправить сообщение');
    btn.disabled=false;
  }
}
(function initTicketHistory(){
  const on=(id,fn)=>{ const el=document.getElementById(id); if(el) el.addEventListener('click',fn); };
  on('linkMyTickets', openTicketsList);
  on('btnSupportHistory', openTicketsList);
  on('btnTicketsBack', ()=>goBack());
  setTimeout(()=>refreshTicketsUnread(), 1500);
  setInterval(()=>{ if(document.visibilityState==='visible') refreshTicketsUnread(); }, 120000);
  document.addEventListener('visibilitychange',()=>{
    if(document.visibilityState==='visible' && Date.now()-tkLastRefresh > 30000) refreshTicketsUnread();
  });
})();

