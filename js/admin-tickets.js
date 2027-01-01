/* ---------------- ADMIN TICKETS (ответы на тикеты внутри мини-аппа) ---------------- */
const ADM_ERRORS = {
  forbidden:'Нет доступа', not_found:'Тикет не найден', ticket_closed:'Тикет уже закрыт',
  invalid_params:'Введите текст ответа', server_error:'Ошибка сервера, попробуйте ещё раз'
};
state.admTickets = []; state.admFilter = 'needs'; state.admCur = null; state.admMsgCount = 0;
let admInited = false, admPollTimer = null, admDetailTimer = null;
async function admCall(payload){ return ticketsCall(payload); }
function admSetBadge(n){
  const txt = n>9 ? '9+' : String(n);
  ['admTkBadge','admPanelBadge'].forEach(id=>{
    const b=document.getElementById(id); if(!b) return;
    if(n>0){ b.textContent = txt; b.hidden=false; } else b.hidden=true;
  });
}
function admNeedsReply(t){ return t.status==='open' && (!t.last_message || t.last_message.sender==='user'); }
function admWho(t){
  const u = t.username ? '@'+t.username : '';
  return u || ('ID '+t.telegram_id);
}
let admBadgePending = false;
async function admRefreshBadge(){
  if(!kgAdminGate.proof() || admBadgePending) return;
  admBadgePending = true;
  try{ const d = await admCall({ action:'admin_stats' }); admSetBadge(d.needs_reply||0); }
  catch(e){ if(String(e.message).includes('forbidden')){ const l=document.getElementById('linkTicketsAdmin'); if(l) l.style.display='none'; } }
  finally{ admBadgePending = false; }
}
function initAdminTickets(){
  if(admInited) return; admInited = true;
  const l = document.getElementById('linkTicketsAdmin');
  if(l){
    l.style.display = '';
    l.setAttribute('role','button'); l.setAttribute('tabindex','0');
    const go = ()=>openAdminTickets();
    l.addEventListener('click', go);
    l.addEventListener('keydown', e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); go(); } });
  }
  admRefreshBadge();
  admPollTimer = setInterval(()=>{ if(document.visibilityState==='visible') admRefreshBadge(); }, 120000);
  // пока открыт список, обновляем его раз в 30 секунд
  setInterval(()=>{
    if(document.visibilityState==='visible' && kgAdminGate.proof() && document.querySelector('.view.active[data-view="admin-tickets"]')) admLoadList(true);
  }, 30000);
}
function openAdminTickets(){
  pushView('admin-tickets',{sub:true,title:'Тикеты клиентов'});
  const lb = document.getElementById('admTkList');
  lb.classList.add('tk-anim'); setTimeout(()=>lb.classList.remove('tk-anim'), 900);
  admRenderList();
  admLoadList(false);
}
async function admLoadList(silent){
  const btn = document.getElementById('admTkRefresh'); if(btn && !silent) btn.classList.add('spin');
  try{
    const d = await admCall({ action:'admin_list' });
    const prev = JSON.stringify(state.admTickets);
    state.admTickets = d.tickets || [];
    admSetBadge(state.admTickets.filter(admNeedsReply).length);
    if(JSON.stringify(state.admTickets) !== prev || !silent){
      if(document.querySelector('.view.active[data-view="admin-tickets"]')) admRenderList();
    }
  }catch(e){
    if(!silent) showToast(ADM_ERRORS[String(e.message)] || 'Не удалось загрузить тикеты');
  }finally{
    const b = document.getElementById('admTkRefresh'); if(b) b.classList.remove('spin');
  }
}
function admRenderList(){
  const box = document.getElementById('admTkList');
  const all = state.admTickets;
  const needs = all.filter(admNeedsReply);
  const active = all.filter(t=>t.status==='open');
  const done = all.filter(t=>t.status!=='open');
  const f = state.admFilter;
  const list = f==='needs' ? needs : f==='active' ? active : f==='done' ? done : all;
  const seg = (id,label,n)=>'<button type="button" data-f="'+id+'" class="'+(f===id?'on':'')+'">'+label+'<span class="n">'+n+'</span></button>';
  const chev = '<svg class="tk-chev" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>';
  const cards = list.map((t,i)=>{
    const lm = t.last_message;
    const prev = lm ? '<span class="who '+(lm.sender==='support'?'support':'')+'">'+(lm.sender==='support'?'Вы':'Клиент')+':</span> '+escapeHtml(lm.body) : '';
    const needsR = admNeedsReply(t);
    const st = TK_ICONS[t.status] ? t.status : 'open';
    const pill = needsR ? '<span class="tk-pill needs">Ждёт ответа</span>'
      : t.status==='open' ? '<span class="tk-pill answered">Вы ответили</span>'
      : '<span class="tk-pill '+escapeHtml(st)+'">'+(TK_STATUS[st]||'')+'</span>';
    return '<div class="tk-card '+st+(needsR?' unread':'')+'" style="--i:'+i+'" tabindex="0" role="button" data-id="'+escapeHtml(t.id)+'">'
      +'<div class="tk-ic">'+TK_ICONS[st]+(needsR?'<span class="tk-dot" aria-label="Нужен ответ"></span>':'')+'</div>'
      +'<div class="tk-body">'
        +'<div class="tk-eyebrow"><span class="tk-id">'+escapeHtml(t.ticket_number||'')+' · '+escapeHtml(admWho(t))+'</span><span class="tk-time">'+profitPanel.msk(t.updated_at)+'</span></div>'
        +'<div class="tk-card-top"><span class="tk-topic">'+escapeHtml(t.topic)+'</span></div>'
        +'<div class="tk-prev">'+prev+'</div>'
        +'<div class="tk-card-bot">'+pill+'</div>'
      +'</div>'+chev+'</div>';
  }).join('');
  box.innerHTML =
    '<div class="tk-toolbar"><div class="tk-seg" role="tablist">'
      +seg('needs','Ждут ответа',needs.length)+seg('active','Открытые',active.length)+seg('all','Все',all.length)
    +'</div><button type="button" class="tk-refresh" id="admTkRefresh" aria-label="Обновить"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg></button></div>'
    +(cards || '<div class="tk-none">'+(f==='needs'?'Все обращения обработаны ✅':'В этом разделе пока ничего нет')+'</div>');
  box.querySelectorAll('.tk-seg button').forEach(b=>b.addEventListener('click',()=>{ state.admFilter=b.dataset.f; admRenderList(); }));
  document.getElementById('admTkRefresh').addEventListener('click',()=>admLoadList(false));
  box.querySelectorAll('.tk-card').forEach(c=>{
    const go=()=>openAdminTicket(c.dataset.id);
    c.addEventListener('click',go);
    c.addEventListener('keydown',e=>{ if(e.key==='Enter'||e.key===' '){ e.preventDefault(); go(); } });
  });
}
function admBubble(m){
  const mine = m.sender==='support';
  return '<div class="tk-msg '+(mine?'support':'user')+'"><span class="tk-who">'+(mine?'Вы':'Клиент')+'</span>'+escapeHtml(m.body)+'<time>'+profitPanel.msk(m.created_at)+'</time></div>';
}
async function openAdminTicket(id){
  state.admCur = id; state.admMsgCount = 0;
  pushView('admin-ticket-detail',{sub:true,title:'Тикет клиента'});
  document.getElementById('admTkHead').innerHTML = '';
  document.getElementById('admTkThread').innerHTML = '<div class="tk-closed-note">Загрузка…</div>';
  document.getElementById('admTkFooter').innerHTML = '';
  try{
    const d = await admCall({ action:'admin_get', ticket_id:id });
    if(state.admCur!==id) return;
    admRenderTicket(d.ticket, d.messages, true);
    clearInterval(admDetailTimer);
    admDetailTimer = setInterval(()=>admPollTicket(id), 15000);
  }catch(e){
    document.getElementById('admTkThread').innerHTML = '<div class="tk-closed-note">'+escapeHtml(ADM_ERRORS[String(e.message)] || 'Не удалось загрузить тикет')+'</div>';
  }
}
async function admPollTicket(id){
  const onDetail = document.querySelector('.view.active[data-view="admin-ticket-detail"]');
  if(!onDetail || state.admCur!==id || document.visibilityState!=='visible'){
    if(!onDetail){ clearInterval(admDetailTimer); }
    return;
  }
  try{
    const d = await admCall({ action:'admin_get', ticket_id:id });
    if(state.admCur!==id) return;
    if(d.messages.length !== state.admMsgCount || d.ticket.status !== state.admStatus) admRenderTicket(d.ticket, d.messages, false);
  }catch(_){}
}
function admRenderTicket(t, msgs, first){
  state.admStatus = t.status; state.admMsgCount = msgs.length;
  const who = t.username ? '@'+t.username : 'ID '+t.telegram_id;
  const name = [t.first_name,t.last_name].filter(Boolean).join(' ');
  const st = TK_ICONS[t.status] ? t.status : 'open';
  document.getElementById('admTkHead').innerHTML =
    '<span class="tk-topic">'+escapeHtml(t.topic)+'</span>'
    +'<span class="tk-pill '+escapeHtml(st)+'">'+(TK_STATUS[st]||'')+'</span>'
    +(t.ticket_number?'<span class="tk-num">'+escapeHtml(t.ticket_number)+'</span>':'')
    +(t.order_number?'<span class="tk-num">· заказ '+escapeHtml(t.order_number)+'</span>':'')
    +'<div class="tk-who-line"><b>'+escapeHtml(name||who)+'</b>'
    +(name?'<span>'+escapeHtml(who)+'</span>':'')
    +(t.username?'<button type="button" id="admOpenTg">Открыть в Telegram</button>':'')
    +'</div>';
  const ob=document.getElementById('admOpenTg'); if(ob) ob.addEventListener('click',()=>openExternalLink('https://t.me/'+t.username));
  const th = document.getElementById('admTkThread');
  const stick = first || (th.parentElement && (window.innerHeight + window.scrollY >= document.body.scrollHeight - 120));
  th.innerHTML = msgs.length ? msgs.map(admBubble).join('') : '<div class="tk-closed-note">В тикете нет сообщений.</div>';
  const f = document.getElementById('admTkFooter');
  if(t.status==='closed'){
    f.innerHTML = '<div class="tk-closed-note">Тикет закрыт. Писать в него нельзя, он удалится через 7 дней.</div>';
  }else if(!profitPanel.can('reply')){f.textContent='Только чтение'}else if(!document.getElementById('admReplyText')){
    f.innerHTML =
      '<div class="tk-compose"><textarea id="admReplyText" rows="1" maxlength="2000" placeholder="Ответ клиенту…" aria-label="Ответ клиенту"></textarea>'
      +'<button class="tk-send" id="admSendBtn" aria-label="Отправить ответ"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg></button></div>'
      +'<div class="tk-admin-bar" id="admBar"></div>';
    const ta=document.getElementById('admReplyText');
    ta.addEventListener('input',()=>{ ta.style.height='auto'; ta.style.height=Math.min(ta.scrollHeight,120)+'px'; });
    document.getElementById('admSendBtn').addEventListener('click',()=>admSend(null));
  }
  const bar = document.getElementById('admBar');
  if(bar){
    bar.innerHTML = '<button type="button" class="tk-act ok" id="admResolveBtn">✅ Ответить и решить</button>'
      +'<button type="button" class="tk-act bad" id="admCloseBtn">🔒 Закрыть</button>';
    document.getElementById('admResolveBtn').addEventListener('click',()=>admSend('resolved'));
    document.getElementById('admCloseBtn').addEventListener('click',()=>admConfirmClose());
  }
  if(stick) setTimeout(()=>{ th.lastElementChild && th.lastElementChild.scrollIntoView({block:'end'}); },0);
}
function admConfirmClose(){
  const f = document.getElementById('admTkFooter');
  const ex = document.getElementById('admCloseConfirm');
  if(ex){ ex.remove(); return; }
  f.insertAdjacentHTML('afterbegin',
    '<div class="tk-confirm" id="admCloseConfirm" role="alertdialog" aria-labelledby="admCfTitle"><b id="admCfTitle">Закрыть тикет?</b><p>'
    +'Клиент не сможет писать в этот тикет. Если в поле ниже есть текст, он будет отправлен перед закрытием.'
    +'</p><div class="tk-confirm-row"><button type="button" class="tk-confirm-no" id="admCfNo">Отмена</button><button type="button" class="tk-confirm-yes" id="admCfYes">Закрыть</button></div></div>');
  document.getElementById('admCfNo').addEventListener('click',()=>document.getElementById('admCloseConfirm').remove());
  document.getElementById('admCfYes').addEventListener('click',()=>{ document.getElementById('admCloseConfirm').remove(); admSend('closed'); });
  document.getElementById('admCfNo').focus();
}
let admBusy = false;
async function admSend(status){
  if(admBusy) return;
  const ta=document.getElementById('admReplyText');
  const text = ta ? ta.value.trim() : '';
  if(!text && !status){ showToast('Введите текст ответа'); if(ta) ta.focus(); return; }
  const id = state.admCur; if(!id) return;
  admBusy = true;
  const ctrls = ['admSendBtn','admResolveBtn','admCloseBtn'].map(x=>document.getElementById(x)).filter(Boolean);
  ctrls.forEach(b=>b.disabled=true);
  try{
    const d = await admCall({ action:'admin_reply', ticket_id:id, message:text, status:status });
    if(ta){ ta.value=''; ta.style.height='auto'; }
    showToast(d.delivered===false ? 'Сохранено, но Telegram не доставил (бот заблокирован?)'
      : status==='closed' ? 'Тикет закрыт' : status==='resolved' ? 'Ответ отправлен, тикет решён' : 'Ответ отправлен');
    const g = await admCall({ action:'admin_get', ticket_id:id });
    admRenderTicket(g.ticket, g.messages, true);
    admLoadList(true);
  }catch(e){
    const m=String(e.message);
    showToast(ADM_ERRORS[m] || 'Не удалось отправить ответ');
    if(m.includes('ticket_closed')) openAdminTicket(id);
    ctrls.forEach(b=>{ if(document.body.contains(b)) b.disabled=false; });
  }finally{
    admBusy = false;
    ['admSendBtn','admResolveBtn','admCloseBtn'].map(x=>document.getElementById(x)).filter(Boolean).forEach(b=>b.disabled=false);
  }
}

let lastBalanceCheckAt = 0;
document.addEventListener('visibilitychange', () => {
  if(document.visibilityState !== 'visible') return;
  const now = Date.now();
  if(now - lastBalanceCheckAt < 4000) return; // не долбим сервер при частых переключениях
  lastBalanceCheckAt = now;
  loadBalance();
});

