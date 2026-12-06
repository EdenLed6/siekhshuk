// Live branch prices around actual known address points. No visitor coordinates are required.
import assert from 'node:assert/strict';
import {api} from '../server/api.mjs';
const bamba='7290000066318',bissli='7290000066134';
const cases=[
  {label:'מרמורק 10, תל אביב',lat:32.0714767,lon:34.780054,radiusKm:.5},
  {label:'אגריפס 40, ירושלים',lat:31.78356,lon:35.21506,radiusKm:1},
  {label:'גבול תל אביב ורמת גן',lat:32.084,lon:34.801,radiusKm:1.5},
];
for(const [i,point] of cases.entries()) {
  const payload={lat:point.lat,lon:point.lon,radiusKm:point.radiusKm,items:{[bamba]:2,[bissli]:1}};
  const response=await api(new Request('https://qa.example/api/basket',{method:'POST',body:JSON.stringify(payload)}));
  const data=await response.json();
  assert.equal(response.status,200,JSON.stringify(data));
  assert.ok(data.results.length);
  for(const row of data.results) {
    const s=row.store;
    assert.ok(s.status==='physical'&&s.coordinateSource&&s.distanceKm<=point.radiusKm);
    assert.equal(row.totalAgorot,(s.prices[bamba]||0)*2+(s.prices[bissli]||0));
    assert.equal(row.complete,Boolean(s.prices[bamba]&&s.prices[bissli]));
  }
  if(i===0) {
    const marmorek=data.results.find(r=>r.store.id==='shufersal:shufersal|7|380');
    assert.ok(marmorek);
    console.log('Shufersal primary-check branch:',marmorek.store.address,marmorek.store.asOf,marmorek.store.prices);
  }
  console.log(JSON.stringify({point:point.label,radiusKm:point.radiusKm, eligible:data.totalStores,withPrice:data.results.length,
    full:data.results.filter(r=>r.complete).length, top:data.results.find(r=>r.complete)?.totalAgorot||null,
    cities:[...new Set(data.results.map(r=>r.store.city))],truncated:data.truncated}));
}
