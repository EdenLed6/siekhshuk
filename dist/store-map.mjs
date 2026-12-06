import {cityKey,distanceKm} from './compare.mjs';
import {validGeoPoint} from './location.mjs';
export const storeMapId=id=>String(id??'').replaceAll('/','|');
export function mapCoverage(rows=[],locations=[]){
  const status=new Map(locations.map(s=>[storeMapId(s.id),'none']));
  for(const row of rows){
    if(!row?.store?.id)continue;
    status.set(storeMapId(row.store.id),row.complete?'full':row.matched>0?'partial':'none');
  }
  return status;
}
// Directory membership is independent of price availability. Never infer coordinates.
export function nearbyStoreMap(branches,localStores,{origin,city='',radiusKm=5,coverage=new Map()}={}){
  const radius=Number(radiusKm);
  if(!validGeoPoint(origin?.lat,origin?.lon)||!Number.isFinite(radius)||radius<1||radius>50)return {mapped:[],unmapped:[]};
  const mapped=[],unmapped=[],seen=new Set();
  const key=cityKey(city);
  const candidates=[...branches.filter(s=>s.status==='physical').map(s=>({...s,verified:!!s.coordinateSource})),
    ...localStores.map(s=>({...s,verified:!!s.coordinateSourceUrl,independent:true}))];
  for(const s of candidates){
    const id=storeMapId(s.id);
    if(!id||seen.has(id))continue;
    seen.add(id);
    const status=coverage.get(id)||(s.independent?'none':'unchecked');
    const record={...s,id,priceStatus:status};
    if(s.verified&&validGeoPoint(s.lat,s.lon)){
      const km=distanceKm(origin,s);
      if(km<=radius)mapped.push({...record,distanceKm:km});
    }else if(key&&cityKey(s.city)===key)unmapped.push(record);
  }
  mapped.sort((a,b)=>a.distanceKm-b.distanceKm||a.id.localeCompare(b.id));
  unmapped.sort((a,b)=>String(a.name).localeCompare(String(b.name),'he'));
  return {mapped,unmapped};
}
