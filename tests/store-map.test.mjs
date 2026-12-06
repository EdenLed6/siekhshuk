import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nearbyStoreMap,mapCoverage} from '../dist/store-map.mjs';
import branches from '../dist/data/branches.json' with {type:'json'};
import shops from '../dist/data/local-kiosks.json' with {type:'json'};
test('map includes independent stores without matched prices, and respects verified points and radius',()=>{
  const origin={lat:32.07793,lon:34.90639};
  const result=nearbyStoreMap(branches.stores,shops.stores,{origin,city:'פתח תקווה',radiusKm:1});
  const shop=result.mapped.find(s=>s.id==='hyper-mor-petah-tikva');
  assert.ok(shop);assert.equal(shop.priceStatus,'none');
  assert.ok(result.mapped.every(s=>s.distanceKm<=1&&s.verified));
  assert.ok(result.unmapped.every(s=>!s.verified||!Number.isFinite(s.lat)||!Number.isFinite(s.lon)));
});
test('price states distinguish complete, partial, unavailable and not checked',()=>{
  const origin={lat:32,lon:34.8};
  const stores=['a','b','c','d','e'].map(id=>({id,status:'physical',lat:32,lon:34.8,coordinateSource:'verified',city:'תל אביב'}));
  stores[4].coordinateSource=null;
  const coverage=mapCoverage([{store:stores[0],complete:true,matched:2},{store:stores[1],complete:false,matched:1}],[stores[2]]);
  const result=nearbyStoreMap(stores,[],{origin,city:'תל אביב',coverage});
  assert.deepEqual(result.mapped.map(s=>s.priceStatus),['full','partial','none','unchecked']);
  assert.deepEqual(result.unmapped.map(s=>s.id),['e']);
  assert.equal(nearbyStoreMap(stores,[],{origin:{lat:Infinity,lon:34.8}}).mapped.length,0);
});
