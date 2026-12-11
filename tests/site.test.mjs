import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, stat } from 'node:fs/promises';
import {shopShell} from '../dist/shop-routes.mjs';

const root = new URL('../dist/', import.meta.url);
const index = new URL('index.html', root);

async function assertLocalFile(importer, path) {
  if (/^(?:[a-z]+:|\/\/|#)/i.test(path)) return;
  const pathname=new URL(path,'https://example.test/').pathname;
  const shell=path.startsWith('/')?shopShell(pathname):pathname;
  const target = path.startsWith('/') ? new URL(shell.slice(1), root) : new URL(path, importer);
  target.search = '';
  target.hash = '';
  const info = await stat(target);
  const file = info.isDirectory() ? await stat(new URL(target.href.replace(/\/?$/, '/') + 'index.html')) : info;
  assert.ok(file.isFile() && file.size, target.pathname + ' is empty or not a file');
}

test('דף הכניסה משמש עברית, RTL, תצוגת נייד וקישורים קיימים', async () => {
  const html = await readFile(index, 'utf8');
  const doc = html.match(/<html\b[^>]*>/i)?.[0] ?? '';
  assert.match(doc, /lang="he"/);
  assert.match(doc, /dir="rtl"/);
  assert.match(html, /name="viewport"[^>]*width=device-width/);
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(x => x[1]);
  assert.equal(ids.length, new Set(ids).size, 'Duplicate DOM IDs');
  for (const [, path] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    if (path.startsWith('#')) assert.ok(ids.includes(path.slice(1)), 'Missing internal destination ' + path);
    else await assertLocalFile(index, path);
  }
});

test('כל קובצי הגופנים, התצלומים והרקע שבגיליון העיצוב זמינים', async () => {
  const url = new URL('styles.css', root);
  const css = await readFile(url, 'utf8');
  assert.ok(css.length > 0);
  for (const [, , path] of css.matchAll(/url\(\s*(["']?)([^)'"]+)\1\s*\)/g)) {
    await assertLocalFile(url, path.trim());
  }
});
