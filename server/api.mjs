import {barcode,conflictingSwaps,validBasketItem} from './basket-items.mjs';
import {familyById} from '../dist/equivalents.mjs';
import {BodyTooLarge,readBoundedJSON} from './request-json.mjs';
import {recentEstimateDate} from '../dist/price-ranges.mjs';
import {productRangeAPI} from './product-range.mjs';
import {areaServicesAPI} from './area-services.mjs';
import {onlineDirectoryAPI} from './online-directory.mjs';
import {isProduce,collectProduce,resultingMode} from './produce-prices.mjs';
import {collectPhysical} from './physical-prices.mjs';
import {runPriceTasks} from './price-pool.mjs';
import {branchById, branchCoverage, directoryDate, radiusSelection, radiusQueries, priceQueries} from './nearby.mjs';
import {catalogAPI} from './catalog.mjs';
import {inDeliveryArea, readDeliveryPoint} from './delivery.mjs';
import {checkoutPriceIsCurrent,deliveryOptionsFor,publishedDeliveryTerms} from './online-local.mjs';
import {geocodeAddress} from './geocode.mjs';
import {compareBasket, cityKey} from '../dist/compare.mjs';
import {knownCost,onlineCosts} from '../dist/online.mjs';
import branchExclusions from '../dist/data/branch-exclusions.json' with { type: 'json' };

import onlineConfig from '../dist/data/online-stores.json' with { type: 'json' };

const sourceUrl = 'https://www.over.org.il/api';
const base = sourceUrl + '/prices/';
const productFields = 'chain,sub_chain_id,store_id,item_code_bare,item_price,is_weighted,item_status,is_current,as_of,city_code';
const cache = new Map();
const ttl = 5 * 60 * 1000;

async function upstream(path, query, fetcher,cacheable=true) {
  const url = new URL(path, base);
  url.search = new URLSearchParams(query);
  const key = url.href;
  const hit = cacheable && cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const response = await fetcher(url, {headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(18000)});
  if (!response.ok) throw Object.assign(Error('Source unavailable'),{status:response.status});
  const value = await response.json();
  if (!cacheable) return value;
  if (cache.size >= 64) cache.delete(cache.keys().next().value);
  cache.set(key, {value, until:Date.now() + ttl});
  return value;
}

function json(data, status = 200) {
  return Response.json(data, {status, headers: {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
}

function bare(code) {
  return String(code).replace(/^0+(?=\d)/,'');
}

// A cheaper pack must not disqualify an otherwise orderable basket. Undo only
// approved substitutions, never add units or upgrade to more expensive alternatives.
function meetDeliveryMinimum(store,items,lines,lookup){
  const minimum=knownCost(store.minimumAgorot);
  if(store.channel!=='online'||!minimum||!store.originalQuotes||lines.length!==Object.keys(items).length)return;
  const gap=minimum-lines.reduce((n,[id,sku])=>n+store.prices[sku]*items[id],0);
  if(gap<=0)return;
  const candidates=lines.filter(([id])=>store.originalQuotes[id]);
  const delta=([id,sku])=>(store.originalQuotes[id].amount-store.prices[sku])*items[id];
  let best=candidates.reduce((n,line)=>n+delta(line),0),keep=candidates;
  if(best<gap)return;
  // Bound subtotal combinations on large baskets, keeping a feasible result throughout.
  const reachable=new Map([[0,[]]]);
  for(const line of candidates){
    if(best===gap||reachable.size>1024)break;
    for(const [sum,chosen] of [...reachable]){
      const next=sum+delta(line);
      if(next>=best||reachable.has(next))continue;
      if(next>=gap){best=next;keep=[...chosen,line];}
      else reachable.set(next,[...chosen,line]);
    }
  }
  for(const line of keep){
    const id=line[0],sku=familyById(id).original;
    line[1]=lookup.get(bare(sku));
    store.selectedSkus[id]=sku;
    delete store.originalQuotes[id];
    (store.keptForMinimum??=[]).push(id);
  }
}

// Expand only server-approved families. An explicit SKU remains its own basket line
// even when the same upstream code is also eligible for a flexible line.
function productPlan(items) {
  if(conflictingSwaps(items))return null;
  const lookup=new Map(), families=[];
  for(const id of Object.keys(items)) {
    if(isProduce(id)) continue;
    const family=familyById(id);
    if(family) families.push(family);
    else {
      if(lookup.has(bare(id))) return null;
      lookup.set(bare(id),id);
    }
  }
  for(const family of families) for(const sku of family.ids) {
    if(!lookup.has(bare(sku))) lookup.set(bare(sku),sku);
  }
  function selectPrices(stores) {
    if(!families.length) return;
    for(const store of stores) {
      const lines=Object.keys(store.prices).filter(id=>Object.hasOwn(items,id)).map(id=>[id,id]);
      for(const family of families) {
        let winner, price=Infinity;
        for(const sku of family.ids) {
          const amount=store.prices[lookup.get(bare(sku))];
          if(!Number.isSafeInteger(amount) || amount<=0) continue;
          if(amount<price || (amount===price && winner!==family.original && (sku===family.original||sku<winner))) {
            winner=sku;
            price=amount;
          }
        }
        if(!winner) continue;
        if(family.original&&winner!==family.original){
          const requested=lookup.get(bare(family.original)),amount=store.prices[requested];
          if(Number.isSafeInteger(amount)&&amount>0){
            (store.originalQuotes??={})[family.id]={
              amount,date:store.priceDates?.[requested]||(store.dataMode==='snapshot'?store.asOf:null),
              source:store.priceSourceUrls?.[requested]||store.sourceUrl,
              mode:store.priceModes?.[requested]||store.dataMode
            };
          }
        }
        lines.push([family.id,lookup.get(bare(winner))]);
        (store.selectedSkus??={})[family.id]=winner;
      }
      meetDeliveryMinimum(store,items,lines,lookup);
      // Project the source, date and mode from the same accepted row as the price.
      for(const field of ['prices','priceDates','priceModes','priceSourceUrls','priceSourceCodes']) {
        const values=store[field];
        if(values) store[field]=Object.fromEntries(lines.filter(([,id])=>Object.hasOwn(values,id))
          .map(([line,id])=>[line,values[id]]));
      }
      if(store.selectedSkus) {
        store.priceSourceCodes={...store.priceSourceCodes,...store.selectedSkus};
        if(!store.priceDates && store.dataMode==='snapshot')
          store.priceDates=Object.fromEntries(lines.map(([line])=>[line,store.asOf]));
      }
      if(store.priceDates) store.asOf=Object.values(store.priceDates).sort()[0] || '';
      if(store.retailerFilename && !Object.keys(store.priceSourceUrls||{}).some(id=>!isProduce(id)))
        delete store.retailerFilename;
    }
  }
  return {lookup,selectPrices,hasFamilies:families.length>0};
}

function physicalDirectory(entry, city, cityCode) {
  const place = String(entry.city_name || '').trim();
  const address = String(entry.address || '').trim();
  const name = String(entry.store_name || '').trim();
  if (branchExclusions.some(x => x.chain === entry.chain && x.storeId === String(entry.store_id) &&
      x.excludedCityCode === Number(cityCode ?? entry.city_code))) return false;
  if (!name || !address || ['0','ללא'].includes(address) || !place || place === '0') return false;
  if (!['1','3'].includes(String(entry.store_type))) return false;
  if (/אונליין|און[ -]?ליין|משלוחים|ליקוט|מחסן|מרלו"ג|בית מרקחת|online|test venue/i.test(name)) return false;
  if (/goodpharm|superpharm/i.test(entry.chain) || (entry.chain==='shufersal:shufersal' && String(entry.sub_chain_id)==='5')) return false;
  const known = branchById.get(storeKey(entry));
  if (known && known.status !== 'physical') return false;
  return cityCode && entry.city_code ? String(cityCode) === String(entry.city_code) : cityKey(city) === cityKey(place);
}

function storeKey(row) {
  return [row.chain,row.sub_chain_id,row.store_id].join('|');
}

async function marketChunk(filters, codes, fetcher,cacheable=true) {
  const rows = [];
  for (let page = 0; page < 8; page++) {
    const result = await upstream('table/prices_market',{
      ...filters,item_code:codes.join(','),columns:productFields,current:'true',
      order:'chain,store_id,item_code_bare',limit:'1000',offset:String(page*1000)
    },fetcher,cacheable);
    if (!Array.isArray(result.rows)) throw Error('Invalid price response');
    rows.push(...result.rows);
    if (!result.has_more) return rows;
  }
  throw Error('Incomplete price response');
}

// Read every page afresh. A current withdrawal supersedes earlier rows for this exact branch and code.
async function physicalMarket(filters,codes,fetcher) {
  const rows=await marketChunk(filters,codes,fetcher,false);
  const key=row=>storeKey(row)+'|'+bare(row.item_code_bare);
  const withdrawn=new Map();
  for (const row of rows) {
    if (String(row.item_status ?? '').trim()!=='0' || ![true,'true',1,'1'].includes(row.is_current)) continue;
    const id=key(row);
    if (row.as_of>(withdrawn.get(id)||'')) withdrawn.set(id,row.as_of);
  }
  return withdrawn.size ? rows.filter(row=>!withdrawn.has(key(row)) || row.as_of>withdrawn.get(key(row))) : rows;
}

function acceptPrice(store, id, row, rejected, cityCode=null) {
  const amount = row.item_price, agorot = Math.round(Number(amount)*100);
  if (!store || !id || ![true, 'true', 1, '1'].includes(row.is_current) || String(row.is_weighted) !== (isProduce(id)?'1':'0') ||
      String(row.item_status ?? '').trim() === '0' || (isProduce(id) && !recentEstimateDate(row.as_of)) ||
      (row.city_code != null && cityCode != null && String(row.city_code) !== String(cityCode)) ||
      Math.abs(Number(amount)*100 - agorot) > 0.000001 ||
      !Number.isSafeInteger(agorot) || agorot < 1 || !/^\d{4}-\d\d-\d\d$/.test(row.as_of)) return;
  const key = store.id + ':' + id;
  if (rejected.has(key)) return;
  if (Object.hasOwn(store.prices,id) && store.prices[id] !== agorot) {
    delete store.prices[id];
    if (store.priceDates) delete store.priceDates[id];
    rejected.add(key); return;
  }
  store.prices[id] = agorot;
  store.priceDates ??= {};
  store.priceDates[id] = row.as_of;
  if (!store.asOf || row.as_of < store.asOf) store.asOf = row.as_of;
}

async function basket(city, items, fetcher, params, snapshotOnly) {
  const weighed=Object.keys(items).filter(isProduce);
  const plan=productPlan(items);
  if (!plan) return json({error:'duplicate_product'},400);
  const {lookup}=plan;
  const codes = Array.from(lookup.keys());
  // Use the reviewed directory, even if a live listing supplies a different address.
  const inScope = store => !store?.retainedAsOf;
  const nearby = radiusSelection(params,inScope);
  if (nearby === false) return json({error:'invalid_radius'},400);
  const stores = new Map();
  const batches = [];
  let cityCode;
  if (nearby) {
    for (const store of nearby.stores) {
      stores.set(store.id,{...store,prices:{},asOf:'',
        sourceUrl:base+'store/'+encodeURIComponent(store.chainId)+'/'+encodeURIComponent(store.storeId)});
    }
    if (!snapshotOnly) batches.push(...radiusQueries(stores.values(),codes));
  } else {
    let directory;
    if (!snapshotOnly) {
      try {
        directory = await upstream('stores',{city,limit:'1000'},fetcher);
      } catch {
        directory = null;
      }
    }
    if (!Array.isArray(directory?.stores) || directory.truncated) {
      const saved=[...branchById.values()].filter(s=>s.status==='physical' && s.address && cityKey(s.city)===cityKey(city));
      if (!snapshotOnly && !saved.length) throw Error('City directory unavailable');
      const eligible=saved.filter(inScope);
      directory={stores:[],city_code:eligible.find(s=>s.cityCode)?.cityCode};
      for (const s of eligible) stores.set(s.id,{...s,prices:{},asOf:'',
        sourceUrl:base+'store/'+encodeURIComponent(s.chainId)+'/'+encodeURIComponent(s.storeId)});
    }
    cityCode = directory.city_code;
    for (const s of directory.stores) {
      if (!physicalDirectory(s,city,cityCode)) continue;
      const id = storeKey(s), known = branchById.get(id);
      if (!inScope(known)) continue;
      const addressAgrees = known && (known.reportedAddress || known.address).trim() === s.address.trim() && cityKey(known.reportedCity || known.city) === cityKey(s.city_name);
      stores.set(id,{...(addressAgrees ? known : {}),id,name:known?.reportedName && addressAgrees ? known.name : s.store_name,chain:s.chain_name,
        city:addressAgrees ? known.city : s.city_name,address:addressAgrees ? known.address : s.address,prices:{},asOf:'',sourceUrl:base+'store/'+encodeURIComponent(s.chain)+'/'+encodeURIComponent(s.store_id)});
    }
    const cityIds=[], byIdentity=[];
    for (const s of stores.values()) {
      if (s.status==='physical' && !s.cityCode) byIdentity.push(s);
      else cityIds.push(s.id);
    }
    // Recover a published branch whose raw city was absent or misspelled only after an
    // evidenced address/retailer match. Query its branch identity directly.
    for (const s of branchById.values()) {
      if (stores.has(s.id) || !inScope(s) || s.status!=='physical' || !s.coordinateSource || cityKey(s.city)!==cityKey(city)) continue;
      stores.set(s.id,{...s,prices:{},asOf:'',sourceUrl:base+'store/'+encodeURIComponent(s.chainId)+'/'+encodeURIComponent(s.storeId)});
      byIdentity.push(s);
    }
    // Size for all branches returned by the feed, including ones excluded from comparison.
    // Keep the previous four-code groups if the directory is missing or unusually large.
    const perBatch=directory.stores.length ? Math.max(4,Math.min(40,Math.floor(800/directory.stores.length))) : 4;
    if (!snapshotOnly) {
      for (let i=0; cityIds.length && i<codes.length; i+=perBatch) batches.push({filters:{city},targetIds:cityIds,codes:codes.slice(i,i+perBatch)});
      batches.push(...priceQueries(byIdentity,codes));
    }
  }
  const [prices,produceState]=await Promise.all([
    collectPhysical(stores,batches,lookup,physicalMarket,(s,id,row,rejected)=>acceptPrice(s,id,row,rejected,cityCode),fetcher,snapshotOnly),
    collectProduce(stores,weighed,physicalMarket,fetcher,acceptPrice,snapshotOnly)
  ]);
  plan.selectPrices(stores.values());
  if(weighed.length || plan.hasFamilies) {
    prices.dataMode=resultingMode(stores.values());
    prices.sourceDown=(prices.sourceDown||produceState.allFailed) && ![...stores.values()].some(s=>Object.keys(s.prices).length);
  }
  if (prices.sourceDown && !nearby) return json({error:'source_unavailable'},503);
  const results = compareBasket([...stores.values()].filter(s=>Object.keys(s.prices).length),items);
  const asOf = results.map(r=>r.store.asOf).filter(Boolean).sort()[0] || null;
  return json({results,asOf,sourceUrl,dataMode:snapshotOnly?'snapshot':prices.dataMode,totalStores:stores.size,truncated:prices.unavailable>0||produceState.failed,unavailableStores:prices.unavailable,
    ...(nearby ? {searchMode:nearby.searchMode,radiusKm:nearby.radiusKm,
      ...(nearby.origin.approximate?{origin:nearby.origin}:{}),
      // Include directory locations even when the requested products have no published price.
      locations:nearby.stores.map(({id,name,chain,city,address,lat,lon,distanceKm,coordinateSource,locationPrecision})=>
        ({id,name,chain,city,address,lat,lon,distanceKm,coordinateSource,locationPrecision})),
      priceSourceUnavailable:prices.sourceDown,coverage:{mapped:branchCoverage.mapped,physical:branchCoverage.physical,
      unmapped:branchCoverage.unmapped,asOf:directoryDate,nearby:stores.size,withPrices:results.length}} : {})});
}

function onlineStore(source,city,point) {
  const {cities,coverageByCity,prices,asOf,deliveryArea,...details} = source;
  const matchedCity = cities.find(entry => cityKey(entry) === cityKey(city));
  return {...details,...publishedDeliveryTerms(source),coverageMatch:point && deliveryArea ? 'published-area' : 'city',
    coverageUrl:coverageByCity?.[matchedCity] || source.coverageUrl,id:[source.chainId,source.subChainId,source.storeId].join('|'),city,
    channel:'online',dataMode:'live',address:'',prices:{},asOf:'',
    sourceUrl:source.priceSourceUrl || base+'store/'+encodeURIComponent(source.chainId)+'/'+encodeURIComponent(source.storeId),
    deliveryFeeAgorot:knownCost(source.deliveryFeeAgorot),
    minimumAgorot:knownCost(source.minimumAgorot)};
}

export async function onlineBasket(city,items,fetcher,config=onlineConfig,point=null,now=Date.now(),snapshotOnly=false) {
  const target = cityKey(city);
  const known = config.stores.filter(store => point && store.deliveryArea
    ? inDeliveryArea(store.deliveryArea,point)
    : Boolean(target) && store.cities.some(c => cityKey(c) === target));
  const checkoutBooks = known.filter(s => s.pricebookScope === 'checkout-snapshot' && checkoutPriceIsCurrent(s,now));
  const eligible = known.filter(s => s.pricebookScope !== 'reference' && s.pricebookScope !== 'checkout-snapshot');
  const weighed=Object.keys(items).filter(isProduce);
  const plan=productPlan(items);
  if (!plan) return json({error:'duplicate_product'},400);
  const {lookup}=plan;
  const stores = [], unavailableStores = [];
  const codes = [...lookup.keys()];
  const byChain=new Map(), groups=[], retry=[], live=new Map();
  for(const source of eligible) {
    if(!byChain.has(source.chainId)) byChain.set(source.chainId,[]);
    byChain.get(source.chainId).push(source);
  }
  // At most 20 venues x 40 products per request. Keep paging and full branch identity checks.
  for(const sources of byChain.values()) {
    for(let i=0;i<sources.length;i+=20) groups.push(sources.slice(i,i+20));
  }
  async function loadGroup(group) {
    const entries=group.map(s=>onlineStore(s,city,point));
    const byId=new Map(entries.map(store=>[store.id,store]));
    const filters={chain:group[0].chainId,store_id:group.map(s=>s.storeId).join(',')};
    const rejected=new Set();
    try {
      for (let start=0; start<codes.length; start+=40) {
        const batch=codes.slice(start,start+40);
        const rows = await marketChunk(filters,batch,fetcher);
        for (const row of rows) {
          const store=byId.get(storeKey(row)), code=bare(row.item_code_bare);
          if (store && batch.includes(code)) acceptPrice(store,lookup.get(code),row,rejected);
        }
      }
      group.forEach((source,i)=>live.set(source,entries[i]));
    } catch(error) {
      // Isolate a bad venue without fanning out requests after throttling or timeouts.
      if(group.length>1 && ![408,429,503,504].includes(error?.status) && !['AbortError','TimeoutError'].includes(error?.name)) {
        for(const source of group) retry.push([source]);
      }
    }
  }
  if (!snapshotOnly) {
    await runPriceTasks(groups,3,loadGroup);
    await runPriceTasks(retry,3,loadGroup);
  }
  for (const source of eligible) {
    if (live.has(source)) stores.push(live.get(source));
    else {
      if (!snapshotOnly) unavailableStores.push(source.name);
      if (source.prices && /^\d{4}-\d\d-\d\d$/.test(source.asOf)) {
        const saved = onlineStore(source,city,point);
        saved.asOf = source.asOf;
        saved.dataMode = 'snapshot';
        for (const [original,amount] of Object.entries(source.prices)) {
          const requested = lookup.get(bare(original));
          if (requested && Number.isSafeInteger(amount) && amount>0) saved.prices[requested]=amount;
        }
        stores.push(saved);
      }
    }
  }
  if (weighed.length) {
    // A pricebook can contain fresh produce even when the packaged portion is empty.
    const identified=new Map(stores.map(s=>[s.id,s]));
    for(const source of eligible) {
      const store=onlineStore(source,city,point);
      if(!identified.has(store.id)) {identified.set(store.id,store);stores.push(store);}
    }
    for(const store of stores)if(store.dataMode==='snapshot'){
      store.priceModes=Object.fromEntries(Object.keys(store.prices).map(id=>[id,'snapshot']));
      store.priceDates=Object.fromEntries(Object.keys(store.prices).map(id=>[id,store.asOf]));
    }
    await collectProduce(identified,weighed,marketChunk,fetcher,acceptPrice,snapshotOnly,{online:true});
    resultingMode(stores);
  }
  const includedCheckouts = new Set();
  for (const source of checkoutBooks) {
    const store = onlineStore(source,city,point);
    store.dataMode='snapshot';
    store.asOf=source.asOf;
    store.priceSourceUrls={};
    for (const [code,id] of lookup) {
      const amount=source.prices?.[code];
      if (Number.isSafeInteger(amount) && amount>0) {
        store.prices[id]=amount;
        store.priceSourceUrls[id]=source.priceSourceUrls?.[code] || source.priceSourceUrl;
      }
    }
    if (Object.keys(store.prices).length) {
      stores.push(store);
      includedCheckouts.add(source.directProviderId);
    }
  }
  const deliveryOptions = deliveryOptionsFor(city,point,config === onlineConfig ? undefined : {providers:config.directProviders || []})
    .filter(option=>!includedCheckouts.has(option.id));
  if (!snapshotOnly && eligible.length && !stores.length && !deliveryOptions.length) return json({error:'source_unavailable',unavailableStores},503);
  plan.selectPrices(stores);
  const results = compareBasket(stores.filter(s=>Object.keys(s.prices).length),items).map(row=>{
    const {belowMinimum,deliveredTotal}=onlineCosts(row);
    return {...row,belowMinimum,deliveryTotalAgorot:deliveredTotal};
  });
  const dataMode = resultingMode(stores);
  const unavailableOnly = stores.length && stores.every(s=>s.dataMode==='snapshot' || !Object.keys(s.prices).length) && unavailableStores.length>0;
  const dates = results.map(r => r.store.asOf).sort();
  return json({results,dataMode:snapshotOnly||unavailableOnly?'snapshot':dataMode,sourceUrl,asOf:dates[0] || null,latestAsOf:dates.at(-1) || null,
    totalStores:eligible.length+checkoutBooks.length,unavailableStores,truncated:Boolean(unavailableStores.length),deliveryOptions,
    coverageNote:point
      ? 'באפשרויות עם מפת משלוחים נבדקה הנקודה שנבחרה. בשאר הרשתות נבדק כיסוי היישוב. הרשת מאשרת כתובת, עלויות וחלון אספקה.'
      : 'מוצגים מחירוני חנויות שמפרסמות שירות לפחות בחלק מן היישוב. את הכיסוי לכתובת, העלויות וחלון האספקה מאשרים אצל הרשת.',
    references:known.filter(s=>s.pricebookScope==='reference').map(({name,chain,chainId,coverageUrl,orderUrl,deliveryNote})=>({name:chain||name,chain,chainId,coverageUrl,orderUrl,deliveryNote,...publishedDeliveryTerms({chainId})}))});
}

export async function api(request,fetcher = fetch) {
  const url = new URL(request.url);
  if (url.pathname === '/api/products') return catalogAPI(request,fetcher);
  if (url.pathname === '/api/area-services') return areaServicesAPI(request);
  if (url.pathname === '/api/online-directory') return onlineDirectoryAPI(request);
  if (url.pathname === '/api/product-range') return productRangeAPI(request,fetcher);
  if (url.pathname === '/api/geocode') return geocodeAddress(request,fetcher);
  if (request.method === 'POST' && ['/api/basket','/api/online'].includes(url.pathname)) {
    let filter;
    try {
      filter = await readBoundedJSON(request,24000);
    } catch(error) {return error instanceof BodyTooLarge ? json({error:'size'},413) : json({error:'basket'},400);}
    if (!filter || typeof filter !== 'object') return json({error:'basket'},400);
    const keys = ['city','lat','lon','radiusKm','searchMode'];
    url.search = '';
    for (const key of keys) if (filter[key] != null) url.searchParams.set(key,String(filter[key]));
    url.searchParams.set('items',JSON.stringify(filter.items ?? {}));
  } else if (request.method !== 'GET') return json({error:'method'},405);
  try {
    if (url.pathname === '/api/basket' || url.pathname === '/api/online') {
      const city = (url.searchParams.get('city') || '').trim();
      let items;
      try {items = JSON.parse(url.searchParams.get('items'));} catch {return json({error:'items'},400);}
      if ((!city && !(url.searchParams.has('lat') && url.searchParams.has('lon'))) || city.length > 80 || !items || typeof items !== 'object' || Array.isArray(items)) return json({error:'basket'},400);
      const entries = Object.entries(items);
      if (!entries.length || entries.length > 80 || entries.some(([id,n]) => !validBasketItem(id,n))) return json({error:'items'},400);
      const extended=request.headers.get('X-Price-Wait')==='extended';
      const snapshotOnly=request.headers.get('X-Price-Mode')==='snapshot';
      const start=Date.now();
      const fullDeadline=start+Math.min(170000,23500+1800*entries.length);
      // Bound the initial wait for an unresponsive feed, including fallback lookups.
      let deadline=extended?fullDeadline:start+6500, timedOut=false;
      const priceFetch = async (input,options) => {
        const remaining = deadline-Date.now();
        if (remaining<=0) {
          timedOut=true;
          throw new DOMException('Price lookup timed out','TimeoutError');
        }
        const signal=AbortSignal.timeout(Math.min(18000,remaining));
        try {
          const response=await fetcher(input,{...options,signal});
          if (!extended && response.ok && input.pathname.includes('/table/')) deadline=start+18000;
          return response;
        } catch (error) {
          if (signal.aborted || error.name==='TimeoutError') timedOut=true;
          throw error;
        }
      };
      let result;
      try {
        if (url.pathname === '/api/online') {
          let point;
          try {point=readDeliveryPoint(url.searchParams);} catch {return json({error:'point'},400);}
          result=await onlineBasket(city,items,priceFetch,onlineConfig,point,Date.now(),snapshotOnly);
        } else result=await basket(city,items,priceFetch,url.searchParams,snapshotOnly);
      } catch (error) {
        if(!timedOut)throw error;
        result=json({error:'source_unavailable'},503);
      }
      if(timedOut&&!extended)result.headers.set('X-Price-Retry','extended');
      return result;
    }
    return json({error:'not_found'},404);
  } catch {
    return json({error:'source_unavailable'},503);
  }
}
