/* ПК (≥860px, сайт): шапка товара переезжает в правую карточку «Ваш заказ»; регион остаётся сверху слева */
(function(){
  var mq = window.matchMedia('(min-width:860px)');
  function place(){
    ['item','premium','rate'].forEach(rvPlaceReviews);
    var h = document.getElementById('itemHeader'); if(!h) return;
    var view = h.closest('.view[data-view="item-detail"]') || document.querySelector('.view[data-view="item-detail"]');
    var card = view && view.querySelector('.buy-card'); if(!card) return;
    var desk = mq.matches && document.documentElement.classList.contains('web');
    if(desk){ if(h.parentNode !== card) card.insertBefore(h, card.firstChild); }
    else if(h.parentNode === card){ var w = view.querySelector(':scope > .rvTime') || view.querySelector('#itemInfo'); view.insertBefore(h, w); }
  }
  place();
  if(mq.addEventListener) mq.addEventListener('change', place); else mq.addListener(place);
  window.addEventListener('load', place);
})();
