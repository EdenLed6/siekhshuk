import {test} from 'node:test';
import assert from 'node:assert/strict';
import {api,onlineBasket} from '../server/api.mjs';
import {validBasketItem} from '../server/basket-items.mjs';
import * as choices from '../dist/equivalents.mjs';
import {orderPrompt} from '../dist/order-prompt.mjs';

const family='family:eggs-l-12';
const [a,b,c]=choices.familyById(family).ids;
const first='swap:'+a+':eggs-l-12',second='swap:'+b+':eggs-l-12';
const other='7290000066318';
const city='Example';
const request=items=>new Request('https://local.example/api/basket',{
  method:'POST',body:JSON.stringify({city,items})
});
const compare=async(items,prices,minimumAgorot=null)=>{
  const stores=[{chainId:'demo',subChainId:'1',storeId:'A',cities:[city],name:'A',chain:'Demo',prices,asOf:'2026-12-08',minimumAgorot}];
  const response=await onlineBasket(city,items,assert.fail,{stores},null,Date.now(),true);
  return (await response.json()).results[0];
};

test('opt-in keeps original SKU and locks the exact catalogue family',async()=>{
  assert.ok(validBasketItem(first,2));
  assert.equal(choices.swapKey(a),first);
  assert.equal(choices.swapKey('7290001201589'),null);
  for(const id of ['swap:'+a+':eggs-m-12',first+':extra','swap:7290001201855:eggs-l-12','swap:__proto__:eggs-l-12']){
    assert.equal(validBasketItem(id,2),false);
    assert.equal((await api(request({[id]:2}),assert.fail)).status,400);
  }
  assert.equal((await api(request({[first]:2,[a]:1}),assert.fail)).status,400);
  const mixed={[first]:3,[b]:2,[family]:4,[other]:1};
  const decoded=choices.unpackSwaps(mixed);
  assert.deepEqual(decoded.items,{[a]:3,[b]:2,[family]:4,[other]:1});
  assert.deepEqual(choices.packSwaps(decoded.items,decoded.allowed),mixed);
  assert.deepEqual(choices.unpackSwaps({['swap:'+a+':obsolete']:3}),{items:{[a]:3},allowed:new Set()});
  assert.deepEqual(choices.unpackSwaps({[a]:2,[b]:5}).allowed,new Set());
});

test('two opt-ins in one family stay distinct from exact items and from the existing flexible line',async()=>{
  const lines={[first]:2,[second]:1,[c]:1,[family]:1};
  const row=await compare(lines,{[a]:840,[b]:550,[c]:380});
  assert.equal(row.totalAgorot,1900);
  assert.equal(row.complete,true);
  assert.deepEqual(row.store.selectedSkus,{[first]:c,[second]:c,[family]:c});
  assert.deepEqual(row.store.prices,{[first]:380,[second]:380,[c]:380,[family]:380});
  assert.equal(row.store.originalQuotes[first].amount,840);
  assert.equal(row.store.originalQuotes[first].date,'2026-12-08');
  assert.deepEqual(choices.swapSummary(row,lines),{count:2,before:2990,saved:1090});
  assert.equal((await compare({[a]:2,[b]:1},{[a]:840,[b]:550,[c]:380})).totalAgorot,2230);
});

test('ties preserve the selected SKU, partial or unpriced originals never count as savings',async()=>{
  const tie=await compare({[second]:1},{[a]:600,[b]:600});
  assert.equal(tie.store.selectedSkus[second],b);
  assert.equal(choices.swapSummary(tie,{[second]:1}),null);
  for(const [lines,prices] of [[{[first]:1},{[b]:600}],[{[first]:1,[other]:1},{[a]:900,[b]:600}]]){
    const row=await compare(lines,prices);
    assert.deepEqual(choices.swapSummary(row,lines),{count:1,before:null,saved:null});
  }
  const lines={[first]:1},row=await compare(lines,{[a]:900,[b]:600});
  row.store.minimumAgorot=800;
  assert.equal(choices.swapSummary(row,lines).saved,null);
  row.store.orderUrl='https://example.org/store';
  const prompt=orderPrompt(row.store,city,lines,id=>({name:id}));
  assert.ok(prompt.includes(b));
  assert.ok(!prompt.includes(first));
});

test('lower-priced swaps cannot drop an eligible original online basket below the minimum',async()=>{
  const items={[first]:2};
  const keep=await compare(items,{[a]:700,[b]:450},1000);
  assert.equal(keep.totalAgorot,1400);
  assert.equal(keep.store.selectedSkus[first],a);
  assert.equal(keep.belowMinimum,false);
  assert.equal(choices.swapSummary(keep,items),null);
  const exact=await compare(items,{[a]:700,[b]:500},1000);
  assert.equal(exact.totalAgorot,1000);
  const pair=await compare({[first]:1,[second]:2},{[a]:720,[b]:600,[c]:400},1600);
  assert.equal(pair.totalAgorot,1600);
  assert.deepEqual(pair.store.selectedSkus,{[first]:c,[second]:b});
  assert.deepEqual(pair.store.keptForMinimum,[second]);
  assert.deepEqual(choices.swapSummary(pair,{[first]:1,[second]:2}),{count:1,before:1920,saved:320});
  const missing=await compare(items,{[b]:450},1000);
  assert.equal(missing.belowMinimum,true);
  assert.equal(missing.store.selectedSkus[first],b);
});
