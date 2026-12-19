import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mappedBranches} from '../dist/physical-scope.mjs';
import {reviewedBranches} from '../dist/reviewed-store-locations.mjs';
import {areaPrices} from '../dist/local-search.mjs';

for(const [storeId,cityCode] of [['269',7900],['211',1139]]){
  const id='shufersal:shufersal|8|'+storeId;
  const pin=reviewedBranches.get(id);
  const branch={id,storeId,cityCode,city:pin.city,status:'physical',chainId:'shufersal:shufersal',
    subChainId:'8',name:pin.sourceName,address:pin.sourceAddress};
  const area={position:pin,physicalScope:'radius',radiusKm:1};
  test('exact map pin also locates Shufersal '+storeId+' for comparisons',()=>{
    for(const mode of ['radius','nearest']){
      const [found]=mappedBranches([branch],pin,mode,1);
      assert.equal(found?.id,id);
      assert.equal(found.address,pin.address);
      assert.equal(found.coordinateSource,'https://www.shufersal.co.il/feeds/rsssnifim.json');
      assert.equal(found.distanceKm,0);
    }
    assert.equal(branch.lat,undefined);
    assert.deepEqual(mappedBranches([branch],{lat:pin.lat+0.1,lon:pin.lon},'radius',1),[]);
    const index={stores:{[id]:[['7290000066318',100,'2026-11-01','https://example.org/book']]}};
    const now=new Date('2026-11-01T10:00Z');
    assert.equal(areaPrices(area,[branch],index,now).prices.size,1);
    assert.equal(areaPrices(area,[branch],{stores:{}},now).prices.size,0);
    assert.equal(areaPrices(area,[branch],index,new Date('2027-10-01')).prices.size,0);
  });
  test('a changed, held or independently located branch cannot inherit pin '+storeId,()=>{
    for(const patch of [{id:id+'0'},{chainId:'other'},{subChainId:'2'},{storeId:'100'},
        {city:'other'},{cityCode:0},{address:'other'},{name:'other'},{status:'online'},
        {retainedAsOf:'2026-11-01'},{coordinateSource:'https://example.org',lat:31,lon:35}]){
      assert.deepEqual(mappedBranches([{...branch,...patch}],pin,'radius',1),[]);
    }
  });
}
