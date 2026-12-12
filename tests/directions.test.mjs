import test from 'node:test';
import assert from 'node:assert/strict';
import directory from '../dist/data/branches.json' with {type:'json'};
import {nearbyStoreMap} from '../dist/store-map.mjs';
import {googleMapsDestination} from '../dist/directions.mjs';
import {api} from '../server/api.mjs';

const branch={status:'physical',name:'חנות & סופר',city:'תל אביב',address:'הארבעה 11',
  lat:32.07001,lon:34.78002,coordinateSource:'https://example.org/address'};

test('a Google Maps direction includes only the branch destination and navigation mode',()=>{
  const link=googleMapsDestination({...branch,origin:'private',position:{lat:31.2,lon:34.4}});
  assert.equal(link.kind,'directions');
  const url=new URL(link.href);
  assert.equal(url.origin+url.pathname,'https://www.google.com/maps/dir/');
  assert.deepEqual([...url.searchParams],[['api','1'],['destination','32.07001,34.78002'],['dir_action','navigate']]);
  const independent={channel:'physical',coordinateSourceUrl:branch.coordinateSource,lat:branch.lat,lon:branch.lon};
  assert.deepEqual(googleMapsDestination(independent),link);
});

test('the basket API preserves exact and approximate route evidence with and without prices',async t=>{
  const code='1234567890128';
  const fixtures=['approximate','exact'].map((locationPrecision,i)=>({
    ...branch,id:'test:market|0|'+i,chain:'Test',chainId:'test:market',storeId:String(i),subChainId:'0',
    locationPrecision,lat:32.074+i/10000
  }));
  const index=directory.stores.length;
  directory.stores.push(...fixtures);
  t.after(()=>directory.stores.splice(index,fixtures.length));
  const rows=fixtures.map(s=>({chain:s.chainId,store_id:s.storeId,sub_chain_id:s.subChainId,item_code_bare:code,
    item_price:5.50,is_current:true,item_status:'1',is_weighted:'0',as_of:'2026-12-01'}));
  for(const priced of [true,false]){
    // Different GTINs keep the market cache from reusing the first response.
    const requested=priced?code:'7290000066318';
    const request=new Request('https://app.test/api/basket',{method:'POST',body:JSON.stringify({
      city:branch.city,lat:fixtures[0].lat,lon:branch.lon,radiusKm:1,items:{[requested]:1}})});
    const response=await api(request,async()=>Response.json({rows:priced?rows:[],has_more:false}));
    assert.equal(response.status,200);
    const data=await response.json();
    for(const s of fixtures){
      const result=data.results.find(r=>r.store.id===s.id);
      assert.equal(Boolean(result),priced);
      const location=data.locations.find(row=>row.id===s.id);
      for(const record of priced?[result.store,location]:[location]){
        assert.equal(record.coordinateSource,s.coordinateSource);
        assert.equal(record.locationPrecision,s.locationPrecision);
        assert.deepEqual(googleMapsDestination(record),googleMapsDestination(s));
      }
    }
  }
});

test('Al-Rashid offers a clearly approximate route preview without automatic navigation',()=>{
  const id='bina:kingstore|0|336',origin={lat:32.2817098,lon:34.9834599};
  const point=nearbyStoreMap(directory.stores.filter(s=>s.id===id),[],
    {origin,city:'קלנסווה',reviewedLocations:true}).mapped.find(s=>s.id===id);
  const link=googleMapsDestination(point);
  assert.equal(link.kind,'approximate');
  const url=new URL(link.href);
  assert.equal(url.searchParams.get('destination'),'32.2817098,34.9834599');
  assert.equal(url.searchParams.has('dir_action'),false);
});

test('a numbered branch address offers search only, keeping query content encoded',()=>{
  const unmapped={...branch,lat:null,lon:null,coordinateSource:null,address:'הארבעה 11 &origin=private'};
  const link=googleMapsDestination(unmapped);
  const url=new URL(link.href);
  assert.equal(link.kind,'search');
  assert.equal(url.pathname,'/maps/search/');
  assert.deepEqual([...url.searchParams],[['api','1'],['query','חנות & סופר, הארבעה 11 &origin=private, תל אביב, ישראל']]);
  for(const changes of [{city:''},{address:'מרכז היישוב'},{name:''},{city:'0'},{address:'0'}]){
    assert.equal(googleMapsDestination({...unmapped,...changes}),null);
  }
});

test('no directions for online, unknown, out-of-area, unsupported or superseded points',()=>{
  for(const changes of [{channel:'online'},{channel:'delivery-platform'},{status:'delivery'},
    {lon:0},{lat:NaN},{lat:'32.07'},{coordinateSource:null},{locationPrecision:'city'},
    {locationPrecision:'approximate',address:branch.city}]){
    assert.equal(googleMapsDestination({...branch,...changes}),null);
  }
  assert.equal(googleMapsDestination(null),null);
  const id='bina:kingstore|0|12',before=directory.stores.find(s=>s.id===id);
  const origin={lat:32.693727,lon:35.303801};
  const reviewed=nearbyStoreMap([before],[],{origin,city:'נוף הגליל',reviewedLocations:true}).mapped[0];
  if(before.lat!==reviewed.lat)assert.equal(googleMapsDestination(before),null);
  assert.equal(new URL(googleMapsDestination(reviewed).href).searchParams.get('destination'),'32.693727,35.303801');
});
