import {test} from 'node:test';
import assert from 'node:assert/strict';
import {publicKiosks} from '../server/public-kiosks.mjs';
import {publicOnlineData} from '../server/public-online-data.mjs';
import {areaServicesAPI} from '../server/area-services.mjs';
import directory from '../dist/data/local-kiosks.json' with {type:'json'};

test('menu prices and merchant item identifiers are withheld while business links remain',()=>{
  const original={stores:[{id:'menu',status:'menu',sourceUrl:'https://example.org/menu',items:[{priceAgorot:100,merchantItemId:'example'}]}, {id:'local',status:'directory-only',items:[]}]};
  const result=publicKiosks(original);
  assert.deepEqual(result.stores.map(s=>s.id),['menu','local']);
  assert.equal(result.stores[0].status,'menu-permission-review');
  assert.equal(result.stores[0].sourceUrl,original.stores[0].sourceUrl);
  assert.equal(result.stores[1].status,'directory-only');
  assert.ok(result.stores.every(s=>s.items.length===0));
  assert.equal(original.stores[0].items.length,1);
  assert.ok(!JSON.stringify(result).includes('merchantItemId'));
});
test('unrecognized fields and legacy menu entries cannot publish prices',()=>{
  const raw={legacyPrices:[1320],stores:[{id:'shop',status:'directory-only',merchantItemId:'private',
    priceAgorot:1320,items:[{merchantItemId:'private'}],sourceUrl:'https://example.org'}]};
  const view=publicKiosks(raw);
  assert.doesNotMatch(JSON.stringify(view),/private|1320|legacyPrices/);
  assert.equal(view.stores[0].status,'menu-permission-review');
  assert.deepEqual(publicKiosks(view),view);
});
test('both public kiosk routes withhold all menu items from the saved directory',async()=>{
  const data=await publicOnlineData('/data/local-kiosks.json').json();
  assert.equal(data.stores.length,directory.stores.length);
  assert.ok(data.stores.every(s=>s.items.length===0));
  assert.equal(data.stores.filter(s=>s.status==='menu-permission-review').length,directory.stores.filter(s=>s.status==='menu'||s.items?.length).length);
  assert.equal(await publicOnlineData('/data/local-kiosks.json','HEAD').text(),'');
  assert.equal(publicOnlineData('/data/local-kiosks.json','POST').status,405);
  const response=await areaServicesAPI(new Request('https://qa.example/api/area-services',{method:'POST',body:JSON.stringify({city:'נתיב העשרה'})}));
  assert.equal(response.status,200);
  const guide=await response.json();
  assert.ok(guide.kiosks.some(s=>s.status==='menu-permission-review'&&s.sourceUrl));
  assert.ok(guide.kiosks.every(s=>s.items.length===0));
});
