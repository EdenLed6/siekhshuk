import test from 'node:test';
import assert from 'node:assert/strict';
import {areaRange} from '../dist/area-range.mjs';
import {areaPrices,localRows,updatePrices} from '../dist/local-search.mjs';
const date='2026-12-01',now=new Date(date+'T12:00:00Z'),url='https://example.org/source';
const a={id:'1'},b={id:'2'},offer=(amount,store={})=>({amount,date,url,store});
test('scope includes expensive variants and keeps each endpoint tied to its source',()=>{
  const result=areaRange([a,b,{id:'3',review:'changed'},{id:'4',review:'missing'},{id:'5'}],
    p=>p===a?[offer(400),offer(700)]:p===b?[offer(350,{channel:'online'}),offer(1500)]:p.id==='5'?[]:[offer(2000)],now);
  assert.deepEqual([result.minAgorot,result.maxAgorot,result.channel,result.count,result.total],[350,1500,'mixed',2,5]);
  assert.equal(result.low.id,'2');
  assert.equal(result.high.id,'2');
  assert.equal(result.low.store.channel,'online');
  assert.equal(areaRange([{...a,unit:'kg'}],()=>[offer(500)],now).unit,'kg');
});
test('empty or invalid scope cannot resurrect stale numbers',()=>{
  assert.equal(areaRange([a],()=>[offer(0),offer(2.1),{...offer(1),url:''},offer(5,{retainedAsOf:date})],now),null);
  assert.equal(areaRange([a],()=>[offer(150)],new Date('2027-01-15')),null);
  const stores=['A','B','C'].map((id,i)=>({id,status:'physical',address:'street',city:i===2?'B':'A'}));
  const index={stores:{A:[['1',700,date,url]],B:[['1',850,date,url]],C:[['1',100,date,url]]}};
  const state=city=>areaPrices({city,mode:'physical'},stores,index,now);
  const range=s=>areaRange([a],p=>localRows(s,p),now);
  const first=state('A');
  assert.equal(range(first).minAgorot,700);
  assert.equal(range(first).maxAgorot,850);
  assert.equal(range(state('B')).maxAgorot,100);
  updatePrices(first,['1'],{results:[],truncated:true},()=>url,now);
  assert.equal(range(state('A')),null);
  assert.equal(range(state('B')).minAgorot,100);
});
