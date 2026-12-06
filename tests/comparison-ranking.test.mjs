import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rankCompleteBaskets} from '../dist/comparison-ranking.mjs';
const origin={lat:32,lon:34.8};
const row=(id,price,lat,complete=true)=>({store:{id,lat,lon:34.8},totalAgorot:price,complete});
test('distance and price endpoints, partial baskets, missing coordinates and ties',()=>{
  const rows=[row('cheap',3000,32.02),row('near',3400,32.001),row('partial',100,32,false),row('unknown',2900,null)];
  assert.deepEqual(rankCompleteBaskets(rows,origin,0).map(r=>r.store.id),['near','cheap','unknown']);
  assert.deepEqual(rankCompleteBaskets(rows,origin,100).map(r=>r.store.id),['unknown','cheap','near']);
  assert.ok(!rankCompleteBaskets(rows,origin,50).some(r=>r.store.id==='partial'));
  assert.deepEqual(rankCompleteBaskets([row('b',100,32),row('a',100,32)],origin).map(r=>r.store.id),['a','b']);
  assert.deepEqual(rankCompleteBaskets(rows,null,0).map(r=>r.store.id),['unknown','cheap','near']);
});
