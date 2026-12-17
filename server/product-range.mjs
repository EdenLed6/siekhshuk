import samples from '../dist/data/price-ranges.json' with {type:'json'};
import retailerBooks from './retailer-pricebooks.json' with {type:'json'};
import {decodePriceRange,recentEstimateDate} from '../dist/price-ranges.mjs';
import {branchById} from './nearby.mjs';
import {packagedGtin} from './catalog.mjs';

const source='https://www.over.org.il/api/prices/table/prices_market';
const fields='chain,sub_chain_id,store_id,item_code_bare,item_price,is_weighted,item_status,is_current,as_of';
const liveCache=new Map();
const json=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});

export function observedRange(id,rows,now=new Date()) {
  const code=id.replace(/^0+(?=\d)/,''), branches=new Map(), conflicts=new Set();
  for (const r of rows) {
    const sid=[r.chain,r.sub_chain_id,r.store_id].join('|'), store=branchById.get(sid);
    const cutoff=retailerBooks.stores[sid]?.withheld?.[code];
    if ((cutoff && !(r.as_of>cutoff)) || !store || store.status!=='physical' || store.retainedAsOf || conflicts.has(sid) ||
        String(r.item_code_bare).replace(/^0+(?=\d)/,'')!==code ||
        ![true,'true',1,'1'].includes(r.is_current) || !recentEstimateDate(r.as_of,now)) continue;
    const amount=Number(r.item_price), cents=Math.round(amount*100);
    if (String(r.is_weighted)!=='0' || String(r.item_status||'').trim()==='0' || r.item_status===0 || !Number.isSafeInteger(cents) || cents<1 || Math.abs(amount*100-cents)>0.000001) {
      branches.delete(sid);conflicts.add(sid);continue;
    }
    const old=branches.get(sid);
    if (old && old.cents!==cents) {branches.delete(sid);conflicts.add(sid);continue;}
    if (!old || r.as_of<old.date) branches.set(sid,{sid,chain:r.chain,cents,date:r.as_of});
  }
  if (!branches.size) return null;
  const quotes=[...branches.values()].sort((a,b)=>a.cents-b.cents || a.sid.localeCompare(b.sid));
  const dates=quotes.map(q=>q.date).sort(), low=quotes[0], high=quotes.at(-1);
  const proof=q=>{
    const [chain,sub_chain_id,store_id]=q.sid.split('|');
    return source+'?'+new URLSearchParams({chain,sub_chain_id,store_id,item_code:code,current:'true'});
  };
  return {id,channel:'physical',unit:'package',minAgorot:low.cents,maxAgorot:high.cents,branchCount:quotes.length,chainCount:new Set(quotes.map(q=>q.chain)).size,
    asOf:dates[0],latestAsOf:dates.at(-1),scope:'סניפים פיזיים מדווחים ברחבי הארץ',sourceUrl:proof(low),maxSourceUrl:proof(high),
    minStoreId:low.sid,maxStoreId:high.sid,dataMode:'live'};
}

async function readPage(url,fetcher,budget) {
  for(;;){
    const remaining=budget.deadline-Date.now();
    if(remaining<=0)throw Error('Source timeout');
    const signal=AbortSignal.timeout(budget.retried?remaining:Math.min(8000,remaining));
    let response;
    try {
      response=await fetcher(url,{headers:{Accept:'application/json'},signal});
      if(response.ok)return await response.json();
    } catch(error) {
      const transient=error instanceof TypeError || error?.name==='TimeoutError' || error?.retryable===true;
      if(!transient || budget.retried)throw error;
      budget.retried=true;
      continue;
    }
    await response.body?.cancel();
    if(budget.retried || response.headers.has('Retry-After') ||
       ![408,500,502,503,504].includes(response.status))throw Error('Source unavailable');
    budget.retried=true;
  }
}

export async function productRangeAPI(request,fetcher=fetch) {
  if (request.method!=='GET') return json({error:'method'},405);
  const id=new URL(request.url).searchParams.get('id')||'', weighted=/^produce:[a-z][a-z0-9-]{0,50}$/.test(id);
  if (!weighted&&!packagedGtin(id)) return json({error:'invalid_product'},400);
  const saved=decodePriceRange(samples,id);
  if (saved) return json(saved);
  if (weighted) return json({id,range:null,reason:'no_verified_observations'});
  const key=id.replace(/^0+(?=\d)/,''), hit=liveCache.get(key);
  if (hit && Date.now()<hit.until) return json({...hit.value,id});
  try {
    const rows=[];let finished=false;
    // Share one retry and the original deadline across all pages of this lookup.
    const budget={deadline:Date.now()+13000,retried:false};
    for (let page=0;page<5;page++) {
      const url=new URL(source);
      url.search=new URLSearchParams({item_code:key,current:'true',columns:fields,order:'chain,sub_chain_id,store_id',limit:'1000',offset:String(1000*page)});
      const payload=await readPage(url,fetcher,budget);
      if (!Array.isArray(payload?.rows)||typeof payload.has_more!=='boolean') throw Error('Malformed source response');
      rows.push(...payload.rows);
      if (!payload.has_more) {finished=true;break;}
    }
    if (!finished) throw Error('Partial result');
    const value=observedRange(id,rows) || {id,range:null,reason:'no_verified_observations'};
    if (liveCache.size>256) liveCache.delete(liveCache.keys().next().value);
    liveCache.set(key,{value,until:Date.now()+300000});
    return json(value);
  } catch {return json({id,range:null,reason:'source_unavailable'},503);}
}
