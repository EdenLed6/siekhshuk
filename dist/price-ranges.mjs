const catalogScope='סניפים פיזיים מדווחים ברחבי הארץ';
let catalog, inFlight;

function proof(store,code) {
  if (!store || !code) return null;
  const [chain,subChain,branch]=store.split('|');
  const url=new URL('https://www.over.org.il/api/prices/table/prices_market');
  url.search=new URLSearchParams({chain,sub_chain_id:subChain,store_id:branch,item_code:code,current:'true'});
  return url.href;
}

export function recentEstimateDate(date,now=new Date()) {
  if (typeof date!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const value=Date.parse(date+'T00:00:00Z');
  if (!Number.isFinite(value) || new Date(value).toISOString().slice(0,10)!==date) return false;
  const today=Date.UTC(now.getUTCFullYear(),now.getUTCMonth(),now.getUTCDate());
  return value<=today && value>=today-29*86400000;
}

export function decodePriceRange(index,id,now=new Date()) {
  if (!index || typeof id!=='string') return null;
  const key=id.startsWith('produce:') ? id : id.replace(/^0+(?=\d)/,'');
  const row=index.rows?.[key];
  if (!Array.isArray(row)) return null;
  const [minAgorot,maxAgorot,branchCount,oldest,newest,chainCount,low,high,lowCode,highCode]=row;
  if (!recentEstimateDate(index.dates[oldest],now) || !recentEstimateDate(index.dates[newest],now)) return null;
  const lowStore=index.stores[low], highStore=index.stores[high];
  const online=lowStore===index.onlineStoreId && highStore===index.onlineStoreId;
  return {id,channel:online?'online':'physical',unit:key.startsWith('produce:')?'kg':'package',minAgorot,maxAgorot,branchCount,chainCount,
    asOf:index.dates[oldest],latestAsOf:index.dates[newest],scope:online?'מחירון שופרסל אונליין לפני דמי משלוח':catalogScope,dataMode:'snapshot',
    sourceUrl:online?index.onlineSourceUrl:proof(lowStore,lowCode||key),maxSourceUrl:online?index.onlineSourceUrl:proof(highStore,highCode||key),
    minStoreId:lowStore,maxStoreId:highStore};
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
