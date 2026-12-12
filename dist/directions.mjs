import {validGeoPoint} from './location.mjs';
import {cityKey} from './compare.mjs';
import {reviewedBranches} from './reviewed-store-locations.mjs';

// Only the branch destination leaves the site. Google Maps chooses the origin on opening.
export function googleMapsDestination(store){
  if(!store || (store.channel && store.channel!=='physical') ||
      (store.status && !['physical','directory-only','catalog-unmatched'].includes(store.status)))return null;
  const {lat,lon,locationPrecision}=store;
  const name=String(store.name||store.chain||'').trim();
  const address=String(store.address||'').trim(),city=String(store.city||'').trim();
  if(locationPrecision && !['approximate','exact'].includes(locationPrecision))return null;
  if(locationPrecision==='approximate' && (!address || cityKey(address)===cityKey(city)))return null;
  let kind, url;
  if(lat!=null || lon!=null){
    if(!validGeoPoint(lat,lon) || !(store.coordinateSource || store.coordinateSourceUrl))return null;
    const old=reviewedBranches.get(String(store.id||'').replaceAll('/','|'))?.replacesCoordinate;
    if(old && lat===old.lat && lon===old.lon)return null;
    kind=locationPrecision==='approximate'?'approximate':'directions';
    url=new URL('https://www.google.com/maps/dir/?api=1');
    url.searchParams.set('destination',lat+','+lon);
    if(kind==='directions')url.searchParams.set('dir_action','navigate');
  }else{
    if(!name || !city || city==='0' || !/\p{L}/u.test(address) || (!store.reviewedAddress && !/[1-9]/.test(address)))return null;
    kind='search';
    url=new URL('https://www.google.com/maps/search/?api=1');
    const label=store.reviewedAddress && store.chain ? store.chain+' '+name : name;
    url.searchParams.set('query',[label,address,city,'ישראל'].join(', '));
  }
  return url.href.length<=2048?{kind,href:url.href}:null;
}
