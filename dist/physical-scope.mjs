import {distanceKm} from './compare.mjs';

export const nearestCount=12;
export const radii=[1,2,3,5,10,20,30,50];

export function mappedBranches(stores,point,searchMode,radiusKm) {
  const matches=[];
  for(const store of stores) {
    if(store.status!=='physical'||!store.coordinateSource)continue;
    const distance=distanceKm(point,store);
    if(!Number.isFinite(distance)||(searchMode==='radius'&&distance>radiusKm))continue;
    matches.push({...store,distanceKm:distance});
  }
  matches.sort((a,b)=>a.distanceKm-b.distanceKm||String(a.id).localeCompare(String(b.id)));
  return searchMode==='nearest'?matches.slice(0,nearestCount):matches;
}
