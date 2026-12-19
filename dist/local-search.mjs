import {cityKey} from './compare.mjs';
import {mappedBranches} from './physical-scope.mjs';
import {proof,recentEstimateDate} from './price-ranges.mjs';
import {skuIdentity} from './catalog-search.mjs';

export function reportUrl(source,first,last){
  if(first!==last||!/^\d{4}-\d{2}-\d{2}$/.test(first)||!URL.canParse(source))return source;
  const url=new URL(source);
  if(url.origin!=='https://www.over.org.il'||url.pathname!=='/api/prices/table/prices_market'||
    url.searchParams.get('current')!=='true'||url.searchParams.has('date'))return source;
  url.searchParams.delete('current');
  url.searchParams.set('date',first);
  return url.href;
}

function usable(amount,date,url,now){
  return Number.isSafeInteger(amount)&&amount>0&&recentEstimateDate(date,now)&&
    typeof url==='string'&&url.startsWith('https://')&&URL.canParse(url);
}

// A view change must not reimport a saved quote superseded by a local check.
const checkedByIndex=new WeakMap();
export function areaPrices(area,branches,index,now=new Date()){
  if(!checkedByIndex.has(index))checkedByIndex.set(index,new Map());
  const checked=checkedByIndex.get(index);
  const physical=branches.filter(s=>s.status==='physical'&&!s.retainedAsOf);
  const point=area.physicalScope==='city'?null:area.position||area.settlementAnchor;
  const selected=area.mode==='online'?[]:point?
    mappedBranches(physical,point,area.physicalScope==='nearest'?'nearest':'radius',area.radiusKm||5):
    physical.filter(s=>area.city&&s.address&&cityKey(s.city)===cityKey(area.city));
  const stores=new Map(selected.map(s=>[s.id,s])),prices=new Map();
  for(const store of selected){
    for(const [code,amount,date,ref] of index.stores[store.id]||[]){
      if(checked.get(code)?.has(store.id))continue;
      const url=ref===-1?proof(store.id,code,date):typeof ref==='number'?index.sources?.[ref]:ref;
      if(!usable(amount,date,url,now))continue;
      if(!prices.has(code))prices.set(code,[]);
      prices.get(code).push({store,amount,date,url,saved:true});
    }
  }
  return {prices,stores,checked,noQuote:new Set()};
}

export function localRows(state,p){
  return !state||p.review==='changed'?[]:state.prices.get(skuIdentity(p.id))||[];
}

// The comparison has already validated these exact offers. Never borrow a family member's quote.
export function updatePrices(state,ids,data,source,now=new Date()){
  for(const id of ids){
    if(!/^(?:\d+|produce:[a-z-]+)$/.test(id))continue;
    const key=skuIdentity(id);
    const offers=new Map();
    if(!state.checked.has(key))state.checked.set(key,new Set());
    const checked=state.checked.get(key);
    for(const sid of state.stores.keys())checked.add(sid);
    for(const {store} of data.results){
      if(data.dataMode==='snapshot'||store.dataMode==='snapshot'||store.priceModes?.[id]==='snapshot')continue;
      const known=state.stores.get(store.id);
      if(!known||!Object.hasOwn(store.prices,id))continue;
      const amount=store.prices[id],date=store.priceDates?.[id],url=source(store,id);
      if(usable(amount,date,url,now))offers.set(store.id,{store:known,amount,date,url,saved:false});
    }
    if(offers.size)state.prices.set(key,[...offers.values()]);
    else state.prices.delete(key);
    if(!offers.size&&!data.truncated&&data.dataMode==='live')state.noQuote.add(key);
    else state.noQuote.delete(key);
  }
}
