import {distanceKm} from './compare.mjs';
import {comparisonPoints} from './comparison-points.mjs';

export const nearestCount=12;
export const radii=[1,2,3,5,10,20,30,50];

function locatedBranch(store) {
  if(store.coordinateSource)return store;
  const pin=comparisonPoints.get(store.id);
  if(!pin||store.retainedAsOf||store.id!==[store.chainId,store.subChainId,store.storeId].join('|')||
    store.cityCode!==pin.cityCode||store.city!==pin.city||store.name!==pin.sourceName||
    store.address!==pin.sourceAddress)return null;
  const {address,lat,lon,coordinateSource,locationSourceUrl}=pin;
  return {...store,address,lat,lon,coordinateSource,locationSourceUrl};
}

export function mappedBranches(stores,point,searchMode,radiusKm) {
  const matches=[];
  for(const branch of stores) {
    if(branch.status!=='physical')continue;
    const store=locatedBranch(branch);
    if(!store)continue;
    const distance=distanceKm(point,store);
    if(!Number.isFinite(distance)||(searchMode==='radius'&&distance>radiusKm))continue;
    matches.push({...store,distanceKm:distance});
  }
  matches.sort((a,b)=>a.distanceKm-b.distanceKm||String(a.id).localeCompare(String(b.id)));
  return searchMode==='nearest'?matches.slice(0,nearestCount):matches;
}
