import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { findLocality } from '../dist/location.mjs';

const square = (w,s,e,n) => [[w,s],[w,n],[e,n],[e,s],[w,s]];

test('הצעת יישוב לפי נקודה ממש בפוליגון, תוך טיפול בחורים, שטחים חופפים ונקודה מחוץ לכיסוי', () => {
  const first = ['ראשון',[0,0,10,10],[[square(0,0,10,10),square(3,3,4,4)]]];
  const overlapping = ['שני',[7,7,12,12],[[square(7,7,12,12)]]];
  const entries = [first,overlapping];
  assert.equal(findLocality(entries,{lat:1,lon:1}),'ראשון');
  for (const point of [{lat:3.5,lon:3.5}, {lat:8,lon:8}, {lat:45,lon:30}, {lat:NaN,lon:2}]) {
    assert.equal(findLocality(entries, point),null);
  }
});

test('שתי נקודות מוכרות ביישובים שונים ונקודה בים התיכון מול הגבולות שהאתר מגיש', async () => {
  const data = JSON.parse(await readFile(new URL('../dist/data/localities.json',import.meta.url),'utf8'));
  assert.match(findLocality(data.entries,{lat:32.079,lon:34.774}) || '',/תל אביב/);
  assert.equal(findLocality(data.entries,{lat:31.782,lon:35.219}),'ירושלים');
  assert.equal(findLocality(data.entries,{lat:32.1,lon:34.4}),null);
});

test('מיקום מכשיר מדומה: הצלחה, סירוב, אי-זמינות, תום זמן, צמצום דיוק, חסימת מסגרת וכתובת לא מאובטחת',async()=>{
  const {locateDevice}=await import('../dist/location.mjs');
  const point={coords:{latitude:32.07148,longitude:34.78005,accuracy:18}};
  const attempts=[];
  const retry={getCurrentPosition(ok,fail,options){attempts.push(options.enableHighAccuracy);if(options.enableHighAccuracy)fail({code:2});else ok(point);}};
  assert.deepEqual(await locateDevice({geo:retry,secure:true}),{lat:32.07148,lon:34.78005,accuracy:18});
  assert.deepEqual(attempts,[true,false]);
  for(const code of [1,2,3]){
    const attempts=[];
    const geo={getCurrentPosition(ok,fail,options){attempts.push(options.enableHighAccuracy);fail({code});}};
    await assert.rejects(locateDevice({geo,secure:true}),err=>err.code===code && /ידנית|כתובת/.test(err.message));
    assert.equal(attempts.length,code===1?1:2);
  }
  const silent={getCurrentPosition(){}};
  await assert.rejects(locateDevice({geo:silent,secure:true,timeoutMs:8}),err=>err.code===3);
  let calls=0;
  const permissionDenied={getCurrentPosition(){calls++;}};
  await assert.rejects(locateDevice({geo:permissionDenied,secure:true,policy:{allowsFeature:()=>false}}),err=>err.code==='policy' && /לשונית/.test(err.message));
  await assert.rejects(locateDevice({geo:permissionDenied,secure:false}),err=>err.code==='insecure');
  await assert.rejects(locateDevice({geo:null,secure:true}),err=>err.code==='unsupported');
  assert.equal(calls,0);
  const abroad={getCurrentPosition(ok){ok({coords:{latitude:51.51,longitude:-0.1,accuracy:5}});}};
  await assert.rejects(locateDevice({geo:abroad,secure:true}),err=>err.code==='outside');
});

test('מיקום מרחוב, מספר בית ושכונה קשור ליישוב; בית שלא נמצא אינו מוחלף בנקודת הרחוב',async()=>{
  const {searchPlaces}=await import('../dist/location.mjs?addresses');
  const orig=globalThis.fetch;
  globalThis.fetch=async path=>new Response(await readFile(new URL('../dist'+path,import.meta.url)));
  try {
    const addr=await searchPlaces({kind:'address',city:'תל אביב-יפו',query:'מרמורק',number:'10'});
    const exact=addr.find(x=>x.label==='מרמורק 10');
    assert.ok(exact);
    const catalog=JSON.parse(await readFile(new URL('../dist/data/catalog.json',import.meta.url),'utf8'));
    const municipal=catalog.stores.find(s=>s.address==='מרמורק 10' && s.coordinateSource?.includes('tel-aviv.gov.il'));
    assert.ok(municipal);
    assert.ok(Math.abs(exact.lat-municipal.lat)<.0002 && Math.abs(exact.lon-municipal.lon)<.0002,'Address disagrees with municipal point');
    const unknown=await searchPlaces({kind:'address',city:'תל אביב',query:'מרמורק',number:'98864'});
    assert.deepEqual(unknown,[]);
    const street=await searchPlaces({kind:'street',city:'תל אביב',query:'מרמורק'});
    assert.ok(street.some(x=>x.label==='מרמורק'));
    const area=await searchPlaces({kind:'neighborhood',city:'תל אביב',query:'פלורנטין'});
    assert.ok(area.some(x=>x.label==='פלורנטין'&&x.lat>32.05&&x.lat<32.065&&x.lon>34.76&&x.lon<34.78));
    assert.deepEqual(await searchPlaces({kind:'neighborhood',city:'יישוב שלא קיים',query:'פלורנטין'}),[]);
  } finally {globalThis.fetch=orig;}
});


test('full address parser accepts Hebrew and English orders and rejects ambiguity',async()=>{
 const {parseFullAddress}=await import('../dist/location.mjs');
 const cities=['תל אביב-יפו','פתח תקווה','רמת גן'];
 for(const value of ['מרמורק 10, תל אביב','תל אביב, מרמורק 10','מרמורק 10 תל אביב']){
  const p=parseFullAddress(value,cities);assert.ok(p,value);assert.equal(p.street,'מרמורק');assert.equal(p.number,'10');
 }
 const english=parseFullAddress('10 Marmorek, Tel Aviv',cities);assert.ok(english);assert.equal(english.street,'Marmorek');assert.equal(english.number,'10');
 assert.equal(parseFullAddress('מרמורק, תל אביב',cities),null);
 assert.equal(parseFullAddress('מרמורק 10',cities),null);
 assert.equal(parseFullAddress('מרמורק 10, עיר לא מוכרת',cities),null);
 assert.equal(parseFullAddress('תל אביב 10 רמת גן',cities),null);
 const suffix=parseFullAddress('דרך מנחם בגין 21א, פתח תקווה',cities);assert.equal(suffix?.number,'21א');
});
