import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import report from '../dist/data/price-refresh-status.json' with {type:'json'};

const path='/data/local-offers.json';
const original=Buffer.alloc(2_600_000);
for(let i=0;i<original.length;i++)original[i]=i%256;
const assets={
  [path]:['application/octet-stream',gzipSync(original,{level:0}).toString('base64'),true],
  '/raw.bin':['application/octet-stream',original.toString('base64'),false]
};
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(specifier!=='siekhshuk:assets')return next(specifier,context);
    return {shortCircuit:true,url:'data:text/javascript,export default {}'};
  }
});
const manifest=await import('siekhshuk:assets');
Object.assign(manifest.default,assets);
const worker=(await import('../server/worker.mjs').finally(()=>hooks.deregister())).default;

test('the smaller store index is opt-in and shares the price freshness gate',async t=>{
  const now=Date.parse(report.attemptedAt);
  t.mock.timers.enable({apis:['Date'],now});
  const headers={'X-Offer-Format':'groups-v1'};
  const url='https://example.invalid'+path;
  const payload={codes:['001'],stores:{shop:[['2026-12-19',0,[0],[789]]]},sources:['https://shop.example/']};
  manifest.default.groupedOffers=['application/json',gzipSync(JSON.stringify(payload)).toString('base64'),true];
  const res=await worker.fetch(new Request(url,{headers}));
  assert.equal(res.headers.get('Vary'),'X-Offer-Format');
  assert.deepEqual(await res.json(),payload);
  assert.equal((await worker.fetch(new Request('https://example.invalid/groupedOffers'))).status,404);
  t.mock.timers.setTime(now+48*3600000);
  assert.equal((await worker.fetch(new Request(url,{headers}))).status,503);
});

test('large offer downloads avoid expanding a binary string through the array iterator',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse(report.attemptedAt)});
  const from=Uint8Array.from;
  t.mock.method(Uint8Array,'from',function(source,...args){
    if(typeof source==='string' && source.length>1_000_000)assert.fail('unbounded array expansion');
    return from.call(this,source,...args);
  });
  for(const pathname of Object.keys(assets)){
    const response=await worker.fetch(new Request('https://example.invalid'+pathname));
    assert.equal(response.status,200);
    assert.deepEqual(Buffer.from(await response.arrayBuffer()),original);
  }
});

test('a missed refresh cannot keep serving old branch offers as current',async t=>{
  t.mock.timers.enable({apis:['Date'],now:Date.parse(report.attemptedAt)+48*3600000});
  for(const url of [path,'/data/branch-prices.json','/api/basket']){
    const response=await worker.fetch(new Request('https://example.invalid'+url,{headers:{'X-Price-Mode':'snapshot'}}));
    assert.equal(response.status,503);
    assert.equal(response.headers.get('Cache-Control'),'no-store');
  }
  const live=await worker.fetch(new Request('https://example.invalid/api/basket'));
  assert.notEqual(live.status,503);
  assert.equal((await worker.fetch(new Request('https://example.invalid/raw.bin',{method:'HEAD'}))).status,200);
});
