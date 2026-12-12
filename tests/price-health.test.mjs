import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {priceHealth,healthCopy,fetchReport} from '../dist/price-health.mjs';
import {checkProduction} from '../scripts/check-price-health.mjs';

const now=new Date('2026-12-11T05:00:00Z');
const day='2026-12-11';
const report=()=>({
  localDate:day,attemptedAt:day+'T02:00:00Z',runId:'123-1',fullRefresh:false,
  sources:[
    ...['api-regional','api-national','api-online','api-produce','retailer-shufersal'].map(source=>({
      source,status:'unchanged',latestPublication:day,oldestPublication:'2026-12-08',observations:7,stores:1
    })),
    ...['branch-directory','assortment-catalog'].map(source=>({source,status:'not-due'})),
    {source:'catalog-price-ranges',status:'not-due',latestPublication:'2026-12-08',oldestPublication:'2026-11-23',rangeRecords:9},
    {source:'retailer-online-local',status:'permission-review'}
  ]
});

test('health uses Israel local days, allowing recovery until 06:00 across summer and winter',()=>{
  for(const [date,utc] of [['2026-12-11','04'],['2026-07-11','03']]){
    const r=report();
    r.localDate=date;
    r.attemptedAt=date+'T00:00:00Z';
    for(const s of r.sources)if(s.latestPublication)s.latestPublication=s.oldestPublication=date;
    const deadline=Date.parse(date.slice(0,-2)+'12T'+utc+':00:00Z');
    assert.equal(priceHealth(r,new Date(deadline-1)).state,'ok');
    assert.equal(priceHealth(r,new Date(deadline)).state,'stale');
  }
});

test('missing, duplicate, failed, skipped and empty sources cannot pass',()=>{
  assert.equal(priceHealth(report(),now).state,'ok');
  for(const mutate of [
    r=>r.sources.shift(),r=>r.sources.push(r.sources[0]),r=>r.sources.push(null),
    r=>r.sources[0].status='failed',r=>r.sources[0].status='not-due',
    r=>r.sources[0].observations=0,r=>r.sources[0].latestPublication='2026-12-13',
    r=>r.sources[0].oldestPublication='2026-12-12',
    r=>r.sources[0].oldestPublication=r.sources[0].latestPublication='2026-10-01',
    r=>r.sources[0].status='permission-review',r=>r.fullRefresh=true,
    r=>r.sources[7].rangeRecords=0,r=>r.sources[5].status='retained'
  ]){
    const r=report();mutate(r);
    assert.notEqual(priceHealth(r,now).state,'ok',String(mutate));
  }
});

test('retained and partial source results stay visible in both languages including on a stale day',()=>{
  const r=report();
  r.sources[0].status='retained';
  r.sources[4].status='partial';
  const result=priceHealth(r,now);
  assert.equal(result.state,'partial');
  assert.deepEqual(result.issues.sort(),['api-regional','retailer-shufersal']);
  for(const en of [false,true]){
    const copy=healthCopy(result,en);
    assert.match(copy.summary,en?/partial/i:/חלקי/);
    assert.match(copy.detail,en?/Shufersal/:/שופרסל/);
    assert.match(copy.summary,/2026/);
  }
  const stale=priceHealth(r,new Date('2026-12-13T12:00:00Z'));
  assert.equal(stale.state,'stale');
  assert.match(healthCopy(stale,true).detail,/Shufersal/);
});

test('reject missing or untrustworthy report dates and metadata',()=>{
  for(const data of [null,{}, {...report(),localDate:'2026-02-31'}, {...report(),attemptedAt:'2026-12-11T06:01:00Z'},
    {...report(),sources:{}},{...report(),runId:''},{...report(),attemptedAt:'2026-12-09T01:00:00Z'}]){
    assert.equal(priceHealth(data,now).state,'unavailable');
  }
});

test('watchdog only reads public report, fails closed and never requests price feeds',async()=>{
  const read=async (url,options)=>{
    assert.equal(url,'https://siekhshuk.edenledom6.workers.dev/data/price-refresh-status.json');
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    assert.ok(options.signal);
    return Response.json(report());
  };
  assert.equal((await checkProduction(read,now)).state,'ok');
  assert.equal((await checkProduction(read,new Date('2026-12-13T12:00:00Z'))).state,'stale');
  for(const fail of [()=>Response.json(report(),{status:500}),()=>new Response('invalid'),()=>{throw Error('offline');}]){
    assert.equal(await fetchReport('/data/price-refresh-status.json',fail),null);
    assert.equal((await checkProduction(fail,now)).state,'unavailable');
  }
});

test('both storefronts load health UI and keep the report link accessible',async()=>{
  for(const path of ['index.html','en/index.html']){
    const html=await readFile(new URL('../dist/'+path,import.meta.url),'utf8');
    assert.match(html,/id="price-health"/);
    assert.match(html,/href="\/data\/price-refresh-status.json"/);
    assert.match(html,/src="\/price-health-view.mjs"/);
  }
});
