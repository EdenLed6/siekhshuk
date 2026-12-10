// Branch-bounded diagnostic resolution. No production calls or price publication.
import {identity,resolvePrice} from './canonical-prices.mjs';
// A second *diagnostic* policy: redundant blank-status reports may be set aside
// only if an already available, exact same-date price remains unchanged. Never
// promote a blank row, extend freshness, or attach it as verified evidence.
export function corroborationReview(rows,prior,options){
 const strict=resolvePrice([...prior,...rows],options);
 const before=resolvePrice(prior,options);
 if(strict.status!=='unverified'||before.status!=='available')return {strict,review:strict,ignored:0};
 const isRedundant=row=>row.status==='unverified'&&row.rawStatus===''&&row.evidence?.family==='over'&&row.evidence?.view==='weekly'&&typeof row.evidence?.file==='string'&&row.evidence.file.length>0&&/^https:\/\/[^/?#\s]+(?:[/?#]|$)/.test(row.evidence?.url??'')&&row.date===before.date&&Number.isSafeInteger(row.agorot)&&row.agorot===before.agorot;
 const filtered=rows.filter(row=>!isRedundant(row));
 const ignored=rows.length-filtered.length;
 if(!ignored)return {strict,review:strict,ignored:0};
 const review=resolvePrice([...prior,...filtered],options);
 if(review.status!=='available'||review.date!==before.date||review.agorot!==before.agorot)return {strict,review:strict,ignored:0};
 return {strict,review,ignored};
}

export function resolveWeeklyBranch(branch,events,baseline,options){
 if(events.some(e=>e.branch!==branch||e.channel!=='physical'||e.unit!=='package'||e.evidence?.view!=='weekly'))throw Error('Mixed weekly branch scope');
 const groups=new Map();
 for(const event of events){
  const key=identity(event);if(!key)throw Error('Invalid weekly identity');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(event);
 }
 const outcomes={},weeklyOnly={},corroborated={outcomes:{},preservedExisting:0,redundantRows:0},overlap={total:0,priorAvailable:0,stillAvailable:0,blocked:0,changedAmount:0};
 for(const [key,rows] of groups){
  const prior=baseline.get(key)??[];
  const own=resolvePrice(rows,options);
  weeklyOnly[own.status]=(weeklyOnly[own.status]??0)+1;
  const {strict:next,review,ignored}=corroborationReview(rows,prior,options);
  corroborated.outcomes[review.status]=(corroborated.outcomes[review.status]??0)+1;
  if(ignored){corroborated.preservedExisting++;corroborated.redundantRows+=ignored;}
  outcomes[next.status]=(outcomes[next.status]??0)+1;
  if(prior.length){
   overlap.total++;
   const before=resolvePrice(prior,options);
   if(before.status==='available'){
    overlap.priorAvailable++;
    if(next.status==='available'){
     overlap.stillAvailable++;
     if(before.agorot!==next.agorot)overlap.changedAmount++;
    }else overlap.blocked++;
   }
  }
 }
 return {branch,rows:events.length,identities:groups.size,weeklyOnly,outcomes,overlap,corroborated};
}
