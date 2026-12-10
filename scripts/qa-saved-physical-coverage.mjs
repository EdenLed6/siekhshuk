import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {buildCanonicalShadow,deriveViews} from '../server/canonical-prices.mjs';

const [root,asOf,...chains]=process.argv.slice(2);
const read=path=>JSON.parse(readFileSync(join(root,path),'utf8'));
const data={regional:read('dist/data/catalog.json'),national:read('dist/data/branch-prices.json'),
 retailer:read('server/retailer-pricebooks.json'),produce:read('server/produce-observations.json'),
 directory:read('dist/data/branches.json'),aliases:read('server/produce-aliases.json')};
const target=new Set(chains);
const shadow=buildCanonicalShadow(data,{asOf});
const views=deriveViews(shadow);
const selected=new Set([...views.prices.values()].map(q=>q.key));
const byChain=Object.fromEntries(chains.map(chain=>[chain,{physicalBranches:[],quotes:[],excluded:{}}]));
for(const branch of data.directory.stores){
 if(branch.status==='physical'&&target.has(branch.chainId))byChain[branch.chainId].physicalBranches.push(branch.id);
}
for(const q of shadow.current){
 const chain=q.branch.split('|')[0];
 if(!target.has(chain))continue;
 const record=byChain[chain];
 if(selected.has(q.key)){
  record.quotes.push({branch:q.branch,code:q.code,unit:q.unit,logical:q.logical,agorot:q.agorot,
                      published:q.date,sources:q.evidence});
 }else{
  const status=q.status==='available'?'ambiguous-offer':q.status;
  record.excluded[status]=(record.excluded[status]??0)+1;
 }
}
console.log(JSON.stringify(byChain));
