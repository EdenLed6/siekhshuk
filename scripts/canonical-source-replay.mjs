// Replay a single cached weekly chain into the existing physical shadow projection.
import {readFile} from 'node:fs/promises';
import {weeklyEvents,onlineSnapshotEvents,resolveOnline} from '../server/canonical-source-adapters.mjs';
import {buildCanonicalShadow,deriveViews} from '../server/canonical-prices.mjs';
const paths={regional:'dist/data/catalog.json',national:'dist/data/branch-prices.json',retailer:'server/retailer-pricebooks.json',produce:'server/produce-observations.json',directory:'dist/data/branches.json',aliases:'server/produce-aliases.json',ranges:'dist/data/price-ranges.json',online:'dist/data/online-stores.json'};
const data=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([k,p])=>[k,JSON.parse(await readFile(new URL('../'+p,import.meta.url),'utf8'))])));
const asOf=data.ranges.coverage.produceGeneratedOn??data.ranges.coverage.generatedOn;
let extraEvents=[];
if(process.argv.length===4&&process.argv[2]==='--weekly'){
 const records=(await readFile(process.argv[3],'utf8')).trim().split('\n').map(JSON.parse);
 extraEvents=weeklyEvents(records,{chain:records[0]?.chain,asOf});
}else if(process.argv.length!==2)throw Error('Usage: node scripts/canonical-source-replay.mjs [--weekly file.ndjson]');
const shadow=buildCanonicalShadow(data,{asOf,extraEvents}),views=deriveViews(shadow),snapshot=onlineSnapshotEvents(data.online,{asOf}),online=resolveOnline(snapshot,[],{asOf});
console.log(JSON.stringify({asOf,weeklyRows:extraEvents.length,physical:shadow.summary,rangeCount:Object.keys(views.ranges).length,online:{books:snapshot.books,excluded:snapshot.excluded,identities:online.length}},null,2));
