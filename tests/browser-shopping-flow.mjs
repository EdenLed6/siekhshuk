// Browser regression checks against the actual storefront and CSS.
// Only price/coverage API responses are controlled; fixture amounts are never published.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium} from 'playwright';

const origin='http://127.0.0.1:3417';
const server=spawn(process.execPath,['scripts/preview.mjs','--port','3417'],{stdio:'inherit'});
const code='7290000066318';
const physical={lat:32.091798,lon:34.859482,id:'cerberus:paz_bo|1|147',chainId:'cerberus:paz_bo',name:'שם בדיקה',chain:'פז קמעונאות ואנרגיה בע"מ',address:'רחוב בדיקה 1',city:'פתח תקווה',prices:{[code]:500},asOf:'2026-11-24'};
const online={id:'rami-checkout|online|1197',chain:'רמי לוי',name:'רמי לוי באינטרנט',channel:'online',orderUrl:'https://www.rami-levy.co.il/he/online/market',prices:{[code]:400},asOf:'2026-11-24',minimumAgorot:null,deliveryFeeAgorot:null};
let browser;
try {
  for(let attempt=0;attempt<60;attempt++){
    try{if((await fetch(origin)).ok)break;}catch{}
    if(attempt===59)throw Error('Local preview did not start');
    await sleep(250);
  }
  browser=await chromium.launch({headless:true});
  // Exercise both writing directions on desktop and mobile, not just one of each.
  for(const lang of ['he','en'])for(const viewport of [{width:390,height:844},{width:1440,height:900}]){
    const mobile=viewport.width<600;
    const context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,locale:lang==='he'?'he-IL':'en-US'});
    try {
      await context.addInitScript(({code,lang})=>{
        if(!localStorage.getItem('sal-katan:area:v1')){
          localStorage.setItem('sal-katan:area:v1',JSON.stringify({city:'פתח תקווה',mode:'both'}));
          localStorage.setItem('sal-katan:basket:v1',JSON.stringify({[code]:1}));
          localStorage.setItem('siekhshuk:language',lang);
        }
      },{code,lang});
      await context.route('**/api/**',async route=>{
        const path=new URL(route.request().url()).pathname;
        let payload;
        if(path==='/api/basket')payload={results:[{store:physical}],totalStores:1,asOf:physical.asOf};
        else if(path==='/api/online')payload={results:[{store:online}],totalStores:1,asOf:online.asOf,
          deliveryOptions:[{id:'salsela',name:'הסלסילה שלי',category:'מגשי פירות',orderUrl:'https://salsela.co.il/'},{name:'רמי לוי באינטרנט',chain:'רמי לוי',orderUrl:online.orderUrl}],
          references:[{name:'מרלוג אינטרנט',chain:'רמי לוי',orderUrl:online.orderUrl}]};
        else if(path==='/api/area-services')payload={city:'פתח תקווה',stores:[],kiosks:[],deliveryOptions:[]};
        else if(path==='/api/product-range')payload={range:null};
        else if(path==='/api/products')payload={products:[],nextCursor:null};
        else if(path==='/api/saved-baskets')payload={enabled:false};
        else return route.fulfill({status:404,body:''});
        await route.fulfill({json:payload});
      });
      // Never depend on a third-party tile server or real retailer during a regression run.
      await context.route('https://**/*',route=>route.abort());
      const page=await context.newPage();
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      await page.goto(origin+(lang==='en'?'/en/':'/')+'?lang='+lang);
      await page.locator('#catalog .product').first().waitFor({state:'visible',timeout:30000});
      await page.waitForFunction(()=>document.documentElement.dataset.shopView==='catalog');
      const checkView=async view=>{
        await page.waitForFunction(v=>document.documentElement.dataset.shopView===v,view);
        for(const id of ['catalog','basket','comparison']){
          assert.equal(await page.locator('#'+id).isVisible(),id===view,lang+': '+id+' visibility');
        }
      };
      await checkView('catalog');
      await page.locator('.shopping-nav [data-action="saved-baskets"]').click({timeout:4000});
      await page.locator('#saved-baskets-panel').getByText(lang==='he'?'שמירת סלים בחשבון עדיין לא זמינה':'Account saves are unavailable',{exact:false}).waitFor({timeout:4000});
      await page.locator('#dialog [data-action="close"]').click();
      await checkView('catalog');
      await page.locator('#nav-basket').click();
      await checkView('basket');
      await page.locator('#basket [data-action="increase"][data-id="'+code+'"]').click();
      assert.equal(await page.locator('#basket-count').textContent(),'2');
      await page.locator('#basket [data-action="compare"]').click();
      await checkView('comparison');
      await page.locator('#physical-results .result').first().waitFor();
      await page.locator('#online-results .result').first().waitFor();
      assert.match(await page.locator('.comparison-summary').innerText(),lang==='he'?/מוצר אחד/:/1 item/);
      assert.equal(await page.locator('#physical-results').getAttribute('aria-labelledby'),'physical-heading');
      assert.equal(await page.locator('#online-results').getAttribute('aria-labelledby'),'online-heading');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),lang+' comparison has no horizontal overflow');
      assert.equal(await page.locator('.channel-nav').isVisible(),mobile);
      const result=await page.locator('#comparison').innerText();
      assert.match(result,/Yellow/);
      assert.doesNotMatch(result,/הסלסילה שלי|מרלוג אינטרנט|פז קמעונאות/);
      assert.equal(await page.locator('#online-results [data-action="order-prompt"]').count(),1);
      await page.locator('#physical-results .result summary').first().click();
      await page.locator('#physical-results .item-prices tbody tr').first().waitFor();
      assert.equal(await page.locator('#catalog #search-form').count(),1);
      assert.equal(await page.locator('#comparison-map-details').evaluate(el=>el.open),false);
      assert.equal(await page.locator('#stores-map-canvas').isVisible(),false);
      assert.equal(await page.locator('script[src="/assets/map/leaflet.js"]').count(),0);
      await page.locator('#comparison-map-details > summary').click();
      await page.locator('#stores-map-canvas').waitFor({state:'visible',timeout:30000});
      await page.locator('.map-list-details > summary').click();
      await page.locator('#stores-map-list a[href*="hypermor.shopo.co.il"]').first().waitFor({timeout:30000});
      assert.match(await page.locator('#stores-map-list').innerText(),/Yellow/);
      await page.locator('#comparison-weight').fill('100');
      await page.goBack();
      await checkView('basket');
      assert.equal(await page.locator('#basket-count').textContent(),'2');
      await page.reload();
      await checkView('basket');
      assert.equal(await page.locator('#basket-count').textContent(),'2');
      // Keyboard users must not lose focus when a quantity control is replaced
      // or the last basket row disappears. No price-source calls are needed.
      const decrease=page.locator('#basket [data-action="decrease"][data-id="'+code+'"]');
      await decrease.focus();
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#basket-count').textContent(),'1');
      assert.ok(await decrease.evaluate(el=>document.activeElement===el),lang+': focus after decrement');
      await page.keyboard.press('Enter');
      assert.equal(await page.locator('#basket-count').textContent(),'0');
      assert.ok(await page.locator('#basket [data-action="compare"]').isDisabled());
      assert.ok(await page.locator('#basket [data-action="catalog-nav"]').evaluate(el=>document.activeElement===el),lang+': focus after removing last item');
      await page.keyboard.press('Enter');
      await checkView('catalog');
      await page.locator('.shopping-nav [data-action="nearby-map"]').click({timeout:4000});
      await page.locator('#nearby-map-canvas').waitFor({state:'visible',timeout:10000});
      await page.locator('#nearby-map-list a[href*="hypermor.shopo.co.il"]').first().waitFor({timeout:10000});
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),lang+' shopping header has no horizontal overflow');
      await page.locator('#dialog [data-action="close"]').click();
      await checkView('catalog');
      await page.locator('.area-button').click();
      await page.locator('#place-type').selectOption('address');
      const fullAddress=page.locator('#full-address');
      await fullAddress.fill(lang==='he'?'מרמורק 10, תל אביב':'10 Marmorek, Tel Aviv');
      await fullAddress.press('Enter');
      const matches=page.locator('#place-results [data-action="pick-place"]');
      await matches.first().click();
      const chosen=page.locator('#chosen-address-card');
      await chosen.waitFor({state:'visible'});
      assert.match(await chosen.innerText(),lang==='he'?/מרמורק 10/:/Marmorek 10/);
      assert.equal(await fullAddress.isVisible(),false);
      assert.equal(await page.locator('#city').isVisible(),false);
      await page.locator('#change-address').click();
      assert.equal(await fullAddress.isVisible(),true);
      await fullAddress.fill(lang==='he'?'מרמורק 98864, תל אביב':'98864 Marmorek, Tel Aviv');
      await fullAddress.press('Enter');
      await page.locator('#area-error').filter({hasText:lang==='he'?'לא נמצאה התאמה':'No match'}).waitFor();
      assert.equal(await matches.count(),0);
      assert.equal(await chosen.isVisible(),false);
      await page.locator('#cancel-address-edit').click();
      assert.equal(await chosen.isVisible(),true);
      assert.equal(await fullAddress.isVisible(),false);
      await page.locator('#city-form button[type="submit"]').click();
      await page.locator('#dialog').waitFor({state:'hidden'});
      const storedArea=await page.evaluate(()=>JSON.parse(localStorage.getItem('sal-katan:area:v1')));
      assert.equal(storedArea.position,undefined);
      assert.equal(storedArea.houseNumber,undefined);
      assert.deepEqual(errors,[],lang+' page errors');
      console.log('Browser scenario passed:',lang,viewport.width+'x'+viewport.height);
    }finally{await context.close();}
  }
}finally{if(browser)await browser.close();server.kill();}
