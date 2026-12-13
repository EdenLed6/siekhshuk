import test from 'node:test';
import assert from 'node:assert/strict';
import {inDeliveryArea, readDeliveryPoint} from '../server/delivery.mjs';
import {onlineBasket, api} from '../server/api.mjs';

const square = (x,y,size) => [[x,y],[x+size,y],[x+size,y+size],[x,y+size],[x,y]];
const zone = {type:'Polygon',coordinates:[square(34.75,32.05,0.1),square(34.78,32.08,0.01)]};
const inside = {lat:32.07,lon:34.77}, outside = {lat:32.19,lon:34.78};
const item='7290000066318', city='תל אביב-יפו';

test('published service area accepts interior point; excludes holes and uncertain boundaries',()=>{
  assert.equal(inDeliveryArea(zone,inside),true);
  for (const point of [outside, {lat:32.085,lon:34.785}, {lat:32.08,lon:34.78}, {lat:32.05,lon:34.75}])
    assert.equal(inDeliveryArea(zone,point),false);
  const multi = {type:'MultiPolygon',coordinates:[zone.coordinates,[square(34.87,32.08,0.01)]]};
  assert.equal(inDeliveryArea(multi,{lat:32.085,lon:34.875}),true);
  assert.equal(inDeliveryArea(multi,{lat:32.085,lon:34.86}),false);
});

test('unprovided points preserve city search; incomplete or out-of-bounds point rejects request', async()=>{
  assert.equal(readDeliveryPoint(new URLSearchParams('city=test')),null);
  for (const params of ['lat=32','lat=abc&lon=34.8','lat=null&lon=34.8','lat=&lon=34.8','lat=34.8&lon=32.07'])
    assert.throws(()=>readDeliveryPoint(new URLSearchParams(params)));
  const req=new Request('https://example.org/api/online',{method:'POST',
    body:JSON.stringify({city,items:{[item]:2},lat:32.08})});
  assert.equal((await api(req,()=>{throw new Error('unexpected upstream');})).status,400);
});

test('same-city Wolt branches use individual polygons; no precise point leaves the server', async()=>{
  const make=(id,area)=>({chain:'Wolt QA',name:id,chainId:'qa-delivery-area',subChainId:'1',
    storeId:id,cities:[city],orderUrl:'https://example.org/venue',coverageUrl:'https://example.org/coverage',
    pricebookScope:'venue',deliveryArea:area,coverageByCity:{[city]:'https://example.org/city'},
    deliveryFeeAgorot:null,minimumAgorot:null});
  const config={stores:[make('701',zone),make('702',{type:'Polygon',coordinates:[square(34.86,32.18,.01)]}),
    {...make('703'),pricebookScope:'delivery'}, {...make('704'),pricebookScope:'reference'}]};
  const seen=[];
  const fetcher=async url=>{
    const ids=url.searchParams.get('store_id').split(',');
    seen.push(...ids);
    assert.equal(url.searchParams.has('lat') || url.searchParams.has('lon') || url.searchParams.has('city'),false);
    return Response.json({has_more:false,rows:ids.map(id=>({chain:'qa-delivery-area',sub_chain_id:'1',store_id:id,
      item_code_bare:item,item_price:'5.10',is_weighted:'0',is_current:true,item_status:'1',as_of:'2026-11-24'}))});
  };
  const data=await (await onlineBasket(city,{[item]:2},fetcher,config,inside)).json();
  assert.deepEqual(seen.sort(),['701','703']);
  assert.deepEqual(data.results.map(r=>r.store.coverageMatch).sort(),['city','published-area']);
  assert.ok(data.results.every(r=>r.deliveryTotalAgorot===null && !('deliveryArea' in r.store)));
  assert.ok(data.results.every(r=>r.store.coverageUrl==='https://example.org/city'));
  assert.equal(data.references.length,1);
  const cityOnly=await (await onlineBasket(city,{[item]:2},fetcher,config)).json();
  const unknownCity=await (await onlineBasket('',{[item]:2},fetcher,config,inside)).json();
  assert.equal(unknownCity.totalStores,1);
  assert.equal(unknownCity.results[0].store.coverageMatch,'published-area');
  assert.deepEqual(unknownCity.references,[]);
  assert.equal(cityOnly.totalStores,3);
  assert.equal(cityOnly.results.length,3);
  assert.ok(cityOnly.results.every(r=>r.store.coverageMatch==='city'));
});


test('online route accepts point outside all known polygons when no city was matched', async()=>{
  const req=new Request('https://example.org/api/online',{method:'POST',
    body:JSON.stringify({items:{[item]:1},lat:29.5,lon:34.9})});
  const response=await api(req,()=>{throw Error('No upstream request expected');});
  assert.equal(response.status,200);
  const data=await response.json();
  assert.deepEqual(data.results,[]);
  assert.deepEqual(data.references,[]);
  assert.equal(data.totalStores,0);
});

test('שבעה מוקדי משלוח מסחריים משויכים ליישובים לפי טופס הקופה או מפת היישוב', async()=>{
  const environment = await import('../dist/data/online-stores.json',{with:{type:'json'}});
  const stores=environment.default.stores;
  const expected = [
    ['נתיב העשרה','rami-checkout','1197'],['גן הדרום','cerberus:tivtaam','503'],
    ['בן עמי','cerberus:keshet','116'],['חיפה','cerberus:tivtaam','512'],
    ['נהריה','cerberus:keshet','116'],['תל אביב-יפו','cerberus:keshet','120'],
    ['באר שבע','cerberus:tivtaam','515'],['אילת','laib:mshuk','96'],
  ];
  for(const [city,chain,id] of expected) {
    const row=stores.find(x=>x.chainId===chain && x.storeId===id);
    assert.ok(row?.cities.includes(city));
    assert.ok(Object.keys(row.prices).length>0);
  }
});

test('מחירון קופה ישיר של רמי לוי מושהה עד אישור שימוש; קישור להזמנה נשאר זמין', async ctx=>{
  const {api}=await import('../server/api.mjs');
  const {deliveryOptionsFor,checkoutPriceIsCurrent}=await import('../server/online-local.mjs');
  const {default:config}=await import('../dist/data/online-local.json',{with:{type:'json'}});
  const query=items=>api(new Request('https://example.test/api/online',{method:'POST',body:JSON.stringify({city:'נתיב העשרה',items})}),
    ()=>{throw Error('Unapproved checkout sources must not issue a transparency price request')}).then(r=>r.json());
  const milk='7290004131074';
  const observed=config.evidence.find(r=>r.observations && r.checkoutStoreId===1197);
  const observedTime=Date.parse(observed.checkedAt+'T00:00:00Z');
  ctx.mock.timers.enable({apis:['Date'],now:observedTime});
  const slots=config.evidence.find(r=>r.city==='נתיב העשרה' && r.observedSlots);
  assert.ok(slots.observedSlots.every(s=>s.storeId===observed.checkoutStoreId));
  assert.ok(observed.observations[milk].agorot>0);
  const data=await query({[milk]:2});
  assert.ok(!data.results.some(r=>r.store.chainId==='rami-checkout'));
  assert.ok(data.deliveryOptions.some(x=>x.id==='shufersal-guest'));
  assert.ok(data.deliveryOptions.some(x=>x.id==='rami-levy-guest'));
  const published=data.deliveryOptions.find(x=>x.id==='rami-levy-guest');
  assert.equal(published.publishedDeliveryFeeAgorot,3590);
  assert.equal(published.publishedMinimumAgorot,0);
  assert.equal(published.deliveryFeeAgorot,null);
  const approved={pricebookScope:'checkout-snapshot',collectionPermission:'approved',asOf:observed.checkedAt};
  assert.equal(checkoutPriceIsCurrent(approved,observedTime+30*86400000-1),true);
  assert.equal(checkoutPriceIsCurrent(approved,observedTime+30*86400000),false);
  assert.equal(checkoutPriceIsCurrent({...approved,collectionPermission:undefined},observedTime),false);
  const missing=await query({'7290001794852':1});
  assert.equal(missing.results.length,0);
  assert.ok(missing.deliveryOptions.some(x=>x.id==='rami-levy-guest'));
  assert.equal(deliveryOptionsFor('בן עמי').find(x=>x.id==='shlomit-market').deliveryFeeAgorot,4000);
  assert.equal(deliveryOptionsFor('נהריה').find(x=>x.id==='shlomit-market').deliveryFeeAgorot,3000);
  // The published fruit-platter business remains documented, but is not a grocery delivery option.
  assert.ok(!deliveryOptionsFor('נתיב העשרה').some(x=>x.id==='salsela'));
  const specialty=config.providers.find(x=>x.id==='salsela');
  assert.equal(specialty.maxFeesByCity['נתיב העשרה'],5000);
  assert.equal(specialty.category,'מגשי פירות');
  assert.deepEqual(deliveryOptionsFor('',{lat:31.574,lon:34.541}),[]);
  ctx.mock.timers.setTime(observedTime+30*86400000-1);
  assert.equal((await query({[milk]:1})).totalStores,0);
  ctx.mock.timers.setTime(observedTime+30*86400000);
  const old=await query({[milk]:1});
  assert.equal(old.totalStores,0);
  assert.equal(old.results.length,0);
  assert.ok(old.deliveryOptions.some(o=>o.id==='rami-levy-guest' && o.orderUrl.includes('www.rami-levy.co.il')));
});
