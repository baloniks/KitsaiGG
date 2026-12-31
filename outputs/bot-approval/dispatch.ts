async function triggerAutoDelivery(purchaseId:string,provider:string):Promise<string>{
 const fn=new Map([["gameau","auto-delivery"],["gengine","auto-delivery1"],["holdboost","holdboost-deliver"]]).get(provider);
 const uncertain="⚠️ Запуск не подтверждён. Проверь очередь выдачи до любых повторных действий.";
 if(!fn||!INTERNAL_SECRET)return "⚠️ Запуск невозможен. Проверь настройки поставщика.";
 try{
  const response=await fetch(SUPABASE_URL+"/functions/v1/"+fn,{
   method:"POST",headers:{"Content-Type":"application/json","x-internal-secret":INTERNAL_SECRET},
   body:JSON.stringify({action:"deliver",purchase_id:purchaseId}),redirect:"error",signal:AbortSignal.timeout(14000)
  });
  if(!response.ok)return "⚠️ Сервис выдачи ответил HTTP "+response.status+". Проверь очередь.";
  const result=await response.json();
  if(result?.ok!==true)return uncertain;
  if(result.skipped){
   const messages:Record<string,string>={
    already_exists:"Запись выдачи уже есть. Повторного запуска не было.",
    auto_issue_disabled:"Запрет автовыдачи остаётся активным.",
    status:"Статус заказа изменился.",moderation:"Заказ ещё на проверке.",
    auto_delivery_off:"Автовыдача товара отключена.",other_provider:"Изменился поставщик.",
    manual_product:"Товар выдаётся вручную.",insert_error:"Ошибка записи в очередь.",
    no_gengine_offer:"Нет доступного предложения G-Engine."
   };
   return "⚠️ "+(Object.hasOwn(messages,result.skipped)?messages[result.skipped]:"Сервис пропустил запуск. Проверь очередь.")
  }
  if(result.status==="manual_review")return "⚠️ Поставщик требует ручной проверки.";
  if(result.status==="delivered")return "✅ Сервис подтвердил выдачу.";
  if(["started","pending","processing"].includes(result.status))return "🟢 Сервис принял заказ на автовыдачу.";
  return uncertain;
 }catch{return uncertain}
}
