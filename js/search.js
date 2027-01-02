// Поиск. Точное совпадение важнее синонима и опечатки.
const kgAliases = ['telegram телеграм телеграмм телега тг tg','premium премиум','stars звезды старс','steam стим','roblox роблокс','robux робуксы','pubg пабг','playstation пс psn','spotify спотифай','discord дискорд','youtube ютуб','netflix нетфликс','chatgpt чатгпт gpt','genshin геншин','brawl бравл','minecraft майнкрафт','valorant валорант','tiktok тикток','free фри','fire фаер файр','mobile мобайл','legends легендс','honkai хонкай','fortnite фортнайт','apple эпл','xbox иксбокс','arena арена','breakout брейкаут','delta дельта','force форс','marvel марвел','rivals райвалс','blood блад','strike страйк'].map(x=>x.split(' '));
const kgNorm=x=>String(x??'').toLowerCase().replace(/ё/g,'е').replace(/[^a-zа-я0-9]+/g,' ').trim();
function kgNear(a,b){
 const k=a.length>=8?2:1;
 if(a.length<4||a.length>40||Math.abs(a.length-b.length)>k)return false;
 let last=Array.from({length:b.length+1},(_,i)=>i), prev;
 for(let i=1;i<=a.length;i++){
  const row=[i];
  for(let j=1;j<=b.length;j++){
   row[j]=Math.min(row[j-1]+1,last[j]+1,last[j-1]+Number(a[i-1]!==b[j-1]));
   if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])row[j]=Math.min(row[j],prev[j-2]+1);
  }
  if(Math.min(...row)>k)return false;
  prev=last; last=row;
 }
 return last[b.length]<=k;
}
const kgShort=new Map([['ff','free fire'],['фф','free fire'],['mlbb','mobile legends'],['млбб','mobile legends'],['hsr','honkai star rail'],['хср','honkai star rail'],['генш','genshin'],['пубг','pubg'],['робукс','robux']]);
const kgKeys="qwertyuiop[]asdfghjkl;'zxcvbnm,.",kgRu='йцукенгшщзхъфывапролджэячсмитьбю';
function kgRank(raw,...texts){
 const original=kgRankWords(raw,...texts);
 if(original<=2||String(raw).length>100)return original;
 const expand=s=>kgNorm(s).split(' ').map(w=>kgShort.get(w)||w).join(' ');
 const mapped=expand(raw),lower=String(raw).toLowerCase();
 const corrected=lower.replace(/[a-zа-яё]{3,}/g,w=>{
   const [a,b]=/[а-яё]/.test(w)?[kgRu,kgKeys]:[kgKeys,kgRu];
   return Array.from(w,c=>b[a.indexOf(c)]||c).join('')
 });
 return Math.min(original,mapped===kgNorm(raw)?Infinity:kgRankWords(mapped,...texts)+3,
   corrected===lower?Infinity:kgRankWords(expand(corrected),...texts)+6)
}
function kgRankWords(raw,...texts){
 const q=kgNorm(raw), title=kgNorm(texts[0]);
 if(q.length>100)return Infinity;
 if(!q)return String(raw).trim()&&!texts.some(t=>String(t).includes(raw))?Infinity:0;
 if(q===title)return 0;
 if(title.includes(q))return 1;
 const hay=kgNorm(texts.join(' '));
 if(hay.includes(q))return 2;
 const words=hay.split(' '), packed=hay.replaceAll(' ','');
 if(q.length>=4&&packed.includes(q.replaceAll(' ','')))return 3;
 let score=3;
 for(const t of q.split(' ')){
  if(words.some(w=>w.startsWith(t)))continue;
  const alias=kgAliases.find(g=>g.includes(t));
  if(alias?.some(w=>words.includes(w))){score+=1;continue}
  if(/\d/.test(t))return Infinity;
  if(words.slice(0,40).some(w=>kgNear(t,w))||kgAliases.some(g=>g.some(w=>words.includes(w))&&g.some(w=>kgNear(t,w)))){score+=3;continue}
  return Infinity;
 }
 return score;
}
function kgOrderRank(e){
 const x=e.item||e.guide||e.offer;
 return kgRank(state.catalogQuery,x.title,x.sub,x.desc,...(e.guide?.highlights||e.offer?.includes||[]));
}
