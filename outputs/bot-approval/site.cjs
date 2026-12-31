const fs=require('fs'),root='D:/KitsaiGG-fraud-link/';
let s=fs.readFileSync('D:/KitsaiGG/js/profit.js','utf8').replace(/\r/g,'\n').replace(/\n\n/g,'\n');
s=fs.readFileSync('D:/KitsaiGG/js/profit.js','utf8').replace(/\r\n/g,'\n');
const marker="  if((tab==='moderated'&&can('approve')";
if(!s.includes(marker))throw Error('version');
s=s.replace(marker,`  const autoBlocked=tab==='queue'&&r.mode==='fraud'&&r.approval_block==='Автовыдача запрещена'
   ||tab==='moderated'&&r.blocked==='Автовыдача запрещена';
  if(autoBlocked&&can('fraud')&&can('lift')&&r.telegram_id){
   const liftAuto=button('Снять запрет автовыдачи',async()=>{
    const stamp=pageSeq,uid=String(r.telegram_id);
    if(busy||liftAuto.disabled)return;
    liftAuto.disabled=true;
    try{
     const res=await call({action:'browse',tab:'fraud',offset:0,query:uid});
     if(stamp!==pageSeq||!liftAuto.isConnected)return;
     const item=res.rows?.find(x=>String(x.telegram_id)===uid);
     if(!res.mayLift||!item||!item.auto_issue_disabled||!item.updated_at||item.status==='banned'){
      showToast('Проверь ограничения в разделе «Антифрод» и обнови заказ.');return
     }
     confirmAction('enableAuto',{uid,at:item.updated_at},'Снять запрет автовыдачи для Telegram ID '+uid+'? Это затронет и будущие заказы. Остальные ограничения сохранятся. Для этого заказа затем нажми «Одобрить и отправить на автовыдачу».')
    }catch(e){if(stamp===pageSeq)showToast(e.message)}
    finally{liftAuto.disabled=false}
   });
   box.append(liftAuto)
  }
`+marker);
fs.writeFileSync(root+'js/profit.js',s);
process.chdir(root);
const es=require('node:url').pathToFileURL(require.resolve('esbuild')).href;require('node:module').registerHooks({resolve(s,c,n){return n(s==='esbuild'?es:s,c)}});import(require('node:url').pathToFileURL(root+'build.mjs').href);
