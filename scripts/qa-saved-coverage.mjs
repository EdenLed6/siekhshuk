import {readFile} from 'node:fs/promises';
import {weeklyEvents} from '../server/canonical-source-adapters.mjs';
import {buildCanonicalShadow,deriveViews} from '../server/canonical-prices.mjs';
import {compareRangeCoverage} from '../server/canonical-dual-run.mjs';

const [asOf,input]=process.argv.slice(2);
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
 console.log(JSON.stringify({coverage:compareRangeCoverage(data.ranges,baseline,{includeCodes:true}),counts:Object.fromEntries(before)}));
}else{
 const records=(await readFile(input,'utf8')).trimEnd().split('\n').map(JSON.parse);
 const events=weeklyEvents(records,{asOf,chain:records[0].chain});
 const shadow=buildCanonicalShadow(data,{asOf,extraEvents:events});
 const after=counts(deriveViews(shadow));
 const delta=Object.fromEntries([...new Set([...before.keys(),...after.keys()])]
  .map(code=>[code,(after.get(code)??0)-(before.get(code)??0)]).filter(([,change])=>change));
 console.log(JSON.stringify({rows:events.length,weekly:shadow.summary.byView.weekly??{},delta}));
}
