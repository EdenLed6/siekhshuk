import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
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
test('מחיר תפוזים חושב לפי קילוגרם ובדיוק לפי תצפיות המוצר בכל סניף פיזי',async()=>{
  const load=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
  const [index,produce]=await Promise.all([load('../dist/data/price-ranges.json'),load('../server/produce-observations.json')]);
  const id='produce:orange';
  const snapshotDate=new Date((index.coverage.produceGeneratedOn??index.coverage.generatedOn)+'T12:00:00Z');
  const expected=Object.entries(produce.stores).filter(([sid])=>branchById.get(sid)?.status==='physical').map(([,items])=>items[id]).filter(x=>x && recentEstimateDate(x.date,snapshotDate));
  const r=decodePriceRange(index,id,snapshotDate);
  assert.ok(expected.length>1);
  assert.equal(r.branchCount,expected.length);assert.equal(r.unit,'kg');
  assert.equal(r.minAgorot,Math.min(...expected.map(x=>x.agorot)));
  assert.equal(r.maxAgorot,Math.max(...expected.map(x=>x.agorot)));
  assert.equal(new URL(r.sourceUrl).searchParams.get('item_code'),produce.stores[r.minStoreId][id].code);
  assert.equal(new URL(r.maxSourceUrl).searchParams.get('item_code'),produce.stores[r.maxStoreId][id].code);
  assert.equal(produce.stores[r.minStoreId][id].agorot,r.minAgorot);
  assert.equal(produce.stores[r.maxStoreId][id].agorot,r.maxAgorot);
  assert.equal(r.asOf,expected.map(x=>x.date).sort()[0]);
  assert.equal(r.latestAsOf,expected.map(x=>x.date).sort().at(-1));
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

test('חלון 30 הימים חי וקבוע כולל היום, ופרסום עתידי או ישן אינו אומדן',()=>{
  assert.equal(recentEstimateDate('2026-10-26',now),true);
  assert.equal(recentEstimateDate('2026-10-25',now),false);
  assert.equal(recentEstimateDate('2026-11-25',now),false);
  assert.equal(recentEstimateDate('2026-02-30',now),false);
  const r=observedRange(code,[quote(valid[0],99,'2024-01-01'),quote(valid[1],8,'2026-11-24'),quote(valid[2],1,'2026-11-25')],now);
  assert.deepEqual([r.minAgorot,r.maxAgorot,r.branchCount],[800,800,1]);
});
