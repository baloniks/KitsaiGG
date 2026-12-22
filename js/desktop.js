/* Сайт (html.web): перенос навигации в шапку, поиск в шапке, ссылки, подвал. В Telegram не выполняется. */
(function(){
  var root = document.documentElement;
  if(!root.classList.contains('web')) return;
  var BOT = 'https://t.me/' + (typeof BOT_USERNAME !== 'undefined' ? BOT_USERNAME : 'KitsaiGGRobot');
  var $ = function(id){ return document.getElementById(id); };

  // Навигация (бывший нижний таббар) уезжает в шапку между поиском и правой частью
  var top = $('mainHeader'), tabbar = $('tabbar'), right = top && top.querySelector('.topbar-right');
  // На телефоне (<860px) нижняя панель остаётся внизу, как в Telegram
  if(top && tabbar && right && window.matchMedia('(min-width:860px)').matches) top.insertBefore(tabbar, right);

  // Ссылки на бота
  ['webTgLink','whBot'].forEach(function(id){ var a = $(id); if(a) a.href = BOT; });

  // Логотип — на главную
  var brand = top && top.querySelector('.brand');
  if(brand) brand.addEventListener('click', function(){
    var si = $('catalogSearch'); if(si && si.value){ si.value = ''; $('webSearch').value=''; state.catalogQuery=''; $('webSearchBox').classList.remove('has-q'); }
    state.webPrevSection = null; state.catalogSection = null;
    goTab('catalog'); renderCatalogView();
  });

  // Поиск в шапке управляет штатным полем #catalogSearch
  var wi = $('webSearch'), wb = $('webSearchBox'), wc = $('webSearchClear'), ci = $('catalogSearch');
  function push(){
    var v = wi.value;
    wb.classList.toggle('has-q', !!v);
    if(ci){ ci.value = v; ci.dispatchEvent(new Event('input', {bubbles:true})); }
    if(v && document.querySelector('.view.active') && document.querySelector('.view.active').dataset.view !== 'catalog'){
      goTab('catalog');
    }
  }
  if(wi && ci){
    wi.addEventListener('input', push);
    wi.addEventListener('keydown', function(e){ if(e.key === 'Escape'){ wi.value = ''; push(); wi.blur(); } });
    wc.addEventListener('click', function(e){ e.preventDefault(); wi.value = ''; push(); wi.focus(); });
    document.addEventListener('keydown', function(e){
      var t = e.target, typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
      if((e.key === '/' && !typing && !e.ctrlKey && !e.metaKey) || ((e.ctrlKey || e.metaKey) && (e.key === 'k' || e.key === 'K'))){
        e.preventDefault(); wi.focus(); wi.select();
      }
    });
  }

  // Кнопка hero «Смотреть каталог»
  var wcb = $('whCatalog');
  if(wcb) wcb.addEventListener('click', function(){
    var t = $('webSectionTabs'); if(t) t.scrollIntoView({behavior:'smooth', block:'start'});
  });

  // Подвал
  var yr = $('wfYear'); if(yr) yr.textContent = new Date().getFullYear();
  var foot = $('webFooter');
  if(foot) foot.addEventListener('click', function(e){
    var a = e.target.closest('a[data-act]'); if(!a) return;
    var act = a.dataset.act, v = a.dataset.v;
    if(act === 'tab') goTab(v);
    else if(act === 'click'){ var el = $(v); if(el) el.click(); }
    else if(act === 'url') window.open(v === 'bot' ? BOT : v, '_blank', 'noopener');
  });
})();
