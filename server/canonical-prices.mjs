// Canonical shadow resolver. No IO, network, production imports or mutation.
function validDate(s){return typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s}

function exactCode(raw,unit){
 if(typeof raw!=='string'||!/^\d{1,14}$/.test(raw)||!/[1-9]/.test(raw))return null;
 const code=raw.replace(/^0+(?=\d)/,'');
 if(unit==='kg')return code;
 if(unit!=='package'||raw.length<8)return null;
 const padded=raw.padStart(14,'0');let sum=0;
 for(let i=0;i<13;i++)sum+=Number(padded[i])*(i%2===0?3:1);
 return (10-sum%10)%10===Number(padded[13])?code:null;
}

export function identity(o){
 if(typeof o.branch!=='string'||!/^([^|]+)\|([^|]+)\|([^|]+)$/.test(o.branch)||!['physical','online'].includes(o.channel)||o.currency!=='ILS')return null;
 const code=exactCode(o.code,o.unit);
 return code?JSON.stringify([o.branch,o.channel,code,o.unit,o.currency]):null;
}

function evidenceValid(e){return e&&typeof e.family==='string'&&e.family.length>0&&typeof e.view==='string'&&e.view.length>0&&typeof e.url==='string'&&/^https:\/\/[^/?#\s]+(?:[/?#]|$)/.test(e.url)}

export function resolvePrice(events,{asOf,maxAgeDays}){
 if(!validDate(asOf)||!Number.isInteger(maxAgeDays)||maxAgeDays<1)throw Error('Explicit valid date and freshness window required');
 if(!events.length)return {status:'absent',evidence:[]};
 const key=identity(events[0]);
 if(!key||events.some(o=>identity(o)!==key))throw Error('Mixed or invalid price identity');
 const order=(a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b));
 const proofs=xs=>[...new Map(xs.filter(x=>evidenceValid(x.evidence)).map(x=>[JSON.stringify(x.evidence),x.evidence])).values()].sort(order);
 // Failed collection is not evidence of delisting. No data is invented.
 const candidates=events.filter(o=>o.status!=='failed'&&o.status!=='absent');
 if(!candidates.length)return {status:events.some(o=>o.status==='failed')?'failed':'absent',evidence:proofs(events)};
 if(candidates.some(o=>!validDate(o.date)||o.date>asOf||!evidenceValid(o.evidence)))return {status:'unverified',evidence:proofs(candidates)};
 const latest=candidates.map(o=>o.date).sort().at(-1), current=candidates.filter(o=>o.date===latest), evidence=proofs(current);
 if(current.some(o=>!['available','inactive'].includes(o.status)||o.status==='available'&&(!Number.isSafeInteger(o.agorot)||o.agorot<1)))return {status:'unverified',date:latest,evidence};
 if(current.some(o=>o.status==='inactive')){
  return {status:current.some(o=>o.status==='available')?'conflict':'inactive',date:latest,evidence};
 }
 const amounts=new Set(current.map(o=>o.agorot));
 if(amounts.size!==1)return {status:'conflict',date:latest,evidence};
 if(Date.parse(asOf)-Date.parse(latest)>=(maxAgeDays*86400000))return {status:'stale',date:latest,evidence};
 return {status:'available',date:latest,agorot:[...amounts][0],evidence};
}

export function buildCanonicalShadow(data,{asOf,maxAgeDays=30,extraEvents=[]}){
 const {regional,national,retailer,produce,directory,aliases}=data;
 if(!validDate(asOf)||!Number.isInteger(maxAgeDays)||maxAgeDays<1)throw Error('Invalid shadow options');
 const stores=new Map();
 for(const s of directory.stores){if(stores.has(s.id))throw Error('Duplicate directory identity');stores.set(s.id,s.status)}
 const groups=new Map(), excluded={}, inputCounts={}, invalid=[], productClaims=new Map();
 function add(event,view,logical){
  inputCounts[view]=(inputCounts[view]??0)+1;
  const scope=stores.get(event.branch)??'not-in-directory';
  if(scope!=='physical'){excluded[scope]=(excluded[scope]??0)+1;return}
  const key=identity(event);
  if(!key){invalid.push({view,branch:event.branch,code:event.code,reason:'identity'});return}
  if(logical){
   const chain=event.branch.split('|')[0],code=exactCode(event.code,'kg');
   const claims=Object.entries(aliases).filter(([,chains])=>(chains[chain]??[]).some(c=>exactCode(String(c),'kg')===code)).map(([id])=>id);
   if(claims.length!==1||claims[0]!==logical){invalid.push({view,branch:event.branch,code:event.code,reason:'alias'});return}
   productClaims.set(key,logical);
  }
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(event);
 }
 const common={channel:'physical',currency:'ILS',unit:'package',status:'available'};
 for(const s of regional.stores){
  const branch=s.id.replaceAll('/','|');
  for(const [code,agorot] of Object.entries(s.prices))add({...common,branch,code,agorot,date:s.asOf,evidence:{family:'over',view:'regional',url:s.sourceUrl}},'regional');
 }
 for(const [branch,packed] of Object.entries(national.stores)){
  if(packed.length%3)throw Error('Incomplete national tuple');
  for(let i=0;i<packed.length;i+=3)add({...common,branch,code:national.codes[packed[i]],agorot:packed[i+1],date:national.dates[packed[i+2]],evidence:{family:'over',view:'national',url:national.sourceUrl}},'national');
 }
 for(const [branch,book] of Object.entries(retailer.stores)){
  if(book.prices.length%2)throw Error('Incomplete retailer tuple');
  for(let i=0;i<book.prices.length;i+=2)add({...common,branch,code:retailer.codes[book.prices[i]],agorot:book.prices[i+1],date:book.asOf,evidence:{family:'retailer-direct',view:'retailer',url:book.sourceUrl,file:book.file}},'retailer');
 }
 for(const [branch,items] of Object.entries(produce.stores))for(const [logical,o] of Object.entries(items)){
  add({...common,unit:'kg',branch,code:o.code,agorot:o.agorot,date:o.date,evidence:{family:o.sourceUrl?.startsWith('https://www.over.org.il/')?'over':'retailer-direct',view:'produce',url:o.sourceUrl}},'produce',logical);
 }
 for(const event of extraEvents){
  if(event.channel!=='physical'||!['live','weekly'].includes(event.evidence?.view))throw Error('Invalid extra physical source');
  if(event.unit==='kg'&&!event.logical)throw Error('Unverified extra produce mapping');
  add(event,event.evidence.view,event.logical);
 }
 const current=[], outcomes={}, byView={}, byViewStatus={}, history=[];
 let overlappingIdentities=0, equivalentReports=0, dateReconciliations=0, priceChanges=0;
 for(const [key,events] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
  const [branch,channel,code,unit,currency]=JSON.parse(key);
  const result=resolvePrice(events,{asOf,maxAgeDays});
  outcomes[result.status]=(outcomes[result.status]??0)+1;
  if(events.length>1){
   overlappingIdentities++;
   equivalentReports+=events.length-new Set(events.map(e=>JSON.stringify([e.date,e.agorot,e.status]))).size;
   if(new Set(events.map(e=>e.date)).size>1)dateReconciliations++;
   if(new Set(events.map(e=>e.agorot)).size>1)priceChanges++;
  }
  // Preserve accepted and superseded facts with their source evidence; no destructive merge.
  const facts=[...events].sort((a,b)=>JSON.stringify(a).localeCompare(JSON.stringify(b)));
  history.push({key,facts});
  current.push({key,branch,channel,code,unit,currency,...(productClaims.has(key)?{logical:productClaims.get(key)}:{}),...result});
  for(const v of new Set(events.map(e=>e.evidence.view))){
   const counts=byView[v]??={identities:0,available:0,notAvailable:0};
   counts.identities++;counts[result.status==='available'?'available':'notAvailable']++;
   // notAvailable is the legacy complement of accepted prices, not proof of inactivity.
   const states=byViewStatus[v]??={};
   states[result.status]=(states[result.status]??0)+1;
  }
 }
 return {asOf,maxAgeDays,current,history,summary:{inputCounts,excluded,invalid:invalid.length,invalidExamples:invalid.slice(0,20),identities:groups.size,outcomes,overlappingIdentities,equivalentReports,dateReconciliations,priceChanges,byView,byViewStatus}};
}

export function deriveViews(shadow){
 const byProduct=new Map(), byBranch=new Map(), ambiguous=[];
 for(const q of shadow.current){
  if(q.status!=='available'||q.channel!=='physical')continue;
  const product=q.unit==='package'?q.code:q.logical;
  if(!product)continue;
  const key=JSON.stringify([q.branch,product]);
  if(!byBranch.has(key))byBranch.set(key,[]);
  byBranch.get(key).push(q);
 }
 const prices=new Map();
 for(const [key,offers] of byBranch){
  // A different chain-local code is not proven equivalent merely because a label matches.
  if(offers.length!==1){ambiguous.push({key,codes:offers.map(q=>q.code).sort()});continue}
  const q=offers[0], id=q.unit==='package'?q.code:q.logical;
  prices.set(key,q);
  if(!byProduct.has(id))byProduct.set(id,[]);
  byProduct.get(id).push(q);
 }
 const ranges={};
 for(const [id,quotes] of [...byProduct].sort(([a],[b])=>a.localeCompare(b))){
  const ordered=[...quotes].sort((a,b)=>a.agorot-b.agorot||a.branch.localeCompare(b.branch));
  const low=ordered[0],high=[...quotes].sort((a,b)=>b.agorot-a.agorot||a.branch.localeCompare(b.branch))[0],dates=quotes.map(q=>q.date).sort();
  ranges[id]={unit:low.unit,minAgorot:low.agorot,maxAgorot:high.agorot,branchCount:quotes.length,chainCount:new Set(quotes.map(q=>q.branch.split('|')[0])).size,asOf:dates[0],latestAsOf:dates.at(-1),minStoreId:low.branch,maxStoreId:high.branch,minCode:low.code,maxCode:high.code,minEvidence:low.evidence,maxEvidence:high.evidence};
 }
 return {prices,ranges,ambiguous};
}

export function shadowBasket(views,branch,items){
 let subtotalAgorot=0;const missing=[],lines=[];
 for(const [id,quantity] of Object.entries(items)){
  if(!Number.isSafeInteger(quantity)||quantity<1)throw Error('Invalid basket quantity');
  const normalized=id.startsWith('produce:')?id:exactCode(id,'package');
  const quote=views.prices.get(JSON.stringify([branch,normalized]));
  if(!quote){missing.push(id);continue}
  const line=quote.agorot*quantity;
  if(!Number.isSafeInteger(line)||!Number.isSafeInteger(subtotalAgorot+line))throw Error('Basket overflow');
  subtotalAgorot+=line;lines.push({id,quantity,unit:quote.unit,unitAgorot:quote.agorot,lineAgorot:line,date:quote.date,evidence:quote.evidence});
 }
 return {branch,complete:missing.length===0,subtotalAgorot,totalAgorot:missing.length?null:subtotalAgorot,missing,lines};
}

export function compareProduce(views,index){
 const differences=[];
 for(const id of new Set([...Object.keys(views.ranges).filter(k=>k.startsWith('produce:')),...Object.keys(index.rows).filter(k=>k.startsWith('produce:'))])){
  const a=views.ranges[id],b=index.rows[id],actual=a?[a.minAgorot,a.maxAgorot,a.branchCount,a.chainCount,a.asOf,a.latestAsOf]:null;
  const prior=b?[b[0],b[1],b[2],b[5],index.dates[b[3]],index.dates[b[4]]]:null;
  if(JSON.stringify(actual)!==JSON.stringify(prior))differences.push({id,actual,prior});
 }
 return differences;
}
