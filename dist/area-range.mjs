import {comparablePack} from './catalog-groups.mjs';
import {recentEstimateDate} from './price-ranges.mjs';

export function currentOffer(row,now){
  return Number.isSafeInteger(row.amount)&&row.amount>0&&recentEstimateDate(row.date,now)&&
    typeof row.url==='string'&&row.url.startsWith('https://')&&!!row.store&&!row.store.retainedAsOf;
}

// Both inputs have already been restricted to the selected area and channel.
// Keep the exact variant and source of each end, including higher-priced packs.
export function areaRange(choices,lookup,now=new Date()){
  let low,high,count=0,physical=false,online=false;
  for(const item of choices){
    if(item.review==='changed'||(choices.length>1&&!comparablePack(item)))continue;
    let covered=false;
    for(const row of lookup(item)){
      if(!currentOffer(row,now))continue;
      if(row.store.channel==='online')online=true;
      else physical=true;
      covered=true;
      if(!low||row.amount<low.amount)low={...row,id:item.id};
      if(!high||row.amount>high.amount)high={...row,id:item.id};
    }
    if(covered)count++;
  }
  if(!count)return null;
  return {low,high,count,total:choices.length,minAgorot:low.amount,maxAgorot:high.amount,
    unit:choices[0].unit==='kg'?'kg':'package',channel:online?(physical?'mixed':'online'):'physical'};
}
