import {distanceKm} from './compare.mjs';

export function basketChoices(rows,origin){
  const cheapest=rankCompleteBaskets(rows,origin,100)[0];
  const nearest=origin&&rankCompleteBaskets(rows,origin,0)[0];
  const closest=nearest&&Number.isFinite(distanceKm(origin,nearest.store))?nearest:undefined;
  return {cheapest,closest,saving:closest?closest.totalAgorot-cheapest.totalAgorot:0};
}
// Only complete, comparable baskets belong in this ranking.
export function rankCompleteBaskets(rows,origin,priceWeight=50){
  const full=rows.filter(r=>r.complete&&Number.isSafeInteger(r.totalAgorot)&&r.totalAgorot>0);
  if(!full.length)return [];
  const w=Math.min(100,Math.max(0,Number.isFinite(Number(priceWeight))?Number(priceWeight):50))/100;
  const amounts=full.map(r=>r.totalAgorot),min=Math.min(...amounts),max=Math.max(...amounts);
  const distances=full.map(r=>distanceKm(origin,r.store)),known=distances.filter(Number.isFinite);
  const low=known.length?Math.min(...known):0,high=known.length?Math.max(...known):0;
  const normalized=(v,a,b)=>b>a?(v-a)/(b-a):0;
  const weighted=full.map((row,i)=>{
    const km=distances[i],p=normalized(row.totalAgorot,min,max),d=Number.isFinite(km)?normalized(km,low,high):1;
    return {row,km,score:known.length?p*w+d*(1-w):p};
  });
  return weighted.sort((a,b)=>(w<1&&known.length?Number(!Number.isFinite(a.km))-Number(!Number.isFinite(b.km)):0)||a.score-b.score||a.row.totalAgorot-b.row.totalAgorot||((Number.isFinite(a.km)&&Number.isFinite(b.km))?a.km-b.km:0)||String(a.row.store.id).localeCompare(String(b.row.store.id))).map(x=>x.row);
}
