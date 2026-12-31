const fs=require('fs'),path=require('path');
module.exports=(note)=>{
 const read=p=>fs.readFileSync(path.join(__dirname,p),'utf8').replace(/\r/g,'');
 let s=read('../bot-guard/antifraud-bot/index.ts');
 function replace(a,b){if(!s.match(a))throw Error(String(a));s=s.replace(a,()=>b)}
 replace(/function triggerAutoDelivery[\s\S]*?(?=const UUID_RE)/,read('dispatch.ts')+'\n');
 replace(/ const info=res\?\.panel/, ` if(op==="ord_ok"&&res?.token&&!INTERNAL_SECRET){
   await tg("answerCallbackQuery",{callback_query_id:cq.id,text:"Не настроен запуск автовыдачи. Проверь INTERNAL_SECRET.",show_alert:true});return false;
 }
 const info=res?.reason|| (res?.panel`);
 replace(/"Нет доступа или действие недоступно";/, '"Нет доступа или действие недоступно");');
 replace(/const sum=res.price/, 'const warning=res.special?'+JSON.stringify(note)+':"";\n const sum=res.price');
 replace(/detail.slice\(0,380\),sum/, 'detail.slice(0,380),sum,warning');
 replace(/ if\(!res\?\.ok\)return fail\(\);/, ` if(!res?.ok){
  if(res?.reason||res?.panel){await tg("answerCallbackQuery",{callback_query_id:c.id,text:res.reason||"Заказ изменился. Начни заново.",show_alert:true});return null}
  return fail()
 }`);
 replace(/    triggerAutoDelivery\(id,result.provider\);[\s\S]*?return answer\("Одобрено ✅"\);/, `    const job=triggerAutoDelivery(id,result.provider);
    await answer("Модерация пройдена. Проверяю запуск выдачи.");
    const status=await job;
    await markDecided(cq,"Решение: "+by+" · "+result.provider+"\\n"+status);
    return;`);
 return s;
};
