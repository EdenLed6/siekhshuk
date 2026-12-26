import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';
import {Pbf} from '../dist/assets/map/vector-tile.mjs';
import {activeKey,areaKey} from '../dist/privacy.mjs';

const city='תל אביב-יפו',point={lat:32.074,lon:34.792};
const first='7290001201589',second='7290000066318';
const asOf=new Date().toISOString().slice(0,10);
const make=(number,dLat,dLon)=>({
  id:'test:atlas|1|'+number,city,name:'Market '+number,chain:'Market '+number,
  address:'Test '+number,lat:point.lat+dLat,lon:point.lon+dLon,status:'physical',
  coordinateSource:'https://example.org/directory'
});
const directory=[make(1,.005,.002),make(2,-.001,0),make(3,-.002,-.004),make(4,.001,-.002),make(5,.014,.002)];
function comparisonFixture(six){
  const some=six?{'7290004131074':590,'7290000060880':540}:{};
  const extra=six?{...some,'7290000522326':620,'7290001201602':1210}:{};
  const items={[first]:1,[second]:2,...Object.fromEntries(Object.keys(extra).map(id=>[id,1]))};
  const prices=[{[first]:1130,[second]:500,...extra},{[first]:1130,[second]:600,...extra},{[second]:100,...some}];
  const quotes=prices.map((prices,i)=>({store:{...directory[i],id:directory[i].id.replaceAll('|','/'),
    prices,asOf,dataMode:'live',sourceUrl:'https://example.org/prices'}}));
  // A different subchain at the same coordinates has no directory entry.
  quotes.push({store:{...directory[3],id:'test:atlas|9|4',prices:{[second]:90},asOf,dataMode:'live'}});
  return {items,prices,quotes,totals:six?['50.90','52.90','13.30']:['21.30','23.30','2.00'],ratio:six?'3/6':'1/2'};
}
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
  const he=lang==='he',mobile=width<600,errors=[],tiles=[],requests=[];
  const {items,prices,quotes,totals,ratio}=comparisonFixture(width===360);
  const ids=Object.keys(items);
  // Keep the crowded directory present before comparison. Only the second run prices these branches.
  const crowded=Array.from({length:56},(_,i)=>({...make(i+100,.002,.004),id:'test:dense|1|'+i}));
  const locations=[...directory,...crowded];
  let dense=false;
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
  const sheet=el('dialog#branch-sheet[open]');
  const branchRow=i=>el('#nearby-map-list li[data-store-id="'+directory[i].id+'"]');
  const branchPin=i=>el('.store-price-marker[data-stores*="'+directory[i].id+'"]');
  const checkBranch=async(i,trigger,keyboard=false,compared=true)=>{
    const count=requests.length,gps=await page.evaluate(()=>globalThis.gpsCalls);
    const mapState=()=>pins.evaluateAll(nodes=>nodes.map(n=>[n.dataset.stores,n.style.transform]));
    const positions=await mapState();
    if(keyboard){await trigger.focus();await page.keyboard.press('Enter')}
    else await trigger.click();
    await sheet.waitFor();
    assert.equal(await sheet.getAttribute('data-store-id'),directory[i].id);
    assert.equal(await sheet.locator('[data-item]').count(),compared&&i<3?ids.length:0);
    const text=await sheet.innerText();
    assert.match(text,new RegExp('Market '+(i+1)));
    if(compared&&i<3){
      for(const id of ids){
        const line=sheet.locator('[data-item="'+id+'"]');
        assert.equal(await line.getAttribute('data-priced'),String(id in prices[i]));
        if(id in prices[i])assert((await line.innerText()).includes((prices[i][id]*items[id]/100).toFixed(2)));
      }
      if(i===2){
        assert(text.includes(ratio));
        assert.match(text,he?/סכום חלקי/:/Subtotal/);
        assert.match(text,he?/ללא מחיר מאומת/:/No verified price/);
      }else assert.match(text,he?/כל הסל/:/Full basket/);
      assert((await sheet.locator('[data-branch-total]').innerText()).includes(totals[i]));
    }else assert.doesNotMatch(text,/₪/);
    assert(await sheet.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'sheet overflow');
    assert(await sheet.evaluate(node=>node.contains(document.activeElement)),'focus inside sheet');
    if(i===1)await page.goBack();
    else if(keyboard)await page.keyboard.press('Escape');
    else await sheet.locator('[data-close-branch]').first().click();
    await sheet.waitFor({state:'hidden'});
    assert(await trigger.evaluate(node=>node===document.activeElement),'restore focus to the originating branch');
    assert.deepEqual(await mapState(),positions,'preserve map center and zoom');
    assert.equal(requests.length,count,'branch details must use existing comparison');
    assert.equal(await page.evaluate(()=>globalThis.gpsCalls),gps,'branch details must not access GPS');
  };
  const grades=()=>pins.evaluateAll(nodes=>nodes.flatMap(n=>JSON.parse(n.dataset.stores).map(id=>[id,n.dataset.grade,n.textContent])));
  const ready=async()=>{
    await pins.first().waitFor();
    await el('#nearby-map-canvas canvas[data-ready]').first().waitFor({state:'attached'});
    await el('.road-status').waitFor({state:'hidden'});
    assert.equal(await el('canvas[data-failed]').count(),0);
    assert(await el('canvas[data-ready]').evaluateAll(c=>c.some(n=>Number(n.dataset.roads)>0)));
  };
  const noOverlap=async()=>{
    const boxes=await el('.marker-full,.marker-partial').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
    for(const [i,a] of boxes.entries())for(const b of boxes.slice(i+1)){
      assert(a.right<=b.left||a.left>=b.right||a.bottom<=b.top||a.top>=b.bottom,'overlapping price markers');
    }
  };
  const checkCluster=async()=>{
    await ready();
    await noOverlap();
    const markers=(await grades()).filter(([id])=>id.startsWith('test:dense'));
    assert.deepEqual(markers.map(([id])=>id).sort(),crowded.map(s=>s.id).sort());
    for(const [id,grade] of markers)assert.equal(grade,Number(id.split('|').at(-1))%2?'partial':'full');
    const count=requests.length;
    for(const [i,grade] of [[54,'full'],[55,'partial']]){
      const id=crowded[i].id;
      const marker=el('.pin-group.marker-'+grade+'[data-stores*="'+id+'"]');
      const members=JSON.parse(await marker.getAttribute('data-stores'));
      assert.equal(await marker.innerText(),String(members.length));
      await marker.click();
      await sheet.waitFor();
      assert.equal(await sheet.locator('[data-branch-total]').count(),0);
      const choices=sheet.locator('[data-branch-pick]');
      assert.deepEqual(await choices.evaluateAll(nodes=>nodes.map(n=>n.dataset.branchPick).sort()),members.sort());
      await sheet.locator('[data-branch-pick="'+id+'"]').click();
      assert.equal(await sheet.getAttribute('data-store-id'),id);
      assert.equal(await sheet.locator('[data-item]').count(),ids.length);
      const total=Number(totals[i%2?2:0])+i*items[second]/100;
      assert((await sheet.locator('[data-branch-total]').innerText()).includes(total.toFixed(2)));
      await sheet.locator('[data-branch-back]').click();
      assert.equal(await choices.count(),members.length);
      await page.keyboard.press('Escape');
      await sheet.waitFor({state:'hidden'});
      assert(await marker.evaluate(node=>node===document.activeElement));
    }
    assert.equal(requests.length,count);
  };
  const checked=async view=>{
    await el('#'+view+' .marker-full').first().waitFor();
    await ready();
    const matches=(await grades()).filter(([id])=>id.startsWith('test:atlas')).sort(([a],[b])=>a.localeCompare(b));
    assert.deepEqual(matches.map(([id,grade])=>[id,grade]),directory.map((s,i)=>[s.id,['full','full','partial','other','other'][i]]));
    assert(matches[0][2].includes(totals[0]));
    assert(matches[1][2].includes(totals[1]));
    assert.equal(matches[2][2],ratio);
    assert.equal(await el('.atlas-basket li').count(),ids.length);
    assert.equal(await el('.atlas-host').count(),1);
    const basket=await el('.atlas-basket').boundingBox(),map=await el('#nearby-map-canvas').boundingBox();
    if(mobile||view==='nearby')assert(basket.y>=map.y+map.height,'basket below the map');
    else assert(he?basket.x+basket.width<=map.x:map.x+map.width<=basket.x,'desktop comparison basket beside map');
    assert.equal(await el('#atlas-radius').count(),0);
    await noOverlap();
    await el('#nearby-map-canvas').evaluate(n=>n.scrollIntoView({block:'center',behavior:'instant'}));
    await shot(view);
    await checkBranch(2,branchPin(2));
    await checkBranch(0,branchPin(0),true);
    if(view==='nearby'){
      await el('#show-nearby-list').click();
      const search=el('#nearby-map-search');
      await search.fill('Market 3');
      assert.doesNotMatch(await branchRow(2).innerText(),/חסרים:|missing:/i);
      await checkBranch(2,branchRow(2).locator('[data-branch-open]'),true);
      assert.equal(await search.inputValue(),'Market 3');
      await search.fill('');
      await checkBranch(1,branchRow(1).locator('[data-branch-open]'));
      await checkBranch(3,branchRow(3).locator('[data-branch-open]'));
      await el('#show-nearby-map').click();
    }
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
      if(path==='/data/branches.json')return route.fulfill({json:{stores:locations}});
      if(path==='/data/local-kiosks.json')return route.fulfill({json:{stores:[]}});
      if(path==='/data/local-offers.json')return route.fulfill({json:{stores:{}}});
      if(path==='/api/basket'){
        requests.push(req.postDataJSON());
        const results=dense?quotes.concat(crowded.map((branch,i)=>{
          const base=prices[i%2?2:0];
          return {store:{...branch,prices:{...base,[second]:base[second]+i},asOf,dataMode:'live',sourceUrl:'https://example.org/dense'}};
        })):quotes;
        return route.fulfill({json:{results,locations,totalStores:results.length,asOf,dataMode:'live'}});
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
    await el('#show-nearby-list').click();
    await checkBranch(2,branchRow(2).locator('[data-branch-open]'),true,false);
    await goto('compare');
    await el('.near-card.budget').waitFor();
    assert((await el('.near-card.budget').innerText()).includes(totals[0]));
    assert((await el('.near-card.closest').innerText()).includes(totals[1]));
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
    dense=true;
    await goto('compare');
    await el('#comparison .marker-full').first().waitFor();
    await checkCluster();
    await goto('basket');
    await el('#basket [data-action=increase][data-id="'+first+'"]').click();
    await goto('nearby');
    await ready();
    assert.equal(await el('.atlas-basket,.marker-full,.marker-partial,.marker-other').count(),0);
    assert(await el('#atlas-radius').isVisible());
    await el('#show-nearby-list').click();
    await checkBranch(2,branchRow(2).locator('[data-branch-open]'),false,false);
    assert.deepEqual(errors,[]);
    console.log('PASS atlas',lang,width,tiles.length,'requests',live?'live streets':'fixture streets');
  }catch(error){
    console.error(lang,width,errors.slice(0,4),tiles.length,await el('body').innerText().then(t=>t.slice(0,460)));
    await shot('failure');
    throw error;
  }finally{await context.close()}
}
async function savedAtlas(browser,origin,lang,width){
  const mobile=width<600,errors=[],requests=[],writes=[],ids=[first,second],totals=['11.30','10.00'];
  const baskets=['Alpha','Beta','Empty'].map((name,i)=>({
    id:crypto.randomUUID(),name,version:1,items:ids[i]?{[ids[i]]:i+1}:{},tag:'',description:'',updatedAt:1
  }));
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce'});
  const page=await context.newPage(),el=selector=>page.locator(selector);
  page.setDefaultTimeout(15000);
  page.on('pageerror',error=>errors.push(error.message));
  const delayed=Promise.withResolvers();
  let holdFirst=false;
  const saved=async(i,action='open')=>{
    if(!await el('#saved-baskets').isVisible())await go('saved-baskets');
    await el('[data-saved-id="'+baskets[i].id+'"][data-saved-action="'+action+'"]').click();
    if(action==='open')await el('#basket #active-sync[data-state=saved]').waitFor();
  };
  const go=async name=>{
    if(mobile)await el('#dock-'+name).click();
    else{await el('#shop-menu summary').click();await el('#nav-'+name).click()}
    await el('#'+(name==='compare'?'comparison':name)).waitFor();
  };
  const blankMap=async()=>{
    await go('nearby');
    await el('#nearby-map-canvas .store-price-marker').first().waitFor();
    assert.equal(await el('.atlas-basket,.marker-full,.marker-partial').count(),0,'another saved basket is still on the map');
  };
  const check=async i=>{
    const marker=el('.store-price-marker.marker-full');
    await marker.waitFor();
    assert.deepEqual(requests.at(-1),baskets[i].items);
    assert.equal(await el('.atlas-basket-head strong').innerText(),baskets[i].name);
    assert.equal(await el('.atlas-basket li bdi').innerText(),'× '+(i+1));
    assert.deepEqual(JSON.parse(await marker.getAttribute('data-stores')),[directory[i].id]);
    await marker.click();
    const sheet=el('#branch-sheet[open]');
    await sheet.waitFor();
    assert.equal(await sheet.getAttribute('data-store-id'),directory[i].id);
    assert.deepEqual(await sheet.locator('[data-item]').evaluateAll(nodes=>nodes.map(node=>node.dataset.item)),[ids[i]]);
    assert((await sheet.locator('[data-branch-total]').innerText()).includes(totals[i]));
    await page.keyboard.press('Escape');
    await sheet.waitFor({state:'hidden'});
  };
  try{
    await context.addInitScript(({areaKey,city})=>{
      localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
      localStorage.setItem(areaKey,JSON.stringify({city,mode:'physical',physicalScope:'city'}));
    },{areaKey,city});
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;
      if(url.origin===mapOrigin){
        const headers={'access-control-allow-origin':'*'};
        return path==='/planet'?route.fulfill({headers,json:{tiles:[mapOrigin+'/planet/test/{z}/{x}/{y}.pbf']}}):
          route.fulfill({headers,body:tile,contentType:'application/x-protobuf'});
      }
      if(url.origin!==origin){errors.push('Unexpected origin '+url.origin);return route.abort()}
      if(path==='/data/branches.json')return route.fulfill({json:{stores:directory}});
      if(path==='/data/local-kiosks.json')return route.fulfill({json:{stores:[]}});
      if(path==='/data/local-offers.json')return route.fulfill({json:{stores:{}}});
      if(path.startsWith('/api/saved-baskets')){
        if(req.method()!=='GET'){writes.push(req.method());return route.abort()}
        return route.fulfill({json:{enabled:true,signedIn:true,baskets,draftScope:'test-session'}});
      }
      if(path==='/api/basket'){
        const {items}=req.postDataJSON(),i=items[first]?0:1;
        requests.push(items);
        if(holdFirst&&i===0)await delayed.promise;
        const prices={[ids[i]]:i?500:1130};
        const results=[{store:{...directory[i],prices,asOf,dataMode:'live',sourceUrl:'https://example.org/prices'}}];
        return route.fulfill({json:{results,totalStores:1,locations:directory,asOf,dataMode:'live'}});
      }
      if(path.startsWith('/api/'))return route.fulfill({json:{enabled:false,stores:[],kiosks:[],products:[],deliveryOptions:[]}});
      return route.continue();
    });
    await page.goto(origin+(lang==='he'?'/':'/en/')+'saved-baskets/?lang='+lang);
    await saved(0);await go('compare');await check(0);
    await saved(1);await blankMap();await go('compare');await check(1);
    await page.reload();await check(1);
    // A direct comparison is independent until the user explicitly returns to the active basket.
    for(const viaList of [true,false]){
      await saved(0,'compare');await check(0);
      if(viaList){await page.reload();await check(0)}
      await go('nearby');await check(0);
      assert.equal(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).id,activeKey),baskets[1].id);
      if(viaList)await saved(1);else await go('basket');
      await blankMap();await go('compare');await check(1);
    }
    await saved(1,'compare');await check(1);await go('basket');await go('nearby');await check(1);
    holdFirst=true;
    const alpha=req=>new URL(req.url()).pathname==='/api/basket'&&req.postDataJSON().items[first]===1;
    await Promise.all([page.waitForRequest(alpha),saved(0,'compare')]);
    await saved(1,'compare');await check(1);
    const late=page.waitForResponse(response=>alpha(response.request()));
    delayed.resolve();
    await (await late).finished();
    await check(1);await go('nearby');await check(1);
    await saved(2);await blankMap();
    const count=requests.length;
    await go('compare');await el('.empty-atlas').waitFor();
    assert.equal(requests.length,count);
    assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
    console.log('PASS saved atlas',lang,width);
  }finally{delayed.resolve();await context.close()}
}
let browser;
try{
  previewServer.listen(0,'127.0.0.1');
  await once(previewServer,'listening');
  const origin='http://127.0.0.1:'+previewServer.address().port;
  browser=await chromium.launch({headless:true});
  if(process.env.ATLAS_WIDTH)assert(['360','390','1280'].includes(process.env.ATLAS_WIDTH));
  if(process.env.ATLAS_LANG)assert(['he','en'].includes(process.env.ATLAS_LANG));
  for(const width of [360,390,1280])for(const lang of ['he','en']){
    if(process.env.ATLAS_WIDTH&&Number(process.env.ATLAS_WIDTH)!==width)continue;
    if(process.env.ATLAS_LANG&&process.env.ATLAS_LANG!==lang)continue;
    await run(browser,origin,lang,width);
    if((width===390&&lang==='he')||(width===1280&&lang==='en'))await savedAtlas(browser,origin,lang,width);
  }
}finally{
  await browser?.close();
  previewServer.close();
}
