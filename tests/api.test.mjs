import { test } from 'node:test';
import assert from 'node:assert/strict';
import { api } from '../server/api.mjs';

const codes = ['7290000066318', '7290000066134', '7290000060880'];
function request(path, params, method = 'GET') {
  const url = new URL(path, 'https://qa.example');
  url.search = new URLSearchParams(params);
  return new Request(url, { method });
}
const unavailable = async () => { throw Error('No upstream should be contacted'); };

test('ה-API מגביל אורך חיפוש, כמות ושיטת גישה, ודוחה מזהים פגומים', async () => {
  function validTestGtin(i) {
    const prefix = '777' + String(i).padStart(9, '0');
    const sum = [...prefix].reduce((total, number, n) => total + Number(number) * (n % 2 ? 3 : 1), 0);
    return prefix + String((10 - sum % 10) % 10);
  }
  const bad = [
    [request('/api/products', { q: 'א' }), 400],
    [request('/api/products', { q: 'א'.repeat(101) }), 400],
    [request('/api/basket', { city: 'אילת', items: 'invalid JSON' }), 400],
    [request('/api/basket', { city: 'אילת', items: JSON.stringify({ [codes[0]]: 1000 }) }), 400],
    [request('/api/basket', { city: 'אילת', items: JSON.stringify({ [codes[0]]: -1 }) }), 400],
    [request('/api/basket', { city: 'אילת', items: JSON.stringify({ '7290000066319': 1 }) }), 400],
    [request('/api/basket', { city: 'אילת', items: JSON.stringify(Object.fromEntries(Array.from({length:81}, (_,i) => [validTestGtin(i),1]))) }), 400],
    [request('/api/products', { q: 'חלב' }, 'POST'), 400],
    [request('/api/products', { q: 'חלב' }, 'PUT'), 405],
    [request('/api/photo', { barcode:codes[0] }, 'POST'), 405],
    [request('/api/missing', {}), 404],
  ];
  for (const [req, expected] of bad) assert.equal((await api(req, unavailable)).status, expected);
  const valid80 = Object.fromEntries(Array.from({length:80}, (_,i) => [validTestGtin(i),999]));
  const emptyRegion = async () => Response.json({stores:[],truncated:false,city_code:123});
  const res = await api(request('/api/basket',{city:'עיר בדיקת גבול',items:JSON.stringify(valid80)}),emptyRegion);
  assert.equal(res.status,200);
});

test('כשל מקור נשמר ככשל בר-שחזור והתאוששות אינה מחזירה שגיאה מהמטמון', async () => {
  const req = request('/api/products', {q:'מונח בדיקה ייחודי'});
  assert.equal((await api(req, unavailable)).status, 503);
  const product = { item_code:codes[0], names:['מוצר בדיקה 80 גרם'], manufacturer:'בדיקה', quantity:80, unit_qty:'גרם', is_weighted:'0' };
  const fetcher = async () => Response.json({items:[product, product, {...product,item_code:codes[1],is_weighted:'1'}, {...product,item_code:'43'}]});
  const res = await api(req, fetcher);
  assert.equal(res.status, 200);
  assert.deepEqual((await res.json()).products.map(x => x.id), [codes[0]]);
});

test('product POST searches by text, cursor and exact barcode without accepting URL overrides',async()=>{
  const calls=[];
  const product={item_code:codes[0],names:['מוצר בדיקה 80 גרם'],manufacturer:'בדיקה',quantity:80,unit_qty:'גרם',is_weighted:'0'};
  const fetcher=async url=>{
    calls.push([url.searchParams.get('q'),url.searchParams.get('offset')]);
    return Response.json(url.searchParams.has('offset')?{rows:[],has_more:false}:
      {items:[product,{...product,item_code:codes[1]}],truncated:true});
  };
  const post=body=>api(new Request('https://qa.example/api/products?q=ignored&cursor=3',{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }),fetcher);
  const q='מוצר בדיקת עימוד';
  for(const invalid of [null,{}, {q:['abc']},{q:'a'.repeat(101)},{q,cursor:['0']},{q,cursor:'100001'}])
    assert.equal((await post(invalid)).status,400);
  assert.deepEqual(calls,[]);
  const first=await post({q});
  assert.equal(first.status,200);
  assert.equal(first.headers.get('Cache-Control'),'no-store');
  const cursor=(await first.json()).nextCursor;
  assert.equal(cursor,'0');
  assert.equal((await (await post({q,cursor})).json()).nextCursor,null);
  const exact=await (await post({q:codes[0]})).json();
  assert.deepEqual(exact.products.map(p=>p.id),[codes[0]]);
  assert.equal(exact.nextCursor,null);
  assert.deepEqual(calls,[[q,null],[q,'0'],[codes[0],null]]);
});

function store(id, city, other={}) {
  return { chain:'qa:chain', sub_chain_id:'2', store_id:id, store_name:id, chain_name:'רשת בדיקה',
    city_name:city, city_code:8080, store_type:'1', address:'רחוב בדיקה 5', ...other };
}
function observation(store, code, price, extra={}) {
  return {...store, item_code_bare:code, item_price:price, is_weighted:'0', as_of:'2026-11-24', is_current:true, item_status:'1', ...extra};
}
function mockFeed(stores, rows) {
  return async url => {
    if (url.pathname.endsWith('/stores')) return Response.json({stores, city_code:8080, truncated:false});
    if (url.pathname.endsWith('/prices_market')) return Response.json({rows, has_more:false});
    throw Error('unexpected URL');
  };
}

test('מדריך הסניפים מסנן אונליין, עיר אחרת וחוסר כתובת, וכולל סניף משולב פיזי', async () => {
  const city = 'אזור בדיקה א';
  const stores = [store('physical',city), store('mixed',city,{store_type:'3'}),
    store('online',city,{store_type:'2'}), store('different-city',city,{city_code:43}),
    store('empty address',city,{address:''}), store('סניף אונליין',city)];
  const rows = stores.map(s => observation(s,codes[0],2.33));
  const res = await api(request('/api/basket',{city, items:JSON.stringify({[codes[0]]:3})}), mockFeed(stores,rows));
  assert.equal(res.status, 200);
  const result = await res.json();
  assert.deepEqual(new Set(result.results.map(r=>r.store.name)),new Set(['physical','mixed']));
  assert.ok(result.results.every(r=>r.complete && r.totalAgorot===699));
});

test('מחיר אריזה לא פעילה, קטן מאגורה או בעל דיוק בלתי תקין אינו מחיר מדף תקף', async () => {
  const city = 'אזור בדיקה ב';
  const stores = [store('בדיקה',city)];
  const rows = [observation(stores[0],codes[0],3.9), observation(stores[0],codes[1],1.235), observation(stores[0],codes[2],3.2,{item_status:'0'})];
  const res = await api(request('/api/basket',{city, items:JSON.stringify(Object.fromEntries(codes.map(c=>[c,1])))}), mockFeed(stores,rows));
  assert.equal(res.status,200);
  const [r] = (await res.json()).results;
  assert.equal(r.totalAgorot,390);
  assert.deepEqual(r.missing.sort(),codes.slice(1).sort());
});

test('שתי תצפיות סותרות למחיר אותו ברקוד וסניף מסומנות חסרות', async () => {
  const city = 'אזור בדיקה ג';
  const stores = [store('בדיקה',city)];
  const rows = [observation(stores[0],codes[0],6.01), observation(stores[0],codes[1],2.33), observation(stores[0],codes[1],2.34)];
  const res = await api(request('/api/basket',{city, items:JSON.stringify({[codes[0]]:1,[codes[1]]:1})}),mockFeed(stores,rows));
  assert.equal(res.status,200);
  const [r] = (await res.json()).results;
  assert.equal(r.totalAgorot,601);
  assert.deepEqual(r.missing,[codes[1]]);
});

test('תיקון שיוך שגוי של סניף במקור חל על הצירוף סניף ועיר ומאפשר דיווח בעיר הנכונה', async () => {
  const cities = [
    {name:'בדיקת שיוך תל אביב', cityCode:5000, expect:false},
    {name:'בדיקת שיוך רמת גן', cityCode:8600, expect:true},
  ];
  for (const {name,cityCode,expect} of cities) {
    const s = store('752',name,{chain:'carrefour:carrefour',city_code:cityCode});
    const rows = [observation(s,codes[0],3.9)];
    const fetcher = async url => url.pathname.endsWith('/stores')
      ? Response.json({stores:[s],city_code:cityCode,truncated:false}) : Response.json({rows,has_more:false});
    const res = await api(request('/api/basket',{city:name,items:JSON.stringify({[codes[0]]:1})}),fetcher);
    assert.equal(res.status,200);
    assert.equal((await res.json()).results.length, expect?1:0);
  }
});

test('POST routes reject oversized JSON bytes before contacting sources, including streamed input',async()=>{
  const routes=[['/api/basket',24000],['/api/online',24000],['/api/geocode',4096],['/api/area-services',4096],['/api/products',2048]];
  let upstreamCalls=0;
  const unexpected=async()=>{upstreamCalls++;throw Error('unexpected upstream');};
  for(const [path,limit] of routes){
    const body=JSON.stringify({padding:'א'.repeat(limit)});
    const req=new Request('https://qa.example'+path,{method:'POST',body,headers:{'Content-Type':'application/json'}});
    const res=await api(req,unexpected);
    assert.equal(res.status,413,path);
    assert.equal((await res.json()).error,'size');
    let cancelled=false;
    const stream=new ReadableStream({pull(controller){controller.enqueue(new Uint8Array(limit+1));},cancel(){cancelled=true;}});
    const streamed=new Request('https://qa.example'+path,{method:'POST',body:stream,duplex:'half'});
    assert.equal((await api(streamed,unexpected)).status,413,path);
    assert.ok(cancelled);
    const malformed=new Request('https://qa.example'+path,{method:'POST',body:'{'});
    assert.equal((await api(malformed,unexpected)).status,400,path);
  }
  assert.equal(upstreamCalls,0);
});
