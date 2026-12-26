import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {areaGuide} from '../server/area-services.mjs';
import {publicKiosks} from '../server/public-kiosks.mjs';
import {guideMarkup,merchantOptions} from '../dist/area-guide.mjs';
import * as online from '../dist/online.mjs';
import * as map from '../dist/store-map.mjs';
import {displayCity,storeHeading} from '../dist/locale.mjs';
import kiosks from '../dist/data/local-kiosks.json' with {type:'json'};
const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');

test('guide excludes out-of-city kiosk suggestions in cities but keeps rural alternatives',()=>{
  const city=areaGuide('תל אביב');
  assert.ok(city.kiosks.length&&city.kiosks.every(s=>s.local));
  assert.ok(areaGuide('נתיב העשרה').kiosks.some(s=>!s.local));
  assert.ok(areaGuide('פתח תקווה').kiosks.some(s=>s.id==='hyper-mor-petah-tikva'));
});
test('kiosk phone fields cannot appear in directory JSON or old cached guide markup',()=>{
  const sample={name:'shop',phone:'0500000000',sourceUrl:'https://example.org'};
  assert.ok(!Object.hasOwn(publicKiosks({stores:[sample]}).stores[0],'phone'));
  assert.ok(kiosks.stores.every(s=>!Object.hasOwn(s,'phone')));
  assert.doesNotMatch(guideMarkup({kiosks:[sample]},'physical',s=>s,()=>''),/tel:|0500000000/);
});
test('Wolt city guide uses an address chooser instead of an arbitrary venue',()=>{
  for(const city of ['תל אביב','פתח תקווה']){
    const wolt=areaGuide(city).deliveryOptions.find(s=>s.orderUrl?.startsWith('https://wolt.com/'));
    assert.equal(wolt.orderUrl,'https://wolt.com/he/isr');
    assert.equal(wolt.coverageUrl,wolt.orderUrl);
  }
});
test('general tariff display requires valid, recent evidence, without changing checkout quotes',()=>{
  const now=Date.parse('2026-12-25T12:00:00Z');
  for(const value of [null,'2026-02-30','2026-11-25','2026-12-26','invalid'])assert.equal(online.recentDeliveryReview(value,now),false);
  assert.equal(online.recentDeliveryReview('2026-11-26',now),true);
  assert.match(app,/recentDeliveryReview\(s.deliveryTermsCheckedAt\)/);
  assert.match(app,/recentDeliveryReview\(store.deliveryTermsCheckedAt\)/);
  const archived={name:'Archive',verifiedAt:'2020-01-01',deliveryFeeAgorot:3250,minimumAgorot:10000,
    coverageNote:'Local מחיר המשלוח המרבי ליישוב הוא 25 ₪, לפי הכתובת.'};
  assert.doesNotMatch(merchantOptions([archived],s=>s,()=>''),/₪|32\.5|100/);
});
test('two feeds for the same verified store yield one nearby marker but keep both price rows',()=>{
  const origin={lat:32.07968,lon:34.77948},city='תל אביב';
  const shop={address:'פרישמן 77',name:'סופר יודה כיכר רבין',city,status:'physical',coordinateSource:'fixture'};
  const rows=[{...shop,...origin,id:'cerberus:freshmarket|1|330'},
    {...shop,lat:32.079685,lon:34.7794846,id:'cerberus:yuda_ho|1|217'}];
  const result=(stores,reviewedLocations)=>map.nearbyStoreMap(stores,[],{origin,city,reviewedLocations}).mapped.filter(s=>rows.some(row=>row.id===s.id));
  assert.equal(result(rows,true).length,1);
  assert.equal(result(rows,false).length,2);
  assert.equal(result([rows[0],{...rows[1],name:'Other'}],true).length,2);
  assert.equal(result([rows[0],{...rows[1],lat:32.08}],true).length,2);
  assert.equal(result([rows[1]],true).length,1);
});
test('marker names include the address, overlapping labels collapse, list remains searchable',()=>{
  const node={setAttribute(k,v){this[k]=v}};
  map.labelStoreMarker(node,'Shop','Market 41','City','About');
  assert.equal(node['aria-label'],'Shop · Market 41 · City · About');
  assert.equal(node.role,'button');
  const accepted=[];
  assert.equal(map.reservePriceLabel(accepted,{x:100,y:100},110),true);
  assert.equal(map.reservePriceLabel(accepted,{x:150,y:112},110),false);
  assert.equal(map.reservePriceLabel(accepted,{x:220,y:100},110),true);
  assert.match(app,/const node=marker.getElement\(\);node.dataset.grade=grade;\s*node.dataset.stores=[^;]+;\s*labelStoreMarker\(node,/);
  assert.match(app,/type="search"[^>]+aria-controls=/);
});
test('display names normalize spacing without editing store evidence',()=>{
  assert.equal(displayCity('תל אביב -יפו'),'תל אביב-יפו');
  assert.ok(storeHeading({name:'AMPMיהודה הלוי'}).includes('AMPM יהודה הלוי'));
  assert.ok(storeHeading({name:'שופרסלאקספרס'}).includes('שופרסל אקספרס'));
});
