import test from 'node:test';
import assert from 'node:assert/strict';
import {activeBasket} from '../dist/active-basket.mjs';

const first = {id:'12345678-1234-4abc-89ab-000000000001',name:'Weekly',items:{},version:1};
const second = {...first,id:'12345678-1234-4abc-89ab-000000000002',name:'Empty'};
const milk = {'7290000051352':2};

test('rate-limited sync preserves edits and defers retries for one minute',async()=>{
  let saved,requests=0,now=1000;
  const sync=activeBasket({now:()=>now,persist:value=>saved=value,request:async(path,method,body)=>{
    if(++requests===1)throw Object.assign(Error('limited'),{status:429});
    return {basket:{...first,...body,version:2}};
  }});
  sync.open(first);
  sync.edit({});
  assert.equal(await sync.flush(),false);
  sync.edit(milk);
  assert.equal(sync.status,'limited');
  assert.equal(await sync.flush(),false);
  assert.deepEqual(saved.items,milk);
  assert.equal(saved.dirty,true);
  assert.equal(requests,1);
  now+=60000;
  assert.equal(await sync.flush(),true);
  assert.equal(saved.dirty,false);
  assert.equal(requests,2);
});

test('empty saved basket stays linked, rapid edits serialize and a switch waits for the correct version',async()=>{
  const sent=[], gate=Promise.withResolvers();
  let stored;
  const sync=activeBasket({persist:value=>stored=value,request:async(path,method,body)=>{
    sent.push([path,method,body]);
    if(sent.length===1)await gate.promise;
    return {basket:{...first,items:body.items,version:body.version+1}};
  }});
  sync.open(first);
  assert.deepEqual(stored.items,{});
  sync.edit(milk);
  sync.edit({});
  assert.equal(sent.length,1);
  const switched=sync.flush().then(ok=>{assert.ok(ok);sync.open(second);});
  gate.resolve();
  await switched;
  assert.equal(sync.id,second.id);
  assert.deepEqual(sent,[[('/'+first.id),'PATCH',{version:1,items:milk}],['/'+first.id,'PATCH',{version:2,items:{}}]]);
  assert.equal(stored.dirty,false);
});

test('reload after a lost response reconciles without a duplicate patch or overwriting newer changes',async()=>{
  let stored,remote={...first,version:2,items:milk};
  const request=async path=>{
    if(!path)return {signedIn:true,baskets:[remote]};
    throw Error('Offline');
  };
  const config={request,persist:value=>stored=value};
  const sync=activeBasket(config);
  sync.open(first);
  sync.edit(milk);
  assert.equal(await sync.flush(),false);
  assert.equal(stored.dirty,true);
  const retry=activeBasket(config);
  await retry.restore(stored);
  assert.equal(retry.status,'saved');
  assert.equal(stored.version,2);
  remote={...first,version:3};
  const conflict=activeBasket(config);
  await conflict.restore({...stored,dirty:true});
  assert.equal(conflict.status,'conflict');
  assert.deepEqual(stored.items,milk);
  assert.equal(await conflict.flush(),false);
  conflict.detach();
  assert.equal(stored,null);
});

test('late replies after logout cannot attach the wrong account or replace its basket',async()=>{
  const gate=Promise.withResolvers();
  let stored;
  const sync=activeBasket({request:()=>gate.promise,persist:value=>stored=value});
  sync.open(first);
  sync.edit(milk);
  const pending=sync.flush();
  sync.detach();
  sync.open(second);
  gate.resolve({basket:{...first,version:2,items:milk}});
  await pending;
  assert.equal(stored.id,second.id);
  assert.deepEqual(stored.items,{});
  sync.reconcile([]);
  assert.equal(sync.id,null);
});

test('offline changes retry against the saved version, and metadata edits advance the version',async()=>{
  let offline=true,stored;
  const sync=activeBasket({persist:value=>stored=value,request:async(path,method,body)=>{
    if(offline)throw Error('offline');
    return {basket:{...first,...body,version:body.version+1}};
  }});
  sync.open(first);
  sync.reconcile([{...first,name:'Other',version:2}]);
  sync.edit(milk);
  assert.equal(await sync.flush(),false);
  offline=false;
  assert.equal(await sync.flush(),true);
  assert.equal(stored.version,3);
  assert.equal(stored.dirty,false);
  assert.deepEqual(stored.items,milk);
});

test('429 survives reload and rejected access explains detach',async()=>{
  let stored,calls=0,clock=0;
  const row={id:'01234567-1234-4000-8000-123456789012',name:'A',version:2,items:{}};
  const create=()=>activeBasket({persist:v=>stored=v,now:()=>clock,request:async path=>{
    if(!path)return {signedIn:true,baskets:[row]};
    throw Object.assign(Error('failed'),{status:++calls===1?429:404});
  }});
  const first=create();first.open(row);first.edit({a:2});await first.flush();
  const second=create();await second.restore(stored);
  assert.equal(calls,1);
  assert.equal(second.retryAt,60000);
  clock=61000;await second.flush();
  assert.equal(second.status,'missing');
  assert.equal(second.id,null);
});
