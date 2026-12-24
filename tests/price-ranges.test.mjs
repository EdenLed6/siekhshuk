import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {decodePriceRange,recentEstimateDate} from '../dist/price-ranges.mjs';
import {observedRange,productRangeAPI} from '../server/product-range.mjs';
import {branchById} from '../server/nearby.mjs';

const code='4006381333931';
const now=new Date('2026-11-24T12:00:00Z');
const valid=[...branchById.values()].filter(s=>s.status==='physical').slice(0,5);
const excluded=[...branchById.values()].find(s=>s.status==='pharmacy');
function quote(s,price,date='2026-11-24') {
  return {chain:s.chainId,sub_chain_id:s.subChainId,store_id:s.storeId,item_code_bare:code,
    item_price:price,is_weighted:'0',item_status:'1',is_current:true,as_of:date};
}
test('טווח אריזה סופר כל סניף פעם אחת ושומר ראיה למחיר הנמוך והגבוה',()=>{
  const input=[quote(valid[0],7.10,'2026-11-23'),quote(valid[1],7.9),quote(valid[0],7.10),quote(excluded,0.01),
    {...quote(valid[2],1),item_code_bare:'00000000'},
    {...quote(valid[3],1),is_weighted:'1'}, {...quote(valid[4],1),is_current:false}];
  const result=observedRange(code,input,now);
  assert.deepEqual([result.minAgorot,result.maxAgorot,result.branchCount,result.asOf,result.latestAsOf],[710,790,2,'2026-11-23','2026-11-24']);
  assert.equal(result.minStoreId,valid[0].id);
  assert.equal(result.maxStoreId,valid[1].id);
  assert.equal(new URL(result.sourceUrl).searchParams.get('item_code'),code);
  assert.equal(result.unit,'package');
});
test('מחיר סותר, לא פעיל, מזערי לא תקין או שבר אגורה אינם קובעים את הטווח',()=>{
  const input=[quote(valid[0],5.9),quote(valid[0],6.9),quote(valid[1],0),quote(valid[2],15.789),
    quote(valid[3],4.6),{...quote(valid[3],4.6),item_status:'0'},quote(valid[4],6.3)];
  const r=observedRange(code,input,now);
  assert.deepEqual([r.minAgorot,r.maxAgorot,r.branchCount],[630,630,1]);
  assert.equal(observedRange(code,input.slice(0,-1),now),null);
});
function indexedPhysicalStores(index) {
  const ids=new Set(index.stores);
  assert.equal(ids.size,index.stores.length,'duplicate range store');
  ids.delete(index.onlineStoreId);
  return ids;
}

test('historical produce coverage keeps its original physical branches across directory changes',()=>{
  const index={stores:['chain|1|7','chain|2|413'],onlineStoreId:'chain|2|413'};
  const observations=['chain|1|7','chain|1|8','chain|2|413'];
  const physical=indexedPhysicalStores(index);
  assert.deepEqual(observations.filter(id=>physical.has(id)),['chain|1|7']);
  assert.throws(()=>indexedPhysicalStores({...index,stores:['chain|1|7','chain|1|7']}),/duplicate range store/);
});

test('טווחי תוצרת לפי קילוגרם תואמים לתצפיות הסניפים ששימשו ליצירת האינדקס',async()=>{
  const load=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
  const [index,report]=await Promise.all([load('../dist/data/price-ranges.json'),load('../dist/data/price-refresh-status.json')]);
  const ranges=report.sources.find(s=>s.source==='catalog-price-ranges');
  const daily=report.sources.find(s=>s.source==='api-produce');
  const evidence=ranges.produceHistory??daily.history;
  async function archivedProduce(path) {
    assert.match(path,/^physical-produce\/[a-f0-9]{64}\.json\.gz$/);
    const archive=JSON.parse(gunzipSync(await readFile(new URL('../price-history/'+path,import.meta.url))));
    assert.equal(archive.kind,'produce');
    return archive.sourceData;
  }
  const current=await archivedProduce(daily.history);
  assert.deepEqual(current.stores,(await load('../server/produce-observations.json')).stores);
  const produce=evidence===daily.history?current:await archivedProduce(evidence);
  // The directory can advance before the weekly job replaces the range index.
  const physical=indexedPhysicalStores(index);
  if (report.stage==='weekly' && !ranges.aggregateRetained && ['updated','unchanged','partial'].includes(ranges.status)) {
    assert.equal(evidence,daily.history);
    assert.deepEqual(physical,new Set([...branchById.values()].filter(s=>s.status==='physical').map(s=>s.id)));
  }
  const snapshotDate=new Date(index.coverage.generatedOn+'T12:00:00Z');
  const byProduct=new Map();
  for (const [sid,items] of Object.entries(produce.stores)) {
    if (!physical.has(sid)) continue;
    for (const [id,item] of Object.entries(items)) {
      if (!recentEstimateDate(item.date,snapshotDate)) continue;
      if (!byProduct.has(id)) byProduct.set(id,[]);
      byProduct.get(id).push(item);
    }
  }
  assert.ok(byProduct.get('produce:orange')?.length>1);
  assert.deepEqual(Object.keys(index.rows).filter(id=>id.startsWith('produce:')).sort(),[...byProduct.keys()].sort());
  for (const [id,expected] of byProduct) {
    const r=decodePriceRange(index,id,snapshotDate);
    assert.equal(r.branchCount,expected.length,id);
    assert.equal(r.unit,'kg',id);
    assert.equal(r.minAgorot,Math.min(...expected.map(x=>x.agorot)),id);
    assert.equal(r.maxAgorot,Math.max(...expected.map(x=>x.agorot)),id);
    for (const [sid,amount,url] of [[r.minStoreId,r.minAgorot,r.sourceUrl],[r.maxStoreId,r.maxAgorot,r.maxSourceUrl]]) {
      const item=produce.stores[sid][id];
      assert.ok(physical.has(sid),sid);
      assert.ok(expected.includes(item),id);
      assert.equal(item.agorot,amount,id);
      assert.equal(new URL(url).searchParams.get('item_code'),item.code,id);
    }
  }
});
test('חיפוש ברקוד לא ידוע מבחין בין היעדר מחיר לתקלה ומאמת כל עמוד תשובה',async()=>{
  const request=id=>new Request('https://example.org/api/product-range?id='+id);
  assert.equal((await productRangeAPI(request('07xyz'))).status,400);
  assert.equal((await productRangeAPI(request('produce:unverified'))).status,200);
  const id='9990000000012'; // validated GTIN-13 for a lookup outside the catalog
  let calls=0;
  const unavailable=await productRangeAPI(request(id),()=>{throw Error('outage');});
  assert.equal(unavailable.status,503);
  const response=await productRangeAPI(request(id),()=>Response.json({rows:[],has_more:++calls===1}));
  assert.equal(response.status,200);assert.equal((await response.json()).reason,'no_verified_observations');assert.equal(calls,2);
});

const lookup=id=>new Request('https://example.org/api/product-range?id='+id);
const page=(rows,has_more=false)=>Response.json({rows,has_more});
const liveRow=(id,branch,price)=>({...quote(branch,price,new Date().toISOString().slice(0,10)),item_code_bare:id});

test('one transient failure retries only its page and caches the complete verified range',async()=>{
  const id='9990000000029',offsets=[];
  const response=await productRangeAPI(lookup(id),url=>{
    offsets.push(url.searchParams.get('offset'));
    if(offsets.length===1)return page([liveRow(id,valid[0],6)],true);
    if(offsets.length===2)return new Response(null,{status:503});
    return page([liveRow(id,valid[1],9)]);
  });
  assert.equal(response.status,200);
  assert.deepEqual(offsets,['0','1000','1000']);
  const data=await response.json();
  assert.deepEqual([data.minAgorot,data.maxAgorot,data.branchCount],[600,900,2]);
  assert.equal(data.dataMode,'live');
  const cached=await productRangeAPI(lookup('0'+id),()=>assert.fail('unnecessary request'));
  assert.deepEqual(await cached.json(),{...data,id:'0'+id});
});

test('a transport failure spends the only retry across all pages and cannot cache partial results',async()=>{
  const id='9990000000036';
  let calls=0;
  const response=await productRangeAPI(lookup(id),()=>{
    if(++calls===1)throw new TypeError('connection lost');
    if(calls===2)return page([liveRow(id,valid[0],6)],true);
    return new Response(null,{status:502});
  });
  assert.equal(calls,3);
  assert.equal(response.status,503);
  assert.equal((await response.json()).reason,'source_unavailable');
  const next=await productRangeAPI(lookup(id),()=>page([liveRow(id,valid[1],9)]));
  assert.equal((await next.json()).minAgorot,900);
});

test('timeout recovery uses only the time left in the original 13 second budget',async t=>{
  let clock=0;
  const limits=[];
  t.mock.method(Date,'now',()=>clock);
  t.mock.method(AbortSignal,'timeout',ms=>{
    limits.push(ms);
    return new AbortController().signal;
  });
  const result=await productRangeAPI(lookup('9990000000050'),()=>{
    if(!clock){
      clock=8000;
      throw new DOMException('timeout','TimeoutError');
    }
    return page([]);
  });
  assert.equal(result.status,200);
  assert.deepEqual(limits,[8000,5000]);
  let calls=0;
  const expired=await productRangeAPI(lookup('9990000000067'),()=>{
    calls++;
    clock+=13000;
    return new Response(null,{status:504});
  });
  assert.equal(expired.status,503);
  assert.equal(calls,1);
});

test('denials, throttling, retry-after and malformed responses stop without retry or negative caching',async()=>{
  const id='9990000000043';
  for(const make of [
    ...[401,403,404,429].map(status=>()=>new Response(null,{status})),
    ()=>new Response(null,{status:503,headers:{'Retry-After':'30'}}),
    ()=>Response.json({rows:[liveRow(id,valid[0],9)]}),
    ()=>Response.json({rows:[],has_more:'false'}),
    ()=>new Response('not json')
  ]){
    let calls=0;
    const response=await productRangeAPI(lookup(id),()=>{calls++;return make()});
    assert.equal(calls,1);
    assert.equal(response.status,503);
  }
  const empty=await productRangeAPI(lookup(id),()=>page([]));
  assert.equal((await empty.json()).reason,'no_verified_observations');
});

test('דיווח אונליין מוצג בנפרד עם מחיר יחיד ואסמכתה למחירון משלוחים',async()=>{
  const index=JSON.parse(await readFile(new URL('../dist/data/price-ranges.json',import.meta.url),'utf8'));
  const id=Object.keys(index.rows).find(key=>index.stores[index.rows[key][6]]===index.onlineStoreId);
  const snapshotDate=new Date(index.coverage.generatedOn+'T12:00:00Z');
  const online=decodePriceRange(index,id,snapshotDate);
  assert.ok(online,'יש מחירים זמינים רק במחירון האונליין');
  assert.deepEqual([online.branchCount,online.chainCount,online.minAgorot],[1,1,online.maxAgorot]);
  assert.match(online.scope,/אונליין.*משלוח/);
  assert.equal(new URL(online.sourceUrl).searchParams.get('storeId'),'413');
  const physical=decodePriceRange(index,'7290000190853',snapshotDate);
  assert.equal(physical.channel,'physical');
  assert.notEqual(physical.minStoreId,index.onlineStoreId);
  assert.notEqual(physical.maxStoreId,index.onlineStoreId);
});

test('publication days roll over at Israeli midnight in winter and summer',()=>{
  for(const [midnight,day,old,tomorrow] of [
    ['2026-12-19T22:00:00Z','2026-12-20','2026-11-20','2026-12-21'],
    ['2026-07-04T21:00:00Z','2026-07-05','2026-06-05','2026-07-06']
  ]){
    const after=new Date(midnight),before=new Date(+after-1);
    assert.equal(recentEstimateDate(day,before),false);
    assert.equal(recentEstimateDate(old,before),true);
    assert.equal(recentEstimateDate(day,after),true);
    assert.equal(recentEstimateDate(old,after),false);
    assert.equal(recentEstimateDate(tomorrow,after),false);
  }
});

test('חלון 30 הימים חי וקבוע כולל היום, ופרסום עתידי או ישן אינו אומדן',()=>{
  assert.equal(recentEstimateDate('2026-10-26',now),true);
  assert.equal(recentEstimateDate('2026-10-25',now),false);
  assert.equal(recentEstimateDate('2026-11-25',now),false);
  assert.equal(recentEstimateDate('2026-02-30',now),false);
  const r=observedRange(code,[quote(valid[0],99,'2024-01-01'),quote(valid[1],8,'2026-11-24'),quote(valid[2],1,'2026-11-25')],now);
  assert.deepEqual([r.minAgorot,r.maxAgorot,r.branchCount],[800,800,1]);
});
