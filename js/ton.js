/* ---------------- НЕДАВНИЕ ПОПОЛНЕНИЯ TON (хранятся 1 час) ---------------- */
const TON_STATUS_LABEL = {
  created: 'Ожидает оплаты',
  sent: 'Проверяется',
  credited: 'Зачислено',
  rejected: 'Отклонено'
};
const TON_STATUS_COLOR = {
  created: 'var(--gold)',
  sent: 'var(--accent-2)',
  credited: 'var(--green)',
  rejected: 'var(--danger)'
};

function showTonPayView(t){
  state.tonTopup = { id: t.id, comment: t.comment, amount: Number(t.amount) };
  const amountStr = String(Number(t.amount));
  document.getElementById('tonPayAddress').textContent = TON_RECEIVER_ADDRESS;
  document.getElementById('tonPayAmount').textContent = amountStr + ' USDT';
  document.getElementById('tonPayAmount').dataset.copy = amountStr;
  document.getElementById('tonPayComment').textContent = t.comment;
  document.getElementById('tonPayComment').dataset.copy = t.comment;
  const sentBtn = document.getElementById('tonPaySentBtn');
  sentBtn.style.display = '';
  sentBtn.disabled = false;
  sentBtn.textContent = 'Отправил';
  document.getElementById('tonPayDone').style.display = 'none';
  pushView('ton-pay', {sub:true, title:'Пополнение USDT (TON)'});
}

async function loadTonRecent(){
  const box = document.getElementById('tonRecent');
  const list = document.getElementById('tonRecentList');
  if(!box || !list) return;
  if(!supabaseClient){ box.style.display = 'none'; return; }
  try {
    const initData = await waitForTelegramInitData();
    if(!initData){ box.style.display = 'none'; return; }
    const { data, error } = await invokeRegion(TON_TOPUP_FUNCTION, {
      body: { action: 'list', init_data: initData }
    });
    if(error || !data?.ok || !Array.isArray(data.items) || !data.items.length){
      box.style.display = 'none';
      return;
    }
    list.innerHTML = '';
    data.items.forEach(it => {
      const row = document.createElement('div');
      row.style.cssText = 'border:1px solid var(--border); background:var(--surface); border-radius:var(--radius-sm); padding:12px; display:flex; align-items:center; justify-content:space-between; gap:10px;';

      const left = document.createElement('div');
      const title = document.createElement('div');
      title.style.cssText = 'font-weight:600; font-size:14px;';
      title.textContent = Number(it.amount_usd) + ' USDT';
      const time = document.createElement('div');
      time.style.cssText = 'font-size:12px; color:var(--text-muted); margin-top:2px;';
      time.textContent = new Date(it.created_at).toLocaleTimeString('ru-RU', { hour:'2-digit', minute:'2-digit' });
      left.appendChild(title);
      left.appendChild(time);

      const right = document.createElement('div');
      right.style.cssText = 'text-align:right;';
      const st = document.createElement('div');
      st.style.cssText = 'font-size:12.5px; font-weight:600; color:' + (TON_STATUS_COLOR[it.status] || 'var(--text-muted)') + ';';
      st.textContent = TON_STATUS_LABEL[it.status] || it.status;
      right.appendChild(st);

      if(it.status === 'created'){
        const btn = document.createElement('button');
        btn.className = 'btn-secondary';
        btn.style.cssText = 'width:auto; margin-top:6px; padding:7px 12px; font-size:12.5px;';
        btn.textContent = 'Открыть';
        btn.addEventListener('click', () => showTonPayView({
          id: it.id, comment: it.comment, amount: it.amount_usd
        }));
        right.appendChild(btn);
      }

      row.appendChild(left);
      row.appendChild(right);
      list.appendChild(row);
    });
    box.style.display = 'block';
  } catch(e){
    console.error('ton recent error:', e);
    box.style.display = 'none';
  }
}

/* ---------------- TON PAY (пополнение USDT через Tonkeeper) ---------------- */
let tonPayBusy = false;
async function openTonPay(){
  if(tonPayBusy) return;
  const amount = round2(state.topupAmount);
  if(!amount || amount < TON_MIN_USDT){
    showToast(`Минимальная сумма — ${TON_MIN_USDT} USDT`);
    return;
  }
  if(!supabaseClient){
    showToast('Supabase не настроен — впишите SUPABASE_URL и ключ в коде');
    return;
  }

  tonPayBusy = true;
  const btn = document.getElementById('topupBtn');
  btn.textContent = 'Создаём заявку...';
  btn.classList.add('disabled');
  try {
    const initData = await waitForTelegramInitData();
    if(!initData){
      needLoginForTopup();
      return;
    }
    const { data, error } = await invokeRegion(TON_TOPUP_FUNCTION, {
      body: { action: 'create', init_data: initData, amount_usd: amount }
    });
    if(error || data?.error || !data?.id || !data?.comment){
      const messages = {
        bad_amount: `Минимальная сумма — ${TON_MIN_USDT} USDT`,
        unauthorized: 'Не удалось подтвердить пользователя Telegram',
        banned: 'Аккаунт заблокирован. Обратитесь в поддержку',
        profile_not_found: 'Профиль не найден. Откройте бота и нажмите /start',
        too_many_pending: 'Можно не больше 3 неоплаченных или проверяемых заявок за час. Оплатите текущие (см. «Недавние пополнения») или подождите',
        too_many_attempts: 'Слишком много попыток. Попробуйте позже или напишите в поддержку',
        db_error: 'Не удалось создать заявку. Попробуйте ещё раз'
      };
      showToast(messages[data?.error] || 'Не удалось создать заявку. Попробуйте ещё раз');
      return;
    }

    // Сумму берём из ответа сервера: она же уйдёт в карточку для админа
    const amountStr = String(Number(data.amount_usd) || amount);
    state.tonTopup = { id: data.id, comment: data.comment, amount: Number(amountStr) };
    document.getElementById('tonPayAddress').textContent = TON_RECEIVER_ADDRESS;
    document.getElementById('tonPayAmount').textContent = amountStr + ' USDT';
    document.getElementById('tonPayAmount').dataset.copy = amountStr;
    document.getElementById('tonPayComment').textContent = data.comment;
    document.getElementById('tonPayComment').dataset.copy = data.comment;
    const sentBtn = document.getElementById('tonPaySentBtn');
    sentBtn.style.display = '';
    sentBtn.disabled = false;
    sentBtn.textContent = 'Отправил';
    document.getElementById('tonPayDone').style.display = 'none';
    pushView('ton-pay', {sub:true, title:'Пополнение USDT (TON)'});
  } catch(e){
    console.error('ton-topup create error:', e);
    showToast('Не удалось создать заявку. Попробуйте ещё раз');
  } finally {
    tonPayBusy = false;
    updateTopupBtn();
  }
}

async function sendTonPaid(){
  const t = state.tonTopup;
  if(!t || !t.id){
    showToast('Заявка не найдена. Вернитесь назад и создайте её заново');
    return;
  }
  const sentBtn = document.getElementById('tonPaySentBtn');
  if(sentBtn.disabled) return;
  sentBtn.disabled = true;
  sentBtn.textContent = 'Отправляем...';
  try {
    const initData = await waitForTelegramInitData();
    if(!initData){
      showToast('Откройте приложение через Telegram-бота');
      sentBtn.disabled = false;
      sentBtn.textContent = 'Отправил';
      return;
    }
    const { data, error } = await invokeRegion(TON_TOPUP_FUNCTION, {
      body: { action: 'sent', init_data: initData, topup_id: t.id }
    });
    if(error || data?.error || !data?.ok){
      showToast(data?.error === 'not_found'
        ? 'Заявка не найдена. Вернитесь назад и создайте её заново'
        : 'Не удалось отправить. Попробуйте ещё раз');
      sentBtn.disabled = false;
      sentBtn.textContent = 'Отправил';
      return;
    }
    let doneMsg;
    if(data.status === 'credited'){
      doneMsg = '✅ Эта заявка уже зачислена на ваш баланс. Если баланс не изменился, напишите нам:';
    } else if(data.status === 'rejected'){
      doneMsg = '❌ Эта заявка была отклонена. Если вы отправили средства, напишите нам:';
    } else if(data.notified === false){
      doneMsg = '⚠️ Платёж проверяется автоматически, но уведомить менеджера не удалось. Если через 5 минут баланс не изменился, напишите нам:';
    } else {
      doneMsg = '✅ Платёж проверяется автоматически — баланс пополнится в течение 1–2 минут. Если через 10 минут баланс не изменился, напишите нам:';
    }
    document.getElementById('tonPayDoneText').textContent = doneMsg;
    sentBtn.style.display = 'none';
    document.getElementById('tonPayDone').style.display = 'block';
    loadTonRecent();
  } catch(e){
    console.error('ton-topup sent error:', e);
    showToast('Не удалось отправить. Попробуйте ещё раз');
    sentBtn.disabled = false;
    sentBtn.textContent = 'Отправил';
  }
}

