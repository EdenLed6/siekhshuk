// Browser regression checks against the actual storefront and CSS.
// Only price/coverage API responses are controlled; fixture amounts are never published.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {setTimeout as sleep} from 'node:timers/promises';
import {chromium} from 'playwright';
import {checkShoppingDecisions} from './browser-shopping-decisions.mjs';
import {displayName as englishName} from '../dist/english-data.mjs';

const origin='http://127.0.0.1:3417';
const server=spawn(process.execPath,['scripts/preview.mjs','--port','3417'],{stdio:'inherit'});
const code='7290000066318';
const branch=JSON.parse(readFileSync(new URL('../dist/data/branches.json',import.meta.url),'utf8'))
  .stores.find(s=>s.city==='פתח תקווה'&&s.status==='physical'&&!s.retainedAsOf&&s.address);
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
    await checkShoppingDecisions(browser,origin,lang,viewport);
    const mobile=viewport.width<600;
    const context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,locale:lang==='he'?'he-IL':'en-US'});
    try {
      const policyViolations=[];
      await context.exposeFunction('recordPolicyViolation',directive=>policyViolations.push(directive));
      await context.addInitScript(({code,lang})=>{
        document.addEventListener('securitypolicyviolation',event=>window.recordPolicyViolation(event.effectiveDirective));
        if(!localStorage.getItem('sal-katan:area:v1')&&!localStorage.getItem('siekhshuk:shopping-reset:v1')){
          localStorage.setItem('sal-katan:area:v1',JSON.stringify({city:'פתח תקווה',mode:'both'}));
          localStorage.setItem('sal-katan:basket:v1',JSON.stringify({[code]:1}));
          localStorage.setItem('siekhshuk:language',lang);
        }
      },{code,lang});
      let savedRows=null;
      const comparisons=[];
      const feed=Promise.withResolvers();
      let expectedQuantity=2;
      let pendingFeed=true,physicalOutage=false;
      let retryOffered=false, extendedRequests=0;
      await context.route('**/data/local-offers.json',route=>route.fulfill({json:{
        stores:{[branch.id]:[[code,425,new Date().toISOString().slice(0,10),'https://example.org/branch-price']]}
      }}));
      await context.route('**/api/**',async route=>{
        const request=route.request(), url=new URL(request.url()), path=url.pathname, method=request.method();
        if(path==='/api/basket'||path==='/api/online'){
          assert.equal(method,'POST');
          assert.equal(url.search,'','basket details must not appear in request URLs');
          const items=request.postDataJSON().items;
          if(request.headers()['x-price-mode']==='snapshot'){
            assert.equal(path,'/api/online','physical checks must not issue a fallback request');
            assert.deepEqual(items,{[code]:expectedQuantity});
            const store={...(path==='/api/online'?online:physical),dataMode:'snapshot',prices:{[code]:325}};
            return route.fulfill({json:{results:[{store}],dataMode:'snapshot',asOf:store.asOf,totalStores:1}});
          }
          if(pendingFeed)await feed.promise;
          if(physicalOutage&&path==='/api/basket')return route.fulfill({status:503,json:{error:'source_unavailable'}});
          comparisons.push(items);
        }
        let payload;
        if(path==='/api/basket')payload={results:[{store:physical}],totalStores:1,asOf:physical.asOf};
        else if(path==='/api/online')payload={results:[{store:online}],totalStores:1,asOf:online.asOf,
          deliveryOptions:[{id:'salsela',name:'הסלסילה שלי',category:'מגשי פירות',orderUrl:'https://salsela.co.il/'},{name:'רמי לוי באינטרנט',chain:'רמי לוי',orderUrl:online.orderUrl}],
          references:[{name:'מרלוג אינטרנט',chain:'רמי לוי',orderUrl:online.orderUrl}]};
        else if(path==='/api/area-services')payload={city:'פתח תקווה',stores:[],kiosks:[],deliveryOptions:[]};
        else if(path==='/api/product-range')payload={range:null};
        else if(path==='/api/products')payload={products:[],nextCursor:null};
        else if(path==='/api/saved-baskets') {
          if(method==='GET')payload=savedRows?{enabled:true,signedIn:true,draftScope:'mock-session',baskets:savedRows}:{enabled:false};
          else {
            const basket={...request.postDataJSON(),id:randomUUID(),version:1,createdAt:1,updatedAt:1};
            savedRows.unshift(basket);
            return route.fulfill({status:201,json:{basket}});
          }
        }
        else if(path.startsWith('/api/saved-baskets/')&&savedRows){
          const id=path.split('/').at(-1), index=savedRows.findIndex(row=>row.id===id);
          if(index<0)return route.fulfill({status:404,json:{error:'missing'}});
          const body=request.postDataJSON();
          assert.equal(body.version,savedRows[index].version);
          if(method==='DELETE'){
            savedRows.splice(index,1);
            payload={ok:true};
          }else{
            savedRows[index]={...savedRows[index],...body,version:body.version+1};
            payload={basket:savedRows[index]};
          }
        }
        else return route.fulfill({status:404,body:''});
        if(path==='/api/online' && !retryOffered){
          retryOffered=true;
          return route.fulfill({json:payload,headers:{'X-Price-Retry':'extended'}});
        }
        if(request.headers()['x-price-wait']==='extended'){
          assert.equal(path,'/api/online');
          extendedRequests++;
        }
        await route.fulfill({json:payload});
      });
      // Never depend on a third-party tile server or real retailer during a regression run.
      await context.route('https://**/*',route=>route.abort());
      const page=await context.newPage();
      const errors=[];page.on('pageerror',e=>errors.push(e.message));
      const navigation=await page.goto(origin+(lang==='en'?'/en/':'/')+'?lang='+lang);
      assert.match(navigation.headers()['content-security-policy'],/script-src 'self'/);
      await page.locator('#catalog .product').first().waitFor({state:'visible',timeout:30000});
      await page.waitForFunction(()=>document.documentElement.dataset.shopView==='catalog');
      const checkView=async view=>{
        await page.waitForFunction(v=>document.documentElement.dataset.shopView===v,view);
        for(const id of ['catalog','basket','comparison','saved-baskets','nearby','account']){
          assert.equal(await page.locator('#'+id).isVisible(),id===view,lang+': '+id+' visibility');
        }
      };
      const menu=async (id)=>{
        await page.locator('#shop-menu summary').click();
        await page.locator('#'+id).click();
        assert.equal(await page.locator('#shop-menu').evaluate(el=>el.open),false);
      };
      await checkView('catalog');
      await menu('nav-saved-baskets');
      await checkView('saved-baskets');
      assert.match(new URL(page.url()).pathname,/\/saved-baskets\/$/);
      await page.locator('#saved-baskets-panel .dialog-copy').filter({
        hasText:lang==='he'?'שמירת סלים בחשבון עדיין לא זמינה':'Account saves are unavailable'
      }).waitFor();
      await menu('nav-catalog');
      await checkView('catalog');
      await page.locator('#nav-basket').click();
      await checkView('basket');
      await page.locator('#basket [data-action="increase"][data-id="'+code+'"]').click();
      assert.equal(await page.locator('#basket-count').textContent(),'2');
      assert.equal(await page.locator('script[src="/assets/map/leaflet.js"]').count(),0,'defer the map until it is needed');
      await page.locator('#basket [data-action="compare"]').click();
      await checkView('comparison');
      await page.locator('#physical-results .price-refreshing').waitFor({timeout:5000});
      assert.equal(await page.locator('#physical-results .result').count(),0);
      const pendingEstimate=page.locator('#physical-results .comparison-note strong');
      await pendingEstimate.waitFor();
      assert.match(await pendingEstimate.innerText(),lang==='he'?/אומדן שמור לסל/:/Saved basket estimate/);
      assert.match(await pendingEstimate.innerText(),/8[.,]50/);
      assert.equal(await page.locator('#physical-results a[href="https://example.org/branch-price"]').count(),1);
      {
        const panel=page.locator('#online-results');
        await panel.locator('.price-refreshing').waitFor({timeout:5000});
        const result=panel.locator('.result').first();
        assert.match(await result.innerText(),/6[.,]50/);
        await result.locator('summary').click();
        await result.locator('.price-date').waitFor();
        assert.match(await result.locator('.price-date').innerText(),/24/);
        assert.ok((await result.locator('.unit-record').getAttribute('href')).startsWith('https://'));
      }
      pendingFeed=false;
      feed.resolve();
      await page.waitForFunction(()=>!document.querySelector('.price-refreshing'));
      await page.locator('#physical-results .result').first().waitFor();
      assert.equal(await page.locator('#physical-results a[href="https://example.org/branch-price"]').count(),0);
      await page.locator('#online-results .result').first().waitFor();
      const retry=page.locator('#online-results .comparison-note button');
      await retry.click();
      await retry.waitFor({state:'detached'});
      await page.locator('#near-tools > summary').click();
      await page.locator('#online-results .result').first().waitFor();
      assert.equal(extendedRequests,1);
      await page.locator('.atlas-basket-head').waitFor();
      assert.match(await page.locator('.atlas-basket-head').innerText(),lang==='he'?/מוצר אחד/:/1 item/);
      assert.equal(await page.locator('#physical-results').getAttribute('aria-labelledby'),'physical-heading');
      assert.equal(await page.locator('#online-results').getAttribute('aria-labelledby'),'online-heading');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),lang+' comparison has no horizontal overflow');
      assert.equal(await page.locator('#dock-compare').isVisible(),mobile);
      assert.ok(await page.locator('#physical-heading').isVisible());
      assert.ok(await page.locator('#online-heading').isVisible());
      const result=await page.locator('#comparison').innerText();
      assert.match(result,/Yellow/);
      assert.doesNotMatch(result,/הסלסילה שלי|מרלוג אינטרנט|פז קמעונאות/);
      assert.equal(await page.locator('#online-results [data-action="order-prompt"]').count(),1);
      await page.locator('#physical-results .result summary').first().click();
      await page.locator('#physical-results .item-prices tbody tr').first().waitFor();
      assert.equal(await page.locator('#catalog #search-form').count(),1);
      const comparisonMap=page.locator('#comparison #nearby-map-canvas');
      await comparisonMap.waitFor();
      const pin=comparisonMap.locator('.store-price-marker[data-grade="full"]');
      await pin.waitFor();
      assert.match(await pin.innerText(),/10[.,]00/);
      assert.match(await pin.getAttribute('aria-label'),/Yellow/);
      assert.equal(await page.locator('#comparison .atlas-basket li').count(),1);
      assert.equal(await page.locator('#comparison .near-list .offer').count(),1,'unknown delivery charge cannot win');
      const mapRect=await page.locator('#comparison #nearby-map-pane').boundingBox();
      const basketRect=await page.locator('#comparison .atlas-basket').boundingBox();
      if(mobile)assert.ok(basketRect.y>=mapRect.y+mapRect.height,'show the compared basket below the map');
      else{
        assert.ok(Math.max(mapRect.y,basketRect.y)<Math.min(mapRect.y+mapRect.height,basketRect.y+basketRect.height),'desktop side-by-side comparison');
        assert.ok(lang==='he'?basketRect.x+basketRect.width<=mapRect.x:mapRect.x+mapRect.width<=basketRect.x,'respect direction without overlap');
      }
      await page.locator('.comparison-settings > summary').click();
      await page.locator('#comparison-weight').fill('100');
      await page.goBack();
      await checkView('basket');
      assert.equal(await page.locator('#basket-count').textContent(),'2');
      physicalOutage=true;
      await page.locator('#basket [data-action="compare"]').click();
      await page.locator('#physical-results .compare-empty button').waitFor();
      assert.equal(await page.locator('#physical-results .result').count(),0);
      assert.match(await page.locator('#physical-results').innerText(),lang==='he'?/לא הצלחנו לאמת/:/Could not verify/);
      physicalOutage=false;
      await page.locator('#physical-results .compare-empty button').click();
      await page.locator('#simple-best .offer').first().waitFor();
      await page.goBack();
      await checkView('basket');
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
      assert.equal(await page.locator('#basket [data-action="compare"]').count(),0);
      assert.ok(await page.locator('#basket [data-action="catalog-nav"]').evaluate(el=>document.activeElement===el),lang+': focus after removing last item');
      await page.keyboard.press('Enter');
      await checkView('catalog');
      await menu('nav-nearby');
      await checkView('nearby');
      assert.equal(await page.locator('#nearby .atlas-basket').count(),0);
      await page.locator('#nearby-map-canvas').waitFor({state:'visible',timeout:10000});
      const pins=page.locator('#nearby-map-canvas .store-price-marker');
      await pins.first().waitFor();
      assert.ok(await pins.evaluateAll(nodes=>nodes.every(n=>n.getAttribute('role')==='button'&&n.getAttribute('aria-label')?.trim().length>1)));
      const singlePin=page.locator('#nearby-map-canvas .store-price-marker:not(.pin-group)').first();
      const sheet=page.locator('dialog#branch-sheet[open]');
      const closeSheet=async()=>{await sheet.locator('[data-close-branch]').first().click();await sheet.waitFor({state:'hidden'})};
      const checkStoreLink=async(id,selector)=>{
        const row=page.locator('#nearby-map-list > ul > li[data-store-id="'+id+'"]');
        await row.locator('[data-branch-open]').click();
        await sheet.waitFor();
        assert.equal(await sheet.getAttribute('data-store-id'),id);
        await sheet.locator(selector).first().waitFor();
        await closeSheet();
      };
      await singlePin.focus();
      await page.keyboard.press('Enter');
      await sheet.waitFor();
      assert.equal(await sheet.getAttribute('data-store-id'),JSON.parse(await singlePin.getAttribute('data-stores'))[0]);
      await closeSheet();
      await page.locator('#show-nearby-list').click();
      await checkStoreLink('hyper-mor-petah-tikva','a[href*="hypermor.shopo.co.il"]');
      assert.match(await page.locator('#nearby-map-list').innerText(),/Yellow/);
      const mapSearch=page.locator('#nearby-map-search');
      const visibleStores=page.locator('#nearby-map-list li:visible');
      const initialStores=await visibleStores.count();
      assert.ok(initialStores>1);
      await mapSearch.fill('missing-store-42836');
      assert.equal(await visibleStores.count(),0);
      await mapSearch.fill('');
      assert.equal(await visibleStores.count(),initialStores);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),lang+' shopping header has no horizontal overflow');
      await menu('nav-catalog');
      await checkView('catalog');
      await page.locator('.area-button').click();
      await page.locator('#quick-kind [data-kind="address"]').click();
      const fullAddress=page.locator('#full-address');
      await fullAddress.fill(lang==='he'?'מרמורק 10, תל אביב':'10 Marmorek, Tel Aviv');
      await fullAddress.press('Enter');
      const matches=page.locator('#place-results [data-action="pick-place"]');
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

      savedRows=[];
      await page.locator('#catalog [data-action="add"][data-id="'+code+'"]').click();
      await menu('nav-saved-baskets');
      const input=page.locator('#new-saved-basket-name');
      await page.locator('[data-saved-action="create-active"]').click();
      await input.fill('QA active');
      await page.locator('[data-saved-create="active"]').click();
      await checkView('basket');
      assert.deepEqual(savedRows[0].items,{[code]:1});
      assert.equal(await page.locator('#basket-title').textContent(),'QA active');
      await menu('nav-saved-baskets');
      await page.locator('[data-saved-action="create-empty"]').click();
      await input.waitFor();
      assert.equal(await page.locator('[data-saved-create="active"]').count(),0);
      await input.fill('QA empty');
      await page.locator('[data-saved-create="empty"]').click();
      await checkView('basket');
      assert.equal(await page.locator('#nav-count').textContent(),'0');
      assert.equal(await page.locator('#basket-title').textContent(),'QA empty');
      await menu('nav-saved-baskets');
      const empty=page.locator('.saved-card').filter({hasText:'QA empty'});
      await empty.waitFor();
      assert.equal(await empty.locator('[data-saved-action="compare"]').count(),0);
      assert.deepEqual(savedRows[0].items,{});
      const prior=page.locator('.saved-card').filter({hasText:'QA active'});
      await prior.locator('[data-saved-action="open"]').click();
      await checkView('basket');
      assert.equal(await page.locator('#nav-count').textContent(),'1');
      await menu('nav-saved-baskets');
      await empty.locator('[data-saved-action="open"]').click();
      await checkView('basket');
      assert.equal(await page.locator('#nav-count').textContent(),'0');
      await page.locator('[data-action="new-temporary"]').click();
      await menu('nav-catalog');
      await page.locator('#catalog [data-action="add"][data-id="'+code+'"]').click();
      await menu('nav-saved-baskets');
      await empty.locator('[data-saved-action="open"]').click();
      await checkView('basket');
      assert.equal(await page.locator('#nav-count').textContent(),'0');
      await menu('nav-catalog');
      await page.locator('#catalog [data-action="add"][data-id="'+code+'"]').click();
      await page.locator('#nav-basket').click();
      const increase=page.locator('#basket [data-action="increase"][data-id="'+code+'"]');
      await increase.click();
      await increase.click();
      await page.locator('#active-sync[data-state="saved"]').waitFor();
      await page.reload();
      await checkView('basket');
      assert.equal(await page.locator('#basket-count').textContent(),'3');
      assert.equal(await page.locator('#basket-title').textContent(),'QA empty');
      assert.deepEqual(savedRows.find(row=>row.name==='QA active').items,{[code]:1});
      await menu('nav-saved-baskets');
      await empty.locator('.saved-tools summary').click();
      await empty.locator('[data-saved-action="edit"]').click();
      await page.locator('#saved-editor-name').fill('QA edited');
      assert.equal(await page.locator('[data-saved-search],[data-saved-quantity]').count(),0);
      await page.locator('#saved-editor-description').fill('Family favourites');
      await page.locator('#saved-editor-tag').fill('Weekly');
      await page.locator('[data-saved-form="edit"] button[type="submit"]').click();
      const edited=page.locator('.saved-card').filter({hasText:'QA edited'});
      await edited.waitFor();
      assert.deepEqual(savedRows.find(row=>row.name==='QA edited').items,{[code]:3});
      assert.equal(await edited.locator('.saved-tag').innerText(),'Weekly');
      assert.equal(await edited.locator('.saved-description').innerText(),'Family favourites');
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),lang+' saved baskets have no horizontal overflow');
      await prior.locator('[data-saved-action="open"]').click();
      await checkView('basket');
      await menu('nav-saved-baskets');
      await page.reload();
      await edited.waitFor();
      expectedQuantity=3;
      await edited.locator('[data-saved-action="compare"]').click();
      await checkView('comparison');
      await page.locator('#simple-best .offer').first().waitFor();
      await page.locator('.atlas-basket-head').filter({hasText:'QA edited'}).waitFor();
      assert.deepEqual(comparisons.at(-1),{[code]:3});
      assert.equal(await page.locator('#nav-count').textContent(),'1');
      await page.reload();
      await page.locator('#simple-best .offer').first().waitFor();
      await page.locator('.atlas-basket-head').filter({hasText:'QA edited'}).waitFor();
      assert.deepEqual(comparisons.at(-1),{[code]:3});
      await menu('nav-saved-baskets');
      await edited.locator('.saved-tools summary').click();
      await edited.locator('[data-saved-action="remove"]').click();
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.savedAction),'cancel');
      assert.ok((await edited.locator('.saved-confirm').innerText()).includes('QA edited'));
      await page.keyboard.press('Enter');
      assert.equal(await edited.locator('.saved-confirm').count(),0);
      assert.ok(await edited.locator('[data-saved-action="remove"]').evaluate(el=>document.activeElement===el));
      await edited.locator('[data-saved-action="remove"]').click();
      await edited.locator('[data-saved-action="confirm"]').click();
      await page.waitForFunction(()=>document.activeElement.dataset.savedAction==='open');
      await edited.waitFor({state:'detached'});
      await menu('nav-account');
      await checkView('account');
      await page.reload();
      await page.locator('#account [data-saved-action="logout"]').waitFor();
      assert.equal(await page.locator('#account .saved-card').count(),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),lang+' account has no horizontal overflow');
      await menu('nav-nearby');
      await page.locator('#show-nearby-list').click();
      await checkStoreLink('carrefour:carrefour|1|89','a[href="https://www.tlvmall.com/stores/carrefour"]');
      const victoryHaarbaaUrl=new URL('https://victory.co.il/branch/סניף-תל-אביב/').href;
      await checkStoreLink('laib:victory|1|9',`a[href="${victoryHaarbaaUrl}"]`);
      await checkStoreLink('super-sarona-kalman-magen-3','a[href*="saronamarket.co.il/"]');
      const benZviAddress='דרך בן צבי 112';
      await page.locator('#nearby-map-list > ul > li').filter({
        hasText:lang==='en'?englishName(benZviAddress):benZviAddress
      }).waitFor();
      await page.evaluate(()=>{
        localStorage.setItem('sal-katan:area:v1',JSON.stringify({
          city:'קלנסווה',mode:'both',physicalScope:'radius',radiusKm:3,locationType:'pin',rememberPrecise:true,
          position:{lat:32.2817098,lon:34.9834599}
        }));
      });
      // A shopper may switch to the list and back before the street map script arrives.
      const leaflet=Promise.withResolvers();
      await page.route(origin+'/assets/map/leaflet.js',async route=>{
        await leaflet.promise;
        await route.continue();
      },{times:1});
      await Promise.all([page.waitForRequest(origin+'/assets/map/leaflet.js'),page.reload({waitUntil:'domcontentloaded'})]);
      await page.locator('#show-nearby-list').click();
      const approximate=lang==='he'?'מיקום משוער':'Approximate location';
      const street=lang==='he'?'אל-רשיד':englishName('אל-רשיד');
      await page.locator('#nearby-map-list > ul > li').filter({hasText:street}).getByText(approximate).waitFor();
      await checkStoreLink('bina:kingstore|0|5','a[href="https://wolt.com/he/isr/hasharon/venue/king-store-qalansawe"]');
      await page.locator('#nearby-map-search').fill(street);
      await page.locator('#show-nearby-map').click();
      leaflet.resolve();
      assert.equal(await page.locator('#show-nearby-map').getAttribute('aria-pressed'),'true');
      const approximateMarker=page.locator('#nearby-map-canvas [title$="'+approximate+'"]');
      await approximateMarker.click();
      const addressParts=(await sheet.locator('.branch-address').innerText()).split(' · ');
      assert(addressParts.includes(street)&&addressParts.includes(approximate),'flag approximate coordinates next to the street');
      assert.equal(await sheet.getAttribute('data-store-id'),JSON.parse(await approximateMarker.getAttribute('data-stores'))[0]);
      await closeSheet();
      const accountPath=origin+(lang==='en'?'/en/account/':'/account/');
      await page.goto(accountPath);
      const clear=page.locator('#account [data-saved-action="logout-clear"]');
      await clear.click();
      await page.locator('#account [data-saved-action="cancel"]').click();
      assert.ok(await page.evaluate(()=>localStorage.getItem('sal-katan:basket:v1')));
      const cloudBefore=structuredClone(savedRows);
      await page.route(origin+'/api/saved-baskets/auth/logout',route=>{
        assert.equal(route.request().method(),'POST');
        return route.fulfill({json:{signedIn:false}});
      });
      await page.route(origin+'/api/saved-baskets',route=>route.fulfill({json:{enabled:true,signedIn:false}}));
      await clear.click();
      await Promise.all([
        page.waitForEvent('framenavigated',frame=>frame===page.mainFrame()&&frame.url()===accountPath),
        page.locator('#account [data-saved-action="confirm"]').click()
      ]);
      await page.locator('#account [data-saved-action="sign-in"]').waitFor();
      assert.deepEqual(savedRows,cloudBefore);
      assert.deepEqual(await page.evaluate(()=>['sal-katan:area:v1','sal-katan:basket:v1','sal-katan:products:v1',
        'siekhshuk:active-basket:v1'].map(key=>localStorage.getItem(key))),[null,null,null,null]);
      // Exercise the sign-in navigation under the real policy without contacting Google.
      const authorization='https://accounts.google.com/o/oauth2/v2/auth';
      await page.route(authorization,route=>route.fulfill({contentType:'text/html',body:'<p>Mock authorization page</p>'}));
      await page.route(origin+'/api/saved-baskets/auth/start',route=>{
        assert.equal(route.request().method(),'POST');
        assert.equal(route.request().postDataJSON().returnTo,'account');
        return route.fulfill({json:{url:authorization}});
      });
      await page.goto(origin+(lang==='en'?'/en/account/':'/account/')+'?lang='+lang);
      await page.locator('#account [data-saved-action="sign-in"]').click();
      await page.waitForURL(authorization);
      await page.getByText('Mock authorization page').waitFor();
      assert.deepEqual(errors,[],lang+' page errors');
      assert.deepEqual(policyViolations,[],lang+' content security policy violations');
      console.log('Browser scenario passed:',lang,viewport.width+'x'+viewport.height);
    }finally{await context.close();}
  }
}finally{if(browser)await browser.close();server.kill();}
