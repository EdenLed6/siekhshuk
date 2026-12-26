import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';

previewServer.listen(0,'127.0.0.1');
await once(previewServer,'listening');
const origin='http://127.0.0.1:'+previewServer.address().port;
let browser;
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,headless:true});
  for(const lang of ['he','en'])for(const width of [390,1280]){
    const context=await browser.newContext({viewport:{width,height:844},locale:lang,serviceWorkers:'block'});
    const page=await context.newPage();
    const errors=[];
    context.on('weberror',error=>errors.push(error.error().message));
    context.setDefaultTimeout(8500);
    await context.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname.startsWith('/api/'))return route.fulfill({json:{products:[],nextCursor:null,enabled:false,stores:[],kiosks:[],deliveryOptions:[],range:null}});
      return route.continue();
    });
    const prefix=lang==='en'?'/en/':'/';
    const $=s=>page.locator(s).first();
    await page.addInitScript(lang=>{
      localStorage.setItem('sal-katan:area:v1',JSON.stringify({city:'פתח תקווה',mode:'both'}));
      localStorage.setItem('siekhshuk:language',lang);
      localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
    },lang);
    for(const route of ['privacy','terms','accessibility','photo-credits']){
      await page.goto(origin+prefix+route+'/');
      assert.equal(await $('html').getAttribute('lang'),lang);
      assert.ok(await $('.notice-page header .notice-return').isVisible());
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      const sections=await page.locator('main section').evaluateAll(nodes=>nodes.map(n=>n.id));
      assert.equal(new Set(sections).size,sections.length);
      for(const id of sections)assert.ok(id&&await $('main nav a[href="#'+id+'"]').isVisible(),route+': '+id);
      if(process.env.CATALOG_SHOTS)await page.screenshot({path:process.env.CATALOG_SHOTS+'/info-'+lang+width+'-'+route+'.png'});
      if(route==='photo-credits'){
        await page.locator('svg,img').evaluateAll(nodes=>nodes.forEach(el=>el.remove()));
        assert.equal(await page.locator('svg,img').count(),0);
        assert.ok(await $('a[href="/assets/visuals/credits.txt"]').isVisible());
      }else{
        if(route==='privacy')assert.match(await $('main').innerText(),/sessionStorage/);
        const contact=$('main nav a[href="#contact"]');
        await contact.press('Enter');
        assert.equal(await page.evaluate(()=>document.activeElement.id),'contact');
        await page.keyboard.press('Tab');
        assert.match(await page.evaluate(()=>document.activeElement.href),/^mailto:chic\.shuk\.inquiries@/);
        if(route==='accessibility'){
          await $('main a[href*="/nearby/"]').press('Enter');
          assert.equal(new URL(page.url()).pathname,prefix+'nearby/');
          await $('#show-nearby-map[aria-pressed="true"]').waitFor();
          await $('#show-nearby-list').click();
          await $('#show-nearby-list[aria-pressed="true"]').waitFor();
          await $('footer a[href*="/privacy/"]').click();
          await $('main nav a[href="#contact"]').press('Enter');
          await $('.notice-return').press('Enter');
          await page.waitForURL(origin+prefix+'nearby/');
        }
      }
    }
    assert.deepEqual(errors,[]);
    console.log('Notice navigation passed',lang,width);
    await context.close();
  }
}finally{await browser?.close();previewServer.close();}
