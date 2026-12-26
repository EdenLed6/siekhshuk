import {cityKey,distanceKm} from './compare.mjs';
import {displayName as englishName,displayCity as englishCity} from './english-data.mjs';
import {storeLabels} from './locale.mjs';
import {validGeoPoint} from './location.mjs';
import {reviewedBranches,reviewedBusinesses,withReviewedAddress} from './reviewed-store-locations.mjs';
import {reviewedDuplicateBranches} from './reviewed-branch-location-data.mjs';
export const storeMapId=id=>String(id??'').replaceAll('/','|');

// Keep search independent of the language of the page and of action labels.
export function storeSearchText(store){
  const {chain,name,yellow}=storeLabels(store);
  const fields=[chain,name,store.address].filter(Boolean);
  const aliases=[yellow?'Yellow ילו':'',/^AM[: -]?PM$/i.test(chain)?'AMPM AM:PM AM-PM':''];
  return [store.chain,store.name,...fields,...fields.map(englishName),store.city,store.city&&englishCity(store.city),...aliases]
    .filter(Boolean).join(' ').toLowerCase().replace(/\s+/g,' ');
}

// Check adjacent cells too so markers that straddle a grid edge do not overlap.
export function groupStorePins(stores,project){
  const cells=new Map(),groups=[],size=38;
  for(const store of stores){
    const point=project(store);
    const x=Math.floor(point.x/size),y=Math.floor(point.y/size);
    let owner;
    for(let i=x-1;i<=x+1&&!owner;i++)for(let j=y-1;j<=y+1&&!owner;j++){
      const candidate=cells.get(i+','+j);
      if(candidate&&Math.abs(candidate.point.x-point.x)<size&&Math.abs(candidate.point.y-point.y)<size)owner=candidate;
    }
    if(!owner){
      owner={point,stores:[]};
      cells.set(x+','+y,owner);
      groups.push(owner.stores);
    }
    owner.stores.push(store);
  }
  return groups;
}

export function labelStoreMarker(node,...parts){
  node.setAttribute('role','button');
  node.setAttribute('aria-label',parts.filter(Boolean).join(' · '));
}
export function reservePriceLabel(accepted,point,width){
  if(accepted.some(p=>Math.abs(p.x-point.x)<(p.width+width)/2+4&&Math.abs(p.y-point.y)<32))return false;
  accepted.push({x:point.x,y:point.y,width});
  return true;
}
export function mapCoverage(rows=[],locations=[]){
  const status=new Map(locations.map(s=>[storeMapId(s.id),'none']));
  for(const row of rows){
    if(!row?.store?.id)continue;
    status.set(storeMapId(row.store.id),row.complete?'full':row.matched>0?'partial':'none');
  }
  return status;
}
const hasStorePoint=store=>(store.verified||store.locationPrecision==='approximate'&&store.coordinateSource)&&validGeoPoint(store.lat,store.lon);

// Directory membership is independent of price availability. Locations require reviewed evidence.
export function nearbyStoreMap(branches,localStores,{origin,city='',radiusKm=5,coverage=new Map(),reviewedLocations=false}={}){
  const radius=Number(radiusKm);
  const hasOrigin=validGeoPoint(origin?.lat,origin?.lon);
  if((!hasOrigin&&(!reviewedLocations||origin!=null||!cityKey(city)))||!Number.isFinite(radius)||radius<1||radius>50)return {mapped:[],unmapped:[]};
  const mapped=[],unmapped=[],seen=new Set();
  const key=cityKey(city);
  const physical=branches.filter(s=>s.status==='physical');
  const keyFor=s=>[cityKey(s.city),cityKey(s.chain||s.name),cityKey(s.address)].join('|');
  const byAddress=reviewedLocations?new Map(reviewedBusinesses.map(s=>[keyFor(s),s])):null;
  const branchLocations=physical.map(s=>{
    const byId=reviewedLocations&&reviewedBranches.get(storeMapId(s.id));
    // Strictly matched additions never replace an incoming coordinate or a town-only address lookup.
    const strictMatch=!byId?.sourceChain||(hasOrigin&&s.chain===byId.sourceChain&&s.city===byId.city&&
      s.lat==null&&s.lon==null&&!s.coordinateSource);
    const matchesIdentity=byId&&strictMatch&&(!byId.sourceName||(s.name===byId.sourceName&&s.address===byId.sourceAddress));
    const reviewedBranch=matchesIdentity?byId:null;
    const evidence=reviewedBranch||(byAddress&&byAddress.get(keyFor(s)));
    const branchCity=cityKey(s.city);
    const correctedCity=reviewedBranch?.sourceName&&reviewedBranch.sourceCity&&
      branchCity===cityKey(reviewedBranch.sourceCity);
    const missingCity=!branchCity&&reviewedBranch&&!reviewedBranch.sourceCity;
    const matchesCity=evidence&&(branchCity===cityKey(evidence.city)||missingCity||correctedCity);
    const previous=reviewedBranch?.replacesCoordinate;
    const matchesOldPoint=previous&&s.lat===previous.lat&&s.lon===previous.lon&&s.coordinateSource===previous.source;
    const addLocation=matchesCity&&(matchesOldPoint||!s.coordinateSource||!validGeoPoint(s.lat,s.lon));
    const row=addLocation?{...s,city:evidence.city,cityCode:correctedCity?null:s.cityCode,address:evidence.address,lat:evidence.lat,lon:evidence.lon,
      coordinateSource:evidence.coordinateSource||evidence.coordinateSourceUrl,locationSourceUrl:evidence.locationSourceUrl,
      locationPrecision:evidence.locationPrecision}:reviewedLocations?withReviewedAddress(s):s;
    return {...row,verified:!!row.coordinateSource&&row.locationPrecision!=='approximate'};
  });
  const locatedBranches=reviewedLocations?new Set(branchLocations.filter(hasStorePoint).map(s=>storeMapId(s.id))):null;
  const existing=reviewedLocations?new Set([...branchLocations,...localStores].map(keyFor)):null;
  const supplemental=reviewedLocations?reviewedBusinesses.filter(s=>!existing.has(keyFor(s))):[];
  const candidates=[...branchLocations,
    ...[...localStores,...supplemental].map(s=>({...s,verified:!!s.coordinateSourceUrl,independent:true}))];
  for(const s of candidates){
    const id=storeMapId(s.id);
    if(!id||seen.has(id))continue;
    const duplicate=reviewedLocations&&reviewedDuplicateBranches.get(id);
    if(duplicate&&locatedBranches.has(duplicate.canonicalId)&&s.name===duplicate.sourceName&&
      s.address===duplicate.sourceAddress&&cityKey(s.city)===cityKey(duplicate.sourceCity))continue;
    seen.add(id);
    const status=coverage.get(id)||(s.independent?'none':'unchecked');
    const record={...s,id,priceStatus:status};
    if(hasStorePoint(s)){
      if(!hasOrigin)continue;
      const km=distanceKm(origin,s);
      if(km<=radius)mapped.push({...record,distanceKm:km});
    }else if(key&&cityKey(s.city)===key)unmapped.push(record);
  }
  mapped.sort((a,b)=>a.distanceKm-b.distanceKm||a.id.localeCompare(b.id));
  // Two directories describe the same shop at this address. Keep price identities separate.
  if(reviewedLocations){
    const matches=s=>s.name==='סופר יודה כיכר רבין'&&s.address==='פרישמן 77'&&cityKey(s.city)===cityKey('תל אביב')&&s.verified;
    const store=mapped.find(s=>s.id==='cerberus:yuda_ho|1|217'&&matches(s));
    const duplicate=store?mapped.findIndex(s=>s.id==='cerberus:freshmarket|1|330'&&matches(s)&&distanceKm(store,s)<0.002):-1;
    if(duplicate>=0)mapped.splice(duplicate,1);
  }
  unmapped.sort((a,b)=>String(a.name).localeCompare(String(b.name),'he'));
  return {mapped,unmapped};
}
