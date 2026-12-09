import {test} from 'node:test';
import assert from 'node:assert/strict';
import {identity} from '../server/canonical-prices.mjs';
import {resolveWeeklyBranch} from '../server/canonical-weekly-bounded.mjs';
const options={asOf:'2026-12-09',maxAgeDays:30};
const branch='a|1|2',base={branch,channel:'physical',unit:'package',code:'7290000066318',currency:'ILS',date:'2026-12-09',agorot:500,status:'available',evidence:{family:'over',view:'weekly',url:'https://example.invalid/w'}};
test('bounded branch replay reports unknown status, never promotes a blank value',()=>{
 const prior={...base,evidence:{family:'over',view:'national',url:'https://example.invalid/n'}};
 const report=resolveWeeklyBranch(branch,[{...base,status:'unverified'}],new Map([[identity(prior),[prior]]]),options);
 assert.equal(report.weeklyOnly.unverified,1);assert.equal(report.outcomes.unverified,1);assert.equal(report.overlap.blocked,1);
});
test('bounded branch replay reconciles exact duplicates and rejects cross-branch rows',()=>{
 const report=resolveWeeklyBranch(branch,[base,base],new Map(),options);
 assert.equal(report.rows,2);assert.equal(report.identities,1);assert.equal(report.outcomes.available,1);
 assert.throws(()=>resolveWeeklyBranch(branch,[{...base,branch:'b|1|2'}],new Map(),options));
});
test('bounded branch replay reports conflicting exact prices',()=>{
 const report=resolveWeeklyBranch(branch,[base,{...base,agorot:600}],new Map(),options);
 assert.equal(report.outcomes.conflict,1);
});
