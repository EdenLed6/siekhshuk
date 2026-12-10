import retailerBooks from './retailer-pricebooks.json' with {type:'json'};
import observations from '../dist/data/branch-prices.json' with {type:'json'};
import {priceQueries} from './nearby.mjs';
import {choosePhysicalFallback} from './canonical-fallback.mjs';

const codeIndex = new Map(observations.codes.map((id,index)=>[id.replace(/^0+(?=\d)/,''),index]));

function targetIds(stores,batch) {
  if (batch.targetIds) return batch.targetIds;
  if (batch.filters.city) return [...stores.keys()];
  const ids = new Set(batch.filters.store_id.split(','));
  return [...stores.values()].filter(s=>s.chainId===batch.filters.chain && ids.has(s.storeId)).map(s=>s.id);
}

const retailerCodes=new Map(retailerBooks.codes.map((code,index)=>[code,index]));

function retailerPrice(store,code) {
  const book=retailerBooks.stores[store.id], index=retailerCodes.get(code);
  if (!book || index===undefined) return null;
  const pairs=book.prices;
  let low=0, high=pairs.length/2-1;
  while (low<=high) {
    const mid=Math.floor((low+high)/2), value=pairs[mid*2];
    if (value===index) return {amount:pairs[mid*2+1],date:book.asOf,sourceUrl:book.sourceUrl,filename:book.file};
    if (value<index) low=mid+1;
    else high=mid-1;
  }
  return null;
}

function savedPrice(store,code) {
  const offset=codeIndex.get(code), data=observations.stores[store.id];
  if (offset===undefined || !data) return null;
  for (let i=0;i<data.length;i+=3) if (data[i]===offset) return {amount:data[i+1],date:observations.dates[data[i+2]],sourceUrl:observations.sourceUrl+'?'+new URLSearchParams({chain:store.chainId??store.id.split('|')[0],sub_chain_id:store.subChainId??store.id.split('|')[1],store_id:store.storeId??store.id.split('|')[2],item_code:code,date:observations.dates[data[i+2]]})};
  return null;
}

export async function collectPhysical(stores,batches,lookup,market,accept,fetcher) {
  const missing = new Map(), rejected = new Set(), observed=new Set();
  let successful=0, liveFailure=false;
  async function run(batch, retry) {
    const ids=new Set(targetIds(stores,batch));
    try {
      const rows=await market(batch.filters,batch.codes,fetcher);
      for (const row of rows) {
        const id=[row.chain,row.sub_chain_id,row.store_id].join('|');
        if (!ids.has(id)) continue;
        const code=String(row.item_code_bare).replace(/^0+(?=\d)/,'');
        if (lookup.has(code) && batch.codes.includes(code)) {
          observed.add(id+':'+code);accept(stores.get(id),lookup.get(code),row,rejected);
        }
      }
      successful++;
      if (retry) for (const id of ids) for (const code of batch.codes) missing.get(id)?.delete(code);
    } catch {
      if (retry) return;
      liveFailure=true;
      for (const id of ids) {
        if (!missing.has(id)) missing.set(id,new Set());
        for (const code of batch.codes) missing.get(id).add(code);
      }
    }
  }
  async function waves(tasks,retry) {
    for(let i=0;i<tasks.length;i+=3) await Promise.all(tasks.slice(i,i+3).map(t=>run(t,retry)));
  }
  await waves(batches,false);
  // A second indexed view of the same public feed can serve the request during transient failures.
  if (missing.size) {
    const retries=[], cityGroups=new Map(), byGroup=new Map();
    for (const [id,unknown] of missing) {
      const s=stores.get(id),codes=[...unknown].sort(),group=codes.join(',');
      if (!s.chainId || !s.storeId) continue;
      const usedCity=batches.some(b=>b.filters.city && targetIds(stores,b).includes(id));
      if (!usedCity && s.cityCode && s.city) {
        const key=s.city+'|'+group;
        if (!cityGroups.has(key)) cityGroups.set(key,{city:s.city,codes,ids:[]});
        cityGroups.get(key).ids.push(id);
      } else {
        if (!byGroup.has(group)) byGroup.set(group,{codes,stores:[]});
        byGroup.get(group).stores.push(s);
      }
    }
    for (const {city,codes,ids} of cityGroups.values()) for(let i=0;i<codes.length;i+=4) {
      retries.push({filters:{city},codes:codes.slice(i,i+4),targetIds:ids});
    }
    for (const group of byGroup.values()) for (const retry of priceQueries(group.stores,group.codes)) {
      const restricted=group.stores.filter(s=>s.chainId===retry.filters.chain && retry.filters.store_id.split(',').includes(s.storeId));
      retries.push({...retry,targetIds:restricted.map(s=>s.id)});
    }
    await waves(retries.slice(0,9),true);
  }
  const unavailable=new Set();
  const asOf=new Date().toISOString().slice(0,10);
  for (const s of stores.values()) {
    const pending=missing.get(s.id);
    // Original branch-specific retailer files also cover products absent from the aggregate.
    // A rejected observation is never replaced with another price for that item.
    for (const [code,product] of lookup) {
      if (s.prices[product] || observed.has(s.id+':'+code) || rejected.has(s.id+':'+product)) continue;
      const saved=choosePhysicalFallback(s.id,code,retailerPrice(s,code),pending?.has(code) ? savedPrice(s,code) : null,asOf);
      if (!saved) {
        if (pending?.has(code)) unavailable.add(s.id);
        continue;
      }
      s.prices[product]=saved.amount;
      (s.priceDates??={})[product]=saved.date;
      (s.priceModes??={})[product]='snapshot';
      if (saved.sourceUrl) (s.priceSourceUrls??={})[product]=saved.sourceUrl;
      if (saved.filename) s.retailerFilename=saved.filename;
      if (!s.asOf || saved.date<s.asOf) s.asOf=saved.date;
    }
  }
  let savedStores=0, liveStores=0;
  for (const s of stores.values()) {
    const count=Object.keys(s.prices).length;
    if (!count) continue;
    const saved=Object.keys(s.priceModes||{}).length;
    s.dataMode=saved ? (saved===count?'snapshot':'mixed') : 'live';
    if (saved) savedStores++;
    if (count>saved) liveStores++;
  }
  const dataMode=savedStores ? (liveStores?'mixed':'snapshot') : 'live';
  // The UI can still compare verified partial prices while explicitly marking coverage incomplete.
  return {dataMode,unavailable:unavailable.size,known:savedStores+liveStores,sourceDown:liveFailure && !successful && !savedStores};
}
