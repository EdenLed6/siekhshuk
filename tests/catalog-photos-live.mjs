// Exercise the visible top five of eight grocery searches using the local catalog and site illustrations.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {productImage} from '../dist/catalog-images.mjs';
import {indexItem,searchIndexed,skuIdentity} from '../dist/catalog-search.mjs';
const dir=new URL('../dist/',import.meta.url);
const json=path=>JSON.parse(readFileSync(new URL(path,dir)));
const {rows}=json('data/assortment.json');
const local=json('data/catalog.json').products.map(indexItem);
const pinned=new Set(local.map(p=>skuIdentity(p.id)));
for(const [id,name,brand,size,category] of rows){
  if(!pinned.has(skuIdentity(id)))local.push(indexItem({id,name,brand,size,category}));
}
const topics=['נייר טואלט','חלב תנובה','במבה','קפה','טונה','חיתולים','שמן זית','שמפו'];
let total=0;
for(const q of topics){
  const sampled=searchIndexed(local,[],q).slice(0,5);
  assert.equal(sampled.length,5,'Index must return five products during a national outage: '+q);
  for(const item of sampled){
    const markup=productImage(item);
    assert.match(markup,/<svg [\s\S]+<\/svg>/,item.id);
    const content=markup.replace(' xmlns="http://www.w3.org/2000/svg"','');
    assert.doesNotMatch(content,/<img|<image|href=|src=|url\(|https?:|\/api\/photo/i,item.id);
    total++;
  }
}
console.log(JSON.stringify({illustrations:total,searches:topics.length}));
