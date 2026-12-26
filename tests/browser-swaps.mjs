import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';
import reviewed from '../scripts/reviewed-equivalents.json' with {type:'json'};

const sku='723098308338',other='7290001988114',key='swap:'+sku+':eggs-l-12';
const storage='sal-katan:basket:v1',city='פתח תקווה',asOf='2026-12-08';
const bottle='7290000042411',carton='7290004131074',milkKey='swap:'+bottle+':milk-regular-3-1l';
const rows=reviewed.filter(([name])=>['eggs-l-12','milk-regular-3-1l'].includes(name)).flatMap(group=>group[3].map(row=>row.slice(0,5)));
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
          const result=fixture(items[key]===2);
          if(items[milkKey]){
            const {store}=result.results[0];
            store.prices[milkKey]=690;
            store.prices[carton]=690;
            store.selectedSkus[milkKey]=carton;
            store.priceDates[milkKey]=store.priceDates[carton]=asOf;
            store.originalQuotes[milkKey]={amount:725,date:asOf,source:store.sourceUrl};
          }
          return route.fulfill({json:result});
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
      const offer=page.locator('#simple-best .offer').first();
      assert.match(await offer.locator('button').innerText(),/החלפה אחת|1 swap/);
      assert.match(await offer.locator('button').innerText(),/10\.00/);
      await offer.locator('button').click();
      const sheet=page.locator('#branch-sheet[open]');
      assert.match(await sheet.locator('.branch-sub').innerText(),/במקום|Instead of/);
      await sheet.locator('[data-priced=true] details summary').click();
      assert.ok((await sheet.innerText()).includes(other));
      await sheet.locator('[data-close-branch]').click();
      await page.locator('#near-tools > summary').click();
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
      await page.goto(origin+(lang==='en'?'/en/':'/'));
      const search=page.locator('#search');
      for(const [term,id] of [[lang==='he'?'חלב 3% יוטבטה':'Yotvata milk 3%',bottle],[carton,carton]]){
        await search.fill(term);
        await page.locator('#cards [data-action="add"][data-id="'+id+'"]').click();
      }
      await page.locator('#nav-basket').click();
      const milk=page.locator('#basket [data-action="allow-swap"][data-id="'+bottle+'"]');
      const bulk=page.locator('#basket [data-action="swap-all"]');
      const mixed=()=>bulk.evaluate(input=>input.indeterminate);
      assert.equal(await milk.isChecked(),false);
      assert.match(await milk.locator('xpath=ancestor::label').innerText(),/תנובה מהדרין בקרטון|Tnuva Mehadrin carton/);
      assert.ok(await page.locator('#basket .basket-line:has([data-id="'+carton+'"]) .no-swap input').isDisabled());
      assert.equal(await mixed(),true);
      await bulk.click();
      const all={[key]:2,[milkKey]:1,[carton]:1};
      assert.deepEqual(await saved(),all);
      assert.equal(await milk.isChecked(),true);
      assert.equal(await bulk.isChecked(),true);
      await bulk.click();
      assert.deepEqual(await saved(),{[sku]:2,[bottle]:1,[carton]:1});
      await milk.click();
      assert.deepEqual(await saved(),{[sku]:2,[milkKey]:1,[carton]:1});
      await page.reload();
      assert.equal(await mixed(),true);
      assert.equal(await milk.isChecked(),true);
      await bulk.click();
      await page.locator('#basket [data-action="compare"]').click();
      await offer.locator('button').click();
      assert.deepEqual(calls.at(-1),all);
      assert.match(await offer.locator('button').innerText(),/23\.80/);
      assert.match(await sheet.locator('[data-branch-total]').innerText(),/23\.80/);
      const original=sheet.locator('li[data-item="'+bottle+'"]');
      await original.locator('details summary').click();
      const selected=original.locator('details bdi');
      await selected.waitFor();
      assert.equal(await selected.innerText(),carton);
      assert.equal(await sheet.locator('li[data-item="'+carton+'"] .branch-sub').count(),0);
      assert.equal(await sheet.locator('li[data-item="'+carton+'"]').count(),1);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      assert.deepEqual(errors,[]);
      console.log('Basket substitutions passed',lang,width);
    } finally {await context.close();}
  }
} finally {
  await browser?.close();
  previewServer.close();
}
