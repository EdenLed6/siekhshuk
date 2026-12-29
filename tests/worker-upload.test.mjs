import assert from 'node:assert/strict';
import test from 'node:test';
import {workerUpload,checkWorkerBundles} from '../scripts/worker-upload.mjs';

test('dry run enforces the per-worker cap for the selected layout before either upload',()=>{
  const max=64*1024*1024;
  const sizes={combined:max+1,site:max,prices:max};
  assert.equal(checkWorkerBundles(sizes,false),false);
  assert.throws(()=>checkWorkerBundles(sizes,true),/combined/);
  assert.equal(checkWorkerBundles({...sizes,combined:max},true),true);
  for(const role of ['site','prices']){
    assert.throws(()=>checkWorkerBundles({...sizes,[role]:max+1},false),new RegExp(role));
  }
  for(const role of Object.keys(sizes)){
    for(const value of [0,-1,NaN,undefined]){
      assert.throws(()=>checkWorkerBundles({...sizes,[role]:value},false),new RegExp(role));
    }
  }
});

test('upload itself refuses an empty or oversized module regardless of layout',()=>{
  const tooLarge=Buffer.alloc(64*1024*1024+1);
  assert.throws(()=>workerUpload('ש'.repeat(32*1024*1024+1),'2026-12-06'),/Invalid combined Worker size/);
  for(const role of ['combined','site','prices']){
    const options=role==='site'?{role,service:'example-prices'}:{role};
    for(const bytes of [Buffer.alloc(0),tooLarge]){
      assert.throws(()=>workerUpload(bytes,'2026-12-06',options),new RegExp('Invalid '+role+' Worker size'));
    }
  }
});

test('Worker upload retains the saved basket database, variables and secrets without copying values', async () => {
  const source = 'export default {fetch(){return new Response("שלום")}}';
  const form = workerUpload(Buffer.from(source), '2026-12-06');
  assert.deepEqual([...form.keys()], ['metadata', 'index.js']);
  const metadata = JSON.parse(await form.get('metadata').text());
  assert.deepEqual(metadata, {
    main_module: 'index.js',
    compatibility_date: '2026-12-06',
    compatibility_flags: ['fetch_redirect_error'],
    keep_bindings: ['d1', 'plain_text', 'secret_text'],
    bindings: [
      {type:'ratelimit',name:'LOGIN_LIMIT',namespace_id:'819201',simple:{limit:20,period:60}},
      {type:'ratelimit',name:'BASKET_WRITE_LIMIT',namespace_id:'819202',simple:{limit:120,period:60}},
      {type:'ratelimit',name:'SHOPPING_LIMIT',namespace_id:'819203',simple:{limit:180,period:60}},
    ],
  });
  const module = form.get(metadata.main_module);
  assert.equal(module.name, 'index.js');
  assert.equal(module.type, 'application/javascript+module');
  assert.equal(await module.text(), source);
});
