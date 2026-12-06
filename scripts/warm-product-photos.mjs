// Preload representative searches so common package photos render immediately on slow connections.
import {readFile,writeFile,rename,unlink} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {catalogAPI} from '../server/catalog.mjs';
import {indexItem,searchIndexed,skuIdentity} from '../dist/catalog-search.mjs';

const dir=new URL('../dist/',import.meta.url);
async function loadJson(path){return JSON.parse(await readFile(new URL(path,dir),'utf8'));}
const [{rows}, starters, featured]=await Promise.all([loadJson('data/assortment.json'),loadJson('data/photo-provenance.json'),loadJson('data/catalog.json')]);
const products=featured.products.slice(),known=new Set(products.map(p=>skuIdentity(p.id)));
for(const [id,name,brand,size,category] of rows){
  if(!known.has(skuIdentity(id)))products.push({id,name,brand,size,category});
}
const index=products.map(indexItem);
const topics=['נייר טואלט','נוזל כלים','חלב תנובה','חיתולים','שמפו','קפה','במבה','טונה','שמן זית','לחם','שוקולד','פסטה','אורז'];
const queue=new Map();
for(const q of topics){
  for(const item of searchIndexed(index,[],q).slice(0,8))queue.set(item.id,item);
}
for(const item of index.slice(28,42))queue.set(item.id,item);
const output='data/search-photo-provenance.json';
const previous=await loadJson(output).catch(()=>({}));
const entries={};
const budget=800000;
let totalBytes=0;
const pending=[...queue.values()].filter(p=>!starters[p.id]);
const encode="import io,sys\nfrom PIL import Image,ImageOps\nim=ImageOps.exif_transpose(Image.open(io.BytesIO(sys.stdin.buffer.read()))); im.thumbnail((300,300)); im.save(sys.stdout.buffer,format='WEBP',quality=79,method=4)";
async function prepare(item){
  if(previous[item.id]){
    const data=await readFile(new URL(previous[item.id].path.slice(1),dir)).catch(()=>null);
    if(data && createHash('sha256').update(data).digest('hex')===previous[item.id].sha256)return {entry:{...previous[item.id],bytes:data.length}};
  }
  const request='https://local/api/photo?barcode='+item.id;
  const reply=await catalogAPI(new Request(request));
  if(!reply.ok)return null;
  const sourceReply=await catalogAPI(new Request(request+'&info=1'));
  if(!sourceReply.ok)return null;
  const info=await sourceReply.json();
  const raw=Buffer.from(await reply.arrayBuffer());
  const result=spawnSync('python3',['-c',encode],{input:raw,maxBuffer:1300000});
  if(result.status!==0)throw Error('Unable to encode '+item.id);
  const bytes=result.stdout;
  const path='/assets/products/'+item.id+'.webp';
  return {data:bytes,entry:{name:item.name,path,source:info.source,sourceUrl:info.url,sha256:createHash('sha256').update(bytes).digest('hex'),bytes:bytes.length}};
}
await Promise.all(Array.from({length:3},async ()=>{
  for(let item;(item=pending.shift()) && totalBytes<budget;){
    const result=await prepare(item);
    if(!result || totalBytes+result.entry.bytes>budget)continue;
    totalBytes+=result.entry.bytes;
    entries[item.id]=result.entry;
    if(result.data)await writeFile(new URL(result.entry.path.slice(1),dir),result.data);
  }
}));
async function save(path,data){
  const url=new URL(path,dir),temp=new URL(path+'.next',dir);
  await writeFile(temp,JSON.stringify(data,null,2)+'\n');await rename(temp,url);
}
await save(output,entries);
await save('data/photos.json',Object.fromEntries(Object.entries({...entries,...starters}).map(([id,entry])=>[id,entry.path])));
// Prune only generated files recorded in the previous manifest and untouched since its build.
for(const [id,entry] of Object.entries(previous)){
  if(entries[id] || starters[id] || entry.path!=='/assets/products/'+id+'.webp')continue;
  const url=new URL(entry.path.slice(1),dir);
  const bytes=await readFile(url).catch(()=>null);
  if(bytes && createHash('sha256').update(bytes).digest('hex')===entry.sha256)await unlink(url);
}
console.log(JSON.stringify({featured:Object.keys(starters).length,extra:Object.keys(entries).length,extraBytes:totalBytes}));
