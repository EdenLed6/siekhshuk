import {test} from 'node:test';
import assert from 'node:assert/strict';
import {compareRangeCoverage} from '../server/canonical-dual-run.mjs';

test('coverage diagnostics identify missing physical and legacy online-only codes separately',()=>{
 const physical=[100,200,2,0,0,1,0,0],online=[500,500,1,0,0,1,1,1];
 const index={stores:['physical','online'],onlineStoreId:'online',rows:{
  '1000000000003':physical,'1000000000001':physical,'1000000000002':physical,
  '1000000000004':online,'produce:apple':physical
 }};
 const views={ranges:{
  '1000000000002':{minAgorot:100,maxAgorot:200,branchCount:2},
  '1000000000004':{minAgorot:500,maxAgorot:500,branchCount:1}
 }};
 const summary=compareRangeCoverage(index,views);
 const detailed=compareRangeCoverage(index,views,{includeCodes:true});
 const {uncoveredCodes,...counts}=detailed;
 assert.deepEqual(uncoveredCodes,{
  missingPhysical:['1000000000001','1000000000003'],
  legacyOnlineOnly:['1000000000004']
 });
 assert.deepEqual(counts,summary);
 assert.equal(detailed.gate,'blocked');
});
