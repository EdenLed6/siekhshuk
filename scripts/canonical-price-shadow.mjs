// Run against checked-in source snapshots; never fetches or writes production data.
import {readFile,writeFile} from 'node:fs/promises';
import {buildCanonicalShadow,deriveViews,compareProduce} from '../server/canonical-prices.mjs';
const paths={
  "regional": "dist/data/catalog.json",
  "national": "dist/data/branch-prices.json",
  "retailer": "server/retailer-pricebooks.json",
  "produce": "server/produce-observations.json",
  "directory": "dist/data/branches.json",
  "aliases": "server/produce-aliases.json",
  "ranges": "dist/data/price-ranges.json"
};
const data=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([key,path])=>[key,JSON.parse(await readFile(new URL('../'+path,import.meta.url),'utf8'))])));
const asOf=data.ranges.coverage.produceGeneratedOn??data.ranges.coverage.generatedOn;
const shadow=buildCanonicalShadow(data,{asOf});const views=deriveViews(shadow);
console.log(JSON.stringify({asOf,shadow:shadow.summary,derived:{packageRanges:Object.keys(views.ranges).filter(x=>!x.startsWith('produce:')).length,produceRanges:Object.keys(views.ranges).filter(x=>x.startsWith('produce:')).length,ambiguous:views.ambiguous,produceDifferences:compareProduce(views,data.ranges),orange:views.ranges['produce:orange']}},null,2));
// Optional local output: explicitly outside dist/server; never overwrite an existing file.
if(process.argv.length===4&&process.argv[2]==='--output'){
 const {resolve,relative,sep}=await import('node:path');const path=resolve(process.argv[3]);const root=resolve(new URL('..',import.meta.url).pathname);const rel=relative(root,path);
 if(rel===''||(!rel.startsWith('..'+sep)&&rel!=='..'))throw Error('Shadow output must be outside the repository');
 await writeFile(path,JSON.stringify({shadow,ranges:views.ranges})+'\n',{flag:'wx'});
}else if(process.argv.length!==2)throw Error('Usage: node scripts/canonical-price-shadow.mjs [--output /outside/repo.json]');
