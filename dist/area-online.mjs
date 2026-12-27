import {cityKey} from './compare.mjs';
import {skuIdentity} from './catalog-search.mjs';
import {inDeliveryArea} from './delivery-area.mjs';
import {localRows,updatePrices} from './local-search.mjs';
import {recentEstimateDate} from './price-ranges.mjs';

const checkedBySession=new WeakMap();
const scopes=new Set(['delivery','venue','fulfillment','checkout-snapshot']);
const secure=url=>typeof url==='string'&&url.startsWith('https://')&&URL.canParse(url);

function deliveryStore(area,book,now){
  if(!book||!scopes.has(book.pricebookScope))return;
  if(book.pricebookScope==='checkout-snapshot'&&(book.collectionPermission!=='approved'||
      !recentEstimateDate(book.asOf,now)||now<Date.parse(book.asOf+'T00:00:00Z')))return;
  const fields=[book.chainId,book.subChainId,book.storeId];
  if(!fields.every(v=>typeof v==='string'&&v.trim()&&!v.includes('|')))return;
  const city=cityKey(area.city);
  const match=city&&Array.isArray(book.cities)&&book.cities.find(c=>cityKey(c)===city);
  // An approximate town anchor is for walking distance only. An actual point
  // must pass the venue polygon instead of falling back to its city list.
  if(area.position){
    if(!Array.isArray(book.deliveryArea?.coordinates)||!inDeliveryArea(book.deliveryArea,area.position))return;
  }else if(!match)return;
  const coverageUrl=book.coverageByCity?.[match]||book.coverageUrl;
  if(!secure(coverageUrl))return;
  const {prices,deliveryArea,cities,coverageByCity,...details}=book;
  return {...details,id:fields.join('|'),channel:'online',city:area.city,coverageUrl,
    coverageMatch:area.position?'published-area':'city'};
}

// Consume only the already-filtered public directory, with no supplier reads.
export function onlineAreaPrices(area,config,now=new Date(),session=config){
  const prices=new Map(),stores=new Map();
  const checked=checkedBySession.get(session)||new Map();
  if(session&&typeof session==='object')checkedBySession.set(session,checked);
  const state={prices,stores,checked,noQuote:new Set()};
  if(!['online','both'].includes(area?.mode)||!Array.isArray(config?.stores))return state;
  const eligible=new Map();
  for(const book of config.stores){
    const store=deliveryStore(area,book,now);
    if(store)eligible.set(store.id,eligible.has(store.id)?null:{book,store});
  }
  for(const entry of eligible.values()){
    if(!entry)continue;
    const {book,store}=entry;
    stores.set(store.id,store);
    if(!recentEstimateDate(book.asOf,now))continue;
    const offers=new Map();
    for(const [id,amount] of Object.entries(book.prices||{})){
      if(!/^\d+$/.test(id))continue;
      const code=skuIdentity(id);
      const url=book.priceSourceUrls?.[id]||book.priceSourceUrl;
      if(checked.get(code)?.has(store.id)||!secure(url)||!Number.isSafeInteger(amount)||amount<=0)continue;
      if(offers.has(code)&&offers.get(code)?.amount!==amount)offers.set(code,null);
      else offers.set(code,{store,amount,date:book.asOf,url,saved:true});
    }
    for(const [code,offer] of offers){
      if(!offer)continue;
      if(!prices.has(code))prices.set(code,[]);
      prices.get(code).push(offer);
    }
  }
  return state;
}

export const onlineRows=localRows;

export function updateOnlinePrices(state,ids,data,source,now=new Date()){
  if(!state||data.dataMode==='snapshot')return;
  const results=data.results.filter(({store})=>store.channel==='online'&&
    state.stores.get(store.id)?.coverageMatch===store.coverageMatch);
  updatePrices(state,ids,{...data,results},source,now);
}
