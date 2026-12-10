import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {compareBasket} from '../dist/compare.mjs';
import {buildCanonicalShadow,deriveViews,shadowBasket} from '../server/canonical-prices.mjs';
import {runComparison,compareRangeCoverage} from '../server/canonical-dual-run.mjs';

test('dual-run classifies legacy rows and blocks coverage loss',async()=>{
const paths={
  "regional": "dist/data/catalog.json",
  "national": "dist/data/branch-prices.json",
  "retailer": "server/retailer-pricebooks.json",
  "produce": "server/produce-observations.json",
  "directory": "dist/data/branches.json",
  "aliases": "server/produce-aliases.json",
  "ranges": "dist/data/price-ranges.json"
};
const data=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([k,p])=>[k,JSON.parse(await readFile(new URL('../'+p,import.meta.url),'utf8'))])));
const asOf=data.ranges.coverage.produceGeneratedOn??data.ranges.coverage.generatedOn;
const r=runComparison(data,deriveViews(buildCanonicalShadow(data,{asOf})),compareBasket,shadowBasket);

 const c=r.regional.counts;assert.equal(c.oldRows,c.sameAmountAndDate+c.sameAmountDifferentDate+c.changedAmount+c.missing+c.nonPhysical);
 assert.equal(r.regional.baskets.tested,r.regional.baskets.identical+r.regional.baskets.differences.length);
 const f=r.fallback.counts;assert.equal(f.overlap,f.canonicalNewer+f.canonicalOlder+f.sameDate+f.missing);
 if(r.ranges.missingOldPhysical||r.ranges.oldOnlineOnly||r.ranges.ranges.different)assert.equal(r.ranges.gate,'blocked');
});
test('physical projection cannot replace missing physical or online-only ranges',()=>{
 const index={"stores":["a|1|1","a|1|413"],"onlineStoreId":"a|1|413","rows":{"123":[100,200,2,0,0,1,0,0],"456":[500,500,1,0,0,1,1,1]}};
 const r=compareRangeCoverage(index,{ranges:{}});
 assert.equal(r.missingOldPhysical,1);assert.equal(r.oldOnlineOnly,1);assert.equal(r.gate,'blocked');
});
