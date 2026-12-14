import {test} from 'node:test';
import assert from 'node:assert/strict';
import {decodePriceRange} from '../dist/price-ranges.mjs';
import {combinedRange} from '../dist/catalog-groups.mjs';
import {retailFallback} from '../scripts/retail-fallback.mjs';

const now=new Date('2026-12-14T12:00:00Z');
const index={dates:['2026-12-11','2026-12-13'],stores:['a|1|1','b|1|2','c|1|3'],rows:{
  '11111111':[1200,4000,2,0,0,2,0,1],
  '22222222':[500,1500,2,0,1,2,0,2],
  '33333333':[7300,7300,1,1,1,1,2,2],
  '44444444':[10,9900,2,0,1,2,0,1]
}};
const get=id=>decodePriceRange(index,id,now);
test('display ranges include all sources and drop an older endpoint from the same store',()=>{
  const other={codes:['11111111'],stores:{'b|1|2':{asOf:'2026-12-13',prices:[0,1600],sourceUrl:'https://example.org/2'}}};
  const retail=retailFallback(other,{stores:[{id:'b|1|2',status:'physical'}]});
  const latest=decodePriceRange({...index,retail},'11111111',now);
  assert.equal(latest.maxAgorot,1600);
  assert.equal(latest.minAgorot,1200);
  const online={...retail,online:true};
  const mixed=decodePriceRange({...index,online},'11111111',now);
  assert.equal(mixed.channel,'mixed');
  assert.equal(mixed.physicalMin,1200);
  assert.equal(mixed.maxAgorot,4000);
});
test('reject malformed rows and bad group sources',()=>{
  for(const row of [[-1,20,1,0,0,1,0,0],[10,5,1,0,0,1,0,0],[10,15,2,0,0,1,0,300]]){
    assert.equal(decodePriceRange({...index,rows:{'11111111':row}},'11111111',now),null);
  }
  for(const patch of [{asOf:'oops'},{sourceUrl:'invalid'},{branchCount:0},{latestAsOf:'2026-12-01'}])
    assert.equal(combinedRange([{id:'11111111'}],id=>({...get(id),...patch}),now),null);
});
test('a withdrawn endpoint cannot reappear through a national snapshot without any replacement price',()=>{
  const withdrawn={'11111111':['b|1|2']};
  const r=decodePriceRange({...index,retail:{withdrawn}},'11111111',now);
  assert.equal(r.maxAgorot,1200);
  assert.equal(r.minStoreId,'a|1|1');
  withdrawn['11111111'].push('a|1|1');
  assert.equal(decodePriceRange({...index,retail:{withdrawn}},'11111111',now),null);
});
const options=Object.keys(index.rows).map((id,i)=>({id,size:'125 גרם',review:i===3?'changed':undefined}));
test('combined range takes the highest high and lowest low with their own product, source and date',()=>{
  const r=combinedRange([...options,{id:'55555555'}],get,now);
  assert.deepEqual([r.maxAgorot,r.minAgorot,r.high.id,r.low.id,r.count,r.total],[7300,500,'33333333','22222222',3,5]);
  assert.equal(r.high.maxSourceUrl,get('33333333').maxSourceUrl);
  assert.equal(r.low.sourceUrl,get('22222222').sourceUrl);
  assert.deepEqual([r.asOf,r.latestAsOf],index.dates);
  assert.equal(combinedRange([options[3]],get,now),null);
});
test('cannot pool kilos, uncertain blueberry packs, absent sources or invalid numbers',()=>{
  const p=options[0];
  assert.equal(combinedRange([{...p,name:'אוכמניות 125 גרם',size:'1 יחידות'}],get,now),null);
  for(const values of [{unit:'kg'},{minAgorot:0},{maxAgorot:2.3},{maxSourceUrl:''},{sourceUrl:''},{id:'wrong'}]){
    assert.equal(combinedRange([p],id=>({...get(id),...values}),now),null);
  }
});
test('dated physical books fill expired estimates, excluding withheld offers and non-retail branches',()=>{
  const books={codes:['11111111'],stores:{}};
  const directory={stores:[]};
  for(const [i,id] of ['a','b','c','d'].entries()){
    const key=id+'|1|1';
    directory.stores.push({id:key,status:i===1?'online':'physical'});
    books.stores[key]={prices:[0,100*(i+1)],sourceUrl:'https://example.org/'+id,asOf:'2026-12-12',withheld:i===0?{'11111111':'2026-12-12'}:{}};
  }
  const retail=retailFallback(books,directory);
  const expired={...index,dates:['2026-10-01','2026-12-13'],retail};
  const result=decodePriceRange(expired,'011111111',now);
  assert.deepEqual([result.maxAgorot,result.minAgorot,result.branchCount],[400,300,2]);
  assert.equal(result.sourceUrl,'https://example.org/c');
  assert.equal(result.maxSourceUrl,'https://example.org/d');
  assert.equal(decodePriceRange({...index,retail},'11111111',now).maxAgorot,4000);
  assert.equal(decodePriceRange(expired,'11111111',new Date('2027-01-12')),null);
});
