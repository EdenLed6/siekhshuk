import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {priceHealth,healthCopy,fetchReport} from '../dist/price-health.mjs';
import {checkCandidate,checkProduction,reportResult,verifyPublished} from '../scripts/check-price-health.mjs';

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

test('partial updates distinguish isolated weekly quotes from a retained national index',async()=>{
  const r=report(),row=r.sources.find(s=>s.source==='catalog-price-ranges');
  Object.assign(row,{status:'partial',aggregateRetained:true,missingRequiredChains:['cerberus:yohananof'],completedChains:['other']});
  const folder=await mkdtemp(join(tmpdir(),'weekly-warning-'));
  try{
    const output=join(folder,'summary');
    assert.equal(reportResult(checkCandidate(r,r.runId,now),'Candidate',output),true);
    const summary=await readFile(output,'utf8');
    assert.match(summary,/national ranges retained/i);
    assert.match(summary,/cerberus:yohananof/);
    assert.match(summary,/1 complete chain/);
  }finally{await rm(folder,{recursive:true,force:true});}
});

test('scheduled monitoring requires today in Israel even during the storefront grace period',async()=>{
  const data=report();
  const read=async()=>Response.json(data);
  const strict={requireToday:true};
  for(const [date,hour] of [['2026-12-11',22],['2026-07-11',21]]){
    data.localDate=date;
    data.attemptedAt=date+'T00:00:00Z';
    for(const s of data.sources)if(s.latestPublication)s.latestPublication=s.oldestPublication=date;
    const midnight=Date.parse(date+'T'+hour+':00:00Z');
    assert.equal((await checkProduction(read,new Date(midnight-1),strict)).state,'ok');
    const early=new Date(midnight+143*60000);
    assert.equal((await checkProduction(read,early)).state,'ok');
    assert.equal((await checkProduction(read,early,strict)).state,'stale');
  }
  const workflow=await readFile(new URL('../.github/workflows/price-health.yml',import.meta.url),'utf8');
  assert.match(workflow,/cron: '17 6 \* \* \*'/);
  assert.match(workflow,/cron: '23 10 \* \* \*'/);
  assert.match(workflow,/if: github.event_name == 'schedule'\s+run: node scripts\/check-price-health\.mjs --require-today/);
  assert.match(workflow,/if: github.event_name == 'workflow_dispatch'\s+run: node scripts\/check-price-health\.mjs\s*$/);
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

test('repeated stale attempts surface the last source date without rewriting the price report',()=>{
  const r=report();
  Object.assign(r.sources[0],{latestPublication:'2026-12-09',staleAttempts:2});
  const result=priceHealth(r,now);
  assert.equal(result.state,'partial');
  assert.deepEqual(result.issues,['api-regional']);
  assert.match(healthCopy(result,false).detail,/09\.12\.2026/);
  assert.match(healthCopy(result,true).detail,/09\.12\.2026/);
  assert.equal(r.sources[0].status,'unchanged');
  r.sources[0].staleAttempts=0;
  assert.equal(priceHealth(r,now).state,'ok');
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

test('only a structurally valid report with usable prices can be a partial success',()=>{
  for(const mutate of [
    r=>r.sources.splice(0,1),r=>r.sources.push(r.sources[1]),
    r=>r.sources[0].status='failed',r=>r.sources[0].status='not-due',
    r=>r.sources[2].observations=0,r=>r.sources[2].latestPublication='2026-12-13',
    r=>r.sources[0].reviewCount=-1,r=>r.sources[0].reviewCount=2,
    r=>r.sources.slice(0,5).forEach(s=>s.status='retained'),
    r=>r.sources.slice(0,5).forEach(s=>s.status='partial'),
    r=>r.sources.slice(0,5).forEach(s=>s.latestPublication=s.oldestPublication='2026-10-01')
  ]){
    const r=report();
    r.sources[4].status='retained';
    mutate(r);
    assert.equal(priceHealth(r,now).state,'unavailable',String(mutate));
  }
  const r=report();
  for(const s of r.sources.slice(0,5))s.status='retained';
  r.sources[4].oldestPublication=r.sources[4].latestPublication='2026-10-01';
  Object.assign(r.sources[0],{status:'partial',reviewCount:2,reviewsByReason:{invalid:2}});
  const partial=priceHealth(r,now);
  assert.equal(partial.state,'partial');
  assert.equal(partial.issues.length,5);
  assert.match(healthCopy(partial,false).detail,/2/);
  assert.match(healthCopy(partial,true).detail,/2/);
});

test('reject missing or untrustworthy report dates and metadata',()=>{
  for(const data of [null,{}, {...report(),localDate:'2026-02-31'}, {...report(),attemptedAt:'2026-12-11T06:01:00Z'},
    {...report(),sources:{}},{...report(),runId:''},{...report(),runId:'invalid'},{...report(),attemptedAt:'2026-12-09T01:00:00Z'}]){
    assert.equal(priceHealth(data,now).state,'unavailable');
  }
});

test('candidate and public watchdog warn for isolated rows but fail a bad report',async t=>{
  const r=report();
  const log=t.mock.method(console,'log',()=>{});
  const dir=await mkdtemp(join(tmpdir(),'price-health-'));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const summaryPath=join(dir,'summary.md');
  assert.throws(()=>checkCandidate(r,'different-run',now),/does not belong/);
  assert.equal(reportResult(checkCandidate(r,r.runId,now),'Candidate',summaryPath),true);
  assert.doesNotMatch(log.mock.calls.at(-1).arguments[0],/^::/);
  Object.assign(r.sources[0],{status:'partial',reviewCount:2,reviewsByReason:{date:2}});
  r.sources[4].status='retained';
  const read=()=>Response.json(r);
  for(const result of [checkCandidate(r,r.runId,now),await checkProduction(read,now)]){
    assert.equal(reportResult(result,'Check',summaryPath),true);
    assert.match(log.mock.calls.at(-1).arguments[0],/^::warning::.*2 under review/);
  }
  const text=await readFile(summaryPath,'utf8');
  assert.match(text,/api-regional .*partial .*2 under review/);
  assert.match(text,/retailer-shufersal .*retained .*latest publication 2026-12-11/);
  assert.equal(reportResult(await checkProduction(read,new Date('2026-12-14')),'Stale',summaryPath),false);
  r.sources.pop();
  r.sources.pop();
  assert.equal(reportResult(await checkProduction(read,now),'Missing',summaryPath),false);
  assert.match(log.mock.calls.at(-1).arguments[0],/^::error::/);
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

test('nightly publish verification reads the exact report with the watchdog client',async t=>{
  t.mock.method(console,'log',()=>{});
  const expected=report();
  expected.sources[0].status='retained';
  let reads=0;
  await verifyPublished(expected,{
    fetcher:async(url,options)=>{
      const version=createHash('sha256').update(JSON.stringify(expected)).digest('hex');
      assert.equal(url,'https://siekhshuk.edenledom6.workers.dev/data/price-refresh-status.json?run='+expected.runId+'&v='+version);
      assert.equal(options.cache,'no-store');
      assert.equal(options.redirect,'error');
      assert.ok(options.signal);
      reads++;
      if(reads===1)return Response.json({...expected,runId:'111-2'});
      if(reads===2)return Response.json({...expected,sources:[]});
      return Response.json(Object.fromEntries(Object.entries(expected).reverse()));
    },wait:async()=>{}
  });
  assert.equal(reads,3);
  const workflow=await readFile(new URL('../.github/workflows/nightly-prices.yml',import.meta.url),'utf8');
  assert.match(workflow,/run: node scripts\/check-price-health\.mjs --verify-published/);
});

test('denied or throttled verification stops without a build or second request',async t=>{
  t.mock.method(console,'log',()=>{});
  for(const status of [401,403,429]){
    let calls=0;
    await assert.rejects(verifyPublished(report(),{
      fetcher:async()=>{calls++;return new Response('',{status});},
      hook:'https://example.org/build',wait:async()=>assert.fail('unnecessary wait')
    }),/denied or rate-limited/);
    assert.equal(calls,1);
  }
});

test('a persistent mismatch fails after the bounded checks and only one optional build',async t=>{
  t.mock.method(console,'log',()=>{});
  for(const hook of ['', 'https://example.org/build']){
    let reads=0,builds=0;
    await assert.rejects(verifyPublished(report(),{
      hook,wait:async()=>{},
      fetcher:async(url,options)=>{
        if(options.method==='POST'){
          assert.equal(url,hook);
          assert.equal(options.redirect,'error');
          assert.equal(reads,9);
          builds++;
          return new Response();
        }
        reads++;
        return reads===1?new Response('not JSON'):Response.json({...report(),sources:[]});
      }
    }),/not verified/);
    assert.equal(reads,28);
    assert.equal(builds,hook?1:0);
  }
});

test('both storefronts show only a neutral date at the end of the footer',async()=>{
  for(const path of ['index.html','en/index.html']){
    const html=await readFile(new URL('../dist/'+path,import.meta.url),'utf8');
    assert.doesNotMatch(html,/id="price-health"|price-refresh-status\.json|Source report|דוח מקורות/);
    assert.equal(html.match(/id="data-update"/g)?.length,1);
    const footer=html.match(/<footer>([\s\S]*?)<\/footer>/)[1];
    assert.match(footer,/<small id="data-update" hidden>[^<]+<time dir="ltr"><\/time><\/small>\s*$/);
    assert.ok(footer.includes(path.startsWith('en/')?'Data updated':'עדכון נתונים'));
    assert.match(html,/src="\/price-health-view.mjs"/);
  }
  const view=await readFile(new URL('../dist/price-health-view.mjs',import.meta.url),'utf8');
  assert.match(view,/fetchReport\(['"]\/data\/price-refresh-status\.json['"]\)/);
  assert.doesNotMatch(view,/healthCopy|dataset\.state|innerHTML/);
});

test('a fully retained branch set never advances the footer even after the report goes stale',async()=>{
  const {latestPriceDate}=await import('../dist/price-health.mjs');
  const r=report();
  for(const s of r.sources.slice(0,5))s.status='retained';
  const retailer=r.sources[4];
  Object.assign(retailer,{status:'partial',retainedBranches:['one']});
  const later=new Date('2026-12-17');
  assert.equal(latestPriceDate(r,later),null);
  Object.assign(r.sources[0],{status:'updated',latestPublication:'2026-12-09'});
  assert.equal(latestPriceDate(r,now),'2026-12-09');
  retailer.stores=2;
  assert.equal(latestPriceDate(r,now),day);
});

test('footer date uses valid daily price publications even on a stale day, never the attempt date',async()=>{
  const {latestPriceDate}=await import('../dist/price-health.mjs');
  const r=report();
  for(const s of r.sources.slice(0,5))s.latestPublication='2026-12-09';
  r.sources[0].status='retained';
  r.sources[0].latestPublication=day;
  r.sources[1].status='partial';
  r.sources[1].reviewCount=1;
  r.sources[1].latestPublication='2026-12-10';
  r.sources[7].latestPublication=day;
  assert.equal(latestPriceDate(r,now),'2026-12-10');
  assert.equal(latestPriceDate(r,new Date('2026-12-17')),'2026-12-10');
  assert.equal(latestPriceDate(null,now),null);
  assert.equal(latestPriceDate({...r,localDate:'2030-01-01'},now),null);
  for(const s of r.sources.slice(0,5)){s.status='retained';s.reviewCount=0;}
  assert.equal(latestPriceDate(r,new Date('2026-12-17')),null);
  r.sources[2].status='unchanged';
  assert.equal(latestPriceDate(r,now),'2026-12-09');
  r.sources[2].latestPublication='2026-12-12';
  assert.equal(latestPriceDate(r,now),null);
});
