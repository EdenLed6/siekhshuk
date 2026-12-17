import {readFileSync} from 'node:fs';
import {weeklyIndex} from '../scripts/weekly-index.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const ranges=read('../dist/data/price-ranges.json');
export default weeklyIndex(ranges.weeklyOffers?{ranges,branches:read('../dist/data/branches.json'),
  assortment:read('../dist/data/assortment.json'),books:read('./retailer-pricebooks.json'),
  observations:read('../dist/data/branch-prices.json')}:{ranges});
