// node tests/check.mjs • Работает без сети и зависимостей.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createContext, Script, runInContext } from 'node:vm';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
const html=read('index.html');
const scripts=[...html.matchAll(/<script defer src="\.\/(js\/[^"]+)"><\/script>/g)].map(m=>m[1]);
const styles=[...html.matchAll(/<link rel="stylesheet" href="\.\/(css\/[^"]+)">/g)].map(m=>m[1]);
for(const [dir,files] of [['css',styles],['js',scripts]]){
  assert.deepEqual([...files].sort(),readdirSync(new URL('../'+dir,import.meta.url)).filter(f=>f.endsWith('.'+dir)).map(f=>dir+'/'+f).sort());
}
for(const path of styles){
  const css=read(path).replace(/\/\*[\s\S]*?\*\//g,'');
  assert.equal(css.split('{').length,css.split('}').length,path);
}
for(const file of readdirSync(new URL('../assets/',import.meta.url))){
  assert.ok((html+styles.map(read).join('')).includes('assets/'+file),file);
}
const noop=()=>{};
const node=()=>({
  style:{setProperty:noop},dataset:{},children:[],classList:{contains:()=>false,add:noop,remove:noop,toggle:noop},
  addEventListener:noop,querySelector:()=>null,querySelectorAll:()=>[],closest:()=>null,
  append:noop,replaceChildren:noop,setAttribute:noop
});
const nodes=new Map();
function by(id){
  if(!nodes.has(id))nodes.set(id,node());
  return nodes.get(id);
}
const storage={getItem:()=>null,setItem:noop};
const doc={...node(),documentElement:node(),getElementById:by,createElement:node};
const ctx=createContext({
  document:doc,localStorage:storage,sessionStorage:storage,navigator:{userAgent:''},location:{search:'',hash:''},
  URL,URLSearchParams,console,performance,matchMedia:()=>({matches:false,addEventListener:noop}),
  setInterval:noop,setTimeout:noop,clearTimeout:noop,clearInterval:noop,addEventListener:noop,
  supabase:{createClient:()=>({auth:{getSession:async()=>({data:{session:null}})}})}
});
ctx.window=ctx;
// Запуск всех классических скриптов в общей области видимости до DOMContentLoaded.
for(const path of scripts)new Script(read(path),{filename:path}).runInContext(ctx);
const evaluate=code=>runInContext(code,ctx);
assert.equal(await evaluate('waitForTelegramInitData()'),'');
evaluate("supabaseClient.auth.getSession=async()=>({data:{session:{access_token:'example'}}})");
assert.equal(await evaluate('waitForTelegramInitData()'),'web:example');
ctx.Telegram={WebApp:{initData:'example-mini-app'}};
assert.equal(await evaluate('waitForTelegramInitData()'),'example-mini-app');
assert.equal(evaluate("Number.isFinite(kgRank('telgeram','Telegram'))"),true);
assert.equal(evaluate("Number.isFinite(kgRank('тг звёзды','Telegram Stars'))"),true);
assert.equal(evaluate('rvCount(21)'),'21 отзыв');
assert.equal(evaluate('fmtEtaMinutes(90)'),'1 ч 30 мин');
console.log('OK',scripts.length,'скриптов,',styles.length,'таблиц стилей, ресурсы и базовые сценарии');
