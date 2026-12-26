import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';

const expected=new Map();
async function run(browser,origin,lang,width){
  const he=lang==='he',mobile=width===390;
  const context=await browser.newContext({viewport:{width,height:mobile?844:900},locale:he?'he-IL':'en-US',isMobile:mobile,hasTouch:mobile,serviceWorkers:'block'});
  const errors=[],external=[];
  try{
    await context.addInitScript(()=>{
      localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
      localStorage.setItem('sal-katan:basket:v1',JSON.stringify({'7290000066318':2}));
    });
    await context.route('https://**/*',route=>{external.push(route.request().url());return route.abort();});
    await context.route('**/api/**',route=>{
      if(new URL(route.request().url()).pathname==='/api/geocode'){
        external.push('geocode');return route.fulfill({status:503,json:{error:'unavailable'}});
      }
      return route.fulfill({json:{enabled:false,products:[],nextCursor:null,stores:[],kiosks:[],deliveryOptions:[]}});
    });
    const page=await context.newPage();
    page.on('pageerror',err=>errors.push(err.message));
    page.setDefaultTimeout(10000);
    const el=s=>page.locator(s);
    const aboveDock=async()=>{
      if(!mobile)return;
      const {bottom,dock}=await el('#nearby-map-canvas').evaluate(node=>({
        bottom:node.getBoundingClientRect().bottom,
        dock:document.querySelector('#dock-nearby').getBoundingClientRect().top
      }));
      assert(bottom<=dock,'map under mobile dock: '+bottom+' > '+dock);
    };
    const shot=async name=>{
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow '+name);
      if(process.env.MAP_SHOTS)await page.screenshot({path:process.env.MAP_SHOTS+'/map-'+lang+'-'+width+'-'+name+'.png'});
    };
    await page.goto(origin+(he?'/':'/en/')+'?lang='+lang);
    await el('#catalog .product').first().waitFor();
    assert(!await el('#dialog').isVisible());
    await el('.area-button').click();
    await el('.mode-option').filter({has:el('input[value="physical"]')}).click();
    await el('#quick-kind [data-kind=address]').click();
    assert.equal(await el('#place-type').inputValue(),'address');
    const full=el('#full-address');
    const unknown=he?'מרמורק 98864, תל אביב':'98864 Marmorek, Tel Aviv';
    await full.fill(unknown);
    await full.press('Enter');
    await el('#use-town').waitFor();
    assert(!external.includes('geocode'));
    await el('[data-action=search-register]').click();
    await el('#area-error').filter({hasText:he?/אינו זמין/:/unavailable/}).waitFor();
    assert.equal(await full.inputValue(),unknown);
    assert.equal(external.filter(s=>s==='geocode').length,1);
    await full.fill(he?'מרמורק 10, תל אביב':'10 Marmorek, Tel Aviv');
    await full.press('Enter');
    await el('#chosen-address-card').waitFor();
    assert(await el('#remember-note').isVisible());
    assert(!await el('#remember-precise').isChecked());
    await shot('area');
    await el('#city-form button[type="submit"]').click();
    await el('#dialog').waitFor({state:'hidden'});
    const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sal-katan:area:v1')));
    assert(!(await read()).position);
    assert.deepEqual(external,['geocode'],'No map requests before opening the map');
    if(await el('#dock-nearby').isVisible())await el('#dock-nearby').click();
    else{await el('#shop-menu summary').click();await el('#nav-nearby').click();}
    const search=el('#nearby-map-search'),pins=el('#nearby-map-canvas .store-price-marker');
    await pins.first().waitFor();
    assert(await el('#nearby-map-canvas').isVisible());
    await aboveDock();
    assert.equal(await el('[data-action=enable-map-tiles]').count(),0);
    await el('.road-status button').waitFor();
    await aboveDock();
    assert(external.includes('https://tiles.openfreemap.org/planet'));
    await shot('unavailable');
    await el('#show-nearby-list').click();
    await el('#nearby-map-list > ul > li').first().waitFor();
    assert(!await el('#nearby-map-canvas').isVisible());
    const y=await search.evaluate(input=>{
      const r=input.getBoundingClientRect();
      return document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)===input?r.y:-1;
    });
    assert(y>=0,'search obscured '+y);
    await shot('list');
    if(!he)assert.match(await el('#nearby-map-list li').first().innerText(),/Shufersal Express/);
    await el('#nearby').focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    assert(await el('#nearby-map-search:focus').count(),'search is more than two tabs from content');
    const ids=()=>el('#nearby-map-list > ul > li:not([hidden])').evaluateAll(rows=>rows.map(row=>row.dataset.storeId).sort());
    const all=await ids();
    assert(all.length>100);
    const pinIds=()=>pins.evaluateAll(nodes=>nodes.flatMap(n=>JSON.parse(n.dataset.stores)).sort());
    for(const query of ['קרפור','Carrefour','מרמורק','Marmorek']){
      await search.fill(query);
      const matches=await ids();
      assert(matches.length,query);
      const key=/קרפור|Carrefour/.test(query)?'chain':'street';
      if(!expected.has(key))expected.set(key,matches);
      assert.deepEqual(matches,expected.get(key));
      await el('#show-nearby-map').click();
      await pins.first().waitFor();
      assert.deepEqual(await pinIds(),matches,query+' map parity');
      await page.keyboard.press('Tab');
      assert(await el('#skip-nearby:focus').count());
      await page.keyboard.press('Enter');
      assert.equal(await search.inputValue(),query);
      assert(await el('#nearby-map-list:focus').count(),'skip to list moves keyboard focus');
    }
    await search.fill('Google Maps');
    await el('#reset-nearby').waitFor();
    assert.deepEqual(await ids(),[]);
    await el('#reset-nearby').click();
    assert.deepEqual(await ids(),all);
    await el('#show-nearby-map').click();
    const pin=el('#nearby-map-canvas .store-price-marker[tabindex="0"]');
    await pin.waitFor();
    assert.deepEqual(await pinIds(),all);
    assert(await pins.count()<all.length,'dense groups');
    await shot('pins');
    await aboveDock();
    await pin.focus();
    const first=await pin.getAttribute('aria-label');
    await page.keyboard.press('ArrowRight');
    assert.notEqual(await pin.getAttribute('aria-label'),first);
    assert.equal(await pin.count(),1);
    await page.keyboard.press('Tab');
    assert.equal(await el('.store-price-marker:focus').count(),0);
    const cluster=el('#nearby-map-canvas .pin-group').first();
    const grouped=await pins.count();
    await cluster.focus();
    await page.keyboard.press('Enter');
    assert(await pins.count()>grouped);
    assert.deepEqual(await pinIds(),all);
    const individual=el('#nearby-map-canvas .store-price-marker:not(.pin-group)').first();
    const individualId=JSON.parse(await individual.getAttribute('data-stores'))[0];
    const sheet=el('dialog#branch-sheet[open]');
    await individual.focus();
    await page.keyboard.press('Enter');
    await sheet.waitFor();
    assert.equal(await sheet.getAttribute('data-store-id'),individualId);
    assert.equal(await sheet.locator('[data-item]').count(),0);
    await sheet.locator('.store-directions').waitFor();
    await page.keyboard.press('Escape');
    await sheet.waitFor({state:'hidden'});
    assert(await individual.evaluate(node=>node===document.activeElement));
    await search.fill('Carrefour');
    assert.deepEqual(await pinIds(),expected.get('chain'));
    assert.equal(await el('#nearby-map-canvas .leaflet-popup').count(),0);
    await search.fill('');
    assert.deepEqual(await pinIds(),all);
    await el('#show-nearby-list').click();
    const firstRow=el('#nearby-map-list > ul > li').first();
    const firstRowId=await firstRow.getAttribute('data-store-id');
    await firstRow.locator('[data-branch-open]').click();
    await sheet.waitFor();
    assert.equal(await sheet.getAttribute('data-store-id'),firstRowId);
    await sheet.locator('.store-directions').waitFor();
    await sheet.locator('[data-close-branch]').first().click();
    await firstRow.locator('.find-pin').click();
    const focusedPin=el('#nearby-map-canvas .store-price-marker:focus');
    await focusedPin.waitFor();
    assert(JSON.parse(await focusedPin.getAttribute('data-stores')).includes(firstRowId));
    assert.equal(await sheet.count(),0,'pin locator only centers the map');
    await el('#show-nearby-list').click();
    assert(await firstRow.evaluate(row=>row.classList.contains('selected-store')));
    assert(!external.some(s=>s.includes('tile.openstreetmap.org')));
    assert(external.every(url=>url==='geocode'||url==='https://tiles.openfreemap.org/planet'),'Only OpenFreeMap contacted');
    const missing=el('#nearby-map-list details li').first();
    assert(await missing.count());
    assert.equal(await missing.locator('.find-pin').count(),0);
    await el('#nearby-map-list details summary').click();
    await missing.waitFor();
    await missing.locator('[data-branch-open]').click();
    await sheet.waitFor();
    assert.equal(await sheet.getAttribute('data-store-id'),await missing.getAttribute('data-store-id'));
    assert.equal(await sheet.locator('[data-item]').count(),0);
    await sheet.locator('[data-close-branch]').first().click();
    await page.reload();
    await pins.first().waitFor();
    await el('#show-nearby-list').click();
    await el('#nearby-map-list > ul > li').first().waitFor();
    const area=await read();
    assert.equal(area.mode,'physical');assert(area.city.includes('תל אביב'));
    for(const field of ['position','locationLabel','houseNumber','locationType','placeQuery'])assert(!area[field],field);
    assert.deepEqual(errors,[]);
    console.log('PASS nearby',lang,width,{y,all:all.length,chain:expected.get('chain').length});
  }catch(error){
    console.error(lang,width,errors,external.slice(0,5));
    throw error;
  }finally{await context.close();}
}
let browser;
try{
  previewServer.listen(0,'127.0.0.1');
  await once(previewServer,'listening');
  const origin='http://127.0.0.1:'+previewServer.address().port;
  browser=await chromium.launch({headless:true});
  for(const width of [390,1280])for(const lang of ['he','en'])await run(browser,origin,lang,width);
}finally{
  await browser?.close();
  previewServer.close();
}
