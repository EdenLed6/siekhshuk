import {test} from 'node:test';
import assert from 'node:assert/strict';
import directory from '../dist/data/branches.json' with {type:'json'};
import {nearbyStoreMap} from '../dist/store-map.mjs';
import {googleMapsDestination} from '../dist/directions.mjs';

const fixtures=[
  ['bina:maayan2000|0|61','ויצמן','','','טבריה','הנשיא ויצמן 65'],
  ['cerberus:yohananof|1|29','בת ים','בת ים','בת ים','בת ים','ניסנבאום 34 פינת החרושת'],
  ['cerberus:yohananof|1|33','איירפורט סיטי','','','קריית שדה התעופה','שרון 1'],
  ['shufersal:shufersal|8|155','יוניברס צור יגאל- מרכז מסחרי','1306','מרכז מסחרי','כוכב יאיר','LARO צומת מצפה ספיר'],
  ['shufersal:shufersal|6|499','יש חסד עפולה עילית','עפולה','24 פנחס רוזן','עפולה','צבי פנקס 42']
];

for(const [id,name,city,address,town,expected] of fixtures){
  test('address review supports search without routing or changing prices for '+id,()=>{
    const row=Object.freeze({id,name,city,address,status:'physical'});
    const select=(s,reviewedLocations=true)=>nearbyStoreMap([s],[],{city:town,origin:{lat:32.08,lon:34.78},reviewedLocations});
    const result=select(row);
    const store=result.unmapped.find(s=>s.id===id);
    assert.equal(store?.address,expected);
    assert.equal(store.verified,false);
    assert.equal(store.city,town);
    assert.match(store.locationSourceUrl,/^https:\/\//);
    assert.ok(!result.mapped.some(s=>s.id===id));
    const target=googleMapsDestination(store);
    assert.equal(target.kind,'search');
    const query=new URL(target.href).searchParams;
    assert.ok(query.get('query').includes(expected));
    assert.equal(query.has('destination'),false);
    assert.equal(select(row,false).unmapped.find(s=>s.id===id)?.address,city===town?address:undefined);
    for(const change of [{name:'different'},{address:'new address'},{city:'different'},{status:'online'}]){
      assert.ok(!select({...row,...change}).unmapped.some(s=>s.id===id&&s.address===expected));
    }
    assert.ok(!select({...row,lat:32.08,lon:34.78,coordinateSource:'https://example.org/'}).mapped.some(s=>s.id===id&&s.address===expected));
  });
}

test('reviewed addresses retain distinct active branch identifiers',()=>{
  const ids=new Set(directory.stores.filter(s=>s.status==='physical').map(s=>s.id));
  for(const [id] of fixtures)assert.ok(ids.has(id),id);
});

test('town-only review lists Airport City without inventing a location or distance',()=>{
  const options={city:'קריית שדה התעופה',reviewedLocations:true};
  const result=nearbyStoreMap(directory.stores,[],options);
  assert.deepEqual(result.mapped,[]);
  const airport=result.unmapped.find(s=>s.id==='cerberus:yohananof|1|33');
  assert.equal(airport?.address,'שרון 1');
  assert.equal(airport.distanceKm,undefined);
  assert.equal(googleMapsDestination(airport).kind,'search');
  assert.equal(nearbyStoreMap(directory.stores,[],{...options,city:''}).unmapped.length,0);
});
