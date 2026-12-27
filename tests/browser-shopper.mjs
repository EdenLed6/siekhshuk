import {families,optInGroups} from '../dist/equivalents.mjs';
import {auditEquivalents} from '../scripts/equivalence-audit.mjs';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';
import {verifiedOn,reviewedGoods} from '../dist/regulated-shop.mjs';

previewServer.listen(0,'127.0.0.1');
await once(previewServer,'listening');
const origin='http://127.0.0.1:'+previewServer.address().port;
let browser;
try{
  const directory=JSON.parse(readFileSync(new URL('../dist/data/branches.json',import.meta.url),'utf8'));
  const branch=directory.stores.find(s=>s.city==='פתח תקווה'&&s.status==='physical'&&!s.retainedAsOf&&s.address);
  const build=auditEquivalents();
  assert.ok([...families,...optInGroups].every(group=>group.ids.every(id=>!build.stats.excluded.includes(id))),'Local API cannot compare changed family members');
  const preview=await fetch(origin+'/equivalence-data.mjs');
  assert.equal((await preview.text()).replaceAll('\r',''),auditEquivalents().source,'Preview and production must exclude the same changed SKUs');
  browser=await chromium.launch({headless:true});
  for(const lang of ['he','en'])for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:844},serviceWorkers:'block',locale:lang});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.clock.setFixedTime(new Date(verifiedOn+'T12:00:00Z'));
    await page.addInitScript(lang=>{
      localStorage.setItem('sal-katan:area:v1',JSON.stringify({city:'פתח תקווה',mode:'both'}));
      localStorage.setItem('siekhshuk:language',lang);
      localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
    },lang);
    const rows=reviewedGoods.map(([id,name,size,brand])=>[id,name,brand,size,'']);
    rows.push(['7290104508943','במבה חטיף בוטנים 200 גרם','אסם','200 גרם','חטיפים'],
      ['7290000042367','חלב 3% בד"צ בקבוק ליטר','תנובה','1 ליטר','חלב']);
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/data/branches.json')return route.fulfill({json:{stores:[branch]}});
      if(url.pathname==='/data/online-stores.json')return route.fulfill({json:{stores:[]}});
      if(url.pathname==='/data/local-offers.json')return route.fulfill({json:{
        stores:{[branch.id]:[['7290104508943',425,verifiedOn,'https://example.org/source']]}
      }});
      if(url.pathname==='/data/assortment.json')return route.fulfill({json:{rows}});
      if(!url.pathname.startsWith('/api/'))return route.continue();
      const json=url.pathname==='/api/products'?{products:[],nextCursor:null}:{enabled:false};
      return route.fulfill({json});
    });
    await page.goto(origin+(lang==='he'?'/':'/en/'));
    await page.locator('#departments button').first().waitFor();
    await page.locator('#regulated').click();
    const count=page.locator('#cards .ceiling');
    await count.first().waitFor();
    assert.equal(await count.count(),18);
    await page.locator('#load-more').click();
    assert.equal(await count.count(),reviewedGoods.length);
    assert.equal(await page.locator('#cards [data-id="7290000042367"]').count(),0);
    assert.match(await count.first().innerText(),/7\.35/);
    await page.locator('#regulated').click();
    await page.locator('#search').fill('במבה');
    await page.locator('#cards [data-studio^="studio-puffs"]').first().waitFor();
    assert.equal(await page.locator('#cards [data-visual="chips"]').count(),0);
    const first=page.locator('#cards .add').first();
    const box=await first.boundingBox();
    assert.ok(box.y+box.height<760);
    if(width===390){
      const result=page.locator('#cards .product').filter({has:page.locator('[data-id="7290104508943"]')});
      await result.locator('[data-low="425"]').waitFor();
      assert.ok(await result.locator('[data-studio^="studio-puffs"]').count());
      assert.equal(await result.locator('.local-offer,[data-high]').count(),0);
      assert.equal((await result.innerText()).match(/4[.,]25/g)?.length,1);
      await result.locator('.add').click();
      await page.locator('#dock-basket').click();
      await page.locator('#basket [data-action="increase"]').first().waitFor();
      const estimate=page.locator('#basket .simple-line-detail[data-price-id="7290104508943"]');
      await estimate.locator('summary [data-low="425"]').waitFor();
      await estimate.locator('summary').click();
      const proof=estimate.locator('.area-proof').first();
      await proof.locator('a[href="https://example.org/source"]').waitFor();
      await proof.locator('time[datetime]').waitFor();
      assert.equal(await estimate.evaluate(el=>el.querySelector('.area-proof').getBoundingClientRect().top>=el.querySelector('summary bdi').getBoundingClientRect().bottom),true,'Source must start below the amount');
      await page.locator('#dock-catalog').click();
      assert.equal(await page.locator('#search').inputValue(),'במבה');
    }
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
    assert.deepEqual(errors,[]);
    console.log(lang,width,'price controls, first add, Bamba and navigation passed');
    await page.close();
  }
}finally{await browser?.close();previewServer.closeAllConnections();previewServer.close()}
