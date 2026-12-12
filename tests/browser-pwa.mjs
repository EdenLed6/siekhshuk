import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium} from 'playwright';

const origin = 'http://127.0.0.1:3418';
const server = spawn(process.execPath, ['scripts/preview.mjs','--port','3418'], {stdio:'inherit'});
let browser;
try {
  for (let attempt = 0; attempt < 60; attempt++) {
    try { if ((await fetch(origin)).ok) break; } catch {}
    if (attempt === 59) throw new Error('PWA preview did not start');
    await sleep(250);
  }
  browser = await chromium.launch({headless:true});
  for (const lang of ['he','en']) {
    const context = await browser.newContext({
      isMobile:true, hasTouch:true, viewport:{width:390,height:844}
    });
    try {
      await context.route('https://**/*', route => route.abort());
      await context.route(origin + '/api/**', route => route.fulfill({status:503, json:{error:'unavailable'}}));
      const page = await context.newPage();
      const path = lang === 'en' ? '/en/' : '/';
      const url = origin + path + '?lang=' + lang;
      await page.goto(url);
      await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
      const manifest = await context.request.get(origin + '/manifest-' + lang + '.webmanifest');
      assert.match(manifest.headers()['content-type'], /application\/manifest\+json/);
      assert.equal((await manifest.json()).display, 'standalone');
      assert.equal(await page.locator('#pwa-install').isVisible(), true);
      assert.equal(await page.locator('#pwa-offline-notice').isVisible(), false);

      await context.setOffline(true);
      await page.locator('#pwa-offline-notice').waitFor({state:'visible'});
      const offline = await page.goto(url + '&retry=1');
      assert.equal(offline.status(), 503);
      assert.equal(await page.locator('[data-pwa-offline-page]').isVisible(), true);
      assert.equal(await page.locator('html').getAttribute('lang'), lang);
      assert.equal(await page.locator('#catalog, #basket, #comparison').count(), 0);

      await context.setOffline(false);
      await page.locator('[data-pwa-offline-page] a').click();
      await page.locator('#main-title').waitFor({state:'visible'});
    } finally {
      await context.close();
    }
  }
  console.log('PWA browser checks passed for Hebrew and English mobile viewports.');
} finally {
  await browser?.close();
  server.kill();
}
