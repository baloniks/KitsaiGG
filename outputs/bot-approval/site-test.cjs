const {JSDOM}=require('jsdom'),fs=require('fs'),assert=require('assert/strict');
(async()=>{
for(const t of ['queue','moderated'])for(const pc of [false,true]){
const w=new JSDOM('<div id="admConfirm"></div><div id="list"></div>',{runScripts:'outside-only'}).window;
w.HTMLElement.prototype.scrollIntoView=()=>{};w.showToast=()=>{};w.getTelegramInitData=()=>pc?'':'tg';w.getWebInitData=async()=>'web';
let calls=[],permit=true;
w.invokeRegion=async(n,{body})=>{calls.push(body);return {data:{mayLift:permit,rows:[{telegram_id:'44',updated_at:'time',auto_issue_disabled:true}]}}};
const view=w.eval(fs.readFileSync('js/profit.js','utf8').replace('return {authorize,','return {show:(t,perm)=>{tab=t;allowed=new Set(perm);const r={telegram_id:"44",price_rub:1,mode:"fraud",approval_block:"Автовыдача запрещена",blocked:"Автовыдача запрещена"};const l=$("list");l.replaceChildren();if(document.documentElement.className)gridList(l,[r]);else l.append(card(r))},authorize,')+'\nprofitPanel');
if(pc)w.document.documentElement.className='web';
const btn=()=>[...w.document.querySelectorAll('button')].find(x=>x.textContent==='Снять запрет автовыдачи');
view.show(t,['fraud']);assert(!btn());view.show(t,['fraud','lift']);assert(btn());assert(!calls.length);
permit=false;await btn().onclick();assert(!w.document.querySelector('#admConfirm button'));
permit=true;await btn().onclick();assert.equal(calls.at(-1).query,'44');assert.equal(w.document.querySelector('#admConfirm button').textContent,'Подтвердить');
assert(!calls.some(b=>b.action==='change'));w.document.querySelector('#admConfirm button:last-child').click();
assert(!w.document.querySelector('#admConfirm button'));console.log('PASS',t,pc?'desktop':'mobile');
}})().catch(e=>{console.error(e);process.exitCode=1})
