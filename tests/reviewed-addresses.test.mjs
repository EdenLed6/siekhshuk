import {test} from 'node:test';
import assert from 'node:assert/strict';
import directory from '../dist/data/branches.json' with {type:'json'};
import {nearbyStoreMap} from '../dist/store-map.mjs';
import {googleMapsDestination} from '../dist/directions.mjs';
import {withReviewedAddress} from '../dist/reviewed-store-locations.mjs';

const searchOnly=[
  ['cerberus:ramilevi|1|74','בית שאן','בית שאן','','בית שאן','שדרות מנחם בגין'],
  ['cerberus:yohananof|1|12','רמלה','רמלה','שדרות ירושלים פינת נופי חמד','רמלה','שדרות ירושלים פינת נופי חמד'],
  ['laib:mshuk|3|207','207 גבעת זאב- ירושלים','גבעז זאב','מרכז מסחרי 1','גבעת זאב','המרכז המסחרי'],
  ['laib:mshuk|1|41','41 אופקים אזור תעשיה','','','אופקים','אזור התעשייה שקד'],
  ['netivhesed:netivhesed|2|237','אושיות רחובות/ליטני 37,ברכל','רחובות','מבצע לטיני 37','רחובות','מבצע ליטני 37'],
  ['netivhesed:netivhesed|9|304','קרית מלאכי  כרמי הנדיב שירה','','שדרות רוטשילד 13','קריית מלאכי','שדרות רוטשילד 13']
];

for(const [id,name,city,address,town,expected] of searchOnly){
  test('verified street search stays bound to its original listing '+id,()=>{
    const row=Object.freeze({id,name,city,address,status:'physical'});
    const options={city:town,reviewedLocations:true};
    const result=nearbyStoreMap([row],[],options);
    const store=result.unmapped.find(s=>s.id===id);
    assert.equal(store?.reviewedAddress,true);
    assert.equal(store.city,town);
    assert.equal(store.address,expected);
    assert.match(store.locationSourceUrl,/^https:\/\//);
    assert.equal(store.verified,false);
    assert.equal(store.lat,undefined);
    assert.equal(store.lon,undefined);
    assert.equal(store.distanceKm,undefined);
    const target=googleMapsDestination(store);
    assert.equal(target.kind,'search');
    const params=new URL(target.href).searchParams;
    assert.equal(params.get('query'),[name,expected,town,'ישראל'].join(', '));
    assert.equal(params.has('destination'),false);
    const comparison=nearbyStoreMap([row],[],{city,origin:{lat:32.08,lon:34.78}});
    assert.ok(!comparison.unmapped.some(s=>s.reviewedAddress));
    for(const delta of [{id:id+'1'},{name:name+' אחר'},{city:'יישוב אחר'},{address:address+' 9'},
      {status:'delivery'},{coordinateSource:'https://example.org/'},{lat:32.08},{lon:34.78}]){
      const changed=Object.freeze({...row,...delta});
      assert.equal(withReviewedAddress(changed),changed);
    }
  });
}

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
  for(const [id] of [...fixtures,...searchOnly])assert.ok(ids.has(id),id);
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
