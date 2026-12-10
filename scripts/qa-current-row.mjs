import {readFile} from 'node:fs/promises';
import {weeklyEvents} from '../server/canonical-source-adapters.mjs';
import {buildCanonicalShadow,deriveViews} from '../server/canonical-prices.mjs';
import {compareRangeCoverage} from '../server/canonical-dual-run.mjs';

const [asOf,input,targetPath]=process.argv.slice(2);
const paths={regional:'dist/data/catalog.json',national:'dist/data/branch-prices.json',retailer:'server/retailer-pricebooks.json',produce:'server/produce-observations.json',directory:'dist/data/branches.json',aliases:'server/produce-aliases.json',ranges:'dist/data/price-ranges.json'};
const data=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([key,path])=>[key,JSON.parse(await readFile(path,'utf8'))])));
const baseline=deriveViews(buildCanonicalShadow(data,{asOf}));
const counts=views=>{
 const result=new Map();
 for(const q of views.prices.values())if(q.unit==='package')result.set(q.code,(result.get(q.code)??0)+1);
 return result;
};
const before=counts(baseline);
if(!input){
 console.log(JSON.stringify({coverage:compareRangeCoverage(data.ranges,baseline,{includeCodes:true}),counts:Object.fromEntries(before),legacy:Object.fromEntries(JSON.parse(await readFile(targetPath,'utf8')).map(code=>{ const row=data.ranges.rows[code]; return [code,[...row.slice(0,3),data.ranges.dates[row[3]],data.ranges.dates[row[4]],row[5],data.ranges.stores[row[6]],data.ranges.stores[row[7]]]]; }))}));
}else{
 const records=(await readFile(input,'utf8')).trimEnd().split('\n').map(JSON.parse);
 // The offline exporter already excludes ended rows. Only a positive package price
 // with blank retailer status is changed in-memory for this experiment.
 let promoted=0;
 for(const row of records){
  if(row.type==='event'&&row.rawStatus===''&&row.status==='unverified'&&Number.isSafeInteger(row.agorot)&&row.agorot>0){
   row.status='available';
   promoted++;
  }
 }
 const events=weeklyEvents(records,{asOf,chain:records[0].chain});
 const shadow=buildCanonicalShadow(data,{asOf,extraEvents:events});
 const views=deriveViews(shadow);
 const after=counts(views);
 const targets=new Set(JSON.parse(await readFile(targetPath,'utf8')));
 const quotes=[];
 for(const q of views.prices.values()){
  if(q.unit!=='package'||!targets.has(q.code))continue;
  quotes.push([q.code,q.branch,q.agorot,q.date,q.evidence.filter(e=>e.view==='weekly').map(e=>e.file)]);
 }
 const delta=Object.fromEntries([...new Set([...before.keys(),...after.keys()])]
  .map(code=>[code,(after.get(code)??0)-(before.get(code)??0)]).filter(([,change])=>change));
 console.log(JSON.stringify({rows:events.length,promoted,weekly:shadow.summary.byView.weekly??{},delta,quotes}));
}
