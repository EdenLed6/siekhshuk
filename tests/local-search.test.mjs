import test from 'node:test';
import assert from 'node:assert/strict';
import {areaPrices,updatePrices,localRows,reportUrl,pendingEstimate} from '../dist/local-search.mjs';
const day='2026-12-17',now=new Date(day),url='https://example.org/price';
const store={id:'a',city:'בת ים',status:'physical',address:'1',lat:32,lon:34.8,coordinateSource:url};
const branches=[store,{...store,id:'b',city:'יבנה',lat:31.8},{...store,id:'c',retainedAsOf:day},{...store,id:'d',status:'delivery'}];
const row=['123',1290,day,url];
const offers={stores:{a:[row,['234',350,'2026-10-01',url],['345',0,day,url],['456',100,day,'javascript:void(0)']],b:[['123',500,day,url]],c:[row],d:[row]}};
const area={mode:'both',city:store.city};
test('pending estimate uses a single branch and only explicitly flexible items can switch barcode',()=>{
  const eggs='family:eggs-l-12',a='723098308338',b='7290001988114',milk='123';
  const index={stores:{a:[[a,1000,day,url],[b,950,day,url],row],b:[[a,899,day,url]]}};
  const state=areaPrices(area,[store,{...store,id:'b'}],index,now);
  const product=id=>({id});
  const estimate=pendingEstimate(state,{[eggs]:2,[milk]:1},product,now);
  assert.equal(estimate.complete,true);
  assert.equal(estimate.store.id,'a');
  assert.equal(estimate.totalAgorot,2*950+1290);
  assert.equal(estimate.store.evidence[eggs].sku,b);
  assert.equal(pendingEstimate(state,{[a]:2,[milk]:1},product,now).totalAgorot,2*1000+1290);
  const partial=pendingEstimate(state,{[a]:2,unknown:1},product,now);
  assert.equal(partial.complete,false);
  assert.equal(partial.matched,1);
  assert.equal(partial.totalAgorot,2*899);
});

test('pending estimates exclude expired, changed, already checked and unavailable quotes',()=>{
  const index=structuredClone(offers);
  const state=areaPrices(area,branches,index,now),product=id=>({id});
  const basket={123:1};
  assert.equal(pendingEstimate(state,basket,product,new Date('2027-01-18')),undefined);
  assert.equal(pendingEstimate(state,basket,id=>({id,review:'changed'}),now),undefined);
  updatePrices(state,['123'],{results:[],truncated:true},()=>url,now);
  assert.equal(pendingEstimate(areaPrices(area,branches,index,now),basket,product,now),undefined);
});

test('a dated historical quote opens the evidence for that day without guessing across a range',()=>{
  const proof='https://www.over.org.il/api/prices/table/prices_market?chain=laib%3Avictory&sub_chain_id=1&store_id=75&item_code=4000417109101&current=true';
  const link=new URL(reportUrl(proof,'2026-12-14','2026-12-14'));
  assert.equal(link.searchParams.get('date'),'2026-12-14');
  assert.equal(link.searchParams.has('current'),false);
  assert.equal(link.searchParams.get('item_code'),'4000417109101');
  assert.equal(reportUrl(proof,'2026-12-14','2026-12-17'),proof);
  assert.equal(reportUrl(url,day,day),url);
});

test('weighed produce preserves the specific branch code and kg price from comparison',()=>{
  const state=areaPrices(area,branches,offers,now);
  const id='produce:apple';
  const live={...store,prices:{[id]:930},priceDates:{[id]:day},priceSourceCodes:{[id]:'1122'}};
  updatePrices(state,[id],{results:[{store:live}],dataMode:'live'},(s,k)=>url+'/'+s.priceSourceCodes[k],now);
  assert.equal(localRows(state,{id})[0]?.url,url+'/1122');
  assert.deepEqual(localRows(state,{id:'produce:apple-pink'}),[]);
});

test('only dated, sourced physical offers in the selected area count, never a remote minimum',()=>{
  const state=areaPrices(area,branches,offers,now);
  assert.deepEqual([...state.prices.keys()],['123']);
  assert.deepEqual(localRows(state,{id:'00123'}).map(x=>x.amount),[1290]);
  assert.deepEqual(localRows(state,{id:'123',review:'changed'}),[]);
  assert.equal(areaPrices({...area,mode:'online'},branches,offers,now).prices.size,0);
  assert.equal(areaPrices({...area,city:''},branches,offers,now).prices.size,0);
});
test('radius, nearest and explicit city select distinct stores, excluding disputed branches',()=>{
  const position={lat:31.8,lon:34.8};
  const pick=physicalScope=>[...areaPrices({...area,position,physicalScope,radiusKm:1},branches,offers,now).stores.keys()];
  assert.deepEqual(pick('radius'),['b']);
  assert.deepEqual(pick('city'),['a']);
  assert.deepEqual(pick('nearest'),['b','a']);
});
test('partial and failed checks clear only the requested prices, including after changing areas',()=>{
  const state=areaPrices(area,branches,offers,now);
  const data={results:[],truncated:true,dataMode:'live'};
  updatePrices(state,['123'],data,()=>url,now);
  assert.equal(localRows(state,{id:'123'}).length,0);
  assert.equal(state.noQuote.has('123'),false);
  assert.equal(areaPrices(area,branches,offers,now).prices.has('123'),false);
  assert.equal(areaPrices({...area,city:'יבנה'},branches,offers,now).prices.has('123'),true);
  const live={...store,prices:{'123':899},priceDates:{'123':day}};
  updatePrices(state,['123'],{results:[{store:live},{store:{...live,id:'b'}}],dataMode:'live'},()=>url,now);
  assert.deepEqual(localRows(state,{id:'123'}).map(x=>x.amount),[899]);
  updatePrices(state,['123'],{results:[],dataMode:'live'},()=>url,now);
  assert.deepEqual(localRows(state,{id:'123'}),[]);
  assert.equal(state.noQuote.has('123'),true);
  updatePrices(state,['123'],{results:[{store:live}],dataMode:'live'},()=>url,now);
  assert.equal(state.noQuote.has('123'),false);
  updatePrices(state,['123'],{results:[{store:{...live,dataMode:'snapshot'}}],dataMode:'snapshot'},()=>url,now);
  assert.equal(state.prices.has('123'),false);
});
