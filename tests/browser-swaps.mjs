import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';
import reviewed from '../scripts/reviewed-equivalents.json' with {type:'json'};

const sku='723098308338',other='7290001988114',key='swap:'+sku+':eggs-l-12';
const storage='sal-katan:basket:v1',city='פתח תקווה',asOf='2026-12-08';
const rows=reviewed.find(([name])=>name==='eggs-l-12')[3].map(row=>row.slice(0,5));
const fixture=allowed=>{
  const id=allowed?key:sku;
  const store={id:'demo|1|1',city,name:'Demo',chain:'Demo',address:'Test',
    prices:{[id]:allowed?500:800},priceDates:{[id]:asOf},asOf,
    dataMode:'live',sourceUrl:'https://example.org/'};
  if(allowed){
    store.selectedSkus={[key]:other};
    store.originalQuotes={[key]:{amount:800,date:asOf,source:store.sourceUrl}};
  }
  return {results:[{store}],totalStores:1,dataMode:'live',asOf};
};

previewServer.listen(0,'127.0.0.1');
await once(previewServer,'listening');
const origin='http://127.0.0.1:'+previewServer.address().port;
let browser;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,headless:true});
  for(const lang of ['he','en'])for(const width of [390,1280]){
    const mobile=width===390;
    const context=await browser.newContext({viewport:{width,height:844},isMobile:mobile,
      hasTouch:mobile,locale:lang==='he'?'he-IL':'en-US',serviceWorkers:'block'});
    try {
      const errors=[],calls=[];
      await context.addInitScript(({lang,sku,storage,city})=>{
        if(!localStorage.getItem(storage))localStorage.setItem(storage,JSON.stringify({[sku]:2}));
        localStorage.setItem('sal-katan:area:v1',JSON.stringify({city,mode:'physical',physicalScope:'city'}));
        localStorage.setItem('siekhshuk:language',lang);
        localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
      },{lang,sku,storage,city});
      await context.route('**/*',route=>{
        const request=route.request(),url=new URL(request.url()),path=url.pathname;
        if(url.origin!==origin)return route.abort();
        if(path==='/data/assortment.json')return route.fulfill({json:{rows,updated:asOf}});
        if(!path.startsWith('/api/'))return route.continue();
        if(path==='/api/basket'){
          assert.equal(request.method(),'POST');
          assert.equal(url.search,'');
          const {items}=request.postDataJSON();
          calls.push(items);
          return route.fulfill({json:fixture(items[key]===2)});
        }
        return route.fulfill({json:{stores:[],deliveryOptions:[],kiosks:[],enabled:false,range:null}});
      });
      const page=await context.newPage();
      page.on('pageerror',error=>errors.push(error.message));
      const saved=()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)),storage);
      await page.goto(origin+(lang==='en'?'/en/':'/'),{waitUntil:'domcontentloaded'});
      await page.locator('#nav-basket').click();
      const swap=page.locator('#basket [data-action="allow-swap"]');
      assert.equal(await swap.isChecked(),false);
      await swap.check();
      assert.deepEqual(await saved(),{[key]:2});
      await page.reload({waitUntil:'domcontentloaded'});
      assert.equal(await swap.isChecked(),true);
      await page.locator('#basket [data-action="compare"]').click();
      const summary=page.locator('#physical-results .result summary').first();
      await summary.waitFor();
      assert.deepEqual(calls.at(-1),{[key]:2});
      const text=await summary.innerText();
      assert.ok(text.includes(lang==='he'?'חיסכון במוצרים':'Item savings'));
      assert.match(text,/6\.00/);
      assert.match(text,/16\.00/);
      assert.match(text,/10\.00/);
      await summary.click();
      const reject=page.locator('#physical-results [data-action="reject-swap"]').first();
      await reject.waitFor();
      assert.match(await reject.innerText(),/בכל הסל|across basket/);
      assert.match(await reject.locator('xpath=ancestor::tr').innerText(),/6\.00/);
      assert.ok((await page.locator('#physical-results .result-body').first().innerText()).includes(other));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await reject.click();
      await page.waitForFunction(()=>{
        const summary=document.querySelector('#physical-results .result summary');
        return summary?.querySelector('.result-total')?.textContent.includes('16.00');
      });
      assert.deepEqual(calls.at(-1),{[sku]:2});
      assert.deepEqual(await saved(),{[sku]:2});
      assert.doesNotMatch(await summary.innerText(),/חיסכון במוצרים|Item savings/);
      assert.match(await page.locator('#announcer').textContent(),/16\.00/);
      assert.ok(await page.locator('#physical-results .item-prices tr:focus').count());
      await page.locator('[data-action="undo-original"]').click();
      await page.waitForFunction(()=>document.querySelector('#physical-results .result-total')?.textContent.includes('10.00'));
      assert.deepEqual(await saved(),{[key]:2});
      assert.deepEqual(errors,[]);
      console.log('Basket substitutions passed',lang,width);
    } finally {await context.close();}
  }
} finally {
  await browser?.close();
  previewServer.close();
}
