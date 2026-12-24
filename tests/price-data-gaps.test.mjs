import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {collectDataGaps,writeDataGaps} from '../scripts/price-data-gaps.mjs';

const chain='a:one', branch=chain+'|1|4';
const day='2026-12-24';
function inputs(t) {
  const dir=mkdtempSync(join(tmpdir(),'price-data-gaps-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const report={runId:'10-1',stage:'weekly',localDate:day,sources:[
    {source:'catalog-price-ranges',status:'partial',aggregateRetained:true,
      missingRequiredChains:['b:two'],completedChains:[chain],reviewsByReason:{date_regressed:1}},
    {source:'api-national',reviewsByReason:{disputed_branch:12}},
    {source:'retailer-shufersal',retryBranches:[branch],retainedBranches:[branch]}
  ]};
  return {dir,report,branches:{stores:[{id:branch,retainedAsOf:day,address:'sensitive'}]},
    ranges:{rows:{123:[1]},coverage:{generatedOn:'2026-12-23',fullChainArchives:[chain,'b:two']}},
    assortment:{rows:[['00123'],['00456']],preserved:[[['00789'],'2026-12-19','missing']]},
    catalog:{products:[{id:'0123'}]}};
}
const save=(dir,name,value)=>writeFileSync(join(dir,name+'.json'),JSON.stringify(value));
test('weekly diagnostics separate completed tables, same-number candidates, status zero and held records',t=>{
  const input=inputs(t),{dir}=input;
  save(dir,'weekly-exports',{date:day,chains:{
    [chain]:{ready:['מוצרים','כיסוי יומי','מחירים'],missing:[]},
    'b:two':{ready:['מחירים'],missing:['מוצרים','כיסוי יומי']}
  }});
  save(dir,'chain-evidence-a%3Aone',{chain,stage:'weekly_price_parsing',positivePairs:0,
    reason:'no_price_with_zero_status_rows',zeroStatusRows:15,inWindowZeroStatusPairs:11,
    inWindowZeroStatusBarcodes:3,inWindowZeroStatusBranches:8,
    sameNumberCandidates:{'1|4':[{pair:'0|4',coverageDate:day,inWindow:true,address:'sensitive'}],'1|5':[]}});
  save(dir,'catalog-price-ranges-review',[{code:'123',reason:'date_regressed',action:'retained',
    previous:day,candidate:'2026-12-22',email:'sensitive'}]);
  save(dir,'price-coverage-gap',{withoutSavedOffer:[],physicalEndpoints:{missing:4,conflicting:1}});
  const gaps=collectDataGaps(input),summary=join(dir,'summary.md');
  assert.equal(gaps.exports.ready,4);
  assert.equal(gaps.exports.required,6);
  assert.equal(gaps.exports.complete,1);
  assert.deepEqual(gaps.exports.missing,{'b:two':['מוצרים','כיסוי יומי']});
  assert.equal(gaps.chains[chain].zeroPairs,11);
  assert.equal(gaps.chains[chain].sameNumberCandidates['1|4'][0].pair,'0|4');
  assert.deepEqual(gaps.chains[chain].sameNumberCandidates['1|5'],[]);
  assert.deepEqual(gaps.uncheckedChains,['b:two']);
  assert.equal(gaps.dateRegressions.rows[0].previous,day);
  assert.equal(gaps.dateRegressions.rows[0].action,'retained');
  assert.deepEqual(gaps.catalog.withoutRange,['456']);
  assert.deepEqual(gaps.catalog.preservedOutsideLookup,['789']);
  assert.equal(gaps.catalog.packages,2);
  assert.equal(gaps.coverage.conflicting,1);
  assert.deepEqual(gaps.directory.held,[branch]);
  assert.equal(gaps.directory.nationalRows,12);
  assert.deepEqual(gaps.direct.retry,[branch]);
  writeDataGaps(gaps,dir,summary);
  const json=readFileSync(join(dir,'price-data-gaps.json'),'utf8');
  assert.doesNotMatch(json,/sensitive/);
  assert.match(readFileSync(summary,'utf8'),/4\/6/);
});
test('a summary separates a retained index from file progress and flags unusable evidence',t=>{
  const input=inputs(t),{dir}=input;
  save(dir,'price-coverage-gap',{withoutSavedOffer:[{name:'sensitive'}],physicalEndpoints:{missing:0,conflicting:0}});
  const gaps=collectDataGaps(input);
  assert.equal(gaps.coverage,null);
  const summary=join(dir,'summary.md');
  writeDataGaps(gaps,dir,summary);
  assert.match(readFileSync(summary,'utf8'),/Range index: retained/);
  assert.ok(!readFileSync(join(dir,'price-data-gaps.json'),'utf8').includes('sensitive'));
});
test('daily reports retain the last known gaps but never imply a fresh weekly check',t=>{
  const input=inputs(t);
  input.report.stage='refresh';
  save(input.dir,'weekly-exports',{date:day,chains:{}});
  const gaps=collectDataGaps(input);
  assert.equal(gaps.exports,null);
  assert.equal(gaps.coverage,null);
  assert.equal(gaps.dateRegressions.count,1);
  assert.equal(gaps.dateRegressions.rows,null);
  assert.deepEqual(gaps.uncheckedChains,[chain,'b:two']);
  assert.deepEqual(gaps.ranges.missing,['b:two']);
  assert.equal(gaps.ranges.retained,true);
});
test('partial archive review can list omitted regressions without the underlying dates',t=>{
  const input=inputs(t);
  save(input.dir,'catalog-price-ranges-review',[{code:'123',reason:'date_regressed',action:'omitted'}]);
  const gaps=collectDataGaps(input);
  assert.deepEqual(gaps.dateRegressions.rows,[{code:'123',previous:null,candidate:null,action:'omitted'}]);
  assert.deepEqual(gaps.invalid,[]);
});
test('empty review files are a checked zero, a missing chain audit is not',t=>{
  const input=inputs(t);
  input.report.sources[0]={source:'catalog-price-ranges',status:'updated'};
  save(input.dir,'catalog-price-ranges-review',[]);
  const gaps=collectDataGaps(input);
  assert.deepEqual(gaps.dateRegressions,{count:0,rows:[]});
  assert.equal(gaps.uncheckedChains.length,2);
});
test('daily held identities, mixed codes and row reviews keep identifiers only and never leak into a different stage',t=>{
  const input=inputs(t),{dir}=input;
  input.report.stage='refresh';
  const national=input.report.sources.find(r=>r.source==='api-national');
  national.reviewCount=1;
  save(dir,'branch-directory-review',[{store:branch,action:'retained',reason:'missing_reviewed_branch',name:'sensitive'}]);
  save(dir,'retailer-branches',{[branch]:{status:'accepted',mixedStatusCodes:['123'],file:'sensitive'},
    'b:two|2|4':{status:'retained'},'c:three|1|7':{status:'accepted',mixedStatusCodes:[]}});
  save(dir,'api-national-review',[{store:branch,action:'omitted',code:'123',reason:'disputed_branch',email:'sensitive'}]);
  const gaps=collectDataGaps(input);
  assert.equal(gaps.directory.changes[0].reason,'missing_reviewed_branch');
  assert.deepEqual(gaps.direct.mixedStatusCodes,{[branch]:['123'],'b:two|2|4':null,'c:three|1|7':[]});
  assert.equal(gaps.daily['api-national'].rows[0].store,branch);
  assert.equal(gaps.daily['api-national'].count,1);
  assert.equal(gaps.daily['api-produce'].rows,null);
  assert.doesNotMatch(JSON.stringify(gaps),/sensitive/);
  input.report.stage='weekly';
  const weekly=collectDataGaps(input);
  assert.equal(weekly.daily['api-national'].rows,null);
  assert.equal(weekly.daily['api-national'].count,1);
  assert.equal(weekly.directory.changes,null);
  assert.equal(weekly.direct.mixedStatusCodes,null);
});
test('a weekly review of another issue is distinct from no review file',t=>{
  const input=inputs(t);
  delete input.report.sources[0].reviewsByReason;
  assert.equal(collectDataGaps(input).dateRegressions.count,null);
  save(input.dir,'catalog-price-ranges-review',[{code:'123',reason:'invalid_price',action:'omitted'}]);
  assert.deepEqual(collectDataGaps(input).dateRegressions,{count:0,rows:[]});
});
test('a prior report cannot be mistaken for evidence from a failed collection',t=>{
  const input=inputs(t);
  for(const expected of [{runId:'9-1',stage:'weekly'},{runId:'10-1',stage:'refresh'}]){
    const gaps=collectDataGaps({...input,expected});
    assert.equal(gaps.current,false);
    assert.equal(gaps.exports,null);
    assert.equal(gaps.dateRegressions.rows,null);
  }
});
test('malformed diagnostics, mismatched chains and duplicate tables are not clean checks',t=>{
  const input=inputs(t),{dir}=input;
  save(dir,'weekly-exports',{date:day,chains:{[chain]:{ready:['מחירים','מחירים','מחירים'],missing:[]}}});
  save(dir,'chain-evidence-a%3Aone',{stage:'weekly_price_parsing',chain:'b:two',positivePairs:1});
  writeFileSync(join(dir,'price-coverage-gap.json'),'{');
  const gaps=collectDataGaps(input);
  assert.equal(gaps.exports,null);
  assert.deepEqual(gaps.uncheckedChains,[chain,'b:two']);
  assert.equal(gaps.coverage,null);
  assert.ok(gaps.invalid.includes('price-coverage-gap.json'));
});
