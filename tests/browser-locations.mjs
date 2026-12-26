import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';

const cart={'7290000066318':2},point={lat:32.0718,lon:34.7866};
const references=new Map();

async function check(browser,origin,lang,width){
  const mobile=width<600,he=lang==='he';
  const context=await browser.newContext({viewport:{width,height:mobile?844:900},isMobile:mobile,hasTouch:mobile,
    locale:he?'he-IL':'en-US',serviceWorkers:'block',permissions:[],
    geolocation:{latitude:point.lat,longitude:point.lon,accuracy:12}});
  const errors=[],requests=[];
  await context.addInitScript(({lang,cart})=>{
    if(sessionStorage.getItem('seeded'))return;
    sessionStorage.setItem('seeded','1');
    localStorage.setItem('sal-katan:basket:v1',JSON.stringify(cart));
    localStorage.setItem('siekhshuk:language',lang);
    localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
  },{lang,cart});
  await context.route('https://**/*',r=>r.abort());
  await context.route('**/api/**',async route=>{
    const req=route.request(),url=new URL(req.url()),path=url.pathname;
    if(path==='/api/basket'||path==='/api/online'){
      assert.equal(req.method(),'POST');
      assert.equal(url.search,'','basket details must not appear in request URLs');
      const body=req.postDataJSON();
      if(req.headers()['x-price-mode']!=='snapshot')requests.push({path,body});
      const online=path==='/api/online';
      const store={...point,id:online?'test-online':'test|1|1',chain:'Test',name:'Test',address:'Test 1',city:'תל אביב-יפו',
        prices:{'7290000066318':500},asOf:new Date().toISOString().slice(0,10),channel:online?'online':'physical'};
      return route.fulfill({json:{results:[{store}],locations:[store],totalStores:1,asOf:store.asOf,dataMode:'live'}});
    }
    if(path==='/api/geocode')errors.push('Unexpected external geocode');
    return route.fulfill({json:{enabled:false,products:[],nextCursor:null,stores:[],kiosks:[],deliveryOptions:[]}});
  });
  const page=await context.newPage();
  page.on('pageerror',err=>errors.push(err.stack||err.message));
  page.setDefaultTimeout(8000);
  const el=selector=>page.locator(selector);
  const kind=value=>value==='gps'?el('[data-action=gps]').click():
    ['city','address'].includes(value)?el('[data-kind="'+value+'"]').click():el('#more-kind').selectOption(value);
  const scope=async value=>{
    if(!await el('#physical-scope').isVisible())await el('#area-options summary').click();
    await el('#physical-scope').selectOption(value);
  };
  const channel=value=>el('.mode-option').filter({has:el('input[value="'+value+'"]')}).click();
  const saved=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sal-katan:area:v1')));
  const submit=async()=>{
    await el('#city-form button[type=submit]').click();
    await el('#dialog').waitFor({state:'hidden'});
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('sal-katan:basket:v1'))),cart);
    return saved();
  };
  const open=async()=>{
    await el('.area-button').click();
    await el('#city-form').waitFor();
  };
  const fits=async()=>assert(await page.evaluate(()=>['html','#dialog','#city-form'].every(s=>{
    const e=document.querySelector(s);
    return e.scrollWidth<=e.clientWidth+1;
  })),'horizontal overflow');
  const selectResult=async()=>{
    const match=el('#place-results [data-action="pick-place"]').first();
    await match.click();
  };
  const remember=()=>el('#remember-precise').check();
  const compare=async(paths)=>{
    requests.length=0;
    await el('#nav-basket').click();
    await el('#basket [data-action=compare]').click();
    await el('#simple-best').waitFor({state:'visible'});
    if(await el('#near-tools:not([open]) > summary').count())await el('#near-tools > summary').click();
    for(const path of paths){
      await el(path==='/api/basket'?'#physical-results .result':'#online-results .result').first().waitFor();
    }
    assert.deepEqual(requests.map(r=>r.path).sort(),paths);
    for(const {body} of requests)assert.deepEqual(body.items,cart);
    const physical=requests.find(request=>request.path==='/api/basket')?.body;
    if(physical){
      const scope=physical.searchMode||String(physical.radiusKm??'city');
      assert.equal(await el('#comparison-radius').inputValue(),scope,'physical search selector must match request');
    }
    await el('#shop-menu summary').click();
    await el('#nav-catalog').click();
    await el('#catalog').waitFor();
    return Object.fromEntries(requests.map(r=>[r.path,r.body]));
  };
  const switchLanguage=async(to)=>{
    await el('#shop-menu summary').click();
    await el('#language-switch').click();
    await el('html[lang="'+to+'"] #catalog .product').first().waitFor();
    assert.equal(await el('html').getAttribute('dir'),to==='he'?'rtl':'ltr');
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('sal-katan:basket:v1'))),cart);
  };
  const comparePosition=(name,area)=>{
    assert.equal(area.locationType,name);
    assert(Number.isFinite(area.position?.lat)&&Number.isFinite(area.position?.lon));
    if(references.has(name))assert.deepEqual(area.position,references.get(name),name+' differs across languages or viewports');
    else references.set(name,area.position);
  };
  try{
    await page.goto(origin+(he?'/':'/en/')+'?lang='+lang);
    await el('#catalog .product').first().waitFor();
    assert(!await el('#dialog').isVisible());
    await open();
    assert(!await el('#physical-scope').isVisible());
    await el('#city').fill('Haifa');
    await el('#city-form button[type=submit]').click();
    assert(await el('#mode-error').isVisible());
    assert(await el('input[name="shop-mode"]:focus').count());
    assert.equal(await el('#city').inputValue(),'Haifa');
    assert.equal(await el('html').getAttribute('dir'),he?'rtl':'ltr');
    await channel('physical');
    await el('#city').fill('');
    await el('#city-form button[type=submit]').click();
    assert(await el('#city:focus').count());
    assert(await el('#city-error').isVisible());
    const city=he?'תל אביב':'Tel Aviv';
    await el('#city').fill(city);
    await scope('city');
    await fits();
    const town=await submit();
    assert.equal(town.physicalScope,'city');
    assert.equal(town.mode,'physical');
    assert(!town.position);
    const townRequest=(await compare(['/api/basket']))['/api/basket'];
    assert.equal(townRequest.city,town.city);
    assert(!('lat' in townRequest));
    for(const [name,query] of [['street',he?'מרמורק':'Marmorek'],['neighborhood',he?'פלורנטין':'Florentin']]){
      await open();
      await kind(name);
      await el('#city').fill(city);
      await el('#place-query').fill(query);
      await el('[data-action=search-place]').click();
      await selectResult();
      await el('#pick-confirm').waitFor();
      assert(!await el('#house-number').isVisible());
      await scope('nearest');
      await remember();
      await fits();
      const area=await submit();
      comparePosition(name,area);
      assert.equal(area.physicalScope,'nearest');
      const body=(await compare(['/api/basket']))['/api/basket'];
      assert.equal(body.searchMode,'nearest');
      assert.equal(body.lat,area.position.lat);
      assert.equal(body.lon,area.position.lon);
      assert(!('radiusKm' in body));
    }
    await open();
    await kind('gps');
    await el('#area-error').filter({hasText:he?/חסומ|הרשא/:/blocked|permission denied/i}).waitFor();
    assert(!await el('#pick-confirm').isVisible());
    await context.grantPermissions(['geolocation']);
    await el('[data-action=gps]').click();
    await el('#pick-confirm').waitFor();
    await channel('online');
    assert(!await el('#physical-scope').isVisible());
    assert(!await el('#radius').isVisible());
    await remember();
    await fits();
    const gps=await submit();
    comparePosition('gps',gps);
    assert.deepEqual(gps.position,point);
    const shipment=(await compare(['/api/online']))['/api/online'];
    assert.equal(shipment.lat,point.lat);
    assert.equal(shipment.lon,point.lon);
    await open();
    await kind('pin');
    await channel('both');
    await el('#point-map.leaflet-container').waitFor();
    await el('#point-map').click();
    await el('#pick-confirm').waitFor();
    if(!await el('#pin-coordinates').isVisible())await el('#pin-entry summary').click();
    await el('#pin-coordinates').fill('32.07090, 34.78330');
    await el('[data-action=pin-coordinates]').click();
    await el('#remember-precise').uncheck();
    await fits();
    const pin=await submit();
    assert(!pin.position,'Precise storage requires opt-in');
    const pinned=await compare(['/api/basket','/api/online']);
    for(const body of Object.values(pinned)){
      assert.equal(body.lat,32.0709);
      assert.equal(body.lon,34.7833);
    }
    await open();
    await kind('address');
    await el('#full-address').fill(he?'מרמורק':'Marmorek');
    await el('[data-action=search-full-address]').click();
    await el('#use-town').waitFor();
    assert(await el('#full-address:focus').count());
    assert.equal(await el('#full-address').inputValue(),he?'מרמורק':'Marmorek');
    assert(!await el('#city').isVisible());
    assert(!await el('#house-number').isVisible());
    await el('#separate-address').click();
    assert(!await el('#full-address').isVisible());
    await el('#city').fill(city);
    await el('#place-query').fill(he?'מרמורק':'Marmorek');
    await el('#house-number').fill('10');
    await el('[data-action=search-place]').click();
    await selectResult();
    const chosen=el('#chosen-address-label');
    const separate=await chosen.innerText();
    assert.match(separate,he?/מרמורק 10/:/Marmorek 10/i);
    await el('#change-address').click();
    await el('#full-address').fill(he?'מרמורק 10, תל אביב, ישראל':'10 Marmorek, Tel Aviv, Israel');
    await el('[data-action=search-full-address]').click();
    await el('#chosen-address-card').waitFor();
    assert.equal(await chosen.innerText(),separate);
    await remember();
    await channel('both');
    await scope('radius');
    await el('#radius').selectOption('5');
    await fits();
    const address=await submit();
    comparePosition('address',address);
    assert.equal(address.houseNumber,'10');
    assert.equal(address.radiusKm,5);
    assert.equal(address.physicalScope,'radius');
    const before=await compare(['/api/basket','/api/online']);
    assert.equal(before['/api/basket'].radiusKm,5);
    assert.equal(before['/api/basket'].lat,address.position.lat);
    assert.equal(before['/api/basket'].lon,address.position.lon);
    await switchLanguage(he?'en':'he');
    assert.deepEqual((await saved()).position,address.position);
    assert.deepEqual(await compare(['/api/basket','/api/online']),before);
    await open();
    await scope('city');
    const cityScope=await submit();
    assert.equal(cityScope.physicalScope,'city');
    const cityOnly=await compare(['/api/basket','/api/online']);
    assert(!('lat' in cityOnly['/api/basket']));
    assert.equal(cityOnly['/api/online'].lat,address.position.lat);
    await open();
    assert.equal(await el('#physical-scope').inputValue(),'city');
    await el('#change-address').click();
    await el('#full-address').fill(he?'98864 Marmorek, Tel Aviv':'מרמורק 98864, תל אביב');
    await el('#full-address').press('Enter');
    await el('#area-error').filter({hasText:he?/No match/:/לא נמצאה התאמה/}).waitFor();
    assert(!await el('#chosen-address-card').isVisible());
    assert.equal(await el('#place-results [data-action=pick-place]').count(),0);
    await el('#use-town').click();
    assert.equal(await el('#place-type').inputValue(),'city');
    await el('#city').fill(he?'Haifa':'חיפה');
    await scope('city');
    const replacement=await submit();
    assert(!replacement.position);
    assert.equal(replacement.city,'חיפה');
    const changed=await compare(['/api/basket','/api/online']);
    for(const body of Object.values(changed)){
      assert.equal(body.city,'חיפה');
      assert(!('lat' in body)&&!('lon' in body));
    }
    assert.deepEqual(errors,[]);
    console.log('PASS location',lang,width);
  }catch(error){
    console.error(lang,width,errors.slice(0,2),await el('#area-error').allTextContents(),requests);
    throw error;
  }finally{await context.close();}
}

let browser;
try{
  previewServer.listen(0,'127.0.0.1');
  await once(previewServer,'listening');
  const origin='http://127.0.0.1:'+previewServer.address().port;
  browser=await chromium.launch({headless:true});
  for(const lang of ['en','he'])for(const width of [390,1440])await check(browser,origin,lang,width);
}finally{
  await browser?.close();
  previewServer.close();
}
