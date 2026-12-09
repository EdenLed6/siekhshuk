// Branch-bounded diagnostic resolution. No production calls or price publication.
import {identity,resolvePrice} from './canonical-prices.mjs';
export function resolveWeeklyBranch(branch,events,baseline,options){
 if(events.some(e=>e.branch!==branch||e.channel!=='physical'||e.unit!=='package'||e.evidence?.view!=='weekly'))throw Error('Mixed weekly branch scope');
 const groups=new Map();
 for(const event of events){
  const key=identity(event);if(!key)throw Error('Invalid weekly identity');
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(event);
 }
 const outcomes={},weeklyOnly={},overlap={total:0,priorAvailable:0,stillAvailable:0,blocked:0,changedAmount:0};
 for(const [key,rows] of groups){
  const prior=baseline.get(key)??[];
  const own=resolvePrice(rows,options);
  weeklyOnly[own.status]=(weeklyOnly[own.status]??0)+1;
  const next=resolvePrice([...prior,...rows],options);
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
 return {branch,rows:events.length,identities:groups.size,weeklyOnly,outcomes,overlap};
}
