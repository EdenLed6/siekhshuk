import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {radiusSelection} from '../server/nearby.mjs';
import {api} from '../server/api.mjs';

function sphericalDistance(a,b) {
  const r=Math.PI/180;
  const dot=Math.sin(a.lat*r)*Math.sin(b.lat*r)+Math.cos(a.lat*r)*Math.cos(b.lat*r)*Math.cos((a.lon-b.lon)*r);
  return 6371*Math.acos(Math.max(-1,Math.min(1,dot)));
}
test('סינון רדיוס מכסה את כל הכתובות הממופות מכל צד של גבול עיר ואינו מכניס ספק אונליין',async()=>{
  const data=JSON.parse(await readFile(new URL('../dist/data/branches.json',import.meta.url),'utf8'));
  const point={lat:32.084,lon:34.801},radius=1.5;
  const expected=data.stores.filter(s=>s.status==='physical'&&Number.isFinite(s.lat)&&Number.isFinite(s.lon)&&sphericalDistance(point,s)<=radius);
  const result=radiusSelection(new URLSearchParams({...point,radiusKm:String(radius)}));
  assert.deepEqual(new Set(result.stores.map(s=>s.id)),new Set(expected.map(s=>s.id)));
  const cities=new Set(result.stores.map(s=>s.city));
  assert.ok(cities.size>=2);
  for(const s of result.stores) {
    assert.ok(s.coordinateSource);
    assert.ok(Math.abs(s.distanceKm-sphericalDistance(point,s))<.0001);
  }
});
test('נקודה ללא מיפוי ורדיוס פסול לא מורחבים בשקט לכל העיר',async()=>{
  const items={'7290000066318':1};
  const source=()=>{throw Error('No source query expected for a point without branches');};
  const post=(fields)=>new Request('https://qa.example/api/basket',{method:'POST',body:JSON.stringify({...fields,items})});
  const empty=await api(post({lat:32.08,lon:34.55,radiusKm:1,city:'תל אביב'}),source);
  assert.equal(empty.status,200);
  assert.deepEqual((await empty.json()).results,[]);
  for(const bad of [{lat:32.08,lon:34.78,radiusKm:0},{lat:32.08,radiusKm:1},{lat:2234,lon:43,radiusKm:1}]) {
    const result=await api(post({...bad,city:'תל אביב'}),source);
    assert.equal(result.status,400);
  }
});
