import {readFile} from 'node:fs/promises';
import {compareBasket} from '../dist/compare.mjs';
import {buildCanonicalShadow,deriveViews,shadowBasket} from '../server/canonical-prices.mjs';
import {runComparison,compareRangeCoverage} from '../server/canonical-dual-run.mjs';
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
const includeCodes=process.argv.includes('--include-codes');
const r=runComparison(data,deriveViews(buildCanonicalShadow(data,{asOf})),compareBasket,shadowBasket,{includeCodes});
console.log(JSON.stringify({asOf,...r},null,2));
