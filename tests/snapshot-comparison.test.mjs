import test from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../server/api.mjs';
import {barcode} from '../server/basket-items.mjs';
import {branchById} from '../server/nearby.mjs';
import books from '../server/retailer-pricebooks.json' with {type:'json'};
import prices from '../dist/data/branch-prices.json' with {type:'json'};
import online from '../dist/data/online-stores.json' with {type:'json'};

const savedBranch=[...branchById.values()].find(s=>s.status==='physical' && s.city && s.address &&
  s.lat && s.lon && books.stores[s.id]?.prices.length && prices.stores[s.id]?.length);
const book=books.stores[savedBranch.id];
const index=book.prices.findIndex((key,i)=>i%2===0 && barcode(books.codes[key]) && !book.withheld?.[books.codes[key]]);
const code=books.codes[book.prices[index]];
const delivery=online.stores.find(s=>s.pricebookScope==='delivery' && s.cities.length && Object.keys(s.prices||{}).some(barcode));
const deliveryCode=Object.keys(delivery.prices).find(barcode);
const onlineId=[delivery.chainId,delivery.subChainId,delivery.storeId].join('|');

function request(channel,body,post=false,snapshot=true){
  const url=new URL('https://shop.example/api/'+channel);
  const headers=snapshot?{'X-Price-Mode':'snapshot'}:{};
  if(post)return new Request(url,{method:'POST',headers,body:JSON.stringify(body)});
  url.search=new URLSearchParams({...body,items:JSON.stringify(body.items)});
  return new Request(url,{headers});
}

async function saved(...args){
  let calls=0;
  const response=await api(request(...args),async()=>{calls++;return Response.json({rows:[]});});
  assert.equal(calls,0,'saved comparison must not contact any feed');
  assert.equal(response.status,200);
  assert.equal(response.headers.get('X-Price-Retry'),null);
  const body=await response.json();
  assert.equal(body.dataMode,'snapshot');
  assert.ok(body.results.every(r=>r.store.dataMode==='snapshot'));
  return body;
}

test('city and radius snapshots preserve branch identity, source, date and quantity',async()=>{
  const {city,lat,lon,id}=savedBranch;
  const items={[code]:3};
  for(const body of [await saved('basket',{city,items}),await saved('basket',{lat,lon,radiusKm:1,items},true)]){
    const row=body.results.find(r=>r.store.id===id);
    assert.equal(row.totalAgorot,3*book.prices[index+1]);
    assert.equal(row.store.priceDates[code],book.asOf);
    assert.equal(row.store.priceSourceUrls[code],book.sourceUrl);
    assert.ok(row.complete);
    if(body.locations)assert.ok(body.locations.every(s=>s.distanceKm<=1));
  }
});

test('withdrawn offers stay absent even if the branch archive retains a price',async t=>{
  const {city,id}=savedBranch, [idx,,dateIdx]=prices.stores[id];
  const item=prices.codes[idx], previous=book.withheld;
  t.after(()=>{if(previous===undefined)delete book.withheld;else book.withheld=previous;});
  book.withheld={...previous,[item.replace(/^0+/,'')]:prices.dates[dateIdx]};
  const data=await saved('basket',{city,items:{[item]:1}});
  assert.ok(!data.results.some(r=>r.store.id===id));
});

test('snapshot bypasses cached live online results while preserving ordinary requests',async()=>{
  const body={city:delivery.cities[0],items:{[deliveryCode]:2}};
  const calls=[];
  const live=await api(request('online',body,false,false),async url=>{
    calls.push(url);
    return Response.json({rows:[{chain:delivery.chainId,sub_chain_id:delivery.subChainId,store_id:delivery.storeId,
      is_current:true,item_status:'1',is_weighted:'0',item_price:'12.34',item_code_bare:deliveryCode,as_of:'2026-12-10'}]});
  });
  assert.ok(calls.length);
  assert.equal((await live.json()).results.find(r=>r.store.id===onlineId).totalAgorot,2468);
  const data=await saved('online',body,true);
  const result=data.results.find(r=>r.store.id===onlineId);
  assert.equal(result.totalAgorot,2*delivery.prices[deliveryCode]);
  assert.equal(result.store.asOf,delivery.asOf);
  assert.equal(result.store.sourceUrl,delivery.priceSourceUrl);
  const mixed=await saved('online',{city:body.city,items:{...body.items,'produce:banana':1}});
  const packaged=mixed.results.find(r=>r.store.id===onlineId).store;
  assert.equal(packaged.priceDates?.[deliveryCode],delivery.asOf);
  assert.ok(!data.results.some(r=>r.store.pricebookScope==='reference'));
  const outside=await saved('online',{items:body.items,lat:29.5,lon:34.9},true);
  assert.ok(!outside.results.some(r=>r.store.id===onlineId));
});

test('missing prices return empty results without contacting a feed, including weighed products',async()=>{
  const body=await saved('online',{city:delivery.cities[0],items:{'0000000000000':1}});
  assert.deepEqual(body.results,[]);
  assert.deepEqual((await saved('basket',{city:'Missing locality',items:{[code]:1}})).results,[]);
  const produce=await saved('basket',{city:savedBranch.city,items:{'produce:banana':1}});
  assert.ok(produce.results.every(r=>r.store.priceDates['produce:banana']));
});
