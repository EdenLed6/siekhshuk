// Online integration — run with node --use-env-proxy tests/api-live.mjs.
import assert from 'node:assert/strict';
import coverage from '../dist/data/online-stores.json' with {type:'json'};
import { api } from '../server/api.mjs';

const rest = async (path, params) => {
  const url = new URL(path, 'https://qa.example/');
  url.search = new URLSearchParams(params);
  const res = await api(new Request(url));
  const data = await res.json();
  assert.equal(res.status, 200, JSON.stringify(data));
  return data;
};

const basket = { '7290000066318': 2, '7290000066134': 1 };
const [search, comparison] = await Promise.all([
  rest('/api/products', { q: 'במבה' }),
  rest('/api/basket', { city: 'תל אביב', items: JSON.stringify(basket) }),
]);
assert.ok(search.products.some(product => product.id === '7290000066318'), 'Core Bamba barcode missing from broad search');
assert.equal(new Set(search.products.map(p => p.id)).size, search.products.length);
const rows = comparison.results;
const complete = rows.filter(row => row.complete);
assert.ok(complete.length >= 2, 'Real two-item basket is not comparable');
assert.equal(rows[0].totalAgorot, Math.min(...complete.map(row => row.totalAgorot)));
for (const { store, complete, totalAgorot } of rows) {
  assert.ok(store.address && store.city && !/מחסן|ליקוט|משלוחים|אינטרנט|אונליין/.test(store.name));
  const lines = Object.entries(basket).filter(([code]) => Object.hasOwn(store.prices, code));
  assert.equal(complete, lines.length === 2);
  assert.equal(totalAgorot, lines.reduce((sum, [code, qty]) => sum + qty * store.prices[code], 0));
}
console.log(JSON.stringify({ queryResults: search.products.length, full: complete.length, pricedBranches: rows.length, physicalDirectory: comparison.totalStores, asOf: comparison.asOf,
  firstFive: complete.slice(0, 5).map(row => ({ chain: row.store.chain, name: row.store.name, address: row.store.address, totalAgorot: row.totalAgorot })) }, null, 2));

const online = await rest('/api/online',{city:'תל אביב-יפו',items:JSON.stringify(basket)});
const referenceIds = new Set(online.references.map(s => s.name));
assert.ok(online.results.length, 'No online pricebooks returned for the Tel Aviv integration basket');
for (const row of online.results) {
  const s = row.store;
  assert.equal(s.channel,'online');
  assert.ok(coverage.stores.some(book=>book.chainId===s.chainId && book.storeId===s.storeId && book.subChainId===s.subChainId && book.cities.includes('תל אביב-יפו')));
  assert.ok(s.coverageUrl && s.pricebookScope !== 'reference' && !referenceIds.has(s.name));
  const calculated = Object.entries(basket).filter(([id]) => Object.hasOwn(s.prices,id)).reduce((total,[id,n])=>total + n*s.prices[id],0);
  assert.equal(row.totalAgorot,calculated);
  if (s.additionalFeesUnknown || s.deliveryFeeAgorot == null || s.minimumAgorot == null || row.belowMinimum || !row.complete) {
    assert.equal(row.deliveryTotalAgorot,null);
  }
}
const hazi = online.results.find(r=>r.store.chainId==='hazihinam:hazihinam');
assert.ok(hazi && hazi.store.storeId==='103');
const farCity = await rest('/api/online',{city:'ירושלים',items:JSON.stringify(basket)});
assert.ok(!farCity.results.some(r=>r.store.chainId==='hazihinam:hazihinam'));
console.log(JSON.stringify({channel:'online',telAvivEligible:online.totalStores, priced:online.results.length,fullyPriced:online.results.filter(r=>r.complete).length,
  withKnownDelivery:online.results.filter(r=>r.deliveryTotalAgorot!=null).length,referenceCount:online.references.length,
  hazi:{date:hazi.store.asOf,subtotalAgorot:hazi.totalAgorot,minimumAgorot:hazi.store.minimumAgorot,deliveryTotal:hazi.deliveryTotalAgorot,belowMinimum:hazi.belowMinimum},
  jerusalemEligible:farCity.totalStores, unavailable:online.unavailableStores},null,2));
