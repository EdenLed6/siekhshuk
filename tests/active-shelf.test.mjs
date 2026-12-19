import assert from 'node:assert/strict';
import test from 'node:test';
import {activeShelf} from '../scripts/active-shelf.mjs';

test('a new direct full file cannot be filled from older daily or weekly quotes after a delisting',()=>{
  const input=sample();
  input.books.stores.a={file:'PriceFull7290696200003-001-001-20261211-050000.gz',asOf:'2026-12-11',prices:[0,120]};
  const current=activeShelf(input);
  assert.deepEqual(current.observations.stores.a,[1,500,1]);
  assert.equal(current.weekly.stores.a,undefined);
  assert.deepEqual(current.books.stores.a.prices,[0,120]);
});

function sample(){
  const report={sources:['api-national','retailer-shufersal','api-produce','catalog-price-ranges'].map(source=>({source,status:'updated'}))};
  const branches={stores:['a','b','c'].map(id=>({id,status:'physical'}))};
  const observations={codes:['0123','234'],dates:['2026-12-10','2026-12-12'],stores:{a:[0,400,0,1,500,1],b:[0,500,0]}};
  const books={codes:['567'],stores:{b:{prices:[0,700],asOf:'2026-12-10',withheld:{'123':'2026-12-09'}}}};
  const weekly={codes:['123','345'],stores:{a:[0,199,'2026-12-09',1,100,'2026-12-10'],c:[0,600,'2026-12-09']}};
  const produce={stores:{a:{'produce:apple':{agorot:300}},c:{'produce:apple':{agorot:400}}}};
  return {report,branches,books,observations,weekly,produce};
}

test('retained feeds and retained branches cannot leak into active prices via another index',()=>{
  const x=sample();
  x.report.sources[0].status='retained';
  x.report.sources[1].retainedBranches=['b'];
  x.report.sources[2].status='retained';
  const before=structuredClone(x);
  const active=activeShelf(x);
  assert.deepEqual(active.observations.stores,{});
  assert.deepEqual(active.produce.stores,{});
  assert.deepEqual(active.books.stores.b.prices,[]);
  assert.equal(active.books.stores.b.withheld['123'],'2026-12-09');
  assert.deepEqual(active.weekly.stores,{a:[1,100,'2026-12-10']});
  assert.deepEqual(x,before);
});

test('a missing, failed or withdrawn SKU stays out until positively reverified',()=>{
  const x=sample();
  x.observations.unverified={a:['0123']};
  x.produce.unverified={a:['produce:apple']};
  x.report.sources[0].status='partial';
  x.report.sources[3].status='not-due';
  let a=activeShelf(x);
  assert.deepEqual(a.observations.stores.a,[1,500,1]);
  assert.deepEqual(a.weekly.stores,{a:[1,100,'2026-12-10']});
  assert.deepEqual(Object.keys(a.produce.stores),['c']);
  delete x.observations.unverified;
  x.withdrawals={a:{'123':'2026-12-11'}};
  assert.deepEqual(activeShelf(x).books.stores.a.withheld,{'123':'2026-12-11'});
  assert.deepEqual(activeShelf(x).observations.stores.a,[1,500,1]);
  x.observations.stores.a[2]=1;
  assert.deepEqual(activeShelf(x).observations.stores.a,[0,400,1,1,500,1]);
});

test('no weekly cache after a failed refresh, and no alternative price for a held branch',()=>{
  const x=sample();
  x.report.sources[3].status='retained';
  x.report.sources[1].status='retained';
  x.branches.stores[0].retainedAsOf='2026-12-11';
  const active=activeShelf(x);
  assert.deepEqual(active.weekly.stores,{});
  assert.deepEqual(active.observations.stores,{});
  assert.deepEqual(Object.keys(active.produce.stores),['c']);
});
