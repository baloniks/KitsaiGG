function kgCelebrate(amount){
 const box=kgBy('kgReward');box.replaceChildren();box.hidden=!(amount>0);
 if(box.hidden)return;
 box.innerHTML='<div class="kgBurst" aria-hidden="true"><div class="kgDisk"></div></div><div><b>+'+fmtNum(amount)+' KC</b><span>Кешбэк за покупку</span></div>';
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 for(let i=0;i<12;i++){
  const dot=document.createElement('i'),a=i*Math.PI/6,d=32+i%3*7;
  dot.style.cssText='--x:'+Math.cos(a)*d+'px;--y:'+Math.sin(a)*d+'px;animation-delay:'+(360+i%3*65)+'ms';
  box.firstChild.append(dot);
 }
}

