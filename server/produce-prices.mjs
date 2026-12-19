import {recentEstimateDate} from '../dist/price-ranges.mjs';
import aliases from './produce-aliases.json' with {type:'json'};
import observations from './produce-observations.json' with {type:'json'};

export const isProduce = id => Object.hasOwn(aliases,id);
const bare = id => String(id).replace(/^0+(?=\d)/,'');
const physicalId = row => [row.chain,row.sub_chain_id,row.store_id].join('|');

export async function collectProduce(stores, ids, market, fetcher, accept,snapshotOnly=false,{online=false}={}) {
  if (!ids.length || !stores.size) return {failed:false};
  const groups=new Map(), offersByProduct=new Map();
  let failures=0;
  if (!snapshotOnly) for (const store of stores.values()) {
    const chain=store.chainId || store.id.split('|')[0];
    if (!groups.has(chain)) groups.set(chain,[]);
    groups.get(chain).push(store);
  }
  const batches=[];
  for (const [chain,branches] of groups) {
    const codes=new Map();
    for (const id of ids) for (const raw of aliases[id]?.[chain] || []) {
      const code=bare(raw);
      codes.set(code,codes.has(code)&&codes.get(code)!==id ? null : id);
    }
    if (!codes.size) continue;
    const branchIds=[...new Set(branches.map(s=>s.storeId || s.id.split('|')[2]))];
    for (let i=0;i<branchIds.length;i+=25) {
      const selected=branchIds.slice(i,i+25);
      const requested=[...codes.keys()];
      for(let j=0;j<requested.length;j+=24) {
        const subset=requested.slice(j,j+24);
        batches.push(async()=>{
          const rows=await market({chain,store_id:selected.join(',')},subset,fetcher);
          for(const row of rows) {
            const store=stores.get(physicalId(row)), code=bare(row.item_code_bare), id=codes.get(code);
            if(!store || !id || row.chain!==chain || !subset.includes(code) || !selected.includes(String(row.store_id)))continue;
            const key=store.id+'|'+id;
            if(!offersByProduct.has(key))offersByProduct.set(key,new Map());
            const candidates=offersByProduct.get(key);
            const quote={id:store.id,prices:{}};
            accept(quote,id,row,new Set());
            const price=quote.prices[id],date=row.as_of;
            if(!price)continue;
            const prior=candidates.get(code);
            if(!prior || date>prior.date)candidates.set(code,{code,date,price});
            else if(date===prior.date && prior.price!==price)prior.conflict=true;
          }
        });
      }
    }
  }
  for (let i=0;i<batches.length;i+=4) {
    const outcomes=await Promise.allSettled(batches.slice(i,i+4).map(run=>run()));
    failures+=outcomes.filter(result=>result.status==='rejected').length;
  }
  for(const store of stores.values()) {
    for(const id of ids) {
      const candidates=offersByProduct.get(store.id+'|'+id);
      if(candidates) {
        const valid=[...candidates.values()].filter(offer=>!offer.conflict);
        valid.sort((a,b)=>b.date.localeCompare(a.date)||a.price-b.price||a.code.localeCompare(b.code));
        const best=valid[0];
        if(best) {
          store.prices[id]=best.price;
          (store.priceDates??={})[id]=best.date;
          (store.priceSourceCodes??={})[id]=best.code;
          if(!store.asOf || best.date<store.asOf)store.asOf=best.date;
        }
        continue;
      }
      if(store.prices[id]||(!snapshotOnly&&!online)||store.retainedAsOf)continue;
      const saved=observations.stores[store.id]?.[id];
      if(!saved || !recentEstimateDate(saved.date) || !Number.isSafeInteger(saved.agorot) || saved.agorot<1)continue;
      store.prices[id]=saved.agorot;
      (store.priceModes??={})[id]='snapshot';
      (store.priceDates??={})[id]=saved.date;
      (store.priceSourceCodes??={})[id]=String(saved.code);
      if(saved.sourceUrl)(store.priceSourceUrls??={})[id]=saved.sourceUrl;
      if(!store.asOf || saved.date<store.asOf)store.asOf=saved.date;
    }
  }
  return {failed:failures>0,allFailed:failures>0&&failures===batches.length};
}

export function resultingMode(stores) {
  let saved=false,live=false;
  for(const store of stores) {
    const ids=Object.keys(store.prices);
    if(!ids.length)continue;
    const count=ids.filter(id=>store.priceModes?.[id]==='snapshot'||store.dataMode==='snapshot'&&!store.priceModes).length;
    store.dataMode=count===0?'live':count===ids.length?'snapshot':'mixed';
    saved ||= count>0;live ||= count<ids.length;
  }
  return saved?(live?'mixed':'snapshot'):'live';
}
