import {test} from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../server/api.mjs';
import {observedRange} from '../server/product-range.mjs';
import {branchById} from '../server/nearby.mjs';
import directory from '../dist/data/branches.json' with {type:'json'};
import saved from '../dist/data/branch-prices.json' with {type:'json'};
import books from '../server/retailer-pricebooks.json' with {type:'json'};
import aliases from '../server/produce-aliases.json' with {type:'json'};

const code='4006381333931',today=new Date().toISOString().slice(0,10);
const chain='qa:retained',city='יישוב בדיקה',point={lat:30.24,lon:34.96};

function fixtures(t){
  const before=directory.stores.length;
  const pair=['1','2'].map(subChainId=>({
    ...point,chainId:chain,storeId:'76543',subChainId,id:[chain,subChainId,'76543'].join('|'),
    city,cityCode:'999999',name:'מכולת',chain:'מכולות',address:'השקד 1',status:'physical',coordinateSource:'fixture'
  }));
  pair[0].retainedAsOf='2026-12-07';
  for(const store of pair){
    assert(!branchById.has(store.id));
    branchById.set(store.id,store);
    directory.stores.push(store);
  }
  t.after(()=>{
    directory.stores.length=before;
    for(const store of pair)branchById.delete(store.id);
  });
  return pair;
}

function quote(s,price=1){
  return {chain:s.chainId,sub_chain_id:s.subChainId,store_id:s.storeId,store_name:s.name,chain_name:s.chain,
    city_name:s.city,city_code:s.cityCode,store_type:'1',address:s.address,item_code_bare:code,item_price:price,
    is_weighted:'0',item_status:'1',is_current:true,as_of:today};
}

test('national live ranges ignore every disputed branch and preserve the other subchain',t=>{
  const [blocked,valid]=fixtures(t);
  const disputed=[...branchById.values()].filter(s=>s.retainedAsOf && s.status==='physical');
  assert.equal(observedRange(code,disputed.map(s=>quote(s))),null);
  const range=observedRange(code,[quote(blocked),quote(valid,5)]);
  assert.equal(range.branchCount,1);
  assert.equal(range.minStoreId,valid.id);
  assert.equal(range.minAgorot,500);
});

async function compare(rows,query,product=code,headers={}){
  const fetcher=async url=>{
    if(url.pathname.endsWith('/stores'))return Response.json({stores:rows,city_code:'999999',truncated:false});
    if(url.pathname.endsWith('/prices_market'))return Response.json({rows,has_more:false});
    throw Error('Unexpected route');
  };
  const params=new URLSearchParams({...query,items:JSON.stringify({[product]:1})});
  const result=await api(new Request('https://example.invalid/api/basket?'+params,{headers}),fetcher);
  assert.equal(result.status,200);
  return (await result.json()).results.map(r=>r.store);
}

for(const scope of ['city','address change','radius']){
  test('live basket checks disputed identities by full branch ID for '+scope,async t=>{
    const [blocked,valid]=fixtures(t);
    const wrong=quote(blocked);
    if(scope==='address change')wrong.address='הגפן 99';
    const stores=await compare([wrong,quote(valid,5)],scope==='radius'?{...point,radiusKm:1}:{city});
    assert.deepEqual(stores.map(s=>[s.id,s.prices[code]]),[[valid.id,500]]);
  });
}

test('weighed produce cannot bypass a dispute via a local alias',async t=>{
  const [blocked,valid]=fixtures(t),apple='produce:apple';
  aliases[apple][chain]=['12345'];
  t.after(()=>{delete aliases[apple][chain];});
  const rows=[quote(blocked),quote(valid,5)].map(r=>({...r,item_code_bare:'12345',is_weighted:'1'}));
  const stores=await compare(rows,{city},apple);
  assert.deepEqual(stores.map(s=>[s.id,s.prices[apple]]),[[valid.id,500]]);
});

test('a disputed branch cannot consume one of the twelve nearest live slots',async t=>{
  const [blocked,valid]=fixtures(t);
  const peers=Array.from({length:11},(_,i)=>{
    const storeId=String(76544+i);
    return {...valid,storeId,id:[chain,valid.subChainId,storeId].join('|'),lat:point.lat+(i+1)/100000};
  });
  for(const s of peers){
    assert(!branchById.has(s.id));
    branchById.set(s.id,s);
    directory.stores.push(s);
  }
  t.after(()=>{for(const s of peers)branchById.delete(s.id);});
  const stores=await compare([blocked,valid,...peers].map(s=>quote(s)),{...point,searchMode:'nearest'});
  assert.deepEqual(new Set(stores.map(s=>s.id)),new Set([valid,...peers].map(s=>s.id)));
});

test('a missing live quote cannot restore a disputed branch through retailer fallback',async t=>{
  const [blocked,valid]=fixtures(t);
  const idx=books.codes.findIndex(c=>/^729\d{10}$/.test(c));
  assert(idx>=0);
  const sku=books.codes[idx];
  books.stores[blocked.id]={prices:[idx,425],asOf:today,sourceUrl:'https://example.invalid/price'};
  t.after(()=>{delete books.stores[blocked.id];});
  const rows=[{...quote(valid,5),item_code_bare:sku}];
  const stores=await compare(rows,{...point,radiusKm:1},sku);
  assert.deepEqual(stores.map(s=>[s.id,s.prices[sku]]),[[valid.id,500]]);
});

test('saved comparison hides disputed branches and preserves a valid peer and date',async t=>{
  const [blocked,valid]=fixtures(t);
  saved.stores[blocked.id]=[0,425,0];
  saved.stores[valid.id]=[0,550,0];
  t.after(()=>{delete saved.stores[blocked.id];delete saved.stores[valid.id];});
  const sku=saved.codes[0];
  const stores=await compare([],{city},sku,{'X-Price-Mode':'snapshot'});
  assert.equal(stores.length,1);
  assert.equal(stores[0].id,valid.id);
  assert.equal(stores[0].prices[sku],550);
  assert.equal(stores[0].priceDates[sku],saved.dates[0]);
  assert.equal(stores[0].dataMode,'snapshot');
});

test('a disputed city code cannot suppress a valid peer when the directory is offline',async t=>{
  const [blocked,valid]=fixtures(t);
  blocked.cityCode='888888';
  const params=new URLSearchParams({city,items:JSON.stringify({[code]:1})});
  const result=await api(new Request('https://example.invalid/api/basket?'+params),async url=>
    url.pathname.endsWith('/stores') ? Response.json({},{status:503}) :
      Response.json({rows:[quote(blocked),quote(valid,5)],has_more:false}));
  assert.equal(result.status,200);
  assert.deepEqual((await result.json()).results.map(r=>r.store.id),[valid.id]);
});

test('live lookup cannot restore even undisputed saved values during an outage',async t=>{
  const [blocked,valid]=fixtures(t),sku=saved.codes[0];
  saved.stores[blocked.id]=[0,425,0];
  saved.stores[valid.id]=[0,550,0];
  t.after(()=>{delete saved.stores[blocked.id];delete saved.stores[valid.id];});
  const params=new URLSearchParams({city,items:JSON.stringify({[sku]:1})});
  const result=await api(new Request('https://example.invalid/api/basket?'+params),async()=>Response.json({},{status:503}));
  assert.equal(result.status,503);
  assert.deepEqual(await result.json(),{error:'source_unavailable'});
});
