import {readFileSync} from 'node:fs';
import {weeklyIndex} from '../scripts/weekly-index.mjs';
import {activeShelf} from '../scripts/active-shelf.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
const ranges=read('../dist/data/price-ranges.json');
const inputs={branches:read('../dist/data/branches.json'),books:read('./retailer-pricebooks.json'),
  observations:read('../dist/data/branch-prices.json'),produce:read('./produce-observations.json')};
const weekly=weeklyIndex({...inputs,ranges,assortment:read('../dist/data/assortment.json')});
export const shelf=activeShelf({...inputs,weekly,withdrawals:ranges.withdrawals,
  report:read('../dist/data/price-refresh-status.json')});
export default shelf.weekly;
