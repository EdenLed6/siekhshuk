import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { compareBasket, selectStores } from '../dist/compare.mjs';

const catalogUrl = new URL('../dist/data/catalog.json', import.meta.url);

async function readCatalog() {
  return JSON.parse(await readFile(catalogUrl, 'utf8'));
}

function assertDate(text) {
  assert.equal(typeof text, 'string');
  assert.ok(Number.isFinite(Date.parse(text)), 'Unparseable source date: ' + text);
}

function assertUniqueIds(records) {
  const all = records.map(record => record.id);
  assert.ok(all.every(id => typeof id === 'string' && id.length));
  assert.equal(new Set(all).size, all.length, 'Duplicate identifiers');
}

test('הנתונים המוגשים לצרכן כוללים ברקודים, מקור ותאריך לכל סניף', async t => {
  const { products, stores } = await readCatalog();
  assert.ok(stores.length >= 2, 'A live basket comparison needs at least two branches');
  assert.ok(products.length >= 2, 'A shopper needs a selection of exact products');
  assertUniqueIds(products);
  assertUniqueIds(stores);
  for (const product of products) {
    assert.match(product.id, /^\d+$/);
    assert.ok(typeof product.name === 'string' && product.name.trim());
    assert.ok(typeof product.category === 'string' && product.category.trim());
  }
  const ids = new Set(products.map(x => x.id));
  const usable = new Set();
  const chains = new Set();
  const cities = new Set();
  let observations = 0;
  for (const store of stores) {
    for (const property of ['name', 'chain', 'city']) {
      assert.ok(typeof store[property] === 'string' && store[property].trim(), store.id + ' missing ' + property);
    }
    assert.ok(['https:', 'http:'].includes(new URL(store.sourceUrl).protocol), 'Missing HTTP source for ' + store.id);
    assertDate(store.asOf);
    if (store.lat != null || store.lon != null) {
      assert.ok(Number.isFinite(store.lat) && Math.abs(store.lat) <= 90);
      assert.ok(Number.isFinite(store.lon) && Math.abs(store.lon) <= 180);
    }
    chains.add(store.chain);
    cities.add(store.city);
    for (const [id, price] of Object.entries(store.prices)) {
      assert.ok(Number.isSafeInteger(price) && price > 0, store.id + ' invalid regular price for ' + id);
      if (ids.has(id)) {
        observations++;
        usable.add(id);
      }
    }
  }
  assert.equal(usable.size, ids.size, 'One or more listed products has no published price in any covered branch');
  t.diagnostic(JSON.stringify({ products: ids.size, stores: stores.length, chains: chains.size, cities: cities.size, priceObservations: observations }));
});

test('תרחיש מחושב עצמאית מול קובץ הנתונים שהאתר מגיש בפועל', async t => {
  const { products, stores } = await readCatalog();
  const cities = new Set(stores.map(store => store.city));
  const eligibleIds = new Set(products.map(x => x.id));
  let candidate;
  for (const city of cities) {
    const cityStores = stores.filter(s => s.city === city);
    for (let i = 0; i < cityStores.length; i++) {
      const left = cityStores[i];
      for (const right of cityStores.slice(i + 1)) {
        const codes = Object.keys(left.prices).filter(id => eligibleIds.has(id) && right.prices[id] > 0).slice(0, 3);
        if (codes.length && (!candidate || codes.length > candidate.codes.length)) candidate = { city, cityStores, codes };
        if (candidate?.codes.length === 3) break;
      }
      if (candidate?.codes.length === 3) break;
    }
    if (candidate?.codes.length === 3) break;
  }
  assert.ok(candidate, 'No pair of branches in one city carries a price for the same exact product');
  const { city, cityStores, codes } = candidate;
  const basket = Object.fromEntries(codes.map((id, i) => [id, i + 1]));
  const expected = cityStores.filter(s => codes.every(id => s.prices[id] > 0)).map(s => ({
    id: s.id, total: codes.reduce((sum, id) => sum + s.prices[id] * basket[id], 0),
  }));
  const rows = compareBasket(selectStores(stores, { city }), basket);
  assert.equal(rows.length, cityStores.length);
  assert.equal(rows.filter(x => x.complete).length, expected.length);
  assert.ok(expected.length >= 2, 'Only one independently priceable branch');
  assert.equal(rows[0].totalAgorot, Math.min(...expected.map(x => x.total)));
  for (const row of rows) {
    const store = cityStores.find(s => s.id === row.store.id);
    assert.ok(store);
    const missing = codes.filter(id => !Object.hasOwn(store.prices, id));
    assert.deepEqual([...row.missing].sort(), [...missing].sort());
    const total = codes.filter(id => !missing.includes(id)).reduce((sum, id) => sum + store.prices[id] * basket[id], 0);
    assert.equal(row.totalAgorot, total);
  }
  t.diagnostic(JSON.stringify({ city, basket, independentTotalsAgorot: expected, cheapestAgorot: rows[0].totalAgorot }));
});

test('סניפים שכתובת הרחוב שלהם בעיר אחרת אינם מופיעים תחת העיר השגויה', async () => {
  const {stores} = await readCatalog();
  const conflicts = [['cerberus:ramilevi','64',4000], ['shufersal:shufersal','368',4000], ['carrefour:carrefour','752',5000]];
  for (const [chain, id, incorrectCity] of conflicts) {
    assert.equal(stores.some(s => s.chainId === chain && s.storeId === id && s.cityCode === incorrectCity), false);
  }
});

test('הקטלוג הרחב כולל ברקודים תקינים וייחודיים, שמות אריזה וקטגוריות',async t=>{
  const data=JSON.parse(await readFile(new URL('../dist/data/assortment.json',import.meta.url),'utf8'));
  assert.ok(data.rows.length>1000);
  assert.ok(data.sources.length>=2);
  assertDate(data.updated);
  const ids=new Set(),categories=new Set();
  for(const [id,name,,size,category] of data.rows) {
    assert.match(id,/^(?:\d{8}|\d{12,14})$/);
    const sum=[...id].reverse().reduce((s,d,i)=>s+Number(d)*(i%2?3:1),0);
    assert.equal(sum%10,0,id);
    assert.ok(name.trim() && category.trim());
    assert.equal(typeof size,'string');
    ids.add(id.replace(/^0+/,''));categories.add(category);
  }
  assert.equal(data.rows.length,ids.size);
  t.diagnostic(JSON.stringify({barcodes:ids.size,categories:categories.size,sourceCounts:data.sourceCounts}));
});
