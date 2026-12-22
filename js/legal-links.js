/* Ссылки «оферта» и «политика конфиденциальности» в окне входа и в карточке гостя */
(function(){
  var TITLES = { terms:'Пользовательское соглашение', privacy:'Политика конфиденциальности' };
  function go(a){
    var v = a.getAttribute('data-legal'); if(!TITLES[v]) return;
    var ov = document.getElementById('authOverlay');
    if(ov) ov.classList.remove('show');            // прячем окно входа, введённое в нём сохраняется
    if(typeof pushView === 'function') pushView(v, {sub:true, title:TITLES[v]});
  }
  document.addEventListener('click', function(e){
    var a = e.target.closest && e.target.closest('[data-legal]'); if(!a) return;
    e.preventDefault(); go(a);
  });
  document.addEventListener('keydown', function(e){
    if(e.key !== 'Enter') return;
    var a = e.target.closest && e.target.closest('[data-legal]'); if(!a) return;
    e.preventDefault(); go(a);
  });
})();
