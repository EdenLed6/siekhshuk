import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {priceCoverage,writeCoverage,baselineOffers,coverageChange} from '../scripts/price-coverage-gap.mjs';

const now=new Date('2026-12-17T12:00Z');
const store='chain|1|1',other='chain|1|2',online='chain|1|413';
const single=[500,500,1,0,0,1,0,0];
const row=code=>[code,'juice','','1 L','food'];
function fixture(){
  return {now,assortment:{rows:[row('001'),row('2'),row('3'),row('4'),row('5'),row('6'),
    ['7','קופון מיץ'],row('8')],preserved:[[row('08'),'2026-12-14','changed'],[row('9'),'2026-12-13','missing']]},
    catalog:{products:[{id:'01',name:'juice'},{id:'10',name:'tea'}]},
    ranges:{stores:[store,other,online],dates:['2026-12-14','2026-09-01'],onlineStoreId:online,
      onlineSourceUrl:'https://example.org/online',
      rows:{1:single,2:single,3:[500,500,1,0,0,1,2,2],4:[500,500,1,1,1,1,0,0],
        5:[500,700,2,0,0,1,0,1],6:single,7:single,8:single,9:single,10:single}},
    offers:{stores:{[store]:[['1',500],['5',500],['6',600]],[other]:[['2',500]]}}};
}

test('coverage distinguishes missing offers, missing endpoints and different amounts without accepting prices',()=>{
  const input=fixture(),before=structuredClone(input);
  const result=priceCoverage(input);
  assert.deepEqual(input,before);
  assert.equal(result.activeBarcodes,7);
  assert.equal(result.physicalEstimates,5);
  assert.deepEqual(result.physicalEndpoints,{
    total:5,matched:2,missing:2,conflicting:1,affectedItems:3,
    byChain:{chain:{total:5,matched:2,missing:2,conflicting:1}}
  });
  assert.deepEqual(result.withoutSavedOffer,['10']);
  assert.deepEqual(result.unmatchedEndpoints,[
    {id:'2',store,expected:500,saved:null},
    {id:'5',store:other,expected:700,saved:null},
    {id:'6',store,expected:500,saved:600}
  ]);
});

test('produce uses its reviewed ID separately from packaged items',()=>{
  const input=fixture();
  input.produce={products:[{id:'produce:orange',name:'תפוז',unit:'kg'}]};
  input.ranges.rows['produce:orange']=input.ranges.rows[1];
  assert.ok(priceCoverage(input).withoutSavedOffer.includes('produce:orange'));
  input.offers.stores[store].push(['produce:orange',500]);
  assert.deepEqual(priceCoverage(input).withoutSavedOffer,['10']);
});

test('mixed estimates need physical coverage even if both displayed extremes are online',()=>{
  const input=fixture();
  input.ranges.online={online:true,stores:[online],dates:['2026-12-14'],sources:['https://example.org/online'],
    rows:{10:[300,800,1,0,0,0,0],1:[300,300,1,0,0,0,0]}};
  input.ranges.retail={withdrawn:{2:[store]}};
  const result=priceCoverage(input);
  assert.equal(result.physicalEstimates,4);
  assert.equal(result.physicalEndpoints.total,4);
  assert.deepEqual(result.withoutSavedOffer,['10']);
  assert.deepEqual(result.unmatchedEndpoints.map(row=>row.id),['5','6']);
});

test('refresh diagnostics contain gaps and a summary without changing the job result',t=>{
  const dir=mkdtempSync(join(tmpdir(),'coverage-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const summary=join(dir,'summary.md'),result=priceCoverage(fixture());
  writeCoverage(result,dir,summary);
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'price-coverage-gap.json'),'utf8')),result);
  assert.match(readFileSync(summary,'utf8'),/1 of 5.*stock/);
  assert.match(readFileSync(summary,'utf8'),/2 of 5.*2 missing.*1 different.*3 items/);
});

test('both refresh stages run the audit before uploading diagnostics and preparing a commit',()=>{
  const read=path=>readFileSync(new URL(path,import.meta.url),'utf8');
  const workflow=read('../.github/workflows/nightly-prices.yml');
  assert.match(workflow,/steps: &refresh_steps[\s\S]*PRICE_DIAGNOSTICS: .*price-diagnostics[\s\S]*python scripts\/nightly_price_refresh\.py .*--stage[\s\S]*price-diagnostics\/\*\.json[\s\S]*id: prepare[\s\S]*weekly:[\s\S]*steps: \*refresh_steps/);
  const refresh=read('../scripts/nightly_price_refresh.py');
  assert.match(refresh,/results, pending = collect_stage\([\s\S]*if os\.environ\.get\("PRICE_DIAGNOSTICS"\):\s+subprocess\.run\(\["node", "scripts\/price-coverage-gap\.mjs"\]/);
});

const quotes=counts=>({stores:Object.fromEntries(Object.entries(counts).map(([id,n])=>[id,Array(n)]))});
test('a lost chain is visible even when other chains grow, without double counting branches',()=>{
  const before=quotes({'a|1|1':100,'a|2|2':400,'b|1|1':1});
  const after=quotes({'a|1|1':401,'c|1|1':200});
  const change=coverageChange(before,after);
  assert.deepEqual(change.total,{before:501,after:601,alert:false});
  assert.deepEqual(change.chains,{
    a:{before:500,after:401,alert:false},b:{before:1,after:0,alert:true},c:{before:0,after:200,alert:false}
  });
  assert.equal(coverageChange(before,quotes({'a|1|1':400})).chains.a.alert,true);
  assert.equal(coverageChange(quotes({'a|1|1':501}),quotes({'a|1|1':401})).total.alert,false);
  assert.equal(coverageChange(quotes({}),quotes({})).total.alert,false);
});

test('national losses are reported even when each individual decrease is small',()=>{
  const change=coverageChange(quotes({'a|1|1':250,'b|1|1':250}),quotes({'a|1|1':200,'b|1|1':200}));
  assert.deepEqual(change.total,{before:500,after:400,alert:true});
  assert.equal(change.chains.a.alert,false);
  assert.equal(change.chains.b.alert,false);
});

test('checkout baseline counts only usable quotes including withdrawal and hold checks',()=>{
  const files={
    'dist/data/price-ranges.json':{withdrawals:{[store]:{'7290000066318':'2026-12-16'}}},
    'dist/data/assortment.json':{rows:[]},
    'dist/data/branches.json':{stores:[{id:store,status:'physical'},{id:other,status:'physical',retainedAsOf:'2026-12-16'}]},
    'dist/data/branch-prices.json':{codes:['7290000066318'],dates:['2026-12-16'],stores:{[store]:[0,100,0],[other]:[0,100,0]}},
    'server/retailer-pricebooks.json':{stores:{}},
    'server/produce-observations.json':{stores:{}},
    'dist/data/price-refresh-status.json':{sources:[{source:'api-national',status:'updated'}]}
  };
  const baseline=()=>baselineOffers(now,path=>files[path]);
  assert.deepEqual(baseline().stores,{});
  files['dist/data/price-ranges.json'].withdrawals={};
  assert.equal(baseline().stores[store].length,1);
  files['dist/data/price-refresh-status.json'].sources[0].status='retained';
  assert.deepEqual(baseline().stores,{});
});

test('coverage warnings are diagnostic only and do not expose arbitrary chain text to workflow commands',t=>{
  const dir=mkdtempSync(join(tmpdir(),'coverage-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const summary=join(dir,'summary.md'),report=priceCoverage(fixture());
  report.savedQuotes=coverageChange(quotes({'a|1|1':500,'bad\n::error::|1|2':1}),quotes({}));
  const log=t.mock.method(console,'log',()=>{});
  writeCoverage(report,dir,summary);
  const messages=log.mock.calls.map(c=>c.arguments[0]).join('\n');
  assert.match(messages,/::warning title=Physical quote coverage drop::National: 501 to 0/);
  assert.match(messages,/::warning title=Physical quote coverage drop::a: 500 to 0/);
  assert.doesNotMatch(messages,/::error::/);
  assert.match(readFileSync(summary,'utf8'),/National: 501 to 0/);
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'price-coverage-gap.json'),'utf8')),report);
});
