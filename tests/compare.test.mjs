import { test } from 'node:test';
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { compareBasket, selectStores } from '../dist/compare.mjs';

const milkOneLiter = '7290000000010';
const milkTwoLiters = '7290000000027';
const bread = '7290000000034';
const city = 'תל אביב-יפו';

function branch(id, prices, fields = {}) {
  return { id, name: id, chain: 'בדיקה', city, address: 'כתובת בדיקה', prices, ...fields };
}

const a = branch('א', { [milkOneLiter]: 599, [milkTwoLiters]: 800, [bread]: 905 });
const b = branch('ב', { [milkOneLiter]: 745, [milkTwoLiters]: 801, [bread]: 701 });
const c = branch('ג', { [milkOneLiter]: 502, [milkTwoLiters]: 501 });
const anotherCity = branch('ד', { [milkOneLiter]: 100, [bread]: 200 }, { city: 'אילת' });

test('סל מלא מדורג לפי מחיר כפול כמות באגורות ולא לפי מספר מוצרים', () => {
  const basket = { [milkOneLiter]: 2, [bread]: 1 };
  const rows = compareBasket([c, b, a], basket);
  assert.deepEqual(rows.map(x => x.store.id), ['א', 'ב', 'ג']);
  assert.deepEqual(rows.map(x => [x.totalAgorot, x.complete, x.matched]), [
    [2103, true, 2], [2191, true, 2], [1004, false, 1],
  ]);
  assert.deepEqual(rows[2].missing, [bread]);
  assert.deepEqual(basket, { [milkOneLiter]: 2, [bread]: 1 });
});

test('שינוי כמות משנה את הסניף הזול', () => {
  const rows = compareBasket([a, b], { [milkOneLiter]: 1, [bread]: 2 });
  assert.deepEqual(rows.map(x => [x.store.id, x.totalAgorot]), [['ב', 2147], ['א', 2409]]);
});

test('סניף עם גרסת מוצר דומה בלבד אינו יכול להשלים את הסל', () => {
  const similar = branch('דומה', { [milkTwoLiters]: 198, [bread]: 801 });
  const [row] = compareBasket([similar], { [milkOneLiter]: 1, [bread]: 1 });
  assert.equal(row.complete, false);
  assert.equal(row.totalAgorot, 801);
  assert.deepEqual(row.missing, [milkOneLiter]);
});

test('כאשר כל הסניפים חלקיים כולם מסומנים חלקיים ומוצגים החוסרים', () => {
  const rows = compareBasket([branch('ללא מחיר', {}), c, b], { [milkOneLiter]: 1, unknownCode: 2 });
  assert.equal(rows.length, 3);
  assert.ok(rows.every(x => !x.complete));
  assert.deepEqual(rows.map(x => x.matched), [1, 1, 0]);
  assert.ok(rows.every(x => x.missing.includes('unknownCode')));
  assert.equal(rows.at(-1).totalAgorot, 0);
});

test('תיקו בין שני סניפים, כולל סניפים של אותה רשת', () => {
  const rows = compareBasket([a, branch('ב', a.prices)], { [milkOneLiter]: 1 });
  assert.equal(new Set(rows.map(x => x.store.id)).size, 2);
  assert.deepEqual(rows.map(x => [x.complete, x.totalAgorot]), [[true, 599], [true, 599]]);
});

test('סל ריק, סניפים ריקים וכמויות שליליות או לא שלמות', () => {
  assert.deepEqual(compareBasket([a], {}), []);
  assert.deepEqual(compareBasket([], { [milkOneLiter]: 1 }), []);
  assert.deepEqual(compareBasket([a], { [milkOneLiter]: 0, [milkTwoLiters]: -2, [bread]: 1.5 }), []);
});

test('סינון עיר לפני ההשוואה מונע זכייה מסניף רחוק', () => {
  const stores = [a, anotherCity, b];
  const nearby = selectStores(stores, { city });
  assert.deepEqual(new Set(nearby.map(x => x.id)), new Set(['א', 'ב']));
  assert.equal(compareBasket(nearby, { [milkOneLiter]: 1 })[0].store.id, 'א');
  assert.deepEqual(selectStores(stores, { city: 'עיר ללא כיסוי' }), []);
});

test('רדיוס מחושב מקואורדינטות וכולל סניפים סמוכים מעבר לגבול העיר', () => {
  const center = { lat: 32.08, lon: 34.78 };
  const exact = branch('במרכז', {}, center);
  const nextCity = branch('ליד', {}, { city: 'רמת גן', lat: 32.08, lon: 34.785 });
  const far = branch('רחוק', {}, { lat: 32.12, lon: 34.82 });
  const missing = branch('מיקום לא ידוע', {});
  const rows = selectStores([far, missing, nextCity, exact], { position: center, radiusKm: 1 });
  assert.deepEqual(new Set(rows.map(x => x.id)), new Set(['במרכז', 'ליד']));
});

test('בדיקת עומס סינתטית ומחיר צפוי ל-500 סניפים ו-40 מוצרים בסל', t => {
  const basket = Object.fromEntries(Array.from({ length: 40 }, (_, i) => [String(100000 + i), i % 3 + 1]));
  const stores = Array.from({ length: 500 }, (_, i) => {
    const prices = Object.fromEntries(Array.from({ length: 120 }, (_, j) => [String(100000 + j), i + j + 100]));
    return branch(String(i), prices);
  }).reverse();
  const start = performance.now();
  const rows = compareBasket(stores, basket);
  const elapsedMs = performance.now() - start;
  assert.equal(rows.length, 500);
  assert.equal(rows[0].store.id, '0');
  assert.equal(rows.at(-1).store.id, '499');
  const expected = Object.entries(basket).reduce((sum, [id, qty]) => sum + (Number(id) - 100000 + 100) * qty, 0);
  assert.equal(rows[0].totalAgorot, expected);
  assert.ok(rows.every(x => x.complete && x.matched === 40));
  t.diagnostic('500 branches × 40 basket lines in ' + elapsedMs.toFixed(1) + ' ms (local Node process, synthetic inputs).');
});

test('דוגמת הקבלה מהאפיון נשמרת עד האגורה גם עם סניף חלקי', () => {
  const first = branch('ראשון', { [bread]: 890, [milkOneLiter]: 450 });
  const second = branch('שני', { [bread]: 840, [milkOneLiter]: 600 });
  const third = branch('שלישי', { [bread]: 700 });
  const rows = compareBasket([third, first, second], { [bread]: 2, [milkOneLiter]: 1 });
  assert.deepEqual(rows.map(x => x.totalAgorot), [2230, 2280, 1400]);
  assert.deepEqual(rows.map(x => x.complete), [true, true, false]);
  assert.equal(rows[1].totalAgorot - rows[0].totalAgorot, 50);
  const adjusted = compareBasket([third, first, second], { [bread]: 1, [milkOneLiter]: 1 });
  assert.deepEqual(adjusted.map(x => x.totalAgorot), [1340, 1440, 700]);
});

test('סניף שלם יחיד נשאר הראשון גם כשיש סכום חלקי קטן יותר', () => {
  const rows = compareBasket([c, b], { [bread]: 1, [milkOneLiter]: 1 });
  assert.equal(rows.length, 2);
  assert.deepEqual(rows.map(x => x.complete), [true, false]);
  assert.ok(rows[0].totalAgorot > rows[1].totalAgorot);
});

test('מחיר חסר, אפס או ערך פגום בקלט אינם נותנים אריזה בחינם', () => {
  const values = [null, 0, -5, '120', 1.5, Number.NaN];
  const invalid = values.map((v, i) => branch(String(i), { [bread]: v }));
  const rows = compareBasket([...invalid, b], { [bread]: 1 });
  assert.equal(rows[0].store.id, b.id);
  assert.equal(rows.filter(x => x.complete).length, 1);
  assert.ok(rows.slice(1).every(x => x.missing.includes(bread)));
});
