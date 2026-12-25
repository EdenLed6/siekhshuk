import {BodyTooLarge,readBoundedJSON} from './request-json.mjs';
import {publicKiosks} from './public-kiosks.mjs';
import online from '../dist/data/online-stores.json' with {type:'json'};
import {cityKey,distanceKm} from '../dist/compare.mjs';
import {closestForLocality} from './nearby.mjs';
import {inDeliveryArea,readDeliveryPoint} from './delivery.mjs';
import {checkoutPriceIsCurrent,deliveryOptionsFor} from './online-local.mjs';

export function areaGuide(city,point=null) {
  const kioskDirectory=publicKiosks();
  const {origin,stores}=closestForLocality(city,point);
  const key=cityKey(city || origin?.city);
  const closeKiosks=kioskDirectory.stores.map(store=>{
    const local=Boolean(key)&&cityKey(store.city)===key;
    const km=distanceKm(origin,store);
    return {...store,local,distanceKm:Number.isFinite(km)?km:null};
  }).filter(s=>s.local||(!key||origin?.rural===true)&&s.distanceKm!==null&&s.distanceKm<=25)
    .sort((a,b)=>Number(b.local)-Number(a.local)||(a.distanceKm??Infinity)-(b.distanceKm??Infinity));
  const kiosks=closeKiosks.slice(0,4);
  if(!kiosks.some(s=>s.status==='menu-permission-review')){
    const nearestMenu=closeKiosks.find(s=>s.status==='menu-permission-review');
    if(nearestMenu)kiosks.push(nearestMenu);
  }
  const options=[...deliveryOptionsFor(city,point)];
  const chains=new Set(options.map(s=>s.chain||s.name));
  const orderPages=new Set(options.map(s=>s.orderUrl).filter(Boolean));
  for(const source of online.stores){
    if(source.pricebookScope==='reference'||!checkoutPriceIsCurrent(source))continue;
    const applicable=point&&source.deliveryArea ? inDeliveryArea(source.deliveryArea,point) : Boolean(key)&&source.cities.some(c=>cityKey(c)===key);
    if(!applicable||chains.has(source.chain)||orderPages.has(source.orderUrl))continue;
    chains.add(source.chain);
    if(source.orderUrl)orderPages.add(source.orderUrl);
    options.push({name:source.chain,orderUrl:source.orderUrl,coverageUrl:source.coverageUrl,
      coverageNote:point&&source.deliveryArea?'הנקודה בתוך מפת השירות שפורסמה.':'פורסם שירות ביישוב. יש לאשר כתובת בהזמנה.'});
  }
  const specialty=s=>/מגשי|מארזי|סלסיל/.test([s.category,s.name].filter(Boolean).join(' '));
  // A chain link in the area guide does not identify the user's serving venue.
  for(const option of options){
    if(/^https:\/\/wolt\.com\//.test(option.orderUrl)){
      option.orderUrl=option.coverageUrl='https://wolt.com/he/isr';
    }
  }
  options.sort((a,b)=>Number(specialty(a))-Number(specialty(b)));
  return {city:city||origin?.city||'',rural:origin?.rural===true,approximate:origin?.approximate===true,stores,kiosks,deliveryOptions:options,checkedAt:kioskDirectory.checkedAt};
}

export async function areaServicesAPI(request) {
  if(request.method!=='POST')return Response.json({error:'method'},{status:405});
  let args;
  try{args=await readBoundedJSON(request,4096);}catch(error){return Response.json({error:error instanceof BodyTooLarge?'size':'request'},{status:error instanceof BodyTooLarge?413:400,headers:{'Cache-Control':'private, no-store'}});}
  if (!args||typeof args!=='object'||typeof args.city!=='string'||args.city.length>80)return Response.json({error:'city'},{status:400});
  const params=new URLSearchParams();
  for(const name of ['lat','lon'])if(args[name]!=null)params.set(name,String(args[name]));
  let point;
  try{point=readDeliveryPoint(params);}catch{return Response.json({error:'point'},{status:400});}
  if(!args.city.trim()&&!point)return Response.json({error:'area'},{status:400});
  return Response.json(areaGuide(args.city.trim(),point),{headers:{'Cache-Control':'private, no-store'}});
}
