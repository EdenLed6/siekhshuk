import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicOnlinePricebooks,publicOnlineLocal,publicOnlineData} from '../server/public-online-data.mjs';

test('public pricebooks use the same permission and expiry gate as ranking, without changing stored history',()=>{
  const now=Date.parse('2026-12-07T00:00:00Z');
  const base={pricebookScope:'checkout-snapshot',asOf:'2026-12-07',prices:{'123':120}};
  const config={stores:[{id:'statutory',pricebookScope:'delivery'}, {...base,id:'pending'}, {...base,id:'valid',collectionPermission:'approved'}, {...base,id:'expired',collectionPermission:'approved',asOf:'2026-10-01'}, {...base,id:'invalid',collectionPermission:'approved',asOf:'2026-02-30'}]};
  assert.deepEqual(publicOnlinePricebooks(config,now).stores.map(s=>s.id),['statutory','valid']);
  assert.equal(config.stores.length,5);
  assert.equal(config.stores[1].prices['123'],120);
  assert.deepEqual(publicOnlinePricebooks(config,now+30*86400000).stores.map(s=>s.id),['statutory']);
});
test('raw local evidence is excluded, while order links remain available',async()=>{
  const config={providers:[{orderUrl:'https://example.org'}],evidence:[{observations:{'123':120}}]};
  assert.deepEqual(publicOnlineLocal(config),{providers:config.providers});
  assert.equal(config.evidence.length,1);
  for(const path of ['/data/online-stores.json','/data/online-local.json']){
    const response=publicOnlineData(path);
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-type'),/application\/json/);
    const data=await response.json();
    if(path.includes('local'))assert.ok(!Object.hasOwn(data,'evidence'));
    else assert.ok(data.stores.every(s=>s.pricebookScope!=='checkout-snapshot'||s.collectionPermission==='approved'));
    assert.equal(await publicOnlineData(path,'HEAD').text(),'');
    assert.equal(publicOnlineData(path,'POST').status,405);
  }
  assert.equal(publicOnlineData('/data/other.json'),null);
});
