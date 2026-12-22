/* ---------------- ПРОМОКОДЫ ---------------- */
const PROMO_ERROR_MESSAGES = {
  MISSING_PARAMS: 'Введите промокод',
  INVALID_INIT_DATA: 'Не удалось подтвердить пользователя Telegram',
  PROFILE_NOT_FOUND: 'Профиль не найден',
  PROMO_NOT_FOUND: 'Промокод не найден',
  PROMO_INACTIVE: 'Промокод больше не активен',
  PROMO_EXPIRED: 'Срок действия промокода истёк',
  PROMO_LIMIT_REACHED: 'Промокод исчерпан',
  PROMO_ALREADY_USED: 'Вы уже использовали этот промокод',
  SERVER_ERROR: 'Ошибка сервера. Попробуйте позже'
};

async function applyPromoCode(){
  const input = document.getElementById('promoInput');
  const btn = document.getElementById('btnPromoApply');
  const code = input.value.trim();

  if(!code){ showToast('Введите промокод'); return; }

  const initData = await waitForTelegramInitData();
  if(!initData){
    showToast('Откройте приложение через Telegram-бота, чтобы применить промокод');
    return;
  }

  const prevText = btn.textContent;
  btn.textContent = '...';
  btn.disabled = true;

  try {
    // Идём напрямую через fetch, а не supabaseClient.functions.invoke() —
    // в некоторых версиях supabase-js тело ответа при не-2xx статусе
    // невозможно надёжно прочитать через выброшенное исключение (оно уже
    // "использовано" внутри библиотеки). Прямой fetch даёт полный контроль
    // над Response и гарантированно позволяет прочитать JSON с кодом ошибки.
    const resp = await fetch(`${SUPABASE_URL}/functions/v1/redeem-promo?forceFunctionRegion=eu-central-1`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${SUPABASE_ANON_KEY}`,
        'apikey': SUPABASE_ANON_KEY
      },
      body: JSON.stringify({ code, init_data: initData })
    });

    let data = null;
    try { data = await resp.json(); } catch(parseErr){
      console.error('redeem-promo: не удалось разобрать ответ', parseErr);
    }

    if(!resp.ok || data?.error){
      const errCode = data?.error || null;
      console.error('redeem-promo error:', errCode, 'status:', resp.status);
      showToast(PROMO_ERROR_MESSAGES[errCode] || 'Не удалось применить промокод');
      return;
    }

    const credited = Number(data?.credited);
    const newKcoinBalance = Number(data?.kcoin_balance);

    if(!Number.isNaN(newKcoinBalance)){
      state.kcoinBalance = newKcoinBalance;
      renderBalance();
    }

    input.value = '';
    showToast(!Number.isNaN(credited) ? `Начислено ${credited.toLocaleString('ru-RU')} KC` : 'Промокод применён');

  } catch(e){
    console.error('redeem-promo error:', e);
    showToast('Не удалось применить промокод. Попробуйте ещё раз');
  } finally {
    btn.textContent = prevText;
    btn.disabled = false;
  }
}

function openTopup(){
  state.topupAmount = null;
  state.topupMethod = 'cryptobot';
  document.getElementById('topupCustom').value = '';
  renderTopupChips();
  syncTopupChips();
  syncTopupMethods();
  updateTopupBtn();
  updateAntilopayLock(); // перерисовать карточку Antilopay по уже известному accountCreatedAt
  loadAntilopayRate();
  pushView('topup', {sub:true, title:'Пополнение баланса'});
  loadTonRecent();
}

