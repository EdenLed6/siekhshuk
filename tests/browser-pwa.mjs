import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium} from 'playwright';

const origin = 'http://127.0.0.1:3418';
// The install offer depends on the view selected after catalog initialization.
const waitForCatalog = page => page.locator('html[data-shop-view="catalog"]').waitFor({state:'attached'});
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
      isMobile:true, hasTouch:true, viewport:{width:390,height:844},
      userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
    });
    try {
      await context.route('https://**/*', route => route.abort());
      await context.route(origin + '/api/**', route => route.fulfill({status:503, json:{error:'unavailable'}}));
      await context.addInitScript(() => {
        window.addEventListener('beforeinstallprompt', event => {
          event.preventDefault();
          event.stopImmediatePropagation();
        });
      });
      const page = await context.newPage();
      const path = lang === 'en' ? '/en/' : '/';
      const url = origin + path + '?lang=' + lang;
      await page.goto(url);
      await page.waitForFunction(() => Boolean(navigator.serviceWorker?.controller));
      await waitForCatalog(page);
      const manifest = await context.request.get(origin + '/manifest-' + lang + '.webmanifest');
      assert.match(manifest.headers()['content-type'], /application\/manifest\+json/);
      assert.equal((await manifest.json()).display, 'standalone');
      assert.equal(await page.locator('#pwa-install').isVisible(), true);
      const offer = page.locator('#pwa-offer');
      assert.equal(await offer.count(), 1);
      assert.equal(await page.locator('footer #pwa-install').count(), 0);
      await page.locator('html[data-shop-view=catalog] #pwa-offer').waitFor();
      assert.equal(await page.locator('dialog[open]').count(), 0);
      await page.locator('.area-button').click();
      await page.locator('#city-form').waitFor();
      assert.equal(await offer.isVisible(),false);
      await page.keyboard.press('Escape');
      await page.locator('#nav-basket').click();
      await page.locator('#basket').waitFor();
      assert.equal(await offer.isVisible(),false);
      await page.locator('#dock-catalog').click();
      await offer.waitFor();
      const bounds = await offer.boundingBox();
      assert.ok(bounds.y >= 0 && bounds.y + bounds.height < 844);
      assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= 390);
      await page.locator('#pwa-install').click();
      assert.match(await page.locator('#pwa-instructions').innerText(), lang==='en'?/Add to Home Screen/:/הוספה למסך הבית/);
      assert.equal(await page.locator('dialog[open]').count(), 0);
      await page.locator('#pwa-dismiss').click();
      assert.equal(await offer.isVisible(), false);
      await page.locator('.area-button').click();
      await page.locator('input[name=shop-mode][value=online]').check();
      await page.locator('#city').fill('פתח תקווה');
      await page.locator('#city-form button[type=submit]').click();
      await page.locator('#dialog').waitFor({state:'hidden'});
      await page.reload();
      await waitForCatalog(page);
      assert.equal(await offer.isVisible(), false);
      await page.locator('#shop-menu summary').click();
      assert.equal(await page.locator('#pwa-menu-install').isVisible(), true);
      await page.locator('#pwa-menu-install').click();
      assert.match(await page.locator('#pwa-help[open]').innerText(), /Safari/);
      await page.locator('#pwa-help button').click();
      assert.equal(await page.locator('#pwa-offline-notice').isVisible(), false);

      const footerInstall = page.locator('footer #pwa-footer-install');
      assert.equal(await footerInstall.isVisible(), true);
      await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
      await page.reload();
      assert.equal(await offer.isVisible(), false);
      assert.equal(await footerInstall.isVisible(), true);
      await footerInstall.click();
      assert.match(await page.locator('#pwa-help[open]').innerText(), lang==='en'?/Add to Home Screen/:/הוספה למסך הבית/);
      await page.locator('#pwa-help button').click();
      assert.equal(await footerInstall.isVisible(), true);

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
  const desktop = await browser.newContext({viewport:{width:1366,height:768}});
  try {
    await desktop.route('https://**/*', route => route.abort());
    await desktop.route(origin + '/api/**', route => route.fulfill({status:503,json:{error:'unavailable'}}));
    await desktop.addInitScript(() => {
      localStorage.setItem('sal-katan:area:v1',JSON.stringify({city:'פתח תקווה',mode:'both'}));
      if (location.search.includes('standalone')) Object.defineProperty(navigator, 'standalone', {value:true});
      window.installClicks = 0;
      window.simulateInstall = outcome => {
        const event = new Event('beforeinstallprompt', {cancelable:true});
        event.prompt = async () => { window.installClicks++; };
        event.userChoice = Promise.resolve({outcome});
        window.dispatchEvent(event);
        return event.defaultPrevented;
      };
    });
    const page = await desktop.newPage();
    await page.goto(origin + '/?standalone');
    await waitForCatalog(page);
    assert.equal(await page.locator('#pwa-offer').isVisible(), false);
    assert.equal(await page.locator('#pwa-menu-install').getAttribute('hidden'), '');
    // Exercise the initial load before the catalog response arrives.
    let releaseCatalog;
    const catalogGate = new Promise(resolve => { releaseCatalog = resolve; });
    await page.route(origin + '/data/catalog.json', async route => {
      await catalogGate;
      await route.continue();
    }, {times:1});
    try {
      await page.goto(origin);
    } finally {
      releaseCatalog();
    }
    await waitForCatalog(page);
    const offer = page.locator('#pwa-home #pwa-offer');
    assert.equal(await offer.isVisible(), true);
    assert.ok((await offer.boundingBox()).y < 170);
    assert.equal(await page.evaluate(() => window.simulateInstall('dismissed')), true);
    assert.equal(await page.evaluate(() => window.installClicks), 0);
    await page.locator('#pwa-install').click();
    assert.equal(await page.evaluate(() => window.installClicks), 1);
    assert.equal(await offer.isVisible(), false);
    assert.equal(await page.evaluate(() => window.simulateInstall('accepted')), true);
    assert.equal(await offer.isVisible(), false);
    await page.locator('#shop-menu summary').click();
    await page.locator('#pwa-menu-install').click();
    assert.equal(await page.evaluate(() => window.installClicks), 2);
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    assert.equal(await page.locator('#pwa-menu-install').getAttribute('hidden'), '');
    await page.reload();
    await waitForCatalog(page);
    assert.equal(await offer.isVisible(), false);
    const footerInstall = page.locator('footer #pwa-footer-install');
    assert.equal(await footerInstall.isVisible(), true);
    assert.equal(await page.evaluate(() => window.simulateInstall('dismissed')), true);
    await footerInstall.click();
    assert.equal(await page.evaluate(() => window.installClicks), 1);
    assert.equal(await footerInstall.isVisible(), true);
    assert.equal(await offer.isVisible(), false);
  } finally {
    await desktop.close();
  }
  console.log('PWA checks passed for Hebrew and English mobile, desktop install events and standalone mode.');
} finally {
  await browser?.close();
  server.kill();
}
