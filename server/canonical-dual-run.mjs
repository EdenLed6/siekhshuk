// Read-only comparison of legacy snapshot behavior and canonical shadow. No production call sites.
function normalizeCode(code){return String(code).replace(/^0+(?=\d)/,'')}

export function compareRegional(data,views,legacyCompare,canonicalBasket){
 const directory=new Map(data.directory.stores.map(s=>[s.id,s.status]));
 const counts={oldRows:0,sameAmountAndDate:0,sameAmountDifferentDate:0,changedAmount:0,missing:0,nonPhysical:0,added:0},deltas=[],cases=[];
 const oldRegional=new Map();
 for(const store of data.regional.stores){
  const sid=store.id.replaceAll('/','|'),physical=directory.get(sid)==='physical';
  const old=Object.fromEntries(Object.entries(store.prices).map(([c,p])=>[normalizeCode(c),p]));
  if(Object.keys(old).length!==Object.keys(store.prices).length)throw Error('Duplicate normalized legacy product');
  oldRegional.set(sid,new Set(Object.keys(old)));
  for(const [code,amount] of Object.entries(old)){
   counts.oldRows++;
   if(!physical){counts.nonPhysical++;deltas.push({branch:sid,code,reason:'non-physical',oldAmount:amount});continue}
   const q=views.prices.get(JSON.stringify([sid,code]));
   if(!q){counts.missing++;deltas.push({branch:sid,code,reason:'missing',oldAmount:amount});continue}
   if(q.agorot!==amount){counts.changedAmount++;deltas.push({branch:sid,code,reason:'changed-amount',oldAmount:amount,newAmount:q.agorot,oldDate:store.asOf,newDate:q.date});}
   else if(q.date!==store.asOf){counts.sameAmountDifferentDate++;deltas.push({branch:sid,code,reason:'different-date',oldDate:store.asOf,newDate:q.date});}
   else counts.sameAmountAndDate++;
  }
  if(!physical)continue;
  const items=Object.fromEntries(Object.keys(old).map((c,i)=>[c,i%3+1]));
  if(!Object.keys(items).length)continue;
  const previous=legacyCompare([{...store,prices:old}],items)[0],next=canonicalBasket(views,sid,items);
  cases.push({branch:sid,oldComplete:previous.complete,newComplete:next.complete,oldTotal:previous.totalAgorot,newTotal:next.totalAgorot,matched:previous.complete&&next.complete&&previous.totalAgorot===next.totalAgorot});
 }
 for(const q of views.prices.values())if(q.unit==='package'&&oldRegional.has(q.branch)&&!oldRegional.get(q.branch).has(q.code))counts.added++;
 return {counts,deltas,baskets:{tested:cases.length,identical:cases.filter(x=>x.matched).length,differences:cases.filter(x=>!x.matched)}};
}

export function compareFallback(data,views){
 const rows=new Map(),dates=data.national.dates,codes=data.national.codes;
 for(const [branch,arr] of Object.entries(data.national.stores))for(let i=0;i<arr.length;i+=3)rows.set(JSON.stringify([branch,normalizeCode(codes[arr[i]])]),{agorot:arr[i+1],date:dates[arr[i+2]]});
 const counts={overlap:0,canonicalNewer:0,canonicalOlder:0,sameDate:0,changedAmount:0,missing:0},deltas=[];
 for(const [branch,b] of Object.entries(data.retailer.stores))for(let i=0;i<b.prices.length;i+=2){
  const code=normalizeCode(data.retailer.codes[b.prices[i]]),key=JSON.stringify([branch,code]);
  if(!rows.has(key))continue;counts.overlap++;
  const old={agorot:b.prices[i+1],date:b.asOf},q=views.prices.get(key);
  if(!q){counts.missing++;deltas.push({branch,code,reason:'missing'});continue}
  counts[q.date>old.date?'canonicalNewer':q.date<old.date?'canonicalOlder':'sameDate']++;
  if(q.agorot!==old.agorot)counts.changedAmount++;
  if(q.date!==old.date||q.agorot!==old.agorot)deltas.push({branch,code,oldAgorot:old.agorot,newAgorot:q.agorot,oldDate:old.date,newDate:q.date});
 }
 return {counts,deltas};
}

export function compareRangeCoverage(index,views,{includeCodes=false}={}){
 const oldPhysical=new Set(),oldOnline=new Set(),next=new Set(Object.keys(views.ranges).filter(k=>!k.startsWith('produce:')));
 for(const [code,row] of Object.entries(index.rows)){
  if(code.startsWith('produce:'))continue;
  const online=index.stores[row[6]]===index.onlineStoreId&&index.stores[row[7]]===index.onlineStoreId;
  (online?oldOnline:oldPhysical).add(code);
 }
 const intersection=[...next].filter(x=>oldPhysical.has(x)),newPhysical=[...next].filter(x=>!oldPhysical.has(x));
 const ranges={same:0,different:0,smallerCoverage:0,largerCoverage:0};
 for(const code of intersection){const o=index.rows[code],q=views.ranges[code];ranges[o[0]===q.minAgorot&&o[1]===q.maxAgorot&&o[2]===q.branchCount?'same':'different']++;if(q.branchCount<o[2])ranges.smallerCoverage++;if(q.branchCount>o[2])ranges.largerCoverage++;}
 const result={oldPhysical:oldPhysical.size,oldOnlineOnly:oldOnline.size,newPhysical:next.size,commonPhysical:intersection.length,missingOldPhysical:oldPhysical.size-intersection.length,newPhysicalNotInOld:newPhysical.length,ranges,gate:oldPhysical.size===intersection.length&&oldOnline.size===0&&ranges.different===0?'requires-further-validation':'blocked'};
 if(includeCodes){
  result.uncoveredCodes={
   missingPhysical:[...oldPhysical].filter(code=>!next.has(code)).sort(),
   legacyOnlineOnly:[...oldOnline].sort()
  };
 }
 return result;
}

export function runComparison(data,views,legacyCompare,canonicalBasket,rangeOptions){return {regional:compareRegional(data,views,legacyCompare,canonicalBasket),fallback:compareFallback(data,views),ranges:compareRangeCoverage(data.ranges,views,rangeOptions)}}
