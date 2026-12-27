import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';

previewServer.listen(0,'127.0.0.1');
await once(previewServer,'listening');
const origin='http://127.0.0.1:'+previewServer.address().port;
const expires=Math.floor(Date.now()/1000)+3600,version='b'.repeat(64);
const meta={version,expires,fixture:true,enabled:{photos:true,brands:true,aliases:true}};
const code='7290001045688',other='016229914578';
const rows=[code,other].map(code=>({code,revision:'4',url:'https://world.openfoodfacts.org/product/'+code}));
const data={version,expires,fixture:true,records:[
  {...rows[0],brand:'פרימור',photo:{id:'fixture-1',title:'Test sample',original:'/assets/visuals/orange.webp',
    license:'ChicShuk fixture',author:'ChicShuk',revision:'1',changes:'Local test illustration'}},
  {...rows[1],aliases:['Foco coconut water','מי קוקוס פוקו']}
]};
const local={version,guards:{[code]:[code,'מיץ תפוזים','400 מיליליטר','גניר',''],[other]:[other,'מי קוקוס','1 ליטר','','']}};
let browser;
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,headless:true});
  for(const lang of ['he','en'])for(const width of [360,1280]){
    const page=await browser.newPage({viewport:{width,height:844},locale:lang,serviceWorkers:'block'});
    const errors=[],foreign=[],requests=[];
    let preview=false,stale=false;
    page.setDefaultTimeout(8500);
    page.on('pageerror',e=>errors.push(e.message));
    const path=(lang==='he'?'/':'/en/')+'photo-credits/';
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin){foreign.push(url.origin);return route.abort();}
      if(url.pathname===path&&preview){
        const response=await route.fetch();
        return route.fulfill({response,body:(await response.text()).replace('<html ','<html data-off-preview ')});
      }
      if(!url.pathname.startsWith('/off/'))return route.continue();
      requests.push(url.pathname+url.search);
      const json={'/off/manifest.json':meta,'/off/database.json':data,'/off/guards.json':stale?{...local,version:'old'}:local}[url.pathname];
      return json?route.fulfill({json}):route.abort();
    });
    const $=selector=>page.locator(selector);
    await page.goto(origin+path);
    assert.equal(await $('#off-index').isVisible(),false);
    assert.deepEqual(requests,[]);
    preview=true;
    await page.goto(origin+path+'?lang='+lang+'#off-'+other);
    await $('#off-'+other+':focus').waitFor();
    assert.equal(await $('#off-index').isVisible(),true);
    assert.equal(await $('#off-results article').count(),2);
    for(const article of await $('#off-results article').all()){
      assert.ok((await article.innerText()).includes(lang==='he'?'דוגמה מקומית':'Local demo'));
    }
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.equal(await $('#off-download').getAttribute('href'),'/off/database.json?v='+version);
    assert.ok((await $('#off-'+code).innerText()).includes('ChicShuk'));
    assert.ok((await $('#off-'+other).innerText()).includes('Foco coconut water'));
    assert.equal(await $('#off-'+code+' a[href*="creativecommons.org"]').count(),0);
    assert.equal(await $('#off-'+other+' a[href^="https://world.openfoodfacts.org/product/"]').count(),1);
    await $('main nav a[href="#off"]').press('Enter');
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement.id),'off-search');
    for(const [q,id] of [['מיץ תפוזים',code],['fixture-1',code],[other,other],['Foco',other],['פוקו',other]]){
      await $('#off-search').fill(q);
      assert.equal(await $('#off-results article').count(),1,q);
      assert.equal(await $('#off-results article').getAttribute('id'),'off-'+id,q);
    }
    await $('#off-search').fill('גניר');
    assert.equal(await $('#off-results article').count(),0);
    assert.ok(requests.every(x=>/^\/off\/(?:manifest\.json|(?:guards|database)\.json\?v=b{64})$/.test(x)));
    stale=true;
    await page.reload();
    await page.waitForFunction(()=>document.querySelector('#off-note').textContent.match(/unavailable|אינה זמינה/));
    assert.equal(await $('#off-index').isVisible(),false);
    assert.equal(await $('#off-download').getAttribute('href'),null);
    assert.deepEqual(foreign,[]);
    assert.deepEqual(errors,[]);
    await page.close();
    console.log('Local attribution and keyboard checks passed',lang,width);
  }
}finally{await browser?.close();previewServer.close();}
