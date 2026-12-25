import assert from 'node:assert/strict';
import test from 'node:test';
import {workerUpload} from '../scripts/worker-upload.mjs';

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
