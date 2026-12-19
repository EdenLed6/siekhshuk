import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {priceCoverage,writeCoverage} from '../scripts/price-coverage-gap.mjs';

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
