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

test('pasted addresses with postal and country suffixes retain an explicit street, number and locality',async()=>{
  const {parseFullAddress}=await import('../dist/location.mjs');
  const names=['תל אביב -יפו','ירושלים','רמת גן'];
  for(const address of ['10 Marmorek, Tel Aviv, Israel','Marmorek 10 Tel Aviv-Yafo 1234567, Israel',
    '10 Marmorek, Tel Aviv 1234567','10 Marmorek, Tel Aviv, ISRAEL']){
    assert.deepEqual(parseFullAddress(address,names),{city:names[0],street:'Marmorek',number:'10'},address);
  }
  assert.equal(parseFullAddress('מרמורק 10 תל אביב, ישראל',names)?.number,'10');
  assert.equal(parseFullAddress('קרן קיימת לישראל 10, תל אביב',names)?.street,'קרן קיימת לישראל');
  for(const value of ['Jaffa 100, Jerusalem','Jaffa 100, Jerusalem 1234567, Israel','Jaffa 100, Jerusalem, 1234567']){
    assert.deepEqual(parseFullAddress(value,names),{city:'ירושלים',street:'Jaffa',number:'100'});
  }
  assert.deepEqual(parseFullAddress('100 Jaffa, Jerusalem',names),{city:'ירושלים',street:'Jaffa',number:'100'});
  assert.deepEqual(parseFullAddress('אגריפס 7 ירושלים',names),{city:'ירושלים',street:'אגריפס',number:'7'});
  assert.equal(parseFullAddress('10 Marmorek Tel Aviv Israel',names)?.street,'Marmorek');
  assert.equal(parseFullAddress('תל אביב, 10 ארץ ישראל',names)?.street,'ארץ ישראל');
  for(const invalid of ['Marmorek Tel Aviv, Israel','10 Marmorek, Tel Aviv, USA','Jerusalem 10 Tel Aviv',
    'Tel Aviv, 10, Jerusalem','Marmorek 10, 1234567, Israel','10 Marmorek, Tel Aviv 12']){
    assert.equal(parseFullAddress(invalid,names),null,invalid);
  }
});

test('English searches return the exact Hebrew branch of the street index in each city',async t=>{
  const {parseFullAddress,cityNames,searchPlaces,canonicalStreet}=await import('../dist/location.mjs?dual-address');
  t.mock.method(globalThis,'fetch',async path=>new Response(await readFile(new URL('../dist'+path,import.meta.url))));
  const names=await cityNames();
  const resolve=async value=>{
    const parsed=parseFullAddress(value,names);
    assert.ok(parsed,value);
    return searchPlaces({kind:'address',city:parsed.city,query:parsed.street,number:parsed.number});
  };
  for(const [he,en] of [
    ['מרמורק 10, תל אביב','10 Marmorek St., Tel Aviv, Israel'],
    ['הארבעה 10 תל אביב','HaArba\'a Street 10 Tel Aviv-Yafo'],
    ['החשמונאים 100, תל אביב','100 HaHashmonaim St, Tel Aviv'],
    ['חשמונאים 100, תל אביב','Tel Aviv, Hashmonaim 100'],
    ['יפו 100, ירושלים','Jaffa 100, Jerusalem'],
    ['שדרות הנשיא 10, חיפה','10 HaNasi Blvd., Haifa'],
    ["ז'בוטינסקי 139, רמת גן",'139 Jabotinsky St, Ramat Gan']
  ]){
    const expected=await resolve(he),actual=await resolve(en);
    assert.ok(expected.length,he);
    assert.deepEqual(actual.map(({label,city,lat,lon})=>[label,city,lat,lon]),
      expected.map(({label,city,lat,lon})=>[label,city,lat,lon]),en);
  }
  assert.equal(await canonicalStreet('HaArbaa Street','Tel Aviv'),'הארבעה');
  assert.deepEqual(await resolve('100 HaHashmonaim St, Ramat Gan'),[]);
  assert.deepEqual(await resolve('99999 HaArbaa Street, Tel Aviv'),[]);
  assert.deepEqual(await resolve('100 HaHash St, Tel Aviv'),[]);
  const sarona=await searchPlaces({kind:'neighborhood',city:'Tel Aviv',query:'Sarona'});
  assert.equal(sarona[0]?.label,'שרונה');
});

test('Derech addresses prefer exact streets, retain distinct points and require the exact house',async t=>{
  const {parseFullAddress,cityNames,searchPlaces,matchPlaces}=await import('../dist/location.mjs?derech');
  t.mock.method(globalThis,'fetch',async path=>new Response(await readFile(new URL('../dist'+path,import.meta.url))));
  const names=await cityNames();
  const find=async value=>{
    const {street:query,number,city}=parseFullAddress(value,names);
    return searchPlaces({kind:'address',city,query,number});
  };
  const he=await find('דרך מנחם בגין 132, תל אביב');
  const en=await find('132 Menachem Begin Road, Tel Aviv');
  assert.ok(he.length>0);
  assert.deepEqual(he[0],en[0]);
  assert.deepEqual(he,await find('מנחם בגין 132, תל אביב'));
  assert.deepEqual(await find('דרך מנחם בגין 99999, תל אביב'),[]);
  const point=['132',0,0],roads=[
    ['מנחם בגין',3200000,3470000,point],['בגין מנחם',3200000,3470000,point],
    ['בגין מנחם',3200001,3470000,point],['דרך מנחם בגין',3200002,3470000,point]
  ];
  const address={city:'תל אביב',kind:'address',number:'132',query:'דרך מנחם בגין'};
  assert.deepEqual(matchPlaces({roads},address).map(r=>r.lat),[32.00002]);
  assert.deepEqual(matchPlaces({roads:roads.slice(0,3)},address).map(r=>r.lat),[32,32.00001]);
  assert.deepEqual(matchPlaces({roads},{...address,query:'דרך בגין'}),[]);
});
