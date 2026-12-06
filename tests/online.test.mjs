import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onlineBasket, api } from '../server/api.mjs';
import { onlineCosts } from '../dist/online.mjs';

const item = '7290000066318', second = '7290000066134';
const city = 'רמת גן';
function provider(id, props={}) {
  return {chainId:'qa-online-'+id,subChainId:'1',storeId:id,chain:'רשת '+id,name:'מחירון '+id,
    address:'מרכז שילוח באילת',cities:[city],pricebookScope:'verified',
    coverageUrl:'https://example.org/coverage',orderUrl:'https://example.org/order',verifiedAt:'2026-11-24',
    minimumAgorot:null,deliveryFeeAgorot:null,...props};
}
function price(s, code, value, add={}) {
  return {chain:s.chainId,sub_chain_id:s.subChainId,store_id:s.storeId,item_code_bare:code,
    item_price:value,is_current:true,is_weighted:'0',as_of:'2026-11-24',item_status:'1',city_code:2600,...add};
}
function feed(matrix, requests) {
  return async url => {
    assert.ok(url.pathname.endsWith('/table/prices_market'));
    const id = url.searchParams.get('store_id');
    requests.add(id);
    const response = matrix[id];
    if (!Array.isArray(response)) throw Error('Source error');
    return Response.json({rows:response,has_more:false});
  };
}

test('כיסוי אונליין מבוסס על אזור המשלוח. מחירון לייחוס וסניף בעיר אחרת אינם מועמדים', async () => {
  const eligible = provider('111'), reference = provider('112',{pricebookScope:'reference'}), outside = provider('113',{cities:['אילת']});
  const requests = new Set(), storeConfig={stores:[eligible,reference,outside]};
  const fetcher = feed({'111':[price(eligible,item,3.9),price(outside,item,1.5)]},requests);
  const data = await (await onlineBasket(city,{[item]:2},fetcher,storeConfig)).json();
  assert.deepEqual([...requests],['111']);
  assert.equal(data.results.length,1);
  assert.equal(data.results[0].totalAgorot,780);
  assert.equal(data.results[0].store.city,city);
  assert.equal(data.results[0].store.channel,'online');
  assert.equal(data.results[0].deliveryTotalAgorot,null);
  assert.equal(data.references.length,1);
  const none = await (await onlineBasket('חיפה',{[item]:1},fetcher,storeConfig)).json();
  assert.deepEqual(none.results,[]);
  assert.equal(none.totalStores,0);
});

test('סכום משלוח דורש כיסוי של כל המוצרים, מינימום ידוע שהושג ועלות משלוח סופית ידועה', async () => {
  const low = provider('401',{minimumAgorot:800,deliveryFeeAgorot:100});
  const defined = provider('402',{minimumAgorot:1100,deliveryFeeAgorot:150});
  const unknownFee = provider('403',{minimumAgorot:0});
  const unknownMin = provider('404',{deliveryFeeAgorot:0});
  const partial = provider('405',{deliveryFeeAgorot:0,minimumAgorot:0});
  const fees = provider('406',{deliveryFeeAgorot:0,minimumAgorot:0,additionalFeesUnknown:true});
  const stores=[low,defined,unknownFee,unknownMin,partial,fees];
  const matrix = Object.fromEntries(stores.map((s,i)=>[s.storeId,[price(s,item,i===0?2.5:4.50),...(s===partial?[]:[price(s,second,2)])]]));
  const data = await (await onlineBasket(city,{[item]:2,[second]:1},feed(matrix,new Set()),{stores})).json();
  const byId = new Map(data.results.map(r=>[r.store.storeId,r]));
  assert.equal(byId.get('401').totalAgorot,700);
  assert.equal(byId.get('401').belowMinimum,true);
  assert.equal(byId.get('402').totalAgorot,1100);
  assert.equal(byId.get('402').deliveryTotalAgorot,1250);
  for (const s of [low,unknownFee,unknownMin,partial,fees]) assert.equal(byId.get(s.storeId).deliveryTotalAgorot,null);
  assert.equal(byId.get('405').complete,false);
  for(const row of data.results) assert.equal(onlineCosts(row).deliveredTotal,row.deliveryTotalAgorot);
});

test('כשל ספק אחד שומר את ההצעות התקפות ומסומן כחלקי; כשל של כולם מסומן כשגיאה', async () => {
  const ok=provider('611'), unavailable=provider('612');
  const sources=feed({'611':[price(ok,item,2.33)]},new Set());
  const degraded=await onlineBasket(city,{[item]:2},sources,{stores:[ok,unavailable]});
  assert.equal(degraded.status,200);
  const data=await degraded.json();
  assert.equal(data.truncated,true);
  assert.equal(data.results[0].totalAgorot,466);
  assert.deepEqual(data.unavailableStores,[unavailable.name]);
  assert.equal((await onlineBasket(city,{[item]:2},sources,{stores:[unavailable]})).status,503);
});

test('בקשת אונליין פגומה נעצרת לפני פנייה למחירון', async () => {
  const url=new URL('https://example.org/api/online');
  url.search=new URLSearchParams({city,items:JSON.stringify({[item]:1000})});
  assert.equal((await api(new Request(url),()=>{throw Error('unexpected upstream')})).status,400);
});

test('בכשל מקור מוצג מחיר גיבוי מתוארך של אותו ספק וברקוד, מחושב לפי הכמות, ושאר הברקודים נשארים חסרים', async () => {
  const saved=provider('801',{asOf:'2026-11-20',prices:{[item]:125,'7290000060880':450}});
  const live=provider('802');
  const badDate=provider('803',{asOf:'',prices:{[item]:1}});
  const fetcher=feed({'802':[price(live,item,2.5),price(live,second,1.1)]},new Set());
  const basket={[item]:3,[second]:2};
  const first=await (await onlineBasket(city,basket,fetcher,{stores:[saved,badDate]})).json();
  assert.equal(first.dataMode,'snapshot');
  assert.equal(first.results.length,1);
  const [r]=first.results;
  assert.equal(r.store.asOf,'2026-11-20');
  assert.equal(r.store.dataMode,'snapshot');
  assert.equal(r.totalAgorot,375);
  assert.deepEqual(r.missing,[second]);
  assert.deepEqual(r.store.prices,{[item]:125});
  assert.equal(r.complete,false);
  const mixed=await (await onlineBasket(city,basket,fetcher,{stores:[saved,live]})).json();
  assert.equal(mixed.dataMode,'mixed');
  assert.equal(mixed.results[0].store.dataMode,'live');
  assert.equal(mixed.results[0].totalAgorot,970);
  assert.equal(mixed.results[1].store.dataMode,'snapshot');
});

test('נקודה בתחום הארץ ללא יישוב מוכר יכולה להתאים לפוליגון שירות בלבד; ספק בעל כיסוי עירוני בלבד אינו מצורף',async()=>{
  const polygon={type:'Polygon',coordinates:[[[34.77,32.06],[34.79,32.06],[34.79,32.09],[34.77,32.09],[34.77,32.06]]]};
  const yes=provider('1001',{deliveryArea:polygon,cities:['תל אביב-יפו']});
  const cityOnly=provider('1002',{cities:['תל אביב-יפו']});
  const fetcher=feed({'1001':[price(yes,item,4.25)]},new Set());
  const req={lat:32.07,lon:34.78};
  const data=await (await onlineBasket('',{[item]:2},fetcher,{stores:[yes,cityOnly]},req)).json();
  assert.equal(data.results.length,1);
  assert.equal(data.results[0].store.coverageMatch,'published-area');
  assert.equal(data.results[0].totalAgorot,850);
  const apiResponse=await api(new Request('https://qa.example/api/online',{method:'POST',
    body:JSON.stringify({city:'',lat:32.0,lon:34.55,items:{[item]:1}})}),()=>{throw Error('unexpected live fetch')});
  assert.equal(apiResponse.status,200);
  assert.deepEqual((await apiResponse.json()).results,[]);
});
