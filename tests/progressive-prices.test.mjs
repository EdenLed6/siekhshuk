import test from 'node:test';
import assert from 'node:assert/strict';
import {setImmediate} from 'node:timers/promises';
import {progressivePrices} from '../dist/progressive-prices.mjs';

test.beforeEach(t=>{
  t.mock.timers.enable({apis:['setTimeout']});
});
function scenario() {
  const feed=Promise.withResolvers(),saved=Promise.withResolvers(),shown=[];
  let active=true,requests=0;
  const run=progressivePrices({
    live:()=>feed.promise, snapshot:()=>{requests++;return saved.promise;},
    current:()=>active, preview:value=>{shown.push(value);return value.results.length>0;}
  });
  return {feed,saved,shown,run,cancel:()=>{active=false;},count:()=>requests};
}
const local={dataMode:'snapshot',results:[{id:'from archives'}]};

test('a fast price response skips the extra request',async t=>{
  const s=scenario(t);
  s.feed.resolve({results:[]});
  assert.deepEqual(await s.run,{data:{results:[]}});
  t.mock.timers.tick(1000);
  assert.equal(s.count(),0);
});
test('a slow feed shows stored prices first, even when the final comparison has no matches',async t=>{
  const s=scenario(t);
  t.mock.timers.tick(200);
  s.saved.resolve(local);
  await setImmediate();
  assert.deepEqual(s.shown,[local]);
  s.feed.resolve({results:[]});
  assert.deepEqual(await s.run,{data:{results:[]}});
});
test('an old or late snapshot cannot replace a newer price or changed basket',async t=>{
  const s=scenario(t);
  t.mock.timers.tick(200);
  s.feed.resolve({results:[1]});
  await s.run;
  s.saved.resolve(local);
  await setImmediate();
  assert.deepEqual(s.shown,[]);
  const changed=scenario(t);
  changed.cancel();
  t.mock.timers.tick(500);
  changed.feed.resolve({results:[1]});
  await changed.run;
  assert.equal(changed.count(),0);
});
test('outage keeps a usable preview and ignores an empty or invalid preview',async t=>{
  for(const [data,usable] of [[local,true],[{results:[],dataMode:'snapshot'},false],[{results:[1],dataMode:'live'},false]]){
    const s=scenario(t);
    s.saved.resolve(data);
    s.feed.reject(Error('unavailable'));
    if(usable)assert.deepEqual(await s.run,{savedOnly:true});
    else await assert.rejects(s.run,/unavailable/);
  }
});
