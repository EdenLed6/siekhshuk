import {test} from 'node:test';
import assert from 'node:assert/strict';
import directory from '../dist/data/branches.json' with {type:'json'};
import streets from '../dist/data/places/987adc4e64.json' with {type:'json'};
import {publicBranchModule} from '../scripts/public-branch-module.mjs';
import {nearbyStoreMap} from '../dist/store-map.mjs';

const published=await import('data:text/javascript;base64,'+Buffer.from(publicBranchModule()).toString('base64'));
const pins=new Map(published.additionalReviewedBranches);
const fixtures=[
  ['bina:zolvebegadol|0|38',31.76492,35.18888,'www.openstreetmap.org'],
  ['laib:mshuk|1|18',32.7035785,35.3186256,'pricepilot.co.il'],
  ['laib:mshuk|2|54',31.9056439,34.8203536,'pricepilot.co.il'],
  ['netivhesed:netivhesed|6|58',32.966896,35.4939886,'pricepilot.co.il'],
  ['cerberus:freshmarket|1|49',32.073917,34.864071,'mpt.org.il'],
  ['cerberus:ramilevi|1|74',32.4979134,35.5045838,'pricepilot.co.il'],
  ['cerberus:stop_market|1|12',32.3102908,34.8696711,'pricepilot.co.il'],
  ['bina:supersapir|3|22',33.1954331,35.5763128,'comuni.co.il'],
  ['cerberus:yohananof|1|12',31.9372787,34.8862915,'comuni.co.il'],
];

for(const [id,lat,lon,host] of fixtures){
  test('published discovery point stays bound to its original storefront '+id,()=>{
    const row=Object.freeze(directory.stores.find(s=>s.id===id));
    assert.equal(row.status,'physical');
    const options={city:row.city,origin:{lat,lon},radiusKm:1,reviewedLocations:true};
    const find=(rows,opts=options)=>nearbyStoreMap(rows,[],opts).mapped.filter(s=>s.id===id);
    const hits=find(directory.stores);
    assert.equal(hits.length,1);
    const [pin]=hits;
    assert.equal(pin.distanceKm,0);
    assert.equal(pin.priceStatus,'unchecked');
    assert.equal(new URL(pin.coordinateSource).hostname,host);
    assert.equal(new URL(pin.locationSourceUrl).protocol,'https:');
    assert.equal(pins.get(id)?.lat,lat);
    assert.equal(pins.get(id)?.lon,lon);
    assert.equal(find([row],{...options,reviewedLocations:false}).length,0);
    for(const delta of [{city:'other'},{chain:'unrelated'},{name:'other'},{address:'other'},{status:'online'},
      {lat:32},{lon:35},{coordinateSource:'https://example.org'}]){
      assert.equal(find([{...row,...delta}]).length,0,JSON.stringify(delta));
    }
    const existing={...row,lat:lat+0.001,lon,coordinateSource:'https://example.org'};
    assert.equal(find([existing])[0].coordinateSource,existing.coordinateSource);
    assert.equal(find([existing])[0].lat,existing.lat);
  });
}

test('Uziel 111 uses the saved OSM house point rather than a street center',()=>{
  const [,y,x,points]=streets.roads.find(([road])=>road==='הרב עוזיאל');
  const offset=points.indexOf('111');
  assert.ok(offset>=0);
  const pin=pins.get('bina:zolvebegadol|0|38');
  assert.deepEqual([pin?.lat,pin?.lon],[(y+points[offset+1])/100000,(x+points[offset+2])/100000]);
});
