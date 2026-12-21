import test from 'node:test';
import assert from 'node:assert/strict';
import {makeRegions} from '../scripts/offer-regions.mjs';
import {loadAreaIndex} from '../dist/region-loader.mjs';
import {areaPrices,updatePrices} from '../dist/local-search.mjs';

const day='2026-12-20',now=new Date(day+'T12:00:00Z');
const sid='b|1|2',area={city:'חולון',physicalScope:'city'};
const stores=[{id:sid,...area,address:'test',status:'physical'}];
const original={sources:['https://unused.example/','https://store.example/'],stores:{[sid]:[['12345',110,day,1]]}};
const metadata={revision:'a'.repeat(64),stores:{[sid]:0},sizes:[10],total:150};
const directory={stores,offerRegions:metadata};
const part={codes:['12345'],sources:['https://store.example/'],stores:{[sid]:[[day,0,[0],[110]]]}};
test('revision covers source, selection, report and contents, including reused run ids',()=>{
  const build=(index=original,branches={stores},report={runId:'1-1'})=>makeRegions(index,branches,report,100).manifest.revision;
  const rev=build();
  assert.equal(build(),rev);
  assert.notEqual(build({...original,sources:['','https://other.example/']}),rev);
  assert.notEqual(build(undefined,{stores:[{...stores[0],address:'changed'}]}),rev);
  assert.notEqual(build(undefined,undefined,{runId:'1-1',stage:'weekly'}),rev);
  assert.notEqual(build({...original,stores:{[sid]:[['12345',999,day,1]]}}),rev);
});
test('one request with opaque shard IDs, exact prices, checked absences survive switching area',async()=>{
  const called=[];
  const index=await loadAreaIndex(area,directory,async(path,options)=>{
    called.push([path,options.headers]);
    return Response.json([part]);
  });
  assert.deepEqual(called,[['/data/local-offers.json',{'X-Offer-Format':'regions-v1.'+metadata.revision+'.0'}]]);
  const session={};
  const state=areaPrices(area,stores,index,now,session);
  assert.deepEqual(state.prices,areaPrices(area,stores,original,now).prices);
  updatePrices(state,['012345'],{dataMode:'live',results:[]},()=>{},now);
  assert.equal(areaPrices(area,stores,structuredClone(index),now,session).prices.size,0);
});
test('a missing region or interrupted response never presents partial prices',async()=>{
  for(const status of [409,503,429]){
    let calls=0;
    await assert.rejects(loadAreaIndex(area,directory,async()=>{calls++;return new Response('',{status});}),{status});
    assert.equal(calls,1);
  }
  for(const result of [[],[{}],[{...part,stores:{}}],[part,part]])
    await assert.rejects(loadAreaIndex(area,directory,async()=>Response.json(result)));
});
test('areas with no saved offers need no download, wide areas use one pinned national response',async()=>{
  const empty=await loadAreaIndex({...area,city:'ירושלים'},directory,()=>assert.fail());
  assert.deepEqual(empty.stores,{});
  const wide={stores,offerRegions:{...metadata,total:5}};
  const index=await loadAreaIndex(area,wide,async(_,opts)=>{
    assert.equal(opts.headers['X-Offer-Format'],'regions-v1.'+metadata.revision+'.all');
    return Response.json(part);
  });
  assert.deepEqual(index,part);
  assert.deepEqual(await loadAreaIndex(area,{stores},async()=>Response.json(original)),original);
});
