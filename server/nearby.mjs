import settlements from '../dist/data/places/settlements.json' with {type:'json'};
import {registeredAnchor,validGeoPoint} from '../dist/location.mjs';
import directory from '../dist/data/branches.json' with {type:'json'};
import {mappedBranches} from '../dist/physical-scope.mjs';

export const branchById = new Map(directory.stores.map(store => [store.id,store]));
export const branchCoverage = directory.coverage;
export const directoryDate = directory.asOf;

export function closestForLocality(city,point,limit=3) {
  if(point&&!validGeoPoint(point.lat,point.lon))return {origin:null,stores:[]};
  const center=registeredAnchor(settlements,city);
  const origin=validGeoPoint(point?.lat,point?.lon)
    ? {lat:point.lat,lon:point.lon,city,approximate:false}
    : center ? {...center,approximate:true} : null;
  const stores=origin?mappedBranches(directory.stores,origin,'nearest').slice(0,limit):[];
  return {origin,stores};
}

export function radiusSelection(params,includeStore) {
  const mode=params.get('searchMode') || 'radius';
  const hasPosition=params.has('lat')||params.has('lon');
  const supplied=hasPosition||params.has('radiusKm')||params.has('searchMode');
  if(!supplied || (mode==='city'&&!hasPosition&&!params.has('radiusKm')))return null;
  if(!['nearest','radius'].includes(mode))return false;
  if(mode==='nearest'&&params.has('radiusKm'))return false;
  if(mode==='radius'&&!params.get('radiusKm')?.trim())return false;
  const radiusKm=mode==='radius'?Number(params.get('radiusKm')):undefined;
  if(mode==='radius'&&(!Number.isFinite(radiusKm)||radiusKm<0.2||radiusKm>100))return false;
  let origin;
  if(hasPosition){
    if(!params.get('lat')?.trim()||!params.get('lon')?.trim())return false;
    const lat=Number(params.get('lat')),lon=Number(params.get('lon'));
    if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lon)||Math.abs(lon)>180)return false;
    origin={lat,lon};
  }else if(params.has('searchMode')&&params.get('city')?.trim()){
    const anchor=registeredAnchor(settlements,params.get('city'));
    if(anchor)origin={...anchor,approximate:true};
  }
  if(!origin)return false;
  const candidates=includeStore?directory.stores.filter(includeStore):directory.stores;
  return {searchMode:mode,radiusKm,origin,stores:mappedBranches(candidates,origin,mode,radiusKm)};
}

export function priceQueries(stores, codes) {
  // Upstream supports comma-separated equality filters. Never send visitor coordinates.
  const chains = new Map();
  for (const store of stores) {
    if (!chains.has(store.chainId)) chains.set(store.chainId,new Set());
    chains.get(store.chainId).add(store.storeId);
  }
  const batches = [];
  for (const [chain,unique] of chains) {
    const ids = [...unique];
    for (let i=0; i<ids.length; i+=65) {
      const group = ids.slice(i,i+65);
      const perBatch = Math.min(40,Math.floor(800/group.length));
      for (let j=0; j<codes.length; j+=perBatch) {
        batches.push({filters:{chain,store_id:group.join(',')},codes:codes.slice(j,j+perBatch)});
      }
    }
  }
  return batches;
}

export function radiusQueries(stores,codes) {
  const selected = [...stores];
  const ranged = priceQueries(selected,codes);
  const cities = new Map(), loose = [];
  for (const store of selected) {
    if (!store.cityCode || !store.city) {loose.push(store);continue;}
    if (!cities.has(store.cityCode)) cities.set(store.cityCode,{city:store.city,ids:[]});
    cities.get(store.cityCode).ids.push(store.id);
  }
  const local = priceQueries(loose,codes);
  for (const {city,ids} of cities.values()) {
    for (let i=0;i<codes.length;i+=4) local.push({filters:{city},targetIds:ids,codes:codes.slice(i,i+4)});
  }
  return local.length < ranged.length ? local : ranged;
}
