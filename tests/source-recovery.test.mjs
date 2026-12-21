import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {recoveryPlan,reportRecovery} from '../scripts/source-recovery.mjs';

const day='2026-12-20',chain='laib:victory';
const ids=Array.from({length:8},(_,i)=>chain+'|1|'+(i+1));
const branches=ids.map(id=>({id,status:'physical',address:'A',city:'B',coordinateSource:'verified'}));
const source={date:day,chain,files:Object.fromEntries(ids.map(id=>[id,'PriceFull.gz']))};
const weekly={codes:['123','456','789','999'],stores:Object.fromEntries(ids.map((id,i)=>[id,[
  i===0?0:1,330,day, i===1?2:1,140,day,3,420,day
]]))};
function inputs(){
  return {day,branches:structuredClone(branches),weekly,missing:['00123','456','789'],
    selected:[ids[2]],listings:[source]};
}

test('listings rank only unselected mapped stores and count historical overlaps once',()=>{
  const x=inputs();
  x.branches[3].retainedAsOf=day;
  x.branches[4].status='online';
  x.branches[5].address='';
  x.branches[6].coordinateSource='';
  const plan=recoveryPlan(x);
  assert.deepEqual(plan.candidates.map(s=>[s.id,s.historicalMatches,s.additional]),
    [[ids[0],2,2],[ids[1],2,1],[ids[7],1,0]]);
  assert.equal(plan.distinctHistoricalMatches,3);
  assert.equal(plan.needsLocation,2);
  assert.equal(JSON.stringify(plan).includes('330'),false);
});

test('stale or unrelated listing evidence never becomes a candidate',()=>{
  for(const change of [{chain:'another'}, {date:'2026-12-19'}, {files:null}]){
    const plan=recoveryPlan({...inputs(),listings:[{...source,...change}]});
    assert.equal(plan.candidates.length,0);
  }
  const plan=recoveryPlan({...inputs(),weekly:null});
  assert.equal(plan.distinctHistoricalMatches,0);
  assert.equal(plan.candidates.length,7);
});

test('job summary separates missed files and excludes active, skipped and retry targets',t=>{
  const dir=mkdtempSync(join(tmpdir(),'branch-discovery-'));
  t.after(()=>rmSync(dir,{force:true,recursive:true}));
  const write=(name,data)=>writeFileSync(join(dir,name+'.json'),JSON.stringify(data));
  const summary=join(dir,'summary.md');
  write('weekly-exports',{chains:{[chain]:{ready:['מחירים','מוצרים'],missing:['כיסוי יומי']}}});
  write('discovery-victory',source);
  write('retailer-branches',{[ids[3]]:{status:'skipped'}});
  const input={
    'price-refresh-status.json':{localDate:day,sources:[{source:'retailer-shufersal',
      skippedBranches:[ids[1]],retryBranches:[ids[2]]}]},
    'price-ranges.json':{weeklyOffers:weekly},
    'retailer-pricebooks.json':{stores:{[ids[0]]:{}}},
    'branches.json':{stores:branches}
  };
  reportRecovery(dir,summary,inputs().missing,p=>input[p.split('/').at(-1)]);
  const plan=JSON.parse(readFileSync(join(dir,'pricebook-candidates.json')));
  assert.deepEqual(plan.candidates.map(c=>c.id),ids.slice(4));
  assert.equal(plan.distinctHistoricalMatches,1);
  assert.match(readFileSync(summary,'utf8'),/0\/1 required chains complete.*כיסוי יומי/);
});
