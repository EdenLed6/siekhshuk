import {appendFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {browseProducts,skuIdentity} from '../dist/catalog-search.mjs';
import {checkoutLine} from '../dist/shopping-eligibility.mjs';
import {decodePriceRange} from '../dist/price-ranges.mjs';
import {displayRanges} from './retail-fallback.mjs';
import {localOffers} from './local-offers.mjs';
import weekly,{shelf} from '../server/weekly-data.mjs';

export function priceCoverage({catalog,assortment,produce,ranges,offers,now}){
  const active=new Map();
  function include(p){
    if(p.name&&!p.review&&!checkoutLine(p)&&/^\d+$/.test(p.id))active.set(skuIdentity(p.id),String(p.id));
  }
  for(const p of browseProducts(assortment))include(p);
  for(const p of catalog.products)include(p);
  const activeBarcodes=active.size;
  for(const p of produce?.products||[])if(p.unit==='kg'&&p.id.startsWith('produce:'))active.set(p.id,p.id);
  const saved=new Map();
  for(const [store,rows] of Object.entries(offers.stores)){
    for(const [code,amount] of rows){
      if(!saved.has(code))saved.set(code,new Map());
      saved.get(code).set(store,amount);
    }
  }

  const withoutSavedOffer=[],unmatchedEndpoints=[];
  const counters=()=>({total:0,matched:0,missing:0,conflicting:0});
  const physicalEndpoints={...counters(),affectedItems:0,byChain:{}};
  const chains=new Map();
  let physicalEstimates=0;
  for(const [code,id] of active){
    const r=decodePriceRange(ranges,id,now);
    if(!r||r.channel==='online')continue;
    physicalEstimates++;
    const prices=saved.get(code);
    if(!prices){
      withoutSavedOffer.push(id);
      continue;
    }
    // Only the extremes are identified in a national range. Other branches are unknown.
    const endpoints=new Map();
    if((r.lowChannel||r.channel)==='physical')endpoints.set(r.minStoreId,r.minAgorot);
    if((r.highChannel||r.channel)==='physical')endpoints.set(r.maxStoreId,r.maxAgorot);
    let affected=false;
    for(const [store,expected] of endpoints){
      const chain=store.split('|')[0],amount=prices.get(store);
      const outcome=amount===expected?'matched':prices.has(store)?'conflicting':'missing';
      if(!chains.has(chain))chains.set(chain,counters());
      for(const stats of [physicalEndpoints,chains.get(chain)]){
        stats.total++;
        stats[outcome]++;
      }
      if(outcome==='matched')continue;
      unmatchedEndpoints.push({id,store,expected,saved:amount??null});
      affected=true;
    }
    if(affected)physicalEndpoints.affectedItems++;
  }
  physicalEndpoints.byChain=Object.fromEntries(chains);
  return {asOf:now.toISOString(),scope:'active barcodes and produce per kg, saved physical offers only, amounts in agorot',
    activeBarcodes,produceItems:active.size-activeBarcodes,physicalEstimates,physicalEndpoints,withoutSavedOffer,unmatchedEndpoints};
}

export function weeklyImpact(offers,weekly){
  const baseline=new Set(),extra=new Set(),branches=new Set();
  let addedOffers=0;
  for(const [id,rows] of Object.entries(offers.stores)){
    const packed=weekly.stores[id]||[],codes=new Set();
    for(let i=0;i<packed.length;i+=3)codes.add(weekly.codes[packed[i]]);
    for(const [code] of rows){
      if(!codes.has(code)){baseline.add(code);continue;}
      addedOffers++;
      branches.add(id);
      extra.add(code);
    }
  }
  return {addedOffers,branches:branches.size,barcodes:extra.size,
    newlyCovered:[...extra].filter(code=>!baseline.has(code)).length};
}

export function writeCoverage(report,dir,summary){
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'price-coverage-gap.json'),JSON.stringify(report)+'\n');
  const e=report.physicalEndpoints;
  const message=`${report.withoutSavedOffer.length} of ${report.physicalEstimates} physical estimates lack a saved branch offer. Shelf stock is unknown. Among the remaining estimates, ${e.matched} of ${e.total} physical endpoints match the exact branch and amount. Gaps include ${e.missing} missing offers and ${e.conflicting} different amounts across ${e.affectedItems} items.`;
  const w=report.weekly;
  const impact=w?' Weekly archives add '+w.addedOffers+' offers at '+w.branches+' branches for '+w.barcodes+
    ' barcodes, including '+w.newlyCovered+' without another saved physical offer.':'';
  console.log(message+impact);
  if(summary)appendFileSync(summary,'\n### Search and comparison coverage\n\n'+message+impact+'\n');
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
  const now=new Date();
  const offers=localOffers({...shelf,branches:read('../dist/data/branches.json'),now});
  const report=priceCoverage({catalog:read('../dist/data/catalog.json'),assortment:read('../dist/data/assortment.json'),
    produce:read('../dist/data/produce.json'),ranges:displayRanges(),offers,now});
  report.weekly=weeklyImpact(offers,weekly);
  writeCoverage(report,process.env.PRICE_DIAGNOSTICS,process.env.GITHUB_STEP_SUMMARY);
}
