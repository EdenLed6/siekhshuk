import {cityKey,compareBasket} from './compare.mjs';
import {familyById,originalSku} from './equivalents.mjs';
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

function currentSource(date,url,now){
  return recentEstimateDate(date,now)&&
    typeof url==='string'&&url.startsWith('https://')&&URL.canParse(url);
}

function usable(amount,date,url,now){
  return Number.isSafeInteger(amount)&&amount>0&&currentSource(date,url,now);
}

// A view change must not reimport a saved quote superseded by a local check.
const checkedByIndex=new WeakMap();
export function areaBranches(area,branches){
  const physical=branches.filter(s=>s.status==='physical'&&!s.retainedAsOf);
  const point=area.physicalScope==='city'?null:area.position||area.settlementAnchor;
  return area.mode==='online'?[]:point?
    mappedBranches(physical,point,area.physicalScope==='nearest'?'nearest':'radius',area.radiusKm||5):
    physical.filter(s=>area.city&&s.address&&cityKey(s.city)===cityKey(area.city));
}

export function areaPrices(area,branches,index,now=new Date(),session=index){
  if(!checkedByIndex.has(session))checkedByIndex.set(session,new Map());
  const checked=checkedByIndex.get(session);
  const selected=areaBranches(area,branches);
  const stores=new Map(selected.map(s=>[s.id,s])),prices=new Map();
  for(const store of selected){
    function add(code,amount,date,url){
      if(checked.get(code)?.has(store.id))return;
      if(!prices.has(code))prices.set(code,[]);
      prices.get(code).push({store,amount,date,url,saved:true});
    }
    const group=index.regions?.get(store.id)||index;
    const rows=group.stores[store.id]||[];
    if(Array.isArray(group.codes)){
      for(const [date,ref,ids,amounts] of rows){
        if(!Array.isArray(ids)||!Array.isArray(amounts)||ids.length!==amounts.length)continue;
        const source=ref===-1?proof(store.id,'0',date):Number.isInteger(ref)?group.sources?.[ref]:null;
        if(!currentSource(date,source,now))continue;
        // Only the barcode varies within a dated weekly group. Encode unusual codes with proof().
        const parts=ref===-1?source.split('item_code=0&'):null;
        for(let i=0;i<ids.length;i++){
          const code=group.codes[ids[i]],amount=amounts[i];
          if(!Number.isInteger(ids[i])||typeof code!=='string'||!code||!Number.isSafeInteger(amount)||amount<=0)continue;
          let url=source;
          if(parts)url=parts.length===2&&/^\d+$/.test(code)
            ?parts[0]+'item_code='+code+'&'+parts[1]:proof(store.id,code,date);
          add(code,amount,date,url);
        }
      }
    }else for(const [code,amount,date,ref] of rows){
      const url=ref===-1?proof(store.id,code,date):typeof ref==='number'?index.sources?.[ref]:ref;
      if(usable(amount,date,url,now))add(code,amount,date,url);
    }
  }
  return {prices,stores,checked,noQuote:new Set()};
}

export function localRows(state,p){
  return !state||p.review==='changed'?[]:state.prices.get(skuIdentity(p.id))||[];
}

// A pending estimate is independent of the live result, including its ranking.
export function pendingEstimate(state,scope,product,now=new Date()){
  if(!state||state.pending)return;
  const branches=new Map();
  for(const id of Object.keys(scope)){
    for(const sku of familyById(id)?.ids||[id]){
      const item=product(sku);
      if(item.review)continue;
      for(const quote of localRows(state,item)){
        const {store,amount,date,url,saved}=quote;
        if(!saved||state.checked.get(skuIdentity(sku))?.has(store.id)||!usable(amount,date,url,now))continue;
        if(!branches.has(store.id))branches.set(store.id,{...store,prices:{},evidence:{}});
        const branch=branches.get(store.id);
        const previous=branch.evidence[id];
        const original=originalSku(id);
        if(previous&&(previous.amount<amount||previous.amount===amount&&
          (previous.sku===original||sku!==original&&previous.sku<=sku)))continue;
        branch.prices[id]=amount;
        branch.evidence[id]={amount,date,url,sku};
      }
    }
  }
  return compareBasket([...branches.values()],scope)[0];
}

// A family response is keyed by basket line, not by barcode. Invalidate all
// candidates, but reinsert only the selected SKU and any separate original quote.
function projectedQuote(store,line,id,source){
  const family=familyById(line);
  const selected=store.selectedSkus?.[line];
  const code=store.priceSourceCodes?.[line];
  if(!family.ids.includes(selected)||!Object.hasOwn(store.prices,line)||
     (code!=null&&skuIdentity(code)!==skuIdentity(selected)))return;
  if(id===selected){
    if(store.priceModes?.[line]==='snapshot')return;
    return {amount:store.prices[line],date:store.priceDates?.[line],url:source(store,line)};
  }
  if(id!==family.original)return;
  const quote=store.originalQuotes?.[line];
  if(!quote||quote.mode==='snapshot')return;
  const branchLink=quote.source===store.sourceUrl&&quote.source?.startsWith('https://www.over.org.il/api/prices/store/');
  const url=branchLink?source({...store,priceDates:{[id]:quote.date}},id):quote.source;
  return {amount:quote.amount,date:quote.date,url};
}

export function updatePrices(state,ids,data,source,now=new Date()){
  const projections=new Map(),exact=new Set();
  for(const line of ids){
    const family=familyById(line);
    if(!family){exact.add(line);continue;}
    for(const member of family.ids){
      if(!projections.has(member))projections.set(member,[]);
      projections.get(member).push(line);
    }
  }
  for(const id of new Set([...exact,...projections.keys()])){
    if(!/^(?:\d+|produce:[a-z-]+)$/.test(id))continue;
    const key=skuIdentity(id);
    const offers=new Map();
    if(!state.checked.has(key))state.checked.set(key,new Set());
    const checked=state.checked.get(key);
    for(const sid of state.stores.keys())checked.add(sid);
    for(const {store} of data.results){
      if(data.dataMode==='snapshot'||store.dataMode==='snapshot'||store.priceModes?.[id]==='snapshot')continue;
      const known=state.stores.get(store.id);
      if(!known)continue;
      if(exact.has(id)){
        if(!Object.hasOwn(store.prices,id))continue;
        const amount=store.prices[id],date=store.priceDates?.[id],url=source(store,id);
        if(usable(amount,date,url,now))offers.set(store.id,{store:known,amount,date,url,saved:false});
      }else for(const line of projections.get(id)){
        const quote=projectedQuote(store,line,id,source);
        if(!quote||!usable(quote.amount,quote.date,quote.url,now))continue;
        offers.set(store.id,{store:known,...quote,saved:false});
        break;
      }
    }
    if(offers.size)state.prices.set(key,[...offers.values()]);
    else state.prices.delete(key);
    if(exact.has(id)&&!offers.size&&!data.truncated&&data.dataMode==='live')state.noQuote.add(key);
    else state.noQuote.delete(key);
  }
}
