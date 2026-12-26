import {test} from 'node:test';
import assert from 'node:assert/strict';
import {nearbyStoreMap,mapCoverage,storeSearchText,groupStorePins,offerPinLayout,branchOffers} from '../dist/store-map.mjs';

test('a city quote can open on a reviewed pin without adding coordinates to price ranking',()=>{
  const branch={id:'shufersal:shufersal|1|11',status:'physical',name:'שלי ת"א- נורדאו',city:'תל אביב -יפו',address:'אבן גבירול157'};
  const row={matched:1,complete:true,store:{...branch,id:branch.id.replaceAll('|','/'),prices:{'12345':650}}};
  const {mapped}=nearbyStoreMap([branch],[],{origin:{lat:32.09,lon:34.78},radiusKm:2,reviewedLocations:true});
  const pin=mapped.find(s=>s.id===branch.id);
  assert.ok(pin?.verified);
  assert.notEqual(pin.address,branch.address);
  const lookup=(changes={},source=branch)=>branchOffers([{...row,store:{...row.store,...changes}}],[source]).get(pin.id);
  assert.equal(branchOffers([row],[branch]).get(pin.id),row);
  const partial={...row,complete:false,missing:['54321']};
  assert.equal(branchOffers([partial],[branch]).get(pin.id),partial);
  assert.equal(row.store.lat,undefined);
  assert.equal(branch.lat,undefined);
  for(const mismatch of [{id:'shufersal:shufersal|2|11'},{address:'אבן גבירול 1'},{city:'חיפה'},
    {status:'online'},{channel:'online'},{retainedAsOf:'2026-11-21'},{address:''}]){
    assert.equal(lookup(mismatch),undefined);
  }
  assert.equal(lookup({},{...branch,retainedAsOf:'2026-11-21'}),undefined);
  assert.equal(branchOffers([{...row,matched:0}],[branch]).size,0);
  assert.equal(branchOffers([row],[]).size,0);
});

test('both spellings find the same chain, address and city without indexing controls',()=>{
  const row={id:'test',chain:'קרפור',name:'קרפור סיטי TLV',address:'מרמורק 10',city:'תל אביב-יפו',orderUrl:'https://example.com/directions'};
  const text=storeSearchText(row);
  for(const term of ['קרפור','carrefour','מרמורק','marmorek','תל אביב','tel aviv','tlv'])assert.ok(text.includes(term),term);
  assert.ok(!text.includes('directions'));
  assert.match(storeSearchText({id:'cerberus:paz_bo|1|3'}),/yellow/);
  assert.match(storeSearchText({chain:'שופרסלאקספרס',name:'אקספרס ת"א- מרמורק'}),/shufersal express/);
  assert.match(storeSearchText({chain:'AM:PM'}),/ampm/);
});

const pricePin=(id,x,y,complete=true)=>({id,lon:x,lat:y,offerRow:{complete}});
function layout(stores,width=360,height=310){
  const map={getSize:()=>({x:width,y:height}),latLngToContainerPoint:([y,x])=>({x,y})};
  const pins=offerPinLayout(map,{lat:height/2,lon:width/2},stores);
  assert.deepEqual(pins.flatMap(p=>p.group.map(s=>s.id)).sort(),stores.map(s=>s.id).sort());
  const boxes=[{x:26,y:44,w:50,h:85}];
  for(const {group,dx,dy,width:w} of pins){
    const s=group[0],x=s.lon+dx,y=s.lat+dy;
    assert.ok(group.every(m=>m.offerRow.complete===s.offerRow.complete));
    assert.equal(w,group.length>1?44:s.offerRow.complete?78:51);
    if(s.lon<0||s.lon>width||s.lat<0||s.lat>height){
      assert.ok(x+w/2<=0||x-w/2>=width||y+16<=0||y-16>=height);
      continue;
    }
    assert.ok(x>=w/2&&x<=width-w/2&&y>=16&&y<=height-16);
    assert.ok(Math.hypot(dx,dy)<=120,'short leader');
    assert.ok(boxes.every(b=>Math.abs(b.x-x)>=(b.w+w)/2||Math.abs(b.y-y)>=(b.h+32)/2),'no price or zoom control overlap');
    boxes.push({x,y,w,h:32});
  }
  return pins;
}
test('dense price pins remain accessible, grade-specific and disjoint even at the map edge',()=>{
  const offers=Array.from({length:90},(_,i)=>pricePin(i,110+i*19%113,90+i*7%103,i%3!==0));
  offers.push(pricePin(100,0,0),pricePin(101,359,309),pricePin(102,-1,0),pricePin(103,50,311));
  const dense=layout(offers);
  assert.ok(dense.some(p=>p.group.length>1));
  assert.ok(dense.some(p=>p.group.length===1&&p.group[0].id===101),'isolated price retained');
  const same=Array.from({length:80},(_,i)=>pricePin(i,1,2,i%2===0));
  assert.equal(layout(same,260,250).length,2);
  assert.equal(layout([pricePin(1,50,120),pricePin(2,50,120)]).length,1);
  const collapsed=offerPinLayout({getSize:()=>({x:0,y:0}),latLngToContainerPoint:()=>({x:0,y:0})},{lat:0,lon:0},same);
  assert.equal(collapsed.flatMap(pin=>pin.group).length,same.length);
});
test('few price pins preserve price labels and clusters separate after zooming',()=>{
  const offers=[pricePin(1,157,160),pricePin(2,170,163),pricePin(3,154,162,false)];
  assert.equal(layout(offers).length,3);
  const group=Array.from({length:12},(_,i)=>pricePin(i,160+i%4,160+Math.floor(i/4)));
  assert.ok(layout(group).length<group.length);
  assert.equal(layout(group.map(s=>pricePin(s.id,110+(s.lon-160)*100,100+(s.lat-160)*65)),530).length,group.length);
  assert.deepEqual(layout([]),[]);
});
test('overlapping pins have one owner, split on zoom, and stay discoverable at identical points',()=>{
  const stores=[{id:'a',x:31},{id:'b',x:32},{id:'c',x:33},{id:'d',x:33},{id:'e',x:98}];
  const group=zoom=>groupStorePins(stores,s=>({x:s.x*zoom,y:10}));
  assert.deepEqual(group(1).map(g=>g.map(s=>s.id)),[['a','b','c','d'],['e']]);
  assert.deepEqual(group(64).map(g=>g.length),[1,1,2,1]);
  assert.deepEqual(group(1).flat(),stores);
  assert.deepEqual(groupStorePins([],()=>{}),[]);
});
import {cityKey} from '../dist/compare.mjs';
import {validGeoPoint} from '../dist/location.mjs';
import {additionalReviewedBranches} from '../dist/reviewed-branch-location-data.mjs';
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

test('the standalone map locates verified Sarona shops without extending price coverage',()=>{
  const origin={lat:32.0709,lon:34.7865},city='תל אביב';
  const options={origin,city,radiusKm:1};
  const existing=['carrefour:carrefour|1|89','cerberus:ramilevi|1|735','cerberus:tivtaam|1|61'];
  const additional=['blue-market-haarbaa-10','super-sarona-kalman-magen-3'];
  const regular=nearbyStoreMap(branches.stores,shops.stores,options);
  const discovery=nearbyStoreMap(branches.stores,shops.stores,{...options,reviewedLocations:true});
  for(const id of existing){
    assert.ok(regular.unmapped.some(s=>s.id===id),id);
    assert.equal(discovery.mapped.filter(s=>s.id===id).length,1,id);
    assert.ok(!discovery.unmapped.some(s=>s.id===id),id);
  }
  for(const id of additional){
    const match=discovery.mapped.find(s=>s.id===id);
    assert.ok(match?.locationSourceUrl,id);
    assert.equal(match.priceStatus,'none',id);
    assert.ok(!regular.mapped.some(s=>s.id===id),id);
  }
});

test('a corrected branch replaces its independent shop marker by venue',()=>{
  const id='laib:victory|1|9';
  const independentId='victory-haarbaa-6';
  const branch=branches.stores.find(store=>store.id===id);
  const origin={lat:32.07033,lon:34.78335};
  const options={origin,city:'תל אביב',radiusKm:1,reviewedLocations:true};
  const mapped=nearbyStoreMap([branch],[],options).mapped;
  assert.equal(mapped.filter(store=>store.id===id).length,1);
  assert.equal(mapped.filter(store=>store.id===independentId).length,0);
  assert.ok(nearbyStoreMap([],[],options).mapped.some(store=>store.id===independentId));
});

test('a verified branch ID fills a missing city and address on the standalone map',()=>{
  const id='cerberus:yohananof|1|32';
  const branch=branches.stores.find(store=>store.id===id);
  assert.ok(branch);
  assert.equal(branch.city,'');
  assert.equal(branch.address,'');
  const options={
    origin:{lat:32.043,lon:34.781},city:'תל אביב',radiusKm:2,
    coverage:new Map([[id,'partial']])
  };
  const regular=nearbyStoreMap([branch],[],options);
  assert.ok(regular.mapped.every(store=>store.id!==id));

  const discovery=nearbyStoreMap([branch],[],{...options,reviewedLocations:true});
  const match=discovery.mapped.find(store=>store.id===id);
  assert.ok(match,'בן צבי must appear near its verified point');
  assert.match(match.city,/תל אביב/);
  assert.equal(match.address,'דרך בן צבי 112');
  assert.match(match.coordinateSource,/^https:\/\//);
  assert.match(match.locationSourceUrl,/^https:\/\//);
  assert.equal(match.priceStatus,'partial');
  assert.equal(match.verified,true);
  // The published ITM point for Ben Zvi 112 converts to this WGS84 neighborhood.
  assert.ok(Math.abs(match.lat-32.03843)<0.003);
  assert.ok(Math.abs(match.lon-34.77682)<0.003);
  assert.ok(match.distanceKm<=options.radiusKm);
  assert.equal(branch.city,'');
  assert.equal(branch.address,'');
  assert.ok(discovery.unmapped.every(store=>store.id!==id));

  const distant=nearbyStoreMap([branch],[],{
    ...options,origin:{lat:32.081,lon:34.778},radiusKm:1,reviewedLocations:true
  });
  assert.ok(distant.mapped.every(store=>store.id!==id));
});

test('reviewed locations preserve a conflicting city, an existing point and nonphysical status',()=>{
  const id='carrefour:carrefour|1|89';
  const branch=branches.stores.find(store=>store.id===id);
  assert.ok(branch);
  const origin={lat:32.0709,lon:34.7865};
  const options={origin,city:'ראשון לציון',radiusKm:2,reviewedLocations:true};
  const wrongCity={...branch,city:options.city};
  const conflict=nearbyStoreMap([wrongCity],[],options);
  assert.ok(conflict.mapped.every(store=>store.id!==id));
  assert.equal(conflict.unmapped.find(store=>store.id===id)?.city,options.city);

  const source='https://example.test/existing-location';
  const located={...branch,address:'כתובת קיימת',...origin,coordinateSource:source};
  const existing=nearbyStoreMap([located],[],options).mapped.find(store=>store.id===id);
  assert.equal(existing?.coordinateSource,source);
  assert.equal(existing.address,located.address);
  assert.equal(existing.distanceKm,0);

  const nonphysical=nearbyStoreMap([{...branch,status:'delivery'}],[],options);
  assert.ok([...nonphysical.mapped,...nonphysical.unmapped].every(store=>store.id!==id));
});

test('an updated name or address suppresses a stale point on the same branch ID',()=>{
  const id='cerberus:yohananof|1|32';
  const city='תל אביב';
  const branch={...branches.stores.find(store=>store.id===id),city};
  const options={origin:{lat:32.03843,lon:34.77682},city,radiusKm:1,reviewedLocations:true};
  assert.ok(nearbyStoreMap([branch],[],options).mapped.some(store=>store.id===id));
  for(const change of [{name:'סניף אחר'},{address:'דרך בן צבי 114'}]){
    const result=nearbyStoreMap([{...branch,...change}],[],options);
    assert.ok(result.mapped.every(store=>store.id!==id));
    const stillUnmapped=result.unmapped.find(store=>store.id===id);
    assert.equal(stillUnmapped?.name,change.name??branch.name);
    assert.equal(stillUnmapped?.address,change.address??branch.address);
  }
});

test('a reviewed city correction is scoped to its confirmed branch and source city',()=>{
  const id='carrefour:carrefour|1|698';
  const branch=branches.stores.find(store=>store.id===id);
  assert.ok(branch);
  assert.equal(cityKey(branch.city),cityKey('תל אביב'));
  const origin={lat:32.05182,lon:34.83669};
  const options={origin,city:'רמת גן',radiusKm:1};
  const locate=(row,settings)=>nearbyStoreMap([row],[],settings).mapped.find(store=>store.id===id);
  const reviewed={...options,reviewedLocations:true};

  assert.equal(locate(branch,options),undefined);
  const corrected=locate({...branch,city:'תל אביב'},reviewed);
  assert.ok(corrected,'the reviewed branch should appear near שדרות הארזים 2');
  assert.equal(cityKey(corrected.city),cityKey('רמת גן'));
  assert.equal(corrected.cityCode,null);
  assert.equal(corrected.address,'שדרות הארזים 2');
  assert.ok(corrected.distanceKm<0.15);

  for(const changed of [{name:'סניף אחר'},{address:'שדרות הארזים 4'},{city:'גבעתיים'},{city:''},{status:'delivery'}]){
    assert.equal(locate({...branch,...changed},reviewed),undefined,JSON.stringify(changed));
  }

  const coordinateSource='https://example.test/existing-coordinate';
  const alreadyMapped=locate({...branch,...origin,coordinateSource},reviewed);
  assert.equal(alreadyMapped?.coordinateSource,coordinateSource);
  assert.equal(alreadyMapped.city,branch.city);
  assert.equal(alreadyMapped.address,branch.address);
  assert.equal(alreadyMapped.distanceKm,0);
});

test('reviewed branch points are unique, sourced and belong to unmapped physical branches',()=>{
  assert.ok(additionalReviewedBranches.length>0);
  const catalog=new Map(branches.stores.map(branch=>[branch.id,branch]));
  const reviewedIds=new Set();
  const chainPoints=new Map();
  for(const [id,location] of additionalReviewedBranches){
    assert.ok(!reviewedIds.has(id),id+' is repeated');
    reviewedIds.add(id);
    const branch=catalog.get(id);
    assert.equal(branch?.status,'physical',id);
    if(location.replacesCoordinate){
      assert.deepEqual(location.replacesCoordinate,{lat:branch.lat,lon:branch.lon,source:branch.coordinateSource},id);
      assert.ok(branch.coordinateSource&&validGeoPoint(branch.lat,branch.lon),id+' has no point to replace');
      assert.notDeepEqual([location.lat,location.lon],[branch.lat,branch.lon],id+' point is unchanged');
    }else{
      assert.ok(!(branch.coordinateSource&&validGeoPoint(branch.lat,branch.lon)),id+' is already mapped');
    }
    assert.ok(cityKey(location.city),id+' has no city');
    const catalogCity=cityKey(branch.city);
    const targetCity=cityKey(location.city);
    if(Object.hasOwn(location,'sourceCity')){
      const sourceCity=cityKey(location.sourceCity);
      assert.ok(sourceCity,id+' has no source city');
      assert.equal(sourceCity,catalogCity,id);
      assert.notEqual(targetCity,catalogCity,id+' does not need a city correction');
    }else if(catalogCity){
      assert.equal(targetCity,catalogCity,id);
    }
    assert.ok(location.address.trim(),id+' has no address');
    assert.equal(location.address,location.address.trim(),id);
    assert.ok(location.sourceName?.trim(),id+' has no source name');
    assert.equal(location.sourceName,branch.name,id);
    assert.equal(location.sourceAddress,branch.address,id);
    assert.ok(validGeoPoint(location.lat,location.lon),id+' has an invalid point');
    assert.equal(new URL(location.coordinateSource).protocol,'https:',id);
    assert.equal(new URL(location.locationSourceUrl).protocol,'https:',id);

    const point=JSON.stringify([branch.chainId,location.lat,location.lon]);
    assert.ok(!chainPoints.has(point),id+' duplicates the coordinates of '+chainPoints.get(point));
    chainPoints.set(point,id);
  }
});

test('reviewed map points resolve corroborated physical branches',()=>{
  const locations=[
    ['cerberus:doralon|2|823','קריית אתא','דרך חיפה 52',32.806367,35.074341],
    ['bina:kingstore|0|5','קלנסווה','כביש 5614',32.2924625,34.9837969],
    ['bina:kingstore|0|338','נצרת','רחוב 7090',32.7148851,35.2947274],
    ['cerberus:ramilevi|1|66','מגדל העמק','דרך העמק 1',32.6927024,35.2300632],
    ['cerberus:ramilevi|1|27','באר שבע','מתחם מול 7, רחוב הע״ל',31.2329007,34.7971242],
    ['netivhesed:netivhesed|2|36','מודיעין עילית','רבי שמעון בר יוחאי 35',31.9373895,35.0441895],
  ];
  for(const [id,city,address,lat,lon] of locations){
    const origin={lat,lon};
    const opts={origin,city,radiusKm:1,reviewedLocations:true};
    const branch=branches.stores.find(row=>row.id===id);
    assert.ok(branch,id);
    const match=nearbyStoreMap(branches.stores,[],opts).mapped.find(row=>row.id===id);
    assert.ok(match,id);
    assert.equal(match.city,city);
    assert.equal(match.address,address);
    assert.equal(match.distanceKm,0);
    assert.ok(!nearbyStoreMap([{...branch,address:'כתובת אחרת'}],[],opts).mapped.some(row=>row.id===id));
  }
  const nazareth={origin:{lat:32.7148851,lon:35.2947274},city:'נצרת',radiusKm:1,reviewedLocations:true};
  assert.ok(!nearbyStoreMap(branches.stores,[],nazareth).mapped.some(row=>row.id==='bina:kingstore|0|12'));
});

test('reviewed corrections replace only the known wrong coordinate for that branch',()=>{
  const emekId='laib:victory|1|84';
  const batYamId='laib:victory|1|76';
  const oferId='bina:kingstore|0|12';
  const shops=branches.stores.filter(row=>[emekId,batYamId,oferId].includes(row.id));
  const emek={origin:{lat:32.4004166,lon:34.9000776},radiusKm:1,reviewedLocations:true};
  assert.deepEqual(nearbyStoreMap(shops,[],emek).mapped.map(row=>row.id),[emekId]);

  for(const [id,city,address,lat,lon] of [
    [batYamId,'בת ים','העמל 11',32.0070234,34.7448629],
    [oferId,'נוף הגליל','דרך אריאל שרון 41',32.693727,35.303801],
  ]){
    const branch=shops.find(row=>row.id===id);
    const options={origin:{lat,lon},city,radiusKm:1,reviewedLocations:true};
    const corrected=nearbyStoreMap(shops,[],options).mapped.find(row=>row.id===id);
    assert.ok(corrected,id);
    assert.equal(corrected.address,address);
    assert.equal(corrected.distanceKm,0);
    for(const change of [{name:'סניף אחר'},{address:'כתובת אחרת'},{coordinateSource:'https://example.test/new'},{lat:branch.lat-0.0001},{city:'עיר אחרת'}]){
      const changed={...branch,...change};
      const original={...options,origin:{lat:changed.lat,lon:changed.lon}};
      const result=nearbyStoreMap([changed],[],original).mapped.find(row=>row.id===id);
      assert.equal(result?.coordinateSource,changed.coordinateSource);
      assert.equal(result.address,changed.address);
      assert.equal(result.distanceKm,0);
    }
  }
});

test('nearby map labels the reviewed Al-Rashid street midpoint as approximate',()=>{
  const ids=['bina:kingstore|0|336','bina:kingstore|0|5'];
  const kalanswa=branches.stores.filter(row=>ids.includes(row.id));
  const branch=kalanswa.find(row=>row.id===ids[0]);
  const origin={lat:32.2817098,lon:34.9834599};
  const options={origin,city:'קלנסווה',radiusKm:3};
  const plain=nearbyStoreMap(kalanswa,[],options);
  assert.ok(plain.unmapped.some(row=>row.id===ids[0]));
  const reviewed=nearbyStoreMap(kalanswa,[],{...options,reviewedLocations:true});
  const mini=reviewed.mapped.find(row=>row.id===ids[0]);
  const main=reviewed.mapped.find(row=>row.id===ids[1]);
  assert.equal(mini?.locationPrecision,'approximate');
  assert.equal(mini.verified,false);
  assert.equal(mini.address,'אל-רשיד');
  assert.equal(mini.distanceKm,0);
  assert.ok(main?.verified&&main.distanceKm>1);
  const moved=nearbyStoreMap([{...branch,address:'רחוב אחר'}],[],{...options,reviewedLocations:true});
  assert.equal(moved.mapped.length,0);
  assert.equal(moved.unmapped[0]?.id,ids[0]);
});


test('reviewed aliases resolve to the mapped City Market branch only while their source details match',()=>{
  const canonicalId='bina:citymarketkiryatgat|0|33';
  const aliasId='citymarket:citymarket|1|22';
  const pair=branches.stores.filter(row=>[canonicalId,aliasId].includes(row.id));
  const origin={lat:31.80002,lon:34.78925};
  const options={origin,city:'גדרה',radiusKm:1,reviewedLocations:true};
  const reviewed=nearbyStoreMap(pair,[],options);
  assert.deepEqual(reviewed.mapped.map(row=>row.id),[canonicalId]);
  assert.ok(reviewed.unmapped.every(row=>row.id!==aliasId));
  const alias=pair.find(row=>row.id===aliasId);
  assert.equal(nearbyStoreMap([alias],[],options).unmapped[0]?.id,aliasId);
  const moved=pair.map(row=>row.id===aliasId?{...row,address:'כתובת אחרת'}:row);
  assert.equal(nearbyStoreMap(moved,[],options).unmapped[0]?.id,aliasId);
});

test('urban branch addresses and approximate Yellow sites retain distinct precision',()=>{
  for(const [id,lat,lon,city,approximate] of [
    ['carrefour:carrefour|1|404',32.1862357,34.9044103,'כפר סבא',false],
    ['cerberus:doralon|1|403',32.8232052,34.991732,'חיפה',false],
    ['citymarket:citymarket|1|68',31.901437,34.9762212,'מודיעין-מכבים-רעות',false],
    ['cerberus:paz_bo|1|166',31.6598074,34.6017303,'אשקלון',true],
  ]){
    const branch=branches.stores.find(s=>s.id===id);
    const locate=row=>nearbyStoreMap([row],[],{origin:{lat,lon},city,radiusKm:1,reviewedLocations:true}).mapped.find(s=>s.id===id);
    const pin=locate(branch);
    assert.ok(pin,id);
    assert.equal(pin.verified,!approximate,id);
    assert.equal(pin.locationPrecision==='approximate',approximate,id);
    assert.equal(locate({...branch,name:'סניף שהתחלף'}),undefined,id);
  }
});

