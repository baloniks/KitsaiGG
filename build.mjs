import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { transform } from 'esbuild';

const read = path => readFileSync(path,'utf8').replace(/\r\n/g,'\n');
const files = JSON.parse(read('bundles.json'));
const check = process.argv.includes('--check');
const outputs = new Map();
let html = read('index.html');
for(const ext of ['css','js']){
  const source = files[ext].map(read).join(ext === 'js' ? '\n;\n' : '\n');
  // Classic scripts share browser globals. Keep top-level names and CSS rule order.
  const { code, warnings } = await transform(source, {
    loader: ext, charset:'utf8', minifyWhitespace:true,
    minifyIdentifiers:ext==='js', minifySyntax:ext==='js',
    treeShaking:false, legalComments:'inline'
  });
  for(const warning of warnings) console.warn(ext,warning.text,warning.location?.line);
  const path = 'bundles/shop.min.'+ext;
  const version = createHash('sha256').update(code).digest('hex').slice(0,16);
  const pattern = new RegExp('bundles/shop\\.min\\.'+ext+'\\?v=[a-f0-9]+','g');
  if(html.match(pattern)?.length !== 1) throw Error('Expected one reference to '+path);
  html = html.replace(pattern,path+'?v='+version);
  outputs.set(path,code);
  const gzipBefore=files[ext].reduce((sum,path)=>sum+gzipSync(read(path)).length,0);
  console.log(ext, files[ext].length,'-> 1, bytes',Buffer.byteLength(source),'->',Buffer.byteLength(code),
    'gzip',gzipBefore,'->',gzipSync(code).length);
}
outputs.set('index.html',html);
if(!check) mkdirSync('bundles',{recursive:true});
for(const [path,code] of outputs){
  if(check){
    if(read(path)!==code) throw Error('Stale '+path+'. Run npm run build');
  } else writeFileSync(path,code);
}
