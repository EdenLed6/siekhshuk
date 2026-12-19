import test from 'node:test';
import assert from 'node:assert/strict';
import {localOffers} from '../scripts/local-offers.mjs';
import {collectPhysical} from '../server/physical-prices.mjs';
import books from '../server/retailer-pricebooks.json' with {type:'json'};
import observations from '../dist/data/branch-prices.json' with {type:'json'};
import branches from '../dist/data/branches.json' with {type:'json'};

const now=new Date('2026-12-17T00:00:00Z');
const id='chain:brand|1|22', code='70450113285', url='https://shop.test/22';
function fixture(){
  return {now,branches:{stores:[{id,status:'physical'}]},
    books:{codes:[code],stores:{[id]:{prices:[0,799],asOf:'2026-12-10',sourceUrl:url}}},
    observations:{codes:['0'+code],stores:{[id]:[0,899,0]},dates:['2026-12-16']}};
}

test('a post-midnight verified pricebook is included in the built index on its Israeli day',()=>{
  const data=fixture();
  data.books.stores[id].asOf='2026-12-17';
  data.now=new Date('2026-12-16T21:59:59Z');
  assert.deepEqual(localOffers(data).stores,{});
  data.now=new Date('2026-12-16T22:00:01Z');
  assert.deepEqual(localOffers(data).stores[id],[[code,799,'2026-12-17',url]]);
});

test('local offers select the same source as a saved comparison and honor withdrawals',()=>{
  const data=fixture(), book=data.books.stores[id];
  assert.deepEqual(localOffers(data).stores[id],[[code,799,book.asOf,url]]);
  book.withheld={[code]:'2026-12-16'};
  assert.deepEqual(localOffers(data).stores,{});
  book.withheld[code]='2026-12-15';
  const [[sku,amount,date,source]]=localOffers(data).stores[id];
  assert.deepEqual([sku,amount,date],[code,899,'2026-12-16']);
  assert.equal(new URL(source).origin,'https://www.over.org.il');
  assert.deepEqual(Object.fromEntries(new URL(source).searchParams),
    {chain:'chain:brand',sub_chain_id:'1',store_id:'22',item_code:code,current:'true'});
});

test('local offers exclude disputed, nonphysical and missing branches even for a published price',()=>{
  for(const change of [{status:'delivery'},{status:'pharmacy'},{status:'nonRetail'},{status:'conflictingLocality'},
    {retainedAsOf:'2026-12-12'},{id:'chain:brand|2|22'}]){
    const data=fixture();
    Object.assign(data.branches.stores[0],change);
    assert.deepEqual(localOffers(data).stores,{});
  }
});

test('bad retailer rows cannot reveal another amount or use a stale, future or invalid source',()=>{
  for(const change of [{prices:[0,0]},{prices:[0,123.5]},{prices:[0,799,0,999]},
    {sourceUrl:'http://shop.test/22'},{sourceUrl:'https://?'},{asOf:'2026-11-17'},
    {asOf:'2026-11-31'},{asOf:'2026-12-18'}]){
    const data=fixture();
    Object.assign(data.books.stores[id],change);
    assert.deepEqual(localOffers(data).stores,{});
  }
  const data=fixture();
  data.books.stores={};
  data.observations.dates[0]='2026-11-18';
  assert.equal(localOffers(data).stores[id][0][1],899);
  data.observations.dates[0]='2026-11-17';
  assert.deepEqual(localOffers(data).stores,{});
});

test('weighed offers require a known produce ID and a recent exact branch source',()=>{
  const data=fixture();
  data.produce={stores:{[id]:Object.fromEntries(['produce:apple','produce:unregistered'].map(k=>[k,
    {code:'1234',date:'2026-12-17',agorot:990,sourceUrl:'https://shop.test/1234'}]))}};
  const rows=localOffers(data).stores[id].filter(r=>r[0].startsWith('produce:'));
  assert.deepEqual(rows,[['produce:apple',990,'2026-12-17','https://shop.test/1234']]);
});

test('published offers for each source agree with the saved basket engine without network requests',async()=>{
  const dates=[...observations.dates,...Object.values(books.stores).map(b=>b.asOf)].sort();
  const snapshot=localOffers({books,branches,observations,now:new Date(dates.at(-1))});
  const offline=()=>assert.fail('snapshot must stay offline');
  for(const [id,rows] of Object.entries(snapshot.stores)){
    const store={id,prices:{}};
    const lookup=new Map(rows.map(([sku])=>[sku,sku]));
    assert.equal(lookup.size,rows.length);
    await collectPhysical(new Map([[id,store]]),[],lookup,offline,offline,offline,true);
    for(const [sku,amount,date,source] of rows){
      assert.equal(store.prices[sku],amount);
      assert.equal(store.priceDates[sku],date);
      if(store.priceSourceUrls?.[sku])assert.equal(store.priceSourceUrls[sku],source);
    }
  }
});
