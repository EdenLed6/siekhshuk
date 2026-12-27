import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
if(!process.argv.includes('--off-home')&&process.env.RUNNER_TEMP){
  process.argv.push('--off-home',resolve(process.env.RUNNER_TEMP,'off-demo'));
}
const {previewServer}=await import('../scripts/preview.mjs');

// First run python scripts/off_provider.py demo --home <private-path>.
// Then run node tests/browser-off-shop.mjs --off-home <private-path>.
const flag=process.argv.indexOf('--off-home');
assert.ok(flag>0&&process.argv[flag+1],'Pass --off-home with a fresh demo snapshot');
const meta=JSON.parse(readFileSync(resolve(process.argv[flag+1],'active.json'),'utf8'));
assert.equal(meta.manifest.fixture,true,'Tests require local illustrations only');
previewServer.listen(0,'127.0.0.1');await once(previewServer,'listening');
const origin='http://127.0.0.1:'+previewServer.address().port;
let browser;
try{
 const start=performance.now();
 const receipt=await fetch(origin+'/off/manifest.json');
 const elapsed=performance.now()-start;
 assert.ok(receipt.ok,'A valid local demo must serve its manifest');
 assert.deepEqual(await receipt.json(),meta.manifest);
 assert.ok(elapsed<1000,'First manifest request rebuilt the entire catalog: '+elapsed+' ms');
 browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,headless:true});
 for(const lang of ['he','en'])for(const width of [390,1280]){
  const page=await browser.newPage({viewport:{width,height:844},locale:lang,serviceWorkers:'block'});
  const errors=[];page.on('pageerror',e=>{errors.push(e.message);console.log(e.message)});
  let failImages=false;
  page.setDefaultTimeout(9000);
  await page.addInitScript(lang=>{
   localStorage.setItem('sal-katan:area:v1',JSON.stringify({city:'פתח תקווה',mode:'both'}));
   localStorage.setItem('siekhshuk:language',lang);
   localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
  },lang);
  await page.route('**/*',route=>{
   const url=new URL(route.request().url());
   if(url.origin!==origin)return route.abort();
   if(failImages&&url.pathname.startsWith('/off/assets/'))return route.abort();
   if(!url.pathname.startsWith('/api/'))return route.continue();
   const json={'/api/products':{products:[],nextCursor:null},'/api/saved-baskets':{enabled:false},'/api/area-services':{stores:[],kiosks:[],deliveryOptions:[]},'/api/product-range':{range:null}}[url.pathname];
   return json?route.fulfill({json}):route.fulfill({status:404,body:''});
  });
  const offResponse=page.waitForResponse(r=>r.url().includes('/off/guards.json'));
  page.on('response',r=>{if(r.url().includes('/off/')&&r.status()>=400)console.log(r.url(),r.status())});
  await page.goto(origin+(lang==='en'?'/en/':'/'));
  await page.locator('#departments button').first().waitFor();
  assert.ok((await offResponse).ok());
  const search=page.locator('#search'),card=id=>page.locator('#cards article.product:has(.product-name[data-id="'+id+'"])');
  const primor='7290001045688',danone='7290112330352',foco='016229914578';
  for(const [id,he,en,query] of [[foco,'Foco','Foco',lang==='he'?'פוקו משקה קוקוס טבעי':'Foco pure coconut water'],[danone,'דנונה','Danone',danone],[primor,'פרימור','Primor','Primor squeezed orange drink']]){
   const key=lang==='he'?he:en;
   await search.fill(query);
   try{
    const item=card(id);
    await item.locator('.catalog-brand').waitFor();
    assert.equal(await item.locator('.catalog-brand').innerText(),key);
    if(id!==foco)await item.locator('img.off-photo.off-ready').waitFor();
    assert.equal(await page.locator('#cards article.product').count(),1);
    await item.locator('.product-name').click();
    await page.locator('.product-body').waitFor();
    assert.equal(await page.locator('.product-body .catalog-brand').innerText(),key);
    assert.ok((await page.locator('.detail-grid').textContent()).includes(id));
    assert.ok((await page.locator('.illustration-link').getAttribute('href')).endsWith('#off-'+id));
    if(id!==foco)await page.locator('.product-body img.off-ready').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));

    await page.keyboard.press('Escape');
   }catch(e){console.log(lang,width,id,errors,(await page.locator('#cards').innerText()).slice(0,140));throw e}
  }
  await page.locator('#brand-picker-title').click();
  await page.locator('#brand-picker-name').fill('Primor');
  await page.locator('#brand-picker-options input').check();
  await page.locator('#brand-picker-done').click();
  await card(primor).locator('img.off-photo.off-ready').waitFor();

  await card(primor).locator('[data-action="add"]').click();
  await page.locator('#nav-basket').click();
  await page.locator('#basket img.off-photo.off-ready').waitFor();

  assert.equal(await page.evaluate(()=>/off\/assets|Primor squeezed|פרימור/.test(JSON.stringify(localStorage))),false);
  await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
  await page.locator('#basket img.off-photo').waitFor({state:'detached'});
  assert.equal(await page.locator('#basket .sl-name').textContent().then(t=>/פרימור|Primor/.test(t)),false);
  if(width===390){
   failImages=true;
   await page.goto(origin+(lang==='en'?'/en/':'/'));
   await page.locator('#search').fill(primor);
   const broken=card(primor).locator('.off-photo');
   await broken.waitFor({state:'attached'});
   await page.waitForFunction(()=>document.querySelector('#cards img.off-photo')?.complete);
   assert.equal(await broken.evaluate(el=>el.naturalWidth),0);
   assert.equal(await card(primor).locator('.off-ready').count(),0);
   assert.equal(await card(primor).locator('.sku-art').evaluate(el=>getComputedStyle(el).backgroundImage!=='none'||getComputedStyle(el.querySelector('svg')).visibility==='visible'),true);
  }
  assert.deepEqual(errors,[]);
  console.log(origin,lang,width,'3 brand cards + 2 images, details, alias, filter, basket + offline OK');
  await page.close();
 }
}finally{await browser?.close();previewServer.close()}
