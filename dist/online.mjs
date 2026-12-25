// All amounts are in agorot. The source may lack a delivery fee or minimum.
export const knownCost = n => Number.isSafeInteger(n) && n>=0 ? n : null;

// A directory tariff is historical context only. Never alter confirmed checkout totals here.
export function recentDeliveryReview(day,now=Date.now()){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
  const start=Date.parse(day+'T00:00:00Z');
  return Number.isFinite(start)&&new Date(start).toISOString().slice(0,10)===day&&now>=start&&now<start+30*86400000;
}

export function onlineCosts(row) {
  const {store,totalAgorot,complete}=row;
  const minimum = knownCost(store.minimumAgorot);
  const fee = knownCost(store.deliveryFeeAgorot);
  const comparable = complete && knownCost(totalAgorot)!==null && minimum!==null;
  const belowMinimum = comparable && totalAgorot<minimum;
  const deliveredTotal = comparable && !belowMinimum && fee!==null && !store.additionalFeesUnknown ? knownCost(totalAgorot+fee) : null;
  return {minimum,fee,belowMinimum,deliveredTotal};
}

/** The grocery catalog does not contain prepared gift/fruit platters. */
export function isGroceryDeliveryProvider(provider){
  return provider?.id!=='salsela'&&!/מגשי\s*פירות|סלסלות\s*פירות|מארזי\s*פירות|fruit\s+platters?|fruit\s+gift\s+baskets?/i.test(provider?.category||'');
}
function merchantKeys(store){
  const keys=[];
  for(const value of [store.orderUrl,store.coverageUrl]){
    if(!value)continue;
    try{
      const u=new URL(value);
      if(u.protocol==='https:'&&u.pathname!=='/')keys.push('url:'+u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/+$/,'')+u.search);
      else if(u.protocol==='https:')keys.push('url:'+u.hostname.replace(/^www\./,'')+'/');
    }catch{}
  }
  if(store.chainId&&store.chainId!=='wolt:wolt')keys.push('chain:'+store.chainId);
  if(store.directProviderId)keys.push('provider:'+store.directProviderId);
  if(store.id)keys.push('provider:'+store.id);
  const label=String(store.chain||store.name||'').toLowerCase().replace(/\s*(?:אונליין|באינטרנט|online)\s*$/i,'').replace(/[^א-תa-z0-9]/g,'');
  if(label&&store.chainId!=='wolt:wolt')keys.push('name:'+label);
  return [...new Set(keys)];
}
/** Secondary discovery is distinct from ranked price offers. Keep actual priced branch identities. */
export function additionalDeliveryOptions(pricedRows,deliveryOptions=[],references=[]){
  const seen=new Set(pricedRows.flatMap(r=>merchantKeys(r.store||r)));
  const result=[];
  for(const store of [...deliveryOptions,...references.map(s=>({...s,name:s.chain||s.name}))]){
    if(!isGroceryDeliveryProvider(store)||(!store.orderUrl&&!store.coverageUrl))continue;
    const keys=merchantKeys(store);
    if(keys.some(key=>seen.has(key)))continue;
    for(const key of keys)seen.add(key);
    result.push(store);
  }
  return result;
}
