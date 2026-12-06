// Independent image decoding, including the actual API bytes from public product-photo sources.
// Requires Node, Python/Pillow, and network for the selected cases.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { api } from '../server/api.mjs';

const dist = new URL('../dist/',import.meta.url);
const data = async path=>JSON.parse(await readFile(new URL(path,dist),'utf8'));
const [featured,map,wide] = await Promise.all([data('data/catalog.json'),data('data/photos.json'),data('data/assortment.json')]);
const first=featured.products.map(p=>({...p,group:'featured'}));
const categories=[...new Set(wide.rows.map(r=>r[4]))];
const extras=categories.map(category=>{
  const group=wide.rows.filter(r=>r[4]===category && !first.some(p=>p.id===r[0]));
  const [id,name]=group[Math.floor(group.length/2)];
  return {id,name,group:'stratified'};
});
const pending=[...first,...extras];
const report=[];
const dir=process.env.SAL_PHOTO_QA_OUTPUT;
if(dir) await mkdir(dir,{recursive:true});
async function inspect(p) {
  let bytes,source;
  if(map[p.id]){
    const path=map[p.id].replace(/^\//,'');
    assert.ok(path.includes(p.id),'Local photograph path must reference matching product');
    bytes=await readFile(new URL(path,dist));source='local';
  }else{
    const url='https://qa.example/api/photo?barcode='+p.id;
    const response=await api(new Request(url));
    if(response.status===404) return {...p,available:false};
    assert.equal(response.status,200,p.id);
    assert.match(response.headers.get('content-type')||'',/^image\/(jpeg|webp|png)$/);
    bytes=Buffer.from(await response.arrayBuffer());
    const info=await (await api(new Request(url+'&info=1'))).json();
    assert.equal(info.id,p.id);
    assert.ok(info.url.startsWith('https://') && info.source);
    source=info.source;
  }
  const python="from PIL import Image\nimport io,sys\nim=Image.open(io.BytesIO(sys.stdin.buffer.read())); im.load(); print(im.width,im.height,im.format)";
  const decoded=spawnSync('python3',['-c',python],{input:bytes,encoding:'utf8'});
  assert.equal(decoded.status,0,p.id+' '+decoded.stderr);
  const [w,h,format]=decoded.stdout.trim().split(' ');
  assert.ok(Number(w)>=32&&Number(h)>=32,p.id+' tiny/non-useful cover');
  if(dir) await writeFile(dir+'/'+p.id+'.'+format.toLowerCase(),bytes);
  return {...p,available:true,w:Number(w),h:Number(h),source,sha256:createHash('sha256').update(bytes).digest('hex')};
}
await Promise.all(Array.from({length:4},async()=>{
  for(let p;(p=pending.shift());)report.push(await inspect(p));
}));
for(const group of ['featured','stratified']) {
  const sampled=report.filter(r=>r.group===group),success=sampled.filter(r=>r.available);
  assert.ok(success.length,group+' had no decodable exact packshot');
  console.log(JSON.stringify({group,sampled:sampled.length,decoded:success.length,uniqueImages:new Set(success.map(r=>r.sha256)).size,
      unavailable:sampled.filter(r=>!r.available).map(r=>r.id),sources:[...new Set(success.map(r=>r.source))]}));
}
if(dir)await writeFile(dir+'/report.json',JSON.stringify(report,null,2));
