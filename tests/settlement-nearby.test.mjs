import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {closestForLocality,radiusSelection} from '../server/nearby.mjs';
import {api} from '../server/api.mjs';
import {reviewedBranches} from '../dist/reviewed-store-locations.mjs';

const directory=JSON.parse(await readFile(new URL('../dist/data/branches.json',import.meta.url))).stores;
// Independently include exactly the reviewed comparison pins when still applicable.
const verifiedIds=['shufersal:shufersal|8|269','shufersal:shufersal|8|211','cerberus:ramilevi|1|1','cerberus:ramilevi|1|11'];
const comparisonDirectory=directory.map(s=>{
  if(s.coordinateSource||s.retainedAsOf||!verifiedIds.includes(s.id))return s;
  const pin=reviewedBranches.get(s.id);
  if(s.name!==pin.sourceName||s.address!==pin.sourceAddress||s.city!==pin.city||s.cityCode!==pin.cityCode||
    [s.chainId,s.subChainId,s.storeId].join('|')!==s.id)return s;
  return {...s,lat:pin.lat,lon:pin.lon,coordinateSource:pin.coordinateSource};
});
const cases=[
  ['נתיב העשרה',31.57215,34.53960,true],['גן הדרום',31.80433,34.70085,true],
  ['בן עמי',33.00556,35.12358,true],['חיפה',32.80375,35.00928,false],
  ['נהריה',33.00845,35.09766,false],['תל אביב',32.07639,34.78933,false],
  ['באר שבע',31.25382,34.78496,false],['אילת',29.55296,34.94319,false]
];
function km(p,s){
  const r=Math.PI/180;
  const dot=Math.sin(p.lat*r)*Math.sin(s.lat*r)+Math.cos(p.lat*r)*Math.cos(s.lat*r)*Math.cos((p.lon-s.lon)*r);
  return 6371*Math.acos(Math.min(1,Math.max(-1,dot)));
}
for(const [city,lat,lon,rural] of cases){
  test('נקודת ייחוס רשמית ורשימת הסניפים לפי מרחק · '+city,()=>{
    const {origin,stores}=closestForLocality(city,null,12);
    assert.equal(origin.year,2023);
    assert.match(origin.source,/data.gov.il/);
    assert.ok(Math.abs(origin.lat-lat)<.00001&&Math.abs(origin.lon-lon)<.00001);
    assert.equal(origin.rural,rural);
    const eligible=comparisonDirectory.filter(s=>s.status==='physical'&&s.coordinateSource&&Number.isFinite(s.lat)&&Number.isFinite(s.lon))
      .map(s=>({...s,km:km(origin,s)})).sort((a,b)=>a.km-b.km||a.id.localeCompare(b.id));
    assert.deepEqual(stores.map(s=>s.id),eligible.slice(0,12).map(s=>s.id));
    for(const radiusKm of [1,5,10,20,30,50]){
      const query=new URLSearchParams({lat:origin.lat,lon:origin.lon,radiusKm});
      assert.deepEqual(new Set(radiusSelection(query).stores.map(s=>s.id)),new Set(eligible.filter(s=>s.km<=radiusKm).map(s=>s.id)));
    }
    if(rural)assert.ok(stores.some(s=>s.city!==city));
  });
}
test('נקודה מפורשת קודמת לנקודת היישוב, ונקודה חסרה או סותרת אינה מתרחבת לערים',()=>{
  const exact={lat:32.22,lon:34.87};
  const {origin}=closestForLocality('אילת',exact);
  assert.deepEqual(origin,{...exact,city:'אילת',approximate:false});
  assert.deepEqual(closestForLocality('אין יישוב כזה',null),{origin:null,stores:[]});
  assert.deepEqual(closestForLocality('אילת',{lat:Infinity,lon:35}),{origin:null,stores:[]});
  for(const parameters of [{searchMode:'nearest',lat:32},{searchMode:'nearest',lat:32,lon:35,radiusKm:1},{searchMode:'all',lat:32,lon:35}]){
    assert.equal(radiusSelection(new URLSearchParams(parameters)),false);
  }
});
test('סניפים ללא ציטוט נשארים ברשימת המיקומים ובאים ללא סכום מחיר או מעמד של סל מלא',async()=>{
  const {origin,stores}=closestForLocality('נתיב העשרה',null,12);
  const code='1234567890128';
  const request=new Request('https://app.test/api/basket',{method:'POST',body:JSON.stringify({city:'נתיב העשרה',lat:origin.lat,lon:origin.lon,searchMode:'nearest',items:{[code]:1}})});
  const response=await api(request,async()=>Response.json({rows:[],has_more:false}));
  assert.equal(response.status,200);
  const data=await response.json();
  assert.deepEqual(data.locations.map(s=>s.id),stores.map(s=>s.id));
  assert.equal(data.coverage.withPrices,0);
  assert.deepEqual(data.results,[]);
  for(const s of data.locations)assert.ok(!('totalAgorot' in s)&&s.address&&s.coordinateSource);
});

test('ממשק הסניפים יכול לחשב קרבה מתוך שם יישוב בלבד; לרדיוס חסר או לקואורדינטה חלקית מוחזרת שגיאה',()=>{
  const city='גן הדרום';
  const nearest=radiusSelection(new URLSearchParams({city,searchMode:'nearest'}));
  assert.equal(nearest.origin.approximate,true);
  assert.equal(nearest.origin.year,2023);
  assert.deepEqual(nearest.stores.map(s=>s.id),closestForLocality(city,null,12).stores.map(s=>s.id));
  const inRadius=radiusSelection(new URLSearchParams({city,searchMode:'radius',radiusKm:5}));
  assert.ok(inRadius.stores.length);
  assert.ok(inRadius.stores.every(s=>s.distanceKm<=5));
  assert.equal(radiusSelection(new URLSearchParams({city,searchMode:'radius'})),false);
  assert.equal(radiusSelection(new URLSearchParams({city,searchMode:'nearest',lat:31.8})),false);
  assert.equal(radiusSelection(new URLSearchParams({city,searchMode:'city'})),null);
});
