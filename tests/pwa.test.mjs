import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const root = new URL('../dist/', import.meta.url);
const read = path => readFileSync(new URL(path, root));
const origin = 'https://shop.example';
const source = read('sw.js').toString();

function worker(fetch) {
  const listeners = new Map();
  let claimed = false;
  const self = {
    location:{origin},
    clients:{claim:async () => { claimed = true; }},
    addEventListener:(name, listener) => listeners.set(name, listener)
  };
  runInNewContext(source, {self, fetch, Response, URL});
  return {
    async activate() {
      let pending;
      listeners.get('activate')({waitUntil:value => { pending = value; }});
      await pending;
      assert.equal(claimed, true);
    },
    request(path, mode = 'navigate', method = 'GET') {
      let response;
      listeners.get('fetch')({
        request:{url:new URL(path, origin).href, mode, method},
        respondWith:value => { response = value; }
      });
      return response;
    }
  };
}

test('both storefronts link localized installation metadata for the same app', () => {
  for (const [lang, dir, start, page] of [['he','rtl','/','index.html'],['en','ltr','/en/','en/index.html']]) {
    const name = 'manifest-' + lang + '.webmanifest';
    const manifest = JSON.parse(read(name));
    assert.equal(manifest.id, '/');
    assert.equal(manifest.scope, '/');
    assert.equal(manifest.lang, lang);
    assert.equal(manifest.dir, dir);
    assert.equal(manifest.display, 'standalone');
    assert.equal(manifest.start_url, start + '?lang=' + lang);
    const html = read(page).toString();
    assert.ok(html.includes('rel="manifest" href="/' + name + '"'));
    assert.ok(html.includes('rel="apple-touch-icon" href="/assets/pwa/180-any.png"'));
    const touchIcon = read('assets/pwa/180-any.png');
    assert.deepEqual([touchIcon.readUInt32BE(16),touchIcon.readUInt32BE(20)],[180,180]);
    for (const icon of manifest.icons) {
      const png = read(icon.src.slice(1));
      assert.equal(png.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
      assert.equal(png.readUInt32BE(16) + 'x' + png.readUInt32BE(20),icon.sizes);
    }
    assert.ok(manifest.icons.some(icon => icon.purpose === 'maskable'));
  }
});

test('both storefronts have a permanent install action in the footer', () => {
  for (const [page, label] of [['index.html','התקנת האפליקציה'],['en/index.html','Install the app']]) {
    const html = read(page).toString();
    const footer = html.match(/<footer>[\s\S]*?<\/footer>/)?.[0] ?? '';
    assert.ok(footer.includes('<button id="pwa-footer-install" type="button">' + label + '</button>'), page);
    assert.equal(html.match(/id="pwa-footer-install"/g)?.length, 1);
  }
});

test('navigation fetches fresh HTML and preserves HTTP failures', async () => {
  const sw = worker(async (request, options) => {
    assert.equal(request.url, origin + '/');
    assert.equal(options.cache, 'no-store');
    return new Response('maintenance', {status:502});
  });
  await sw.activate();
  const result = await sw.request('/');
  assert.equal(result.status, 502);
  assert.equal(await result.text(), 'maintenance');
});

test('offline navigation returns a localized page without data or cached application code', async () => {
  const sw = worker(async () => { throw new TypeError('offline'); });
  for (const [path, lang, dir] of [['/','he','rtl'],['/en/','en','ltr'],['/?lang=en','en','ltr']]) {
    const result = await sw.request(path);
    assert.equal(result.status, 503);
    assert.equal(result.headers.get('Cache-Control'), 'no-store');
    const html = await result.text();
    assert.ok(html.includes('lang="' + lang + '" dir="' + dir + '"'));
    assert.ok(html.includes('data-pwa-offline-page'));
    assert.doesNotMatch(html, /<script|\/api\/|\/data\/|localStorage/);
  }
});

test('API requests, private downloads, assets and external URLs bypass the worker', () => {
  const sw = worker(() => { throw new Error('Unexpected interception'); });
  assert.equal(sw.request('/api/basket'), undefined);
  assert.equal(sw.request('/data/price-ranges.json'), undefined);
  assert.equal(sw.request('/en/privacy/'), undefined);
  assert.equal(sw.request('/app.js', 'same-origin'), undefined);
  assert.equal(sw.request('/', 'navigate', 'POST'), undefined);
  assert.equal(sw.request('https://other.example/'), undefined);
});
