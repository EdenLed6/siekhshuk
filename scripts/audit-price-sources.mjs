// Offline read-only audit; no source collection or publication.
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export function auditPriceSources({regional,national,retailer,produce,directory,ranges,aliases}){
 const norm=c=>String(c).replace(/^0+(?=\d)/,'');
 const status=new Map(directory.stores.map(s=>[s.id,s.status]));
 const names=['regional','national','retailer'], maps=names.map(()=>new Map());
 const outsidePhysical=names.map(()=>({})), duplicateWithin=[0,0,0],invalid=[0,0,0];
 const validDate=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
 function add(i,s,c,p,d){
  const type=status.get(s)??'not-in-directory';
  if(type!=='physical')outsidePhysical[i][type]=(outsidePhysical[i][type]??0)+1;
  if(!/^\d+$/.test(norm(c))||!Number.isSafeInteger(p)||p<1||!validDate(d)){invalid[i]++;return}
  const key=JSON.stringify([s,norm(c)]),m=maps[i];
  if(m.has(key)){duplicateWithin[i]++;m.get(key).push({p,d})}else m.set(key,[{p,d}]);
 }
 for(const s of regional.stores)for(const [c,p] of Object.entries(s.prices))add(0,s.id.replaceAll('/','|'),c,p,s.asOf);
 for(const [s,a] of Object.entries(national.stores))for(let i=0;i<a.length;i+=3)add(1,s,national.codes[a[i]],a[i+1],national.dates[a[i+2]]);
 for(const [s,b] of Object.entries(retailer.stores))for(let i=0;i<b.prices.length;i+=2)add(2,s,retailer.codes[b.prices[i]],b.prices[i+1],b.asOf);
 const pairs=[];
 for(let i=0;i<3;i++)for(let j=i+1;j<3;j++){
  const x={first:names[i],second:names[j],overlap:0,sameDateSamePrice:0,sameDateDifferentPrice:0,differentDateSamePrice:0,differentDateDifferentPrice:0,firstNewer:0,secondNewer:0,ambiguousWithinSource:0};
  for(const [k,aa] of maps[i]){const bb=maps[j].get(k);if(!bb)continue;x.overlap++;if(aa.length!==1||bb.length!==1){x.ambiguousWithinSource++;continue}const a=aa[0],b=bb[0];x[(a.d===b.d?'sameDate':'differentDate')+(a.p===b.p?'SamePrice':'DifferentPrice')]++;if(a.d>b.d)x.firstNewer++;if(a.d<b.d)x.secondNewer++}
  pairs.push(x)
 }
 const union=new Set(maps.flatMap(m=>[...m.keys()]));let duplicated=0,triple=0,latestConflicts=0;
 for(const k of union){const groups=maps.map(m=>m.get(k)).filter(Boolean);if(groups.length>1)duplicated++;if(groups.length===3)triple++;const all=groups.flat(),d=all.map(v=>v.d).sort().at(-1);if(new Set(all.filter(v=>v.d===d).map(v=>v.p)).size>1)latestConflicts++}
 const rangeDate=ranges.coverage.produceGeneratedOn??ranges.coverage.generatedOn;if(!validDate(rangeDate))throw Error('Invalid range date');
 const cutoff=new Date(Date.parse(rangeDate)-29*86400000).toISOString().slice(0,10),byStatus={},byHost={},quotes={};let total=0,eligible=0,aliasMismatch=0,invalidProduce=0;
 for(const [sid,items] of Object.entries(produce.stores)){
  const type=status.get(sid)??'not-in-directory',s=byStatus[type]??={branches:0,quotes:0};s.branches++;s.quotes+=Object.keys(items).length;
  for(const [id,q] of Object.entries(items)){
   total++;const match=(aliases[id]?.[sid.split('|')[0]]??[]).map(norm).includes(norm(q.code));if(!match)aliasMismatch++;
   const host=typeof q.sourceUrl==='string'?/^https:\/\/([^/?#\s]+)/.exec(q.sourceUrl)?.[1]:null;byHost[host??'invalid']=(byHost[host??'invalid']??0)+1;
   if(!id.startsWith('produce:')||!match||!host||!Number.isSafeInteger(q.agorot)||q.agorot<1||!validDate(q.date)){invalidProduce++;continue}
   if(type!=='physical'||q.date<cutoff||q.date>rangeDate)continue;eligible++;(quotes[id]??=[]).push(q);
  }
 }
 const mismatches=[];for(const id of new Set([...Object.keys(quotes),...Object.keys(ranges.rows).filter(k=>k.startsWith('produce:'))])){const q=quotes[id]??[],expected=q.length?[Math.min(...q.map(v=>v.agorot)),Math.max(...q.map(v=>v.agorot)),q.length]:null,actual=ranges.rows[id]?.slice(0,3)??null;if(JSON.stringify(expected)!==JSON.stringify(actual))mismatches.push({id,expected,actual})}
 return {names,counts:maps.map(m=>m.size),uniqueIdentities:union.size,duplicated,triple,latestConflicts,duplicateWithin,outsidePhysical,invalid,pairs,produce:{total,eligible,byStatus,byHost,aliasMismatch,invalidProduce,multipleAliasGroups:Object.values(aliases).flatMap(v=>Object.values(v)).filter(v=>new Set(v.map(norm)).size>1).length,rangeDate,cutoff,orangeBranches:quotes['produce:orange']?.length??0,mismatches}}
}
const paths={
  "regional": "dist/data/catalog.json",
  "national": "dist/data/branch-prices.json",
  "retailer": "server/retailer-pricebooks.json",
  "produce": "server/produce-observations.json",
  "directory": "dist/data/branches.json",
  "ranges": "dist/data/price-ranges.json",
  "aliases": "server/produce-aliases.json"
};
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const data=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([k,p])=>[k,JSON.parse(await readFile(new URL('../'+p,import.meta.url),'utf8'))])));
 console.log(JSON.stringify(auditPriceSources(data),null,2));
}
