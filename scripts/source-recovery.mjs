import {appendFileSync,existsSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {skuIdentity} from '../dist/catalog-search.mjs';

const providers=['citymarket:citymarket','cerberus:ramilevi','laib:victory','laib:mshuk'];

// Discovery and historical overlap are scheduling hints only, never shopper quotes.
export function recoveryPlan({day,branches,weekly,missing,selected,listings}){
  const gaps=new Set(missing.map(skuIdentity)), targets=new Set(selected);
  const stores=new Map(branches.filter(b=>b.status==='physical'&&!b.retainedAsOf).map(b=>[b.id,b]));
  const pending=new Map(),unmapped=new Set(),listed=new Set();
  for(const {chain,date,files} of listings){
    if(date!==day||!providers.includes(chain)||!files||typeof files!=='object'||Array.isArray(files))continue;
    listed.add(chain);
    for(const [id,file] of Object.entries(files)){
      const branch=stores.get(id);
      if(!branch||id.split('|')[0]!==chain||targets.has(id)||!file)continue;
      if(!branch.city||!branch.address||!branch.coordinateSource){unmapped.add(id);continue;}
      const matches=new Set(),rows=weekly?.stores[id]||[];
      for(let i=0;i<rows.length;i+=3){
        const code=skuIdentity(weekly.codes[rows[i]]);
        if(gaps.has(code))matches.add(code);
      }
      pending.set(id,{file,matches,remaining:new Set(matches)});
    }
  }
  const candidates=[],covered=new Set();
  while(pending.size){
    let best=null;
    for(const [id,{remaining}] of pending){
      if(best===null||remaining.size>pending.get(best).remaining.size||
         (remaining.size===pending.get(best).remaining.size&&id<best))best=id;
    }
    const {file,matches,remaining}=pending.get(best);
    pending.delete(best);
    candidates.push({id:best,file,historicalMatches:matches.size,additional:remaining.size});
    for(const code of remaining){
      covered.add(code);
      for(const item of pending.values())item.remaining.delete(code);
    }
  }
  return {day,scope:'Unverified candidates only. Historical overlap is not availability.',
    listingsObserved:[...listed],needsLocation:unmapped.size,distinctHistoricalMatches:covered.size,candidates};
}

export function reportRecovery(dir,summary,missing,read){
  if(!dir)return;
  const note=line=>{
    console.log(line);
    if(summary)appendFileSync(summary,'\n'+line+'\n');
  };
  const optional=name=>{
    const path=join(dir,name+'.json');
    return existsSync(path)?JSON.parse(readFileSync(path,'utf8')):null;
  };
  try{
    const progress=optional('weekly-exports');
    if(progress){
      const rows=Object.entries(progress.chains),done=rows.filter(([,v])=>!v.missing.length).length;
      const next=rows.filter(([id,v])=>/^[\w:.-]+$/.test(id)&&v.missing.length===1)
        .map(([id,v])=>id+' ('+v.missing[0]+')');
      note('Weekly exports: '+done+'/'+rows.length+' required chains complete. '+
        (next.length?'One file missing: '+next.join(', ')+'. ':'')+'See weekly-exports.json.');
    }
    const listings=providers.map(chain=>optional('discovery-'+chain.split(':')[1])).filter(Boolean);
    if(!listings.length)return;
    const status=read('../dist/data/price-refresh-status.json');
    const direct=status.sources.find(s=>s.source==='retailer-shufersal');
    const selected=[...Object.keys(read('../server/retailer-pricebooks.json').stores),
      ...(direct?.skippedBranches||[]),...(direct?.retryBranches||[]),...Object.keys(optional('retailer-branches')||{})];
    const plan=recoveryPlan({day:status.localDate,branches:read('../dist/data/branches.json').stores,
      weekly:read('../dist/data/price-ranges.json').weeklyOffers,missing,selected,listings});
    writeFileSync(join(dir,'pricebook-candidates.json'),JSON.stringify(plan)+'\n');
    note('Branch discovery: '+plan.candidates.length+' mapped candidates. Historical overlap with '+
      plan.distinctHistoricalMatches+' distinct missing products. No prices accepted from this report.');
  }catch(error){
    console.warn('::warning::Source diagnostics unavailable: '+error.name);
  }
}
