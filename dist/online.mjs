// All amounts are in agorot. The source may lack a delivery fee or minimum.
export function onlineCosts(row) {
  const {store,totalAgorot,complete}=row;
  const reliable = n => Number.isSafeInteger(n) && n>=0;
  const minimum = reliable(store.minimumAgorot) ? store.minimumAgorot : null;
  const fee = reliable(store.deliveryFeeAgorot) ? store.deliveryFeeAgorot : null;
  const belowMinimum = complete && minimum!==null && totalAgorot<minimum;
  const deliveredTotal = complete && !belowMinimum && minimum!==null && fee!==null && !store.additionalFeesUnknown ? totalAgorot+fee : null;
  return {minimum,fee,belowMinimum,deliveredTotal};
}

// Published ranges are indicative only, never inputs to onlineCosts.
export function publishedFeeRange(store) {
  const range=store?.publishedDeliveryFeeRangeAgorot;
  if(!range||!Number.isSafeInteger(range.min)||!Number.isSafeInteger(range.max)||range.min<0||range.max<range.min)return null;
  return {min:range.min,max:range.max};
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
