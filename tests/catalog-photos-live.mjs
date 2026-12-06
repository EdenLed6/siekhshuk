// Exercise the visible top five of eight grocery searches with actual catalog and image data.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {catalogAPI} from '../server/catalog.mjs';
import {indexItem,searchIndexed,skuIdentity} from '../dist/catalog-search.mjs';
const dir=new URL('../dist/',import.meta.url);
const json=path=>JSON.parse(readFileSync(new URL(path,dir)));
const {rows}=json('data/assortment.json');
const local=json('data/catalog.json').products.map(indexItem);
const pinned=new Set(local.map(p=>skuIdentity(p.id)));
for(const [id,name,brand,size,category] of rows){
  if(!pinned.has(skuIdentity(id)))local.push(indexItem({id,name,brand,size,category}));
}
const photos=json('data/photos.json');
const topics=['נייר טואלט','חלב תנובה','במבה','קפה','טונה','חיתולים','שמן זית','שמפו'];
let good=0,total=0,liveSearches=0;
for(const q of topics){
  const response=await catalogAPI(new Request('https://local/api/products?'+new URLSearchParams({q})));
  const sourceReady=response.ok;
  if(sourceReady)liveSearches++;
  const nationwide=sourceReady?(await response.json()).products:[];
  const sampled=searchIndexed(local,nationwide,q).slice(0,5);
  assert.equal(sampled.length,5,'Index must return five products even during a national outage: '+q);
  const outcomes=[];
  for(let i=0;i<sampled.length;i+=3){
    const group=await Promise.all(sampled.slice(i,i+3).map(async p=>{
      if(photos[p.id])return readFileSync(new URL(photos[p.id].slice(1),dir)).byteLength>=700;
      const reply=await catalogAPI(new Request('https://local/api/photo?barcode='+p.id));
      const bytes=await reply.arrayBuffer();
      return reply.ok && /^image\/(jpeg|webp|png)$/.test(reply.headers.get('Content-Type')||'') && bytes.byteLength>=700;
    }));
    outcomes.push(...group);
  }
  const n=outcomes.filter(Boolean).length;total+=outcomes.length;good+=n;
  console.log(JSON.stringify({query:q,liveNationalSearch:sourceReady,withPhoto:n,sampled:sampled.length,missingCodes:sampled.filter((p,i)=>!outcomes[i]).map(p=>p.id)}));
}
console.log(JSON.stringify({photos:good,sampled:total,liveSearches,searches:topics.length}));
