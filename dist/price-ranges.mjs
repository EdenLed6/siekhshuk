import {localTime} from './price-health.mjs';

const catalogScope='סניפים פיזיים מדווחים ברחבי הארץ';
let catalog, inFlight;

export function proof(store,code,date) {
  if (!store || !code) return null;
  const [chain,subChain,branch]=store.split('|');
  const url=new URL('https://www.over.org.il/api/prices/table/prices_market');
  url.search=new URLSearchParams({chain,sub_chain_id:subChain,store_id:branch,item_code:code,...(date?{date}:{current:'true'})});
  return url.href;
}

// Pricebooks use Israeli calendar dates. Share one conversion across a full index scan.
let lastMinute,publicationDay;
export function recentEstimateDate(date,now=new Date()) {
  if (typeof date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const value=Date.parse(date+'T00:00:00Z');
  if (!Number.isFinite(value) || new Date(value).toISOString().slice(0,10)!==date) return false;
  const minute=Math.floor(now.getTime()/60000);
  if(!Number.isFinite(minute))return false;
  if(minute!==lastMinute){
    publicationDay=Date.parse(localTime(now).day+'T00:00:00Z');
    lastMinute=minute;
  }
  return value<=publicationDay && value>=publicationDay-29*86400000;
}

function retailRange(retail,key,id,now){
  const row=retail?.rows?.[key];
  if(!Array.isArray(row))return null;
  const [minAgorot,maxAgorot,branchCount,low,high,oldest,newest]=row;
  const asOf=retail.dates[oldest],latestAsOf=retail.dates[newest];
  if(!recentEstimateDate(asOf,now)||!recentEstimateDate(latestAsOf,now))return null;
  return {id,channel:retail.online?'online':'physical',unit:'package',minAgorot,maxAgorot,branchCount,asOf,latestAsOf,
    minStoreId:retail.stores[low],maxStoreId:retail.stores[high],dataMode:'snapshot',
    sourceUrl:retail.sources[low],maxSourceUrl:retail.sources[high],retail:true,
    scope:retail.online?'מחירוני אונליין לפני משלוח':'מחירוני סניפים שמורים'};
}

function nationalRange(index,key,id,now){
  const row=index.rows?.[key];
  if (!Array.isArray(row)||!Array.isArray(index.dates)||!Array.isArray(index.stores)) return null;
  const [minAgorot,maxAgorot,branchCount,oldest,newest,chainCount,low,high,lowCode,highCode]=row;
  if(![oldest,newest,low,high,chainCount].every(Number.isSafeInteger)||chainCount<=0||branchCount<chainCount||
    !recentEstimateDate(index.dates[oldest],now)||!recentEstimateDate(index.dates[newest],now))return null;
  const lowStore=index.stores[low], highStore=index.stores[high];
  if(![lowStore,highStore].every(s=>typeof s==='string'&&/^[^|]+\|[^|]+\|[^|]+$/.test(s)))return null;
  const online=lowStore===index.onlineStoreId && highStore===index.onlineStoreId;
  if(!online&&[lowStore,highStore].includes(index.onlineStoreId))return null;
  return {id,channel:online?'online':'physical',unit:key.startsWith('produce:')?'kg':'package',minAgorot,maxAgorot,branchCount,chainCount,
    asOf:index.dates[oldest],latestAsOf:index.dates[newest],scope:online?'מחירון שופרסל אונליין לפני דמי משלוח':catalogScope,dataMode:'snapshot',
    sourceUrl:online?index.onlineSourceUrl:proof(lowStore,lowCode||key),maxSourceUrl:online?index.onlineSourceUrl:proof(highStore,highCode||key),
    minStoreId:lowStore,maxStoreId:highStore};
}

export function validRange(r,now=new Date()){
  if(!r||!Number.isSafeInteger(r.minAgorot)||!Number.isSafeInteger(r.maxAgorot)||r.minAgorot<=0||
    r.minAgorot>r.maxAgorot||!(r.combined||Number.isSafeInteger(r.branchCount)&&r.branchCount>0)||
    r.asOf>r.latestAsOf||!recentEstimateDate(r.asOf,now)||!recentEstimateDate(r.latestAsOf,now))return false;
  return [r.sourceUrl,r.maxSourceUrl].every(s=>typeof s==='string'&&s.startsWith('https://')&&URL.canParse(s));
}

export function decodePriceRange(index,id,now=new Date()){
  if(!index||typeof id!=='string')return null;
  const key=id.startsWith('produce:')?id:id.replace(/^0+(?=\d)/,'');
  const candidates=[nationalRange(index,key,id,now),retailRange(index.retail,key,id,now),retailRange(index.online,key,id,now)]
    .filter(r=>validRange(r,now));
  const withdrawn=index.retail?.withdrawn?.[key];
  if(!withdrawn&&candidates.length<2)return candidates[0]||null;
  const points=[];
  for(const r of candidates)for(const high of [false,true]){
    const store=high?r.maxStoreId:r.minStoreId;
    if(!r.retail&&withdrawn?.includes(store))continue;
    const superseded=!r.retail&&r.channel==='physical'&&index.retail?.stores?.includes(store)&&
      index.retail.dates[index.retail.stores.indexOf(store)]>r.latestAsOf&&candidates.some(x=>x.channel==='physical'&&x.retail);
    if(!superseded)points.push({r,store,amount:high?r.maxAgorot:r.minAgorot,url:high?r.maxSourceUrl:r.sourceUrl});
  }
  if(!points.length)return null;
  points.sort((a,b)=>a.amount-b.amount);
  const low=points[0],high=points.at(-1);
  const physical=points.find(p=>p.r.channel==='physical');
  const channel=physical&&points.some(p=>p.r.channel==='online')?'mixed':low.r.channel;
  return {id,unit:'package',channel,combined:true,physicalMin:physical?.amount,
    minAgorot:low.amount,maxAgorot:high.amount,sourceUrl:low.url,maxSourceUrl:high.url,
    lowChannel:low.r.channel,highChannel:high.r.channel,minStoreId:low.store,maxStoreId:high.store,
    asOf:points.map(p=>p.r.asOf).sort()[0],latestAsOf:points.map(p=>p.r.latestAsOf).sort().at(-1),
    dataMode:'snapshot',scope:channel==='mixed'?'סניפים ואונליין לפני משלוח':channel==='online'?'אונליין לפני משלוח':catalogScope};
}

export async function loadPriceRanges(fetcher=fetch) {
  if (catalog) return catalog;
  if (!inFlight) inFlight=fetcher('/data/price-ranges.json').then(async response=>{
    if (!response.ok) throw Error('Price range source unavailable');
    const payload=await response.json();
    if (!Array.isArray(payload.stores)||!Array.isArray(payload.dates)||!payload.rows) throw Error('Invalid price ranges');
    catalog=payload;
    return catalog;
  }).finally(()=>{inFlight=null;});
  return inFlight;
}

export function getSavedRange(id) {return decodePriceRange(catalog,id);}
