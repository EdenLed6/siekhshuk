import {test} from 'node:test';
import assert from 'node:assert/strict';
import {additionalReviewedBranches,reviewedDuplicateBranches} from '../dist/reviewed-branch-location-data.mjs';
import {publicBranchModule,canPublishPoint} from '../scripts/public-branch-module.mjs';

test('public map excludes Google business and address lookups without removing independent sources',async()=>{
  const moduleText=publicBranchModule();
  const result=await import('data:text/javascript;base64,'+Buffer.from(moduleText).toString('base64'));
  const pins=new Map(result.additionalReviewedBranches);
  assert.deepEqual(result.reviewedDuplicateBranches,reviewedDuplicateBranches);
  for(const [id,point] of additionalReviewedBranches){
    const source=new URL(point.coordinateSource);
    if(source.searchParams.has('cid')||source.searchParams.get('output')==='embed'){
      assert.equal(pins.has(id),false,id);
    }else if(!source.hostname.includes('google.')){
      assert.deepEqual(pins.get(id),point,id);
    }
  }
  assert.ok(pins.has('bina:kingstore|0|5'));
  assert.ok(pins.has('cerberus:stop_market|1|15'));
  assert.ok(pins.has('cerberus:paz_bo|1|166'));
});

test('a new Google map link or a changed source cannot inherit prior coordinate review',()=>{
  for(const source of ['https://www.google.com/maps?cid=1','https://maps.google.co.il/?q=1,2',
    'https://maps.app.goo.gl/abc','https://www.google.com/maps/search/?api=1&query=ABC']){
    assert.equal(canPublishPoint('new',{coordinateSource:source}),false,source);
    assert.equal(canPublishPoint('bina:kingstore|0|5',{coordinateSource:source}),false,source);
  }
});
