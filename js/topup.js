/* ---------------- TOPUP ---------------- */
function renderTopupChips(){
  const grid = document.getElementById('topupChips');
  grid.innerHTML = '';
  TOPUP_AMOUNTS.forEach(a => {
    const chip = document.createElement('div');
    chip.className = 'chip';
    chip.innerHTML = `<div class="amt">${a.toLocaleString('ru-RU')} $</div>`;
    chip.addEventListener('click', () => { 
      state.topupAmount = a; 
      document.getElementById('topupCustom').value = ''; 
      syncTopupChips(); 
      updateTopupBtn(); 
    });
    grid.appendChild(chip);
  });
}

function syncTopupChips(){
  document.querySelectorAll('#topupChips .chip').forEach((c, i) => {
    c.classList.toggle('selected', TOPUP_AMOUNTS[i] === state.topupAmount);
  });
}

function selectTopupCustom(){
  const v = parseFloat(document.getElementById('topupCustom').value) || null;
  state.topupAmount = v && v > 0 ? v : null;
  syncTopupChips();
  updateTopupBtn();
}

// true, если оплата картой/СБП (Antilopay) сейчас недоступна этому аккаунту
// из-за недавней регистрации в боте. Пока state.accountCreatedAt не
// подгружен (null) — считаем НЕ заблокированным на клиенте: финальное слово
// в любом случае за сервером (create-antilopay-invoice отклонит запрос
// с error:'account_too_new', если проверка на клиенте почему-то была
// обойдена или устарела).
function isAntilopayLocked(){
  if(state.accountCreatedAt == null) return false;
  return (Date.now() - state.accountCreatedAt) < ANTILOPAY_MIN_ACCOUNT_AGE_HOURS * 3600 * 1000;
}

// Сколько часов осталось до разблокировки Antilopay (минимум 1, чтобы не
// показывать "через 0 ч").
function antilopayHoursLeft(){
  if(state.accountCreatedAt == null) return ANTILOPAY_MIN_ACCOUNT_AGE_HOURS;
  const leftMs = ANTILOPAY_MIN_ACCOUNT_AGE_HOURS * 3600 * 1000 - (Date.now() - state.accountCreatedAt);
  return Math.max(1, Math.ceil(leftMs / 3600000));
}

// Перекрашивает карточку Antilopay в заблокированный вид и, если она
// оказалась выбрана (например до подгрузки accountCreatedAt), переключает
// на CryptoBot по умолчанию. Вызывается после loadBalance() и при открытии
// экрана пополнения.
function updateAntilopayLock(){
  const card = document.querySelector('#topupMethods .method-card[data-method="antilopay"]');
  if(!card) return;
  const locked = isAntilopayLocked();
  card.classList.toggle('locked', locked);
  const feeEl = card.querySelector('.method-fee');
  if(feeEl){
    feeEl.textContent = locked
      ? `Доступно через ${antilopayHoursLeft()} ч после регистрации`
      : 'Оплатить нужно в течение 3 минут';
  }
  if(locked && state.topupMethod === 'antilopay'){
    state.topupMethod = 'cryptobot';
    syncTopupMethods();
    updateTopupBtn();
  }
}

function selectTopupMethod(method){
  if(!PAYMENT_METHODS[method]) return;
  if(method === 'antilopay' && isAntilopayLocked()){
    showToast(`Оплата картой/СБП станет доступна через ${antilopayHoursLeft()} ч после регистрации в боте`);
    return;
  }
  state.topupMethod = method;
  syncTopupMethods();
  updateTopupBtn();
  if(method === 'antilopay') loadAntilopayRate();
}

function syncTopupMethods(){
  document.querySelectorAll('#topupMethods .method-card').forEach(card => {
    card.classList.toggle('selected', card.dataset.method === state.topupMethod);
  });
}

function updateTopupBtn(){
  const btn = document.getElementById('topupBtn');
  const feeNote = document.getElementById('topupFeeNote');
  if(state.topupMethod === 'antilopay' && state.topupAmount && state.topupAmount > 0 && state.topupAmount < ANTILOPAY_MIN_AMOUNT_USD){
    btn.textContent = `Минимум ${ANTILOPAY_MIN_AMOUNT_USD.toString().replace('.', ',')}$ для СБП`;
    btn.classList.add('disabled');
    feeNote.style.display = 'none';
  } else if(state.topupAmount && state.topupAmount > 0){
    btn.textContent = state.topupMethod === 'ton' ? 'Продолжить' : 'Пополнить баланс';
    btn.classList.remove('disabled');

    const feeRate = PAYMENT_METHODS[state.topupMethod].feeRate;
    const totalDue = round2(state.topupAmount * (1 + feeRate));
    if(state.topupMethod === 'ton'){
      feeNote.textContent = `К отправке ${totalDue.toLocaleString('ru-RU', {minimumFractionDigits:2, maximumFractionDigits:2})} USDT, без комиссии`;
    } else if(state.topupMethod === 'antilopay'){
      // СБП: показываем сумму в рублях (с комиссией) по курсу ANTILOPAY_USD_RUB_RATE
      // Эквайринг удерживает комиссию из общей суммы платежа, поэтому делим на (1 - комиссия), а не умножаем на (1 + комиссия)
      if(!ANTILOPAY_USD_RUB_RATE){
        feeNote.textContent = 'Курс обновляется, попробуйте через минуту';
      } else {
        const totalRub = round2(state.topupAmount * ANTILOPAY_USD_RUB_RATE / (1 - ANTILOPAY_ACQUIRING_FEE));
        feeNote.textContent = `К оплате ${totalRub.toLocaleString('ru-RU', {minimumFractionDigits:2, maximumFractionDigits:2})} ₽`;
      }
    } else {
      feeNote.textContent = `К оплате ${totalDue.toLocaleString('ru-RU', {minimumFractionDigits:2, maximumFractionDigits:2})}$`;
    }
    feeNote.style.display = 'block';
  } else {
    btn.textContent = 'Выберите сумму';
    btn.classList.add('disabled');
    feeNote.style.display = 'none';
  }
}

// Создаёт счёт через Edge Function выбранного способа оплаты (CryptoBot или
// Lave Pay — см. PAYMENT_METHODS) и открывает страницу оплаты. Само
// зачисление баланса произойдёт позже, отдельно, когда платёжный сервис
// пришлёт вебхук после реальной оплаты — здесь мы только создаём счёт и
// переводим пользователя платить.
async function confirmTopup(){
  if(!state.topupAmount || state.topupAmount <= 0) return;

  const btn = document.getElementById('topupBtn');
  if(btn.classList.contains('disabled')) return;

  if(state.topupMethod === 'ton'){
    openTonPay();
    return;
  }

  if(state.topupMethod === 'antilopay' && state.topupAmount < ANTILOPAY_MIN_AMOUNT_USD){
    showToast(`Минимальная сумма для СБП — ${ANTILOPAY_MIN_AMOUNT_USD.toString().replace('.', ',')}$`);
    return;
  }

  // Подстраховка на случай, если состояние успело устареть (например,
  // accountCreatedAt подгрузился уже после того, как способ был выбран).
  // Окончательное решение всё равно за сервером — см. error:'account_too_new' ниже.
  if(state.topupMethod === 'antilopay' && isAntilopayLocked()){
    updateAntilopayLock();
    showToast(`Оплата картой/СБП станет доступна через ${antilopayHoursLeft()} ч после регистрации в боте`);
    return;
  }

  if(!supabaseClient){
    showToast('Supabase не настроен — впишите SUPABASE_URL и ключ в коде');
    return;
  }
  // Даём Telegram Desktop немного времени, если initData ещё не подтянулся
  // (см. waitForTelegramInitData) — раньше здесь была мгновенная проверка,
  // из-за которой на Desktop-клиенте могла ложно всплывать ошибка
  // "откройте через бота", хотя приложение было открыто корректно.
  btn.textContent = 'Проверяем...';
  btn.classList.add('disabled');
  const initData = await waitForTelegramInitData();
  if(!initData){
    needLoginForTopup();
    updateTopupBtn();
    return;
  }

  const method = PAYMENT_METHODS[state.topupMethod] || PAYMENT_METHODS.cryptobot;

  btn.textContent = 'Создаём счёт...';
  btn.classList.add('disabled');

  try {
    const { data, error } = await invokeRegion(method.functionName, {
      body: {
        init_data: initData,
        amount_rub: state.topupAmount
      }
    });

    if(error || data?.error){
      const code = data?.error;
      const messages = {
        bad_amount: 'Некорректная сумма пополнения',
        unauthorized: 'Не удалось подтвердить пользователя Telegram',
        cryptobot_error: 'CryptoBot временно недоступен. Попробуйте позже',
        lavepay_error: 'Lave Pay временно недоступен. Попробуйте позже',
        antilopay_error: 'Оплата картой временно недоступна. Попробуйте позже',
        rate_unavailable: 'Курс обновляется. Попробуйте через минуту',
        account_too_new: data?.retry_after_hours
          ? `Оплата картой/СБП станет доступна примерно через ${Math.ceil(Number(data.retry_after_hours))} ч после регистрации в боте`
          : 'Оплата картой/СБП пока недоступна для нового аккаунта',
        banned: 'Аккаунт заблокирован. Обратитесь в поддержку',
        cooldown: 'Слишком часто. Подождите несколько секунд',
        too_many_pending: 'У вас уже есть неоплаченные счета. Оплатите их или подождите',
        daily_limit: 'Достигнут суточный лимит пополнений',
        too_many_attempts: 'Слишком много попыток пополнения. Попробуйте позже или обратитесь в поддержку',
        db_error: 'Не удалось создать счёт. Попробуйте ещё раз'
      };
      showToast(messages[code] || 'Не удалось создать счёт. Попробуйте ещё раз');
      if(code === 'account_too_new') updateAntilopayLock(); // подчистить UI, если состояние успело разойтись с сервером
      return;
    }

    if(!data?.pay_url){
      showToast('Не удалось получить ссылку на оплату');
      return;
    }

    if(data.expires_in){
      showToast(`Ссылка на оплату действует ${Math.round(Number(data.expires_in)/60)} мин.`);
    }
    openExternalLink(data.pay_url);
  } catch(e){
    console.error(`${method.functionName} error:`, e);
    showToast('Не удалось создать счёт. Попробуйте ещё раз');
  } finally {
    updateTopupBtn();
  }
}

