import online from '../dist/data/online-stores.json' with {type:'json'};
import local from '../dist/data/online-local.json' with {type:'json'};
import {isGroceryDeliveryProvider} from '../dist/online.mjs';
import {checkoutPriceIsCurrent,publishedDeliveryTerms} from './online-local.mjs';

function orderSite(value){
  try{const url=new URL(value);return url.protocol==='https:'&&!url.username&&!url.password?url:null;}catch{return null;}
}
// A directory of retailer websites is not an address-confirmed delivery offer.
export function onlineDirectory(config=online,providers=local.providers,now=Date.now()){
  const groups=new Map();
  for(const source of [...config.stores,...providers]){
    if(!isGroceryDeliveryProvider(source))continue;
    const url=orderSite(source.orderUrl);if(!url)continue;
    const key=url.hostname.replace(/^www\./,'');
    const wolt=key==='wolt.com';
    const checkout=source.pricebookScope==='checkout-snapshot';
    const group=groups.get(key)||{
      id:key,name:source.chain||source.name,orderUrl:wolt?'https://wolt.com/he/isr':url.href,
      coverageUrl:wolt?'https://wolt.com/he/isr':orderSite(source.coverageUrl)?.href||url.href,
      cities:[],pricebookCities:[],pricebookCount:0,referenceOnly:false,coverageCheckedAt:null,
      publishedDeliveryFeeAgorot:null,publishedMinimumAgorot:null,deliveryTermsCheckedAt:null,deliveryTermsUrl:null,cityFees:{}
    };
    // Direct checkout data without permission is never used for price coverage.
    if(!checkout||checkoutPriceIsCurrent(source,now)){
      for(const city of source.cities||[])if(typeof city==='string'&&city)group.cities.push(city);
      if(source.verifiedAt&&(!group.coverageCheckedAt||source.verifiedAt<group.coverageCheckedAt))group.coverageCheckedAt=source.verifiedAt;
    }
    if(source.pricebookScope==='reference')group.referenceOnly=true;
    else if(source.pricebookScope&&source.pricebookScope!=='unpriced'&&(!checkout||checkoutPriceIsCurrent(source,now))&&Object.keys(source.prices||{}).length){
      group.pricebookCount++;
      group.pricebookCities.push(...(source.cities||[]));
    }
    const terms=publishedDeliveryTerms(source);
    if(Number.isSafeInteger(terms.publishedDeliveryFeeAgorot)||Number.isSafeInteger(terms.publishedMinimumAgorot)||terms.publishedDeliveryFeeRangeAgorot)Object.assign(group,terms);
    else if(!checkout&&source.pricebookScope!=='reference'){
      if(Number.isSafeInteger(source.standardFeeAgorot))group.publishedDeliveryFeeAgorot=source.standardFeeAgorot;
      if(Number.isSafeInteger(source.minimumAgorot))group.publishedMinimumAgorot=source.minimumAgorot;
      if(Number.isSafeInteger(source.standardFeeAgorot)||Number.isSafeInteger(source.minimumAgorot)){
        group.deliveryTermsCheckedAt=source.verifiedAt||null;group.deliveryTermsUrl=orderSite(source.coverageUrl)?.href||url.href;
      }
      for(const [city,fee] of Object.entries(source.feesByCity||{}))if(Number.isSafeInteger(fee)&&fee>=0)group.cityFees[city]=fee;
    }
    groups.set(key,group);
  }
  return [...groups.values()].map(g=>({...g,cities:[...new Set(g.cities)].sort(),pricebookCities:[...new Set(g.pricebookCities)].sort()})).sort((a,b)=>a.name.localeCompare(b.name,'he'));
}
export function onlineDirectoryAPI(request){
  if(request.method!=='GET')return Response.json({error:'method'},{status:405});
  return Response.json({stores:onlineDirectory()},{headers:{'Cache-Control':'no-store'}});
}
