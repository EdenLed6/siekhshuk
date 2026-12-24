// Read-only audit. Public price decisions remain with the collectors and their validation gates.
import {appendFileSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const tables=['מחירים','כיסוי יומי','מוצרים'];
const count=n=>Number.isSafeInteger(n)&&n>=0?n:null;
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const chainId=id=>/^[a-zA-Z0-9_.:-]+$/.test(id);
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s);
const pair=s=>/^\d+\|\d+$/.test(s);

function archiveProgress(data,day){
  // Exports use UTC. The Israel calendar day may have started before UTC midnight.
  const utcDay=new Date(day+'T00:00:00Z').getTime();
  if(!date(data.date)||![utcDay,utcDay-86400000].includes(Date.parse(data.date))||!record(data.chains))return null;
  const entries=Object.entries(data.chains);
  if(!entries.length)return null;
  const missing={};
  let ready=0;
  for(const [id,row] of entries){
    if(!chainId(id)||!Array.isArray(row?.missing)||!Array.isArray(row.ready))return null;
    const all=[...row.ready,...row.missing];
    if(all.length!==tables.length||!tables.every(t=>all.includes(t)))return null;
    ready+=row.ready.length;
    if(row.missing.length)missing[id]=row.missing;
  }
  return {date:data.date,ready,required:entries.length*tables.length,missing,
    complete:entries.length-Object.keys(missing).length,chains:entries.length};
}

function chainEvidence(id,row){
  if(row.chain!==id||row.stage!=='weekly_price_parsing'||count(row.positivePairs)===null)return null;
  const candidates=row.sameNumberCandidates;
  const sameNumberCandidates=record(candidates)?{}:null;
  for(const [key,options] of Object.entries(candidates??{})){
    if(!pair(key)||!Array.isArray(options)||!options.every(o=>pair(o?.pair)&&date(o.coverageDate)&&typeof o.inWindow==='boolean'))return null;
    sameNumberCandidates[key]=options.map(({pair,coverageDate,inWindow})=>({pair,coverageDate,inWindow}));
  }
  return {reason:/^[a-z_]+$/.test(row.reason)?row.reason:null,positivePairs:row.positivePairs,
    sameNumberCandidates,zeroRows:count(row.zeroStatusRows),zeroPairs:count(row.inWindowZeroStatusPairs),
    zeroBranches:count(row.inWindowZeroStatusBranches),zeroBarcodes:count(row.inWindowZeroStatusBarcodes)};
}

function reviewRows(rows){
  if(!Array.isArray(rows)||!rows.every(r=>typeof r?.store==='string'&&/^[a-zA-Z0-9_:./|-]+$/.test(r.store)&&
    typeof r.reason==='string'&&/^[a-z0-9_]+$/.test(r.reason)&&['retained','retained_book','omitted'].includes(r.action)))return null;
  return rows.map(({store,reason,action,code,previous,candidate})=>({store,reason,action,
    code:/^(?:\d+|produce:[a-z0-9-]+)$/.test(code)?code:null,
    previous:date(previous)?previous:null,candidate:date(candidate)?candidate:null}));
}

function mixedCodes(audit){
  if(!record(audit))return null;
  const result={};
  for(const [store,row] of Object.entries(audit)){
    if(!/^[a-zA-Z0-9_.:-]+\|\d+\|\d+$/.test(store))return null;
    const codes=row?.mixedStatusCodes;
    if(codes!=null&&(!Array.isArray(codes)||!codes.every(c=>typeof c==='string'&&/^\d+$/.test(c))))return null;
    result[store]=codes??null;
  }
  return result;
}

function catalogGaps(assortment,catalog,ranges){
  // Match catalog_scope in refresh_price_ranges.py, not the separate shopper search population.
  const bare=code=>code.replace(/^0+/,'');
  const codes=new Set([...assortment.rows.map(row=>bare(row[0])),...catalog.products.map(p=>bare(p.id))]);
  const preserved=new Set();
  for(const [row,,state] of assortment.preserved||[]){
    const code=bare(row[0]);
    if(state==='missing'&&!codes.has(code))preserved.add(code);
  }
  return {packages:codes.size,withoutRange:[...codes].filter(code=>!Object.hasOwn(ranges.rows,code)).sort(),
    preservedOutsideLookup:[...preserved].sort()};
}

export function collectDataGaps({report,ranges,branches,assortment,catalog,dir,expected}){
  const source=name=>report.sources.find(s=>s.source===name);
  const range=source('catalog-price-ranges'),books=source('retailer-shufersal');
  const current=!expected||(expected.runId===report.runId&&expected.stage===report.stage);
  const weekly=current&&report.stage==='weekly';
  const invalid=[];
  function optional(file,project){
    try{
      const value=project(JSON.parse(readFileSync(join(dir,file),'utf8')));
      if(value!==null)return value;
    }catch(error){
      if(error.code==='ENOENT')return null;
    }
    invalid.push(file);
    return null;
  }
  const dailyFile=(file,project)=>current&&report.stage==='refresh'?optional(file,project):null;
  const daily={};
  for(const id of ['api-regional','api-national','api-online','api-produce']){
    const rows=dailyFile(id+'-review.json',reviewRows);
    daily[id]={count:source(id)?.reviewCount??rows?.length??null,rows};
  }
  const exports=weekly?optional('weekly-exports.json',data=>archiveProgress(data,report.localDate)):null;
  const ids=new Set([...ranges.coverage.fullChainArchives,...(range.completedChains||[]),...(range.missingRequiredChains||[])]);
  const chains={},uncheckedChains=[];
  for(const id of [...ids].sort()){
    if(!chainId(id))continue;
    const evidence=weekly?optional('chain-evidence-'+encodeURIComponent(id)+'.json',row=>chainEvidence(id,row)):null;
    if(evidence)chains[id]=evidence;
    else uncheckedChains.push(id);
  }
  const regressions=weekly?optional('catalog-price-ranges-review.json',rows=>{
    if(!Array.isArray(rows))return null;
    const issues=rows.filter(row=>row.reason==='date_regressed');
    // A partial export reports omitted codes even when the two endpoint dates were unavailable.
    if(!issues.every(r=>/^\d+$/.test(r.code)&&['retained','omitted'].includes(r.action)&&
      (date(r.previous)&&date(r.candidate)||r.action==='omitted'&&r.previous==null&&r.candidate==null)))return null;
    return issues.map(({code,previous=null,candidate=null,action})=>({code,previous,candidate,action}));
  }):null;
  const coverage=current?optional('price-coverage-gap.json',data=>{
    const endpoints=data.physicalEndpoints;
    if(!Array.isArray(data.withoutSavedOffer)||!data.withoutSavedOffer.every(id=>typeof id==='string'&&/^(?:\d+|produce:[a-z0-9_-]+)$/.test(id))||
       count(endpoints?.missing)===null||count(endpoints.conflicting)===null)return null;
    return {withoutSavedOffer:data.withoutSavedOffer,missing:endpoints.missing,conflicting:endpoints.conflicting};
  }):null;
  return {runId:report.runId,stage:report.stage,localDate:report.localDate,current,invalid,
    scope:'Snapshot and stage diagnostics only. Null means unchecked. Counts overlap and do not establish availability.',
    ranges:{generatedOn:ranges.coverage.generatedOn,retained:!!range.aggregateRetained||range.status==='retained',
      status:range.status,missing:range.missingRequiredChains??null,pending:report.pendingWeekly?.includes(range.source)??false},
    catalog:catalogGaps(assortment,catalog,ranges),coverage,exports,chains,uncheckedChains,daily,
    directory:{held:branches.stores.filter(b=>b.retainedAsOf).map(b=>b.id).sort(),
      changes:dailyFile('branch-directory-review.json',reviewRows),
      nationalRows:source('api-national')?.reviewsByReason?.disputed_branch??null,
      produceRows:source('api-produce')?.reviewsByReason?.disputed_branch??null},
    direct:{retry:books.retryBranches??null,retained:books.retainedBranches??null,
      mixedStatusCodes:dailyFile('retailer-branches.json',mixedCodes)},
    dateRegressions:{count:range.reviewsByReason?.date_regressed??regressions?.length??null,rows:regressions}};
}

export function writeDataGaps(gaps,dir,summary){
  mkdirSync(dir,{recursive:true});
  writeFileSync(join(dir,'price-data-gaps.json'),JSON.stringify(gaps)+'\n');
  if(!summary)return;
  const {exports:e,direct,directory,catalog,coverage,chains}=gaps;
  const unknown='not checked';
  const rows=Object.values(chains);
  const candidates=rows.flatMap(row=>Object.values(row.sameNumberCandidates||{}));
  const checkedBooks=Object.values(direct.mixedStatusCodes||{}).filter(Array.isArray);
  const lines=['','### Price data gaps','',
    gaps.current?'Current snapshot. Counts may overlap.':'Previous snapshot only. This stage did not generate a matching report.',
    '- Range index: '+(gaps.ranges.retained?'retained':gaps.ranges.pending?'pending weekly refresh':'on file')+
      ', generated '+(date(gaps.ranges.generatedOn)?gaps.ranges.generatedOn:unknown),
    '- Weekly files: '+(e?e.ready+'/'+e.required+' ready, '+e.complete+'/'+e.chains+' complete archives':unknown),
    '- Chain diagnostics: '+rows.length+' checked, '+gaps.uncheckedChains.length+' unchecked',
    '- Same-number leads among checked chains: '+(rows.length&&rows.every(r=>r.sameNumberCandidates)?candidates.filter(v=>v.length).length:unknown),
    '- Checked chains with zero-status rows and no positive pairs: '+(rows.length&&rows.every(r=>r.zeroRows!==null)?rows.filter(r=>r.zeroRows>0&&!r.positivePairs).length:unknown),
    '- Directory holds: '+directory.held.length+', direct pricebooks pending retry: '+(direct.retry?.length??unknown),
    '- Mixed status codes in checked books: '+(checkedBooks.length?checkedBooks.flat().length+' across '+checkedBooks.length+' books':unknown),
    '- Disputed branch rows (national / produce): '+(directory.nationalRows??unknown)+' / '+(directory.produceRows??unknown),
    '- Date regressions in the range report: '+(gaps.dateRegressions.count??unknown),
    '- Packages without an indexed range: '+catalog.withoutRange.length+'/'+catalog.packages+
      ', preserved outside the weekly lookup: '+catalog.preservedOutsideLookup.length,
    '- Physical estimates without a saved offer: '+(coverage?.withoutSavedOffer.length??unknown),
    '- Missing / conflicting physical endpoints: '+(coverage?.missing??unknown)+' / '+(coverage?.conflicting??unknown),
    '- Unreadable or invalid diagnostics: '+gaps.invalid.length,
    'See `price-data-gaps.json` in the stage diagnostics for identifiers and evidence.',''];
  appendFileSync(summary,lines.join('\n'));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const dir=process.argv[2];
  if(!dir)throw new Error('A diagnostics directory is required');
  const read=name=>JSON.parse(readFileSync(new URL('../dist/data/'+name+'.json',import.meta.url),'utf8'));
  const env=process.env;
  const expected=env.GITHUB_RUN_ID?{runId:env.GITHUB_RUN_ID+'-'+env.GITHUB_RUN_ATTEMPT,stage:env.GITHUB_JOB}:null;
  const gaps=collectDataGaps({dir,expected,report:read('price-refresh-status'),ranges:read('price-ranges'),
    branches:read('branches'),assortment:read('assortment'),catalog:read('catalog')});
  writeDataGaps(gaps,dir,env.GITHUB_STEP_SUMMARY);
}
