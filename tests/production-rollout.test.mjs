import {test} from 'node:test';
import assert from 'node:assert/strict';
import {verifyRollout} from '../scripts/production-rollout.mjs';

const origins=['https://shop.example','https://shop.workers.dev'];
const revision='a'.repeat(64);
const report={runId:'52142519340-1',verifiedAt:'2026-12-27T17:35:19.683121+00:00',
  sources:[{source:'retailer-shufersal',status:'updated',retainedBranches:[]}]};
const old={...report,verifiedAt:'2026-12-27T17:07:53.672492+00:00',
  sources:[{...report.sources[0],status:'partial',retainedBranches:['laib:mshuk|3|203','laib:mshuk|3|262']}]};

function simulate({expectedReport=report,live=()=>expectedReport,region=()=>revision,status=200,broken=false}={}){
  const reports=[],directories=[],checks=[],waits=[];
  let elapsed=0;
  const run=()=>verifyRollout({origins,expectedReport,revision,
    wait:async ms=>{waits.push(ms);elapsed+=ms;},
    fetcher:async request=>{
      const url=new URL(request.url);
      if(url.pathname==='/data/price-refresh-status.json'){
        reports.push(url);
        return Response.json(live(url.origin,elapsed),{status});
      }
      if(url.pathname==='/data/branches.json'){
        directories.push([url.origin,request.headers.get('X-Offer-Format')]);
        return Response.json({offerRegions:{revision:region(url.origin)}});
      }
      assert.equal(url.pathname,'/');
      return new Response('storefront',{status:broken?503:200});
    },
    smoke:async(handler,origin)=>{
      checks.push(origin);
      const home=await handler(new Request(origin+'/'));
      assert.equal(home.status,200);
    }
  });
  return {run,reports,directories,checks,waits};
}

test('a recovery can reach one host over 30 seconds later under the same run ID',async()=>{
  const trial=simulate({live:(origin,ms)=>origin===origins[1]&&ms<=30_000?old:report});
  await trial.run();
  assert.ok(trial.waits.reduce((a,b)=>a+b,0)>30_000);
  assert.ok(trial.waits.length<=7);
  assert.deepEqual(new Set(trial.reports.map(u=>u.origin)),new Set(origins));
  assert.deepEqual(new Set(trial.directories.map(([origin])=>origin)),new Set(origins));
  assert.ok(trial.directories.every(([,format])=>format==='regions-v1'));
  assert.deepEqual(trial.checks,origins);
  assert.ok(trial.waits.reduce((a,b)=>a+b,0)<90_000);
});

test('different content under one run ID gets distinct verification URLs',async()=>{
  const versions=[];
  for(const expectedReport of [report,old]){
    const trial=simulate({expectedReport});
    await trial.run();
    assert.ok(trial.reports.length);
    for(const {searchParams} of trial.reports){
      assert.equal(searchParams.get('run'),report.runId);
      assert.ok(searchParams.get('v'));
    }
    versions.push(trial.reports[0].searchParams.get('v'));
  }
  assert.notEqual(...versions);
});

for(const host of origins){
  test('even one retained branch blocks verification on '+host,async()=>{
    const stale={...report,sources:[{...report.sources[0],retainedBranches:['laib:mshuk|3|203']}]};
    const trial=simulate({live:origin=>origin===host?stale:report});
    await assert.rejects(trial.run());
    const probes=trial.reports.filter(u=>u.origin===host);
    assert.ok(probes.length>0&&probes.length<=8);
    assert.ok(trial.waits.length<=7);
  });
}

test('a matching report cannot hide an older regional revision',async()=>{
  const trial=simulate({region:origin=>origin===origins[1]?'b'.repeat(64):revision});
  await assert.rejects(trial.run());
  assert.ok(trial.directories.some(([origin])=>origin===origins[1]));
});

for(const status of [302,401,403,429]){
  test('HTTP '+status+' stops verification without another round',async()=>{
    const trial=simulate({status});
    await assert.rejects(trial.run());
    assert.ok(trial.reports.length>0&&trial.reports.length<=origins.length);
    assert.deepEqual(trial.waits,[]);
  });
}

test('matching data cannot hide a failed storefront smoke test',async()=>{
  const trial=simulate({broken:true});
  await assert.rejects(trial.run());
  assert.ok(trial.checks.length>0);
});

test('a rate limit during storefront checks stops requests immediately',async()=>{
  const requests=[];
  await assert.rejects(verifyRollout({origins,expectedReport:report,revision,
    wait:async()=>assert.fail('must not retry'),
    fetcher:async request=>{
      assert.equal(request.cache,'no-store');
      assert.equal(request.redirect,'manual');
      const path=new URL(request.url).pathname;
      requests.push(path);
      if(path==='/')return new Response(null,{status:429});
      return Response.json(path.endsWith('branches.json')?{offerRegions:{revision}}:report);
    },
    smoke:async(read,origin)=>read(new Request(origin+'/'))
  }),/429/);
  assert.equal(requests.filter(p=>p==='/').length,1);
});

test('bootstrap without a report still verifies both regional revisions',async()=>{
  const seen=[];
  await verifyRollout({origins,revision,wait:async()=>assert.fail('unexpected retry'),
    fetcher:async request=>{
      assert.equal(new URL(request.url).pathname,'/data/branches.json');
      seen.push(new URL(request.url).origin);
      return Response.json({offerRegions:{revision}});
    },smoke:async()=>{}});
  assert.deepEqual(seen,origins);
});
