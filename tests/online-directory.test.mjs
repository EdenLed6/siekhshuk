import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onlineDirectory,onlineDirectoryAPI} from '../server/online-directory.mjs';
test('online website directory groups commercial sites and distinguishes reference prices and coverage',async()=>{
  const rows=onlineDirectory();
  assert.ok(rows.length>=6);
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  const rami=rows.find(s=>s.id==='rami-levy.co.il');
  assert.ok(rami);assert.equal(rami.pricebookCount,0);assert.equal(rami.referenceOnly,true);
  assert.ok(rami.cities.includes('פתח תקווה'));
  assert.equal(rami.publishedDeliveryFeeAgorot,3590);
  assert.equal(rami.publishedMinimumAgorot,0);
  assert.ok(rows.some(s=>s.id==='wolt.com'&&s.pricebookCount>1));
  assert.ok(!rows.some(s=>s.id==='salsela.co.il'||s.name.includes('מרלוג')));
  const response=onlineDirectoryAPI(new Request('https://example.test/api/online-directory'));
  assert.equal(response.status,200);assert.equal((await response.json()).stores.length,rows.length);
  assert.equal(onlineDirectoryAPI(new Request('https://example.test/api/online-directory',{method:'POST'})).status,405);
});


test('reviewed general tariff remains separate from checkout-confirmed costs',async()=>{
  const {publishedDeliveryTerms}=await import('../server/online-local.mjs');
  const {onlineCosts}=await import('../dist/online.mjs');
  const rows=onlineDirectory();
  const keshet=rows.find(s=>s.id==='keshet-teamim.co.il');
  const carrefour=rows.find(s=>s.id==='carrefour.co.il');
  assert.equal(keshet.publishedDeliveryFeeAgorot,3590);
  assert.equal(keshet.publishedMinimumAgorot,35000);
  assert.equal(carrefour.publishedDeliveryFeeAgorot,null);
  assert.equal(carrefour.publishedMinimumAgorot,20000);
  assert.deepEqual(publishedDeliveryTerms({orderUrl:'https://example.test/'}),{});
  assert.equal(onlineCosts({store:{...publishedDeliveryTerms({chainId:'cerberus:keshet'}),deliveryFeeAgorot:null,minimumAgorot:null},totalAgorot:40000,complete:true}).deliveredTotal,null);
});


test('Hyper Mor is discoverable as an unpriced online grocer, not a verified pricebook',async()=>{
 const rows=onlineDirectory();const entry=rows.find(s=>s.id==='hypermor.shopo.co.il');
 assert.ok(entry);assert.ok(entry.cities.includes('פתח תקווה'));
 assert.equal(entry.pricebookCount,0);assert.deepEqual(entry.pricebookCities,[]);
 assert.equal(entry.publishedMinimumAgorot,40000);assert.equal(entry.publishedDeliveryFeeAgorot,null);
 assert.deepEqual(entry.publishedDeliveryFeeRangeAgorot,{min:3200,max:3400});
 const {deliveryOptionsFor}=await import('../server/online-local.mjs');
 const option=deliveryOptionsFor('פתח תקווה').find(s=>s.id==='hyper-mor-petah-tikva');
 assert.ok(option);assert.equal(option.pricebookScope,'unpriced');assert.equal(option.addressConfirmationRequired,true);
 assert.equal(option.deliveryFeeAgorot,null);assert.match(option.coverageNote,/32.*34/);
 assert.deepEqual(option.publishedDeliveryFeeRangeAgorot,{min:3200,max:3400});
 const response=await onlineDirectoryAPI(new Request('https://example.test/api/online-directory')).json();
 assert.deepEqual(response.stores.find(s=>s.id===entry.id).publishedDeliveryFeeRangeAgorot,{min:3200,max:3400});
});

test('published fee ranges cannot become checkout totals or accept malformed amounts',async()=>{
 const {publishedFeeRange,onlineCosts}=await import('../dist/online.mjs');
 for(const range of [null,{min:-1,max:3400},{min:3400,max:3200},{min:32.5,max:3400},{min:'3200',max:3400},{min:3200,max:Infinity}])
   assert.equal(publishedFeeRange({publishedDeliveryFeeRangeAgorot:range}),null);
 const store={publishedDeliveryFeeRangeAgorot:{min:3200,max:3400},minimumAgorot:40000,deliveryFeeAgorot:null};
 assert.deepEqual(publishedFeeRange(store),{min:3200,max:3400});
 assert.deepEqual(onlineCosts({store,totalAgorot:50000,complete:true}),{minimum:40000,fee:null,belowMinimum:false,deliveredTotal:null});
});
