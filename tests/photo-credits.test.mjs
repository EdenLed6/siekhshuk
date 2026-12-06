import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';

const dist = new URL('../dist/', import.meta.url);
const read = path => readFile(new URL(path, dist), 'utf8');

test('both photo credit pages attribute every featured and produce image', async () => {
  const featured = Object.values(JSON.parse(await read('data/photo-provenance.json')));
  const produce = Object.values(JSON.parse(await read('data/produce-photo-provenance.json')));
  const photos = [...featured, ...produce];
  const urls = photos.flatMap(photo => [photo.sourceUrl || photo.imageUrl, photo.licenseUrl].filter(Boolean));
  urls.sort();

  for (const lang of ['he', 'en']) {
    const html = await read((lang === 'en' ? 'en/' : '') + 'photo-credits/index.html');
    const rows = [...html.matchAll(/<li>(.*?)<\/li>/gs)].map(match => match[1]);
    assert.equal(rows.length, photos.length);
    const links = rows.flatMap(row => [...row.matchAll(/href="([^"]+)"/g)].map(match => match[1].replaceAll('&amp;', '&')));
    assert.deepEqual(links.sort(), urls);
    if (lang === 'en') {
      for (const row of rows) assert.doesNotMatch(row.replace(/<[^>]+>/g, ''), /[א-ת]/);
    }
  }
});
