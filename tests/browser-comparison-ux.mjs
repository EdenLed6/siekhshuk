import {chromium} from 'playwright'
import {once} from 'node:events'
import assert from 'node:assert/strict'
import {previewServer} from '../scripts/preview.mjs'
import reviewed from '../scripts/reviewed-equivalents.json' with {type:'json'};
const sku='723098308338',other='7290001988114',key='swap:'+sku+':eggs-l-12';
const rows=reviewed.find(([name])=>name==='eggs-l-12')[3].map(row=>row.slice(0,5));
const storage='sal-katan:basket:v1',city='תל אביב-יפו',asOf='2026-12-26';
const prices={'7290001201589':1130,'7290000066318':500,'7290004131074':590};
const items={'7290001201589':1,'7290000066318':2,'7290004131074':1};
const errors=[];
previewServer.listen(0,'127.0.0.1');await once(previewServer,'listening');
const origin='http://127.0.0.1:'+previewServer.address().port;
const browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL});
async function run(lang,width,swap=false){
 const mobile=width===390,he=lang==='he',mode=swap?'physical':'both';
 const context=await browser.newContext({viewport:{width,height:844},isMobile:mobile,hasTouch:mobile,locale:he?'he-IL':'en-US',serviceWorkers:'block',reducedMotion:'reduce'});
 const page=await context.newPage();page.setDefaultTimeout(15000);
 let state='running',calls=[],gate=Promise.withResolvers();
 const frag=lang+width;
 const log=(...x)=>console.log(frag,...x);
 page.on('pageerror',e=>errors.push(e.message));
 try{
 await context.addInitScript(({lang,city,storage,basket,mode})=>{
 if(localStorage.getItem(storage))return;
 localStorage.setItem(storage,JSON.stringify(basket));
 localStorage.setItem('sal-katan:area:v1',JSON.stringify({city,mode,locationType:'address',rememberPrecise:true,physicalScope:'radius',position:{lat:32.074,lon:34.792},radiusKm:1}));
 localStorage.setItem('siekhshuk:language',lang);localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
 },{lang,city,storage,basket:swap?{[sku]:2}:items,mode});
 await context.route('**/*',async route=>{
 const req=route.request(),url=new URL(req.url()),path=url.pathname;
 if(url.origin!==origin)return route.abort();
 if(swap&&path==='/data/assortment.json')return route.fulfill({json:{rows,updated:asOf}});
 if(path==='/data/local-offers.json')return route.fulfill({json:{stores:{}}});
 if(!path.startsWith('/api/'))return route.continue();
 if(path==='/api/online-directory'){
   const today=new Date().toISOString().slice(0,10);
   const entry={name:'Market A',cities:[city],pricebookCities:[city],orderUrl:'https://example.org/shop',coverageUrl:'https://example.org/coverage',deliveryTermsCheckedAt:today,publishedDeliveryFeeAgorot:1000,publishedMinimumAgorot:10000};
   return route.fulfill({json:{stores:[entry,{...entry,name:'Market B',cities:[],pricebookCities:[],deliveryTermsCheckedAt:'2021-01-01'}]}});
 }
 if(path==='/api/basket'||path==='/api/online'){
 const {items:asked,lat,lon}=req.postDataJSON(),isOnline=path==='/api/online';calls.push([path,state,asked]);
 const store={lat:lat+.005,lon,id:'cheap',city,name:'Market A',chain:'Market A',address:'Test 1',prices,asOf,dataMode:'live',sourceUrl:'https://example.org/'};
 if(swap){
 const allow=asked[key]===2,id=allow?key:sku;
 store.prices={[id]:allow?500:800};store.priceDates={[id]:asOf};
 if(allow){store.selectedSkus={[key]:other};store.originalQuotes={[key]:{amount:800,date:asOf,source:store.sourceUrl}}}
 return route.fulfill({json:{results:[{store}],totalStores:1,asOf,dataMode:'live'}})
 }
 if(state==='running'&&isOnline)await gate.promise;
 if(state==='outage'&&!isOnline)return route.fulfill({status:503,json:{error:'source_unavailable'}});
 const close={...store,id:'close',lat:lat+.001,chain:'Market B',name:'Market B',prices:{...prices,'7290000066318':600}};
 const partial={...store,id:'partial',name:'Market C',chain:'Market C',prices:{'7290000066318':100}};
 const online={...store,id:'rami-checkout|online|1197',name:'Market D',chain:'Market D',channel:'online',coverageMatch:'published-area',deliveryFeeAgorot:1000,minimumAgorot:10000,orderUrl:'https://www.rami-levy.co.il/he/online/market'};
 const shops=isOnline?[online]:state==='partial'?[partial]:[store,close,partial];
 return route.fulfill({json:{results:shops.map(store=>({store})),totalStores:shops.length,asOf,dataMode:'live'}})
 }
 return route.fulfill({json:{stores:[],kiosks:[],deliveryOptions:[],enabled:false,range:null}});
 });
 const hit=async sel=>{const el=page.locator(sel).first();await el.waitFor();if(!await el.isEnabled())throw Error(sel);await el.click()};
 const wait=sel=>page.locator(sel).first().waitFor();
 const snap=async(label,scroll)=>{
   if(scroll)await page.locator(scroll).first().evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
   await page.evaluate(()=>document.fonts.ready);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),frag+' '+label+' overflow');
   if(process.env.CMP_SCREENSHOTS)await page.screenshot({path:process.env.CMP_SCREENSHOTS+'/cmp-'+frag+'-'+label+'.png',animations:'disabled'});
 };
 await page.goto(origin+(he?'/basket/':'/en/basket/'),{waitUntil:'domcontentloaded'});
 const compare='#basket [data-action="compare"]';await wait(compare);
 if(swap){
   const check='#basket [data-action="allow-swap"]';await wait(check);await snap('swap-start');
   await page.locator(check).check();await snap('swap-on');
   await hit(compare);await hit('#near-tools > summary');
   const summary='#physical-results .result summary';await wait(summary);await snap('savings');
   await hit(summary);const reject='#physical-results [data-action="reject-swap"]';await wait(reject);await snap('reject',reject);
   await hit(reject);await page.waitForFunction(()=>document.querySelector('#physical-results .result-total')?.textContent.includes('16.00'));
   await snap('rejected');
   assert.equal(await page.locator('#physical-results .item-prices tr:focus').count(),1);
   await page.reload();
   try {await hit('#near-tools > summary');await wait('#physical-results .result summary')} catch(error){
     console.error(page.url(),calls,errors,await page.locator('body').innerText().then(text=>text.slice(0,360)));
     throw error;
   }
   assert.deepEqual(calls.at(-1)[2],{[sku]:2});
   return;
 }
 const help='#shop-menu [data-action="about"]',sources='footer [data-action="sources"]',stores='footer [data-action="online-directory"]';
 const closeDialog=async selector=>{
   await hit('#dialog [data-action="close"]');
   await page.waitForFunction(selector=>document.activeElement?.matches(selector),selector);
 };
 await hit('#shop-menu > summary');await hit(help);
 assert.equal(await page.locator('#dialog .about-steps li').count(),3);
 assert.equal(await page.locator('#dialog a[href*="over.org.il"]').count(),0);
 await snap('help');await closeDialog(help);
 await hit(sources);
 assert.equal(await page.locator('#dialog .about-steps').count(),0);
 assert.ok(await page.locator('#dialog a[href*="over.org.il"]').count());
 await snap('sources');await closeDialog(sources);
 await hit(stores);await wait('.directory-entry');
 const directory=page.locator('.directory-entry');
 assert.match(await directory.first().innerText(),/10\.00/);
 assert.match(await directory.first().innerText(),/100\.00/);
 assert.doesNotMatch(await directory.last().innerText(),/unknown|לא ידוע|10\.00|100\.00/);
 assert.equal(await directory.locator('details[open]').count(),0);
 await snap('directory');await hit('.directory-entry summary');
 assert.ok(await directory.first().locator('a[href*="coverage"]').isVisible());
 await closeDialog(stores);
 await hit(compare);await wait('#online-results .comparison-note');await snap('loading');
 await wait('#ranked-physical .result');await wait('#online-results .comparison-note');
 state='full';gate.resolve();await wait('.near-highlights');await snap('full');
 const cheap=page.locator('.near-card.budget'),nearest=page.locator('.near-card.closest');
 assert.match(await cheap.innerText(),/27\.20/);
 assert.match(await nearest.innerText(),/29\.20/);
 assert.equal(await page.locator('.near-list .offer').count(),2);
 const summary=page.locator('#simple-best');
 assert.doesNotMatch(await summary.innerText(),/Market C|Market D|72\.80|2 חסרים|2 missing/);
 assert.equal(await summary.locator('.near-alerts').count(),0);
 const rect=await cheap.boundingBox();
 if(mobile)assert.ok(rect.y+rect.height<780,frag+' first recommendation bottom '+(rect.y+rect.height));
 await hit('#near-tools > summary');
 await wait('#online-results .comparison-secondary > summary');
 assert.match(await page.locator('#near-tools #physical-results .partial-offers > summary').innerText(),/2 חסרים|2 missing/);
 const first=page.locator('#ranked-physical summary').first();
 assert.match(await first.innerText(),/27\.20/);
 const before=calls.length;
 await hit('.comparison-picks [data-weight="0"]');await snap('nearest');
 assert.match(await first.innerText(),/29\.20/);
 assert.match(await page.locator('#announcer').innerText(),/מיון|sorted/);
 assert.equal(calls.length,before);
 await hit('#ranked-physical .result summary');await snap('details','#ranked-physical .item-prices');
 await hit('[data-split] > summary');await wait('.split-stop');await snap('split','.split-heading');
 assert.match(await page.locator('.split-body').innerText(),/19\.20/);
 assert.match(await page.locator('.split-body').innerText(),/8\.00/);
 const online='#online-results .comparison-secondary > summary';
 assert.match(await page.locator(online).first().innerText(),/72\.80/);
 await hit(online);await hit('#online-results .result summary');await snap('minimum','#online-results .delivery-facts');
 assert.doesNotMatch(await page.locator('#online-results .result summary').innerText(),/סל מלא|Complete basket|Total including delivery|סה״כ כולל משלוח/);
 await hit('#online-results [data-action="order-prompt"]');await snap('order');
 const preview=page.locator('#order-prompt-text');
 assert.doesNotMatch(await preview.inputValue(),/Computer Use|https:|32\.074|1 units|1 יחידות/);
 await hit('#assistant-mode');assert.match(await preview.inputValue(),/Computer Use/);
 assert.doesNotMatch(await preview.inputValue(),/Delivery town:|יישוב למשלוח:|32\.074/);
 await page.locator('#include-town').check();assert.match(await preview.inputValue(),/Delivery town:|יישוב למשלוח:/);
 await hit('#assistant-mode');assert.doesNotMatch(await preview.inputValue(),/Computer Use/);
 await hit('#dialog [data-action="close"]');
 await hit('#nav-basket');state='partial';await hit(compare);await wait('#physical-results .compare-empty');await snap('partial');
 assert.equal(await page.locator('#ranked-physical').count(),0);
 assert.equal(await summary.locator('.near-alerts').count(),0);
 assert.match(await page.locator('#physical-results .partial-offers > summary').innerText(),/2\.00/);
 await hit('#physical-results .partial-offers summary');await hit('#physical-results .partial-offers .result summary');await snap('missing','#physical-results .partial-offers .result-body');
 await hit('#nav-basket');state='outage';await hit(compare);await wait('#physical-results .compare-empty button');await wait(online);await snap('error');
 assert.doesNotMatch(await page.locator('#physical-results').innerText(),/הסל נשמר/);
 await hit(online);
 const count=calls.filter(([path])=>path==='/api/online').length;
 state='full';await hit('#physical-results .compare-empty button');await wait('.near-highlights');if(await page.locator('#near-tools:not([open])').count())await hit('#near-tools > summary');await wait('#ranked-physical .result');await snap('recovered');
 assert.equal(calls.filter(([path])=>path==='/api/online').length,count);
 assert.ok(await page.locator('#online-results .comparison-secondary[open]').count());
 log('Complete, partial, split, order, retry passed');
 }finally{gate.resolve();await context.close()}
}
try{
 for(const [lang,width] of [['he',390],['en',1280],['he',1280],['en',390]]){
   if(process.argv[2]&&!process.argv[2].includes(lang+width))continue;
   if(!process.argv.includes('--swap-only'))await run(lang,width);
   await run(lang,width,true);
 }
 assert.deepEqual(errors,[]);
}finally{await browser.close();previewServer.closeAllConnections();previewServer.close()}
