import {test} from 'node:test';
import assert from 'node:assert/strict';
import {browseProducts,indexItem,searchIndexed} from '../dist/catalog-search.mjs';
import {groupCards} from '../dist/catalog-groups.mjs';
import {readFileSync} from 'node:fs';

const expanded=JSON.parse(readFileSync(new URL('../dist/data/assortment.json',import.meta.url)));
const dairy=Array.from(browseProducts(expanded)).filter(p=>/חלב/.test(p.name+' '+p.category)).map(indexItem);

for(const term of ['חלב','milk'])test(term+' title matches outrank reviewed eggs in the shared dairy category',()=>{
  const cards=groupCards(searchIndexed(dairy,[],term),true,term);
  assert.ok(cards.length>=5);
  for(const item of cards.slice(0,5))assert.match(item.name,/^חלב(?:\s|$|\d)/);
});

test('a reviewed category match cannot hide an exact remote product or break barcode lookup',()=>{
  const product={id:'12345671',name:'חלב',category:'חלב וביצים'};
  assert.equal(searchIndexed(dairy,[product],'חלב')[0].name,'חלב');
  assert.deepEqual(searchIndexed(dairy,[product],product.id).map(p=>p.id),[product.id]);
});
