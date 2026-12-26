import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';
import {Pbf} from '../dist/assets/map/vector-tile.mjs';

const city='תל אביב-יפו',point={lat:32.074,lon:34.792};
const first='7290001201589',second='7290000066318',items={[first]:1,[second]:2};
const asOf=new Date().toISOString().slice(0,10);
const make=(number,dLat,dLon)=>({
  id:'test:atlas|1|'+number,city,name:'Market '+number,chain:'Market '+number,
  address:'Test '+number,lat:point.lat+dLat,lon:point.lon+dLon,status:'physical',
  coordinateSource:'https://example.org/directory'
});
const directory=[make(1,.005,.002),make(2,-.001,0),make(3,-.002,-.004),make(4,.001,-.002),make(5,.014,.002)];
const prices=[{[first]:1130,[second]:500},{[first]:1130,[second]:600},{[second]:100}];
const quotes=prices.map((prices,i)=>({store:{...directory[i],id:directory[i].id.replaceAll('|','/'),
  prices,asOf,dataMode:'live',sourceUrl:'https://example.org/prices'}}));
// A different subchain at the same coordinates has no directory entry.
quotes.push({store:{...directory[3],id:'test:atlas|9|4',prices:{[second]:90},asOf,dataMode:'live'}});
const mapOrigin='https://tiles.openfreemap.org';
const live=process.env.LIVE_STREETS==='1';
const road=new Pbf();
road.writeMessage(3,(_,layer)=>{
  layer.writeVarintField(15,2);
  layer.writeStringField(1,'transportation');
  layer.writeMessage(2,(_,feature)=>{
    feature.writeVarintField(3,2);
    feature.writePackedVarint(4,[9,0,0,10,8192,8192]);
  });
  layer.writeVarintField(5,4096);
});
const tile=Buffer.from(road.finish());
async function run(browser,origin,lang,width){
  const he=lang==='he',mobile=width===390,errors=[],tiles=[],requests=[];
  const context=await browser.newContext({
    viewport:{width,height:mobile?844:900},locale:he?'he-IL':'en-US',isMobile:mobile,hasTouch:mobile,
    serviceWorkers:'block',reducedMotion:'reduce',
    permissions:['geolocation'],geolocation:{latitude:point.lat,longitude:point.lon,accuracy:15}
  });
  const page=await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>errors.push(error.message));
  const el=selector=>page.locator(selector);
  const goto=async name=>{
    if(mobile)await el('#dock-'+name).click();
    else{
      await el('#shop-menu summary').click();
      await el('#nav-'+name).click();
    }
    const view=name==='compare'?'comparison':name;
    await el('#'+view).waitFor();
    assert.equal(await el('#dock-'+name).getAttribute('aria-current'),'page');
    assert.equal(new URL(page.url()).pathname,(he?'/':'/en/')+view+'/');
  };
  const shot=async name=>{
    await page.evaluate(()=>document.fonts.ready);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'overflow '+name);
    if(process.env.MAP_SHOTS)await page.screenshot({path:process.env.MAP_SHOTS+(live?'/atlas-live-':'/atlas-fixture-')+lang+'-'+width+'-'+name+'.png',animations:'disabled'});
  };
  const pins=el('#nearby-map-canvas .store-price-marker');
  const grades=()=>pins.evaluateAll(nodes=>nodes.flatMap(n=>JSON.parse(n.dataset.stores).map(id=>[id,n.dataset.grade,n.textContent])));
  const ready=async()=>{
    await pins.first().waitFor();
    await el('#nearby-map-canvas canvas[data-ready]').first().waitFor({state:'attached'});
    await el('.road-status').waitFor({state:'hidden'});
    assert.equal(await el('canvas[data-failed]').count(),0);
    assert(await el('canvas[data-ready]').evaluateAll(c=>c.some(n=>Number(n.dataset.roads)>0)));
  };
  const checked=async view=>{
    await el('#'+view+' .marker-full').first().waitFor();
    await ready();
    const matches=(await grades()).filter(([id])=>id.startsWith('test:atlas')).sort(([a],[b])=>a.localeCompare(b));
    assert.deepEqual(matches.map(([id,grade])=>[id,grade]),directory.map((s,i)=>[s.id,['full','full','partial','other','other'][i]]));
    assert.match(matches[0][2],/21\.30/);
    assert.match(matches[1][2],/23\.30/);
    assert.equal(matches[2][2],'1/2');
    assert.equal(await el('.atlas-basket li').count(),2);
    assert.equal(await el('.atlas-host').count(),1);
    const basket=await el('.atlas-basket').boundingBox(),map=await el('#nearby-map-canvas').boundingBox();
    if(mobile||view==='nearby')assert(basket.y>=map.y+map.height,'basket below the map');
    else assert(he?basket.x+basket.width<=map.x:map.x+map.width<=basket.x,'desktop comparison basket beside map');
    assert.equal(await el('#atlas-radius').count(),0);
    const boxes=await el('.marker-full,.marker-partial').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
    for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1)){
      assert(a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom,'overlapping price markers');
    }
    await el('#nearby-map-canvas').evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
    await shot(view);
    await el('.marker-partial').click();
    await el('.leaflet-popup').waitFor();
    assert.match(await el('.leaflet-popup').innerText(),/1\/2/);
    await el('.leaflet-popup-close-button').click();
    await el('.atlas-focus').click();
  };
  try{
    await context.addInitScript(items=>{
      localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
      localStorage.setItem('sal-katan:basket:v1',JSON.stringify(items));
      globalThis.gpsCalls=0;
      const read=navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
      navigator.geolocation.getCurrentPosition=(...args)=>{globalThis.gpsCalls++;return read(...args)};
    },items);
    await context.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;
      if(url.origin===mapOrigin){
        tiles.push(url.href);
        if(req.headers().referer||req.headers().cookie||url.search)errors.push('Map request exposed private data');
        if(live)return route.continue();
        const headers={'access-control-allow-origin':'*'};
        return path==='/planet'?route.fulfill({headers,json:{tiles:[mapOrigin+'/planet/test/{z}/{x}/{y}.pbf']}}):
          route.fulfill({headers,body:tile,contentType:'application/x-protobuf'});
      }
      if(url.origin!==origin){errors.push('Unexpected contact with '+url.origin);return route.abort()}
      if(path==='/data/branches.json')return route.fulfill({json:{stores:directory}});
      if(path==='/data/local-kiosks.json')return route.fulfill({json:{stores:[]}});
      if(path==='/data/local-offers.json')return route.fulfill({json:{stores:{}}});
      if(path==='/api/basket'){
        requests.push(req.postDataJSON());
        return route.fulfill({json:{results:quotes,locations:directory,totalStores:quotes.length,asOf,dataMode:'live'}});
      }
      if(path.startsWith('/api/'))return route.fulfill({json:{enabled:false,stores:[],kiosks:[],products:[],deliveryOptions:[]}});
      return route.continue();
    });
    await page.goto(origin+(he?'/':'/en/')+'?lang='+lang);
    await el('#catalog .product').first().waitFor();
    if(mobile){
      const order=await el('.shop-dock a').evaluateAll(nodes=>nodes.sort((a,b)=>a.getBoundingClientRect().left-b.getBoundingClientRect().left).map(n=>n.id));
      const expected=['dock-catalog','dock-saved-baskets','dock-basket','dock-compare','dock-nearby'];
      assert.deepEqual(order,he?expected.reverse():expected);
    }
    await el('.area-button').click();
    await el('.mode-option').filter({has:el('input[value="physical"]')}).click();
    assert.equal(await page.evaluate(()=>globalThis.gpsCalls),0);
    await el('[data-action=gps]').click();
    await el('#pick-confirm').waitFor();
    assert.equal(await page.evaluate(()=>globalThis.gpsCalls),1);
    await page.waitForFunction(()=>document.querySelector('#city').value.length>0);
    await el('#city-form button[type=submit]').click();
    await el('#dialog').waitFor({state:'hidden'});
    assert(!await page.evaluate(()=>JSON.parse(localStorage.getItem('sal-katan:area:v1')).position));
    assert.equal(tiles.length,0);
    await goto('nearby');
    await ready();
    assert.equal(await el('.atlas-basket').count(),0);
    assert((await grades()).every(([,grade])=>grade==='nearby'));
    await el('#atlas-radius').selectOption('1');
    await ready();
    assert(!(await grades()).some(([id])=>id===directory[4].id));
    assert(await el('[data-range-step="-1"]').isDisabled());
    await el('[data-range-step="1"]').click();
    await ready();
    assert.equal(await el('#atlas-radius').inputValue(),'2');
    assert((await grades()).some(([id])=>id===directory[4].id));
    await shot('area');
    await goto('compare');
    await el('.near-card.budget').waitFor();
    assert.match(await el('.near-card.budget').innerText(),/21\.30/);
    assert.match(await el('.near-card.closest').innerText(),/23\.30/);
    assert.equal(await el('.near-list .offer').count(),2);
    assert.deepEqual(requests.at(-1).items,items);
    await checked('comparison');
    await goto('nearby');
    await checked('nearby');
    await el('.nearby-area').click();
    await el('#more-kind').selectOption('pin');
    await el('#point-map canvas[data-ready]').first().waitFor({state:'attached'});
    await el('#point-map').click({position:{x:142,y:107}});
    await el('#pick-confirm').waitFor();
    assert.equal(await page.evaluate(()=>globalThis.gpsCalls),1);
    await el('#city-form button[type=submit]').click();
    await el('#dialog').waitFor({state:'hidden'});
    await ready();
    assert.equal(await el('.atlas-basket,.marker-full,.marker-partial,.marker-other').count(),0);
    assert(await el('#atlas-radius').isVisible());
    assert(!await page.evaluate(()=>JSON.parse(localStorage.getItem('sal-katan:area:v1')).position));
    await el('.nearby-area').click();
    await el('[data-action=gps]').click();
    await el('#pick-confirm').waitFor();
    await page.waitForFunction(()=>document.querySelector('#city').value.length>0);
    await el('#city-form button[type=submit]').click();
    await el('#dialog').waitFor({state:'hidden'});
    await goto('compare');
    await el('#comparison .marker-full').first().waitFor();
    await goto('basket');
    await el('#basket [data-action=increase][data-id="'+first+'"]').click();
    await goto('nearby');
    await ready();
    assert.equal(await el('.atlas-basket,.marker-full,.marker-partial,.marker-other').count(),0);
    assert(await el('#atlas-radius').isVisible());
    assert.deepEqual(errors,[]);
    console.log('PASS atlas',lang,width,tiles.length,'requests',live?'live streets':'fixture streets');
  }catch(error){
    console.error(lang,width,errors.slice(0,4),tiles.length,await el('body').innerText().then(t=>t.slice(0,460)));
    await shot('failure');
    throw error;
  }finally{await context.close()}
}
let browser;
try{
  previewServer.listen(0,'127.0.0.1');
  await once(previewServer,'listening');
  const origin='http://127.0.0.1:'+previewServer.address().port;
  browser=await chromium.launch({headless:true});
  if(process.env.ATLAS_WIDTH)assert(['390','1280'].includes(process.env.ATLAS_WIDTH));
  if(process.env.ATLAS_LANG)assert(['he','en'].includes(process.env.ATLAS_LANG));
  for(const width of [390,1280])for(const lang of ['he','en']){
    if(process.env.ATLAS_WIDTH&&Number(process.env.ATLAS_WIDTH)!==width)continue;
    if(process.env.ATLAS_LANG&&process.env.ATLAS_LANG!==lang)continue;
    await run(browser,origin,lang,width);
  }
}finally{
  await browser?.close();
  previewServer.close();
}
