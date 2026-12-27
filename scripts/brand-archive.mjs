import {readFileSync,writeFileSync,renameSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {buildIdentities,measure} from './catalog-identity.mjs';
import {listings} from './catalog-visual-audit.mjs';
import {skuIdentity} from '../dist/catalog-search.mjs';
import {resolveBrand,competingLabels} from '../dist/brand-picker.mjs';

// Only titles of the same pack vote. A competing label is a veto, never a replacement.
export function archiveCandidate(p,rows){
  if(p.featured||p.review||p.kind==='weighed')return null;
  const pack=measure(...p.size.split(' '));
  if(!pack)return null;
  const named=resolveBrand(p)?.brand;
  const brands=new Set(),votes=new Map();
  for(const [chain,name,description,,qty,unit,weighed,type] of rows){
    if(!chain||chain.trim()!==chain||weighed!=='0'||type!=='1')continue;
    for(const text of new Set([name,description])){
      if(!text)continue;
      const label=resolveBrand({name:text})?.brand;
      if(!label)continue;
      brands.add(label);
      if(measure(qty,unit)!==pack)continue;
      if(!votes.has(label))votes.set(label,new Set());
      votes.get(label).add(chain);
    }
  }
  const confirmed=[...votes].filter(([,chains])=>chains.size>=2);
  const entry=(label,chains)=>[p.id,[p.name,p.brand,p.size,p.fullName||'',label,[...chains].sort()]];
  if(named){
    const other=new Set(confirmed.filter(([label])=>competingLabels(label,named)).flatMap(([,sources])=>[...sources]));
    return other.size?entry(null,other):null;
  }
  if(brands.size!==1||confirmed.length!==1)return null;
  const [label,chains]=confirmed[0];
  return resolveBrand(p,label)?.from==='archive'?entry(label,chains):null;
}
export function buildArchive(input,evidence,date,audit=buildIdentities(input.assortment,evidence,date).audit){
  const raw=new Map(input.assortment.rows.map(([id,,source])=>[id,source]));
  const entries=[];
  for(const p of listings(input).products){
    const key=skuIdentity(p.id);
    if(!evidence[key]||audit[key]?.reason==='held')continue;
    const entry=archiveCandidate(p,evidence[key]);
    // Inconsistent pack data can block a label, but can never grant one.
    if(!entry||entry[1][4]!==null&&audit[key]?.reason!=='reviewed')continue;
    entry[1][1]=raw.get(p.id);
    entries.push(entry);
  }
  return entries;
}
export function snapshot(input,evidence,date){
  const {data,stats,audit}=buildIdentities(input.assortment,evidence,date);
  const entries=buildArchive({...input,identities:data},evidence,date,audit);
  data.brands=Object.fromEntries(entries);
  stats.conflicts=entries.filter(([,row])=>row[4]===null).length;
  stats.archive=entries.length-stats.conflicts;
  return {data,stats,audit};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const [path,date,output]=process.argv.slice(2);
  if(!path||!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error('Expected saved product evidence and YYYY-MM-DD');
  generate(path,date,output);
}
export function generate(path,date,output,report){
  const read=name=>JSON.parse(readFileSync(new URL('../dist/data/'+name+'.json',import.meta.url),'utf8'));
  const {data,stats,audit}=snapshot({catalog:read('catalog'),assortment:read('assortment'),produce:read('produce')},
    JSON.parse(readFileSync(path,'utf8')),date);
  if(!stats.archive||!Object.keys(data.rows).length)throw Error('Empty identity evidence');
  const out=output||new URL('../dist/data/product-identities.json',import.meta.url);
  const temp=output?output+'.tmp':new URL('../dist/data/product-identities.tmp',import.meta.url);
  writeFileSync(temp,JSON.stringify(data)+'\n');
  renameSync(temp,out);
  if(report)writeFileSync(report,JSON.stringify({stats,chains:data.chains,audit})+'\n');
  console.log(JSON.stringify(stats));
}
