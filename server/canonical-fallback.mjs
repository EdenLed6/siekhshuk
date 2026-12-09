// Resolve only eligible stored fallback observations. An observed or rejected live row
// is filtered by collectPhysical before this function is called.
import {identity,resolvePrice} from './canonical-prices.mjs';
export function choosePhysicalFallback(branch,code,retailer,national,asOf){
 if(typeof code!=='string'||!/^\d{1,14}$/.test(code))return null;
 const common={branch,code:code.padStart(14,'0'),channel:'physical',currency:'ILS',unit:'package',status:'available'};
 if(!identity(common))return null;
 const candidates=[];
 if(retailer)candidates.push({...common,agorot:retailer.amount,date:retailer.date,evidence:{family:'retailer-direct',view:'retailer',url:retailer.sourceUrl,file:retailer.filename}});
 if(national)candidates.push({...common,agorot:national.amount,date:national.date,evidence:{family:'over',view:'national',url:national.sourceUrl}});
 if(!candidates.length)return null;
 const result=resolvePrice(candidates,{asOf,maxAgeDays:30});
 if(result.status!=='available')return null;
 const proof=result.evidence.find(e=>e.view==='retailer')??result.evidence[0];
 return {amount:result.agorot,date:result.date,sourceUrl:proof.url,filename:proof.file};
}
