import {test} from 'node:test';
import assert from 'node:assert/strict';
import {onlineDirectory,onlineDirectoryAPI} from '../server/online-directory.mjs';
test('online website directory groups commercial sites and distinguishes reference prices and coverage',async()=>{
  const rows=onlineDirectory();
  assert.ok(rows.length>=6);
  assert.equal(new Set(rows.map(r=>r.id)).size,rows.length);
  const rami=rows.find(s=>s.id==='rami-levy.co.il');
  assert.ok(rami);assert.equal(rami.pricebookCount,0);assert.equal(rami.referenceOnly,true);
  assert.ok(rami.cities.includes('פתח תקווה'));
  assert.equal(rami.publishedDeliveryFeeAgorot,3590);
  assert.equal(rami.publishedMinimumAgorot,0);
  assert.ok(rows.some(s=>s.id==='wolt.com'&&s.pricebookCount>1));
  assert.ok(!rows.some(s=>s.id==='salsela.co.il'||s.name.includes('מרלוג')));
  const response=onlineDirectoryAPI(new Request('https://example.test/api/online-directory'));
  assert.equal(response.status,200);assert.equal((await response.json()).stores.length,rows.length);
  assert.equal(onlineDirectoryAPI(new Request('https://example.test/api/online-directory',{method:'POST'})).status,405);
});
