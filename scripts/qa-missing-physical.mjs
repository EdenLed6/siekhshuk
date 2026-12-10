import {readFileSync} from 'node:fs';
import {identity,buildCanonicalShadow,deriveViews} from '../server/canonical-prices.mjs';
import {weeklyEvents} from '../server/canonical-source-adapters.mjs';
import {join} from 'node:path';

const [root,input,asOf]=process.argv.slice(2);
const read=(p)=>JSON.parse(readFileSync(join(root,p),'utf8'));
const {codes,weekly}=JSON.parse(readFileSync(input,'utf8'));
const target=new Set(codes);
const data={regional:read('dist/data/catalog.json'),national:read('dist/data/branch-prices.json'),
 retailer:read('server/retailer-pricebooks.json'),produce:read('server/produce-observations.json'),
 directory:read('dist/data/branches.json'),aliases:read('server/produce-aliases.json')};
const allow=new Set([...read('dist/data/assortment.json').rows.map(row=>row[0]),...data.regional.products.map(p=>p.id)].map(code=>String(code).replace(/^0+/,'')).filter(code=>target.has(code)));
const stores=new Set(data.directory.stores.filter(s=>s.status==='physical').map(s=>s.id));
const strict=weekly.flatMap(records=>weeklyEvents(records,{chain:records[0].chain,asOf}))
 .filter(e=>stores.has(e.branch)&&allow.has(JSON.parse(identity(e))[2]));
const simulated=strict.map(e=>e.status==='unverified'&&e.rawStatus===''&&Number.isSafeInteger(e.agorot)&&e.agorot>0?{...e,status:'available'}:e);
let report={};
for(const [name,events] of Object.entries({snapshots:[],strict,simulated})){
 const shadow=buildCanonicalShadow(data,{asOf,extraEvents:events});
 const views=deriveViews(shadow);
 const cases={};
 for(const q of shadow.current){
  if(q.unit!=='package'||!target.has(q.code))continue;
  (cases[q.code]??=[]).push({branch:q.branch,status:q.status,date:q.date,agorot:q.agorot,evidence:q.evidence,
                            selected:views.prices.has(JSON.stringify([q.branch,q.code]))});
 }
 report[name]=cases;
}
console.log(JSON.stringify(report));
