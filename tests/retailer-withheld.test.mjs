import {test} from 'node:test';
import assert from 'node:assert/strict';
import branches from '../dist/data/branch-prices.json' with {type:'json'};
import books from '../server/retailer-pricebooks.json' with {type:'json'};
import {collectPhysical} from '../server/physical-prices.mjs';
import {observedRange} from '../server/product-range.mjs';
import {retailerPrice} from '../server/physical-prices.mjs';

test('the branch search finds every stored pair with its exact source, including the boundaries',()=>{
  for(const [id,book] of Object.entries(books.stores)){
    for(let i=0;i<book.prices.length;i+=2){
      const value=retailerPrice({id},books.codes[book.prices[i]]);
      assert.equal(value?.amount,book.prices[i+1]);
      assert.equal(value.date,book.asOf);
      assert.equal(value.sourceUrl,book.sourceUrl);
    }
    assert.equal(retailerPrice({id},'!'),null);
    assert.equal(retailerPrice({id},'zz'),null);
  }
  assert.equal(retailerPrice({id:'unknown'},books.codes[0]),null);
});

test('a withdrawn retail offer cannot reappear from an older snapshot or stale upstream reply',async t=>{
  const sid=Object.keys(books.stores).find(id=>branches.stores[id]?.length);
  const book=books.stores[sid];
  const [idx,,dateIdx]=branches.stores[sid];
  const code=branches.codes[idx].replace(/^0+/,'');
  const date=branches.dates[dateIdx];
  const [chain,sub_chain_id,store_id]=sid.split('|');
  const previous=book.withheld;
  t.after(()=>{if(previous===undefined)delete book.withheld;else book.withheld=previous;});
  book.withheld={[code]:date};
  const lookup=new Map([[code,code]]);
  const batch={filters:{city:'test'},targetIds:[sid],codes:[code]};
  async function price(as_of){
    const store={id:sid,prices:{}};
    await collectPhysical(new Map([[sid,store]]),[batch],lookup,async()=>{
      if(!as_of)throw Error('offline');
      return [{chain,sub_chain_id,store_id,item_code_bare:code,as_of}];
    },(s,key)=>{s.prices[key]=123;});
    return store.prices[code];
  }
  assert.equal(await price(),undefined);
  assert.equal(await price(date),undefined);
  const later=new Date(date+'T00:00:00Z');
  later.setUTCDate(later.getUTCDate()+1);
  assert.equal(await price(later.toISOString().slice(0,10)),123);
  const row={chain,sub_chain_id,store_id,item_code_bare:code,is_current:true,is_weighted:'0',
    item_status:'1',item_price:1.23,as_of:date};
  assert.equal(observedRange(code,[row],later),null);
  assert.equal(observedRange(code,[{...row,as_of:later.toISOString().slice(0,10)}],later).minAgorot,123);
});
