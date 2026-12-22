/* Юридические документы: оглавление, разворот разделов, ссылки между документами */
(function(){
  var VIEWS={terms:['terms','Пользовательское соглашение'],privacy:['privacy','Политика конфиденциальности'],refund:['refund-policy','Политика возвратов']};
  function act(e){
    var t=e.target.closest&&e.target.closest('[data-lg-go],[data-lg-all],[data-lg-doc]'); if(!t) return;
    if(t.hasAttribute('data-lg-go')){
      var el=document.getElementById(t.getAttribute('data-lg-go')); if(!el) return;
      el.open=true; var toc=t.closest('details'); if(toc) toc.open=false;
      el.scrollIntoView({behavior:'smooth',block:'start'}); return;
    }
    if(t.hasAttribute('data-lg-all')){
      var root=t.closest('.lg'); var secs=root.querySelectorAll('.lg-sec');
      var open=!Array.prototype.every.call(secs,function(d){return d.open;});
      secs.forEach(function(d){d.open=open;}); t.textContent=open?'Свернуть всё':'Развернуть всё'; return;
    }
    var v=VIEWS[t.getAttribute('data-lg-doc')]; if(v&&typeof pushView==='function') pushView(v[0],{sub:true,title:v[1]});
  }
  document.addEventListener('click',act);
  document.addEventListener('keydown',function(e){ if(e.key==='Enter') act(e); });
})();
