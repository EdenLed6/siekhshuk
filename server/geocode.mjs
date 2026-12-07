import {BodyTooLarge,readBoundedJSON} from './request-json.mjs';
import {houseKey} from '../dist/location.mjs';
// Only submitted complete addresses reach the national register. Coordinates never go to this service.
export async function geocodeAddress(request,fetcher=fetch) {
  const answer=(data,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store'}});
  if(request.method!=='POST')return answer({error:'method'},405);
  let args;
  try {args=await readBoundedJSON(request,4096);} catch(error) {return error instanceof BodyTooLarge ? answer({error:'size'},413) : answer({error:'invalid_address'},400);}
  const {city,street,number}=args || {};
  if (typeof city!=='string'||typeof street!=='string'||typeof number!=='string'||
    !city.trim()||city.length>80||!street.trim()||street.length>100||!/^\d{1,5}(?:[א-תa-zA-Z]|[/-]\d{1,3})?$/.test(number.trim())) return answer({error:'invalid_address'},400);
  const normalize=s=>String(s||'').normalize('NFKC').replace(/[^א-תa-z0-9]/giu,'').toLowerCase();
  const sameCity=(a,b)=>normalize(a).replace(/^תלאביביפו$/,'תלאביב')===normalize(b).replace(/^תלאביביפו$/,'תלאביב');
  const sameStreet=(a,b)=>normalize(a).replace(/^ה/,'')===normalize(b).replace(/^ה/,'');
  const source='https://www.over.org.il/api/nadlan/address';
  const params=new URLSearchParams({city,street,number,stat_area:'false',deals:'false'});
  try {
    const response=await fetcher(source+'?'+params,{headers:{accept:'application/json'},signal:AbortSignal.timeout(11500)});
    if(!response.ok)throw new Error('upstream');
    const data=await response.json();
    if (!Array.isArray(data.data)) throw new Error('invalid_response');
    const unique=new Map();
    for(const record of data.data){
      const identity=record.identity || {};
      const name=identity.settlement?.name || '';
      if(!sameCity(name,city))continue;
      for(const a of identity.addresses || []){
        const house=String(a.house??'')+String(a.suffix??'');
        if(a.point_source!=='address_register'||!sameStreet(a.street,street)||houseKey(house)!==houseKey(number)||
          !Number.isFinite(a.lat)||!Number.isFinite(a.lon)||a.lat<29.35||a.lat>33.5||a.lon<34.15||a.lon>35.94)continue;
        const label=a.street+' '+house+(a.entrance?' · כניסה '+a.entrance:'');
        const key=[label,a.lat.toFixed(4),a.lon.toFixed(4)].join('|');
        unique.set(key,{label,city:name,lat:a.lat,lon:a.lon,source:'מרשם הכתובות · גרסאות לעם'});
      }
    }
    return answer({matches:[...unique.values()].slice(0,12)});
  } catch {return answer({error:'geocoder_unavailable'},503);}
}
