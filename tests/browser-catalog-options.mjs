import {once} from 'node:events';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';
import {activeKey,basketKey,areaKey} from '../dist/privacy.mjs';
import {decodePriceRange} from '../dist/price-ranges.mjs';
const [a,b,c]=['7290004131074','7290000522326','7290000066318'];
const rows=[[a,'חלב טרי 3%'],[b,'חלב עמיד 1%'],[c,'חלב מיוחד']].map(([code,name])=>[code,name,'','1 ליטר','חלב וביצים']);
const ranges={stores:['test|1|1'],dates:[new Date().toISOString().slice(0,10)],
  rows:{[a]:[800,800,1,0,0,1,0,0],[b]:[500,500,1,0,0,1,0,0]}};
previewServer.listen(0,'127.0.0.1');
await once(previewServer,'listening');
const origin='http://127.0.0.1:'+previewServer.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true,channel:process.env.BROWSER_CHANNEL});
  for(const lang of ['he','en']){
    const context=await browser.newContext({viewport:{width:360,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    const basket={id:'11111111-2222-4444-8888-111111111111',name:'QA',items:{[a]:3},version:1};
    const writes=[];
    const delayed=Promise.withResolvers();
    await context.addInitScript(({basket,activeKey,basketKey,areaKey,lang})=>{
      localStorage.setItem(areaKey,JSON.stringify({city:'תל אביב',mode:'both'}));
      localStorage.setItem(basketKey,JSON.stringify(basket.items));
      localStorage.setItem(activeKey,JSON.stringify({...basket,dirty:false}));
      localStorage.setItem('siekhshuk:language',lang);
      localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
    },{basket,activeKey,basketKey,areaKey,lang});
    await context.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;
      if(url.origin!==origin)return route.abort();
      const reply=json=>route.fulfill({json});
      if(path==='/data/catalog.json')return reply({stores:[],products:[]});
      if(path==='/data/assortment.json')return reply({rows});
      if(path==='/data/produce.json')return reply({products:[]});
      if(path==='/data/price-ranges.json')return reply(ranges);
      if(path==='/api/saved-baskets')return reply({enabled:true,signedIn:true,baskets:[basket]});
      if(path==='/api/saved-baskets/'+basket.id){
        const body=req.postDataJSON();
        assert.equal(req.method(),'PATCH');
        assert.equal(body.version,basket.version);
        writes.push(body.items);basket.items=body.items;basket.version++;
        return reply({basket});
      }
      if(path==='/api/products')return reply({products:[],nextCursor:null});
      if(path==='/api/product-range'&&url.searchParams.get('id')===c){
        const range=decodePriceRange({...ranges,rows:{[c]:[700,700,1,0,0,1,0,0]}},c);
        // Successful product-range responses contain the range itself.
        assert.equal(range.id,c);
        assert.equal(range.minAgorot,700);
        return delayed.promise.then(()=>reply(range));
      }
      if(path.startsWith('/api/'))return reply({});
      return route.continue();
    });
    const page=await context.newPage();
    page.setDefaultTimeout(6000);
    await page.goto(origin+(lang==='en'?'/en/':'/'));
    await page.locator('#active-sync[data-state="saved"]').waitFor({state:'attached'});
    await page.click('#nav-basket');
    await page.click('#basket [data-action="remove-item"]');
    await page.waitForSelector('#active-sync[data-state="saved"]');
    assert.equal(await page.locator('#basket [data-action="undo-remove"]').count(),1);
    await page.click('#basket [data-action="undo-remove"]');
    await page.waitForSelector('#active-sync[data-state="saved"]');
    assert.deepEqual(writes,[{},{[a]:3}]);
    await page.click('#basket [data-action="remove-item"]');
    await page.click('#basket [data-action="new-temporary"]');
    assert.equal(await page.locator('#basket [data-action="undo-remove"]').count(),0);
    await page.click('#basket [data-action="catalog-nav"]');
    await page.fill('#search',lang==='he'?'חללב':'mlik');
    await page.click('.search-suggestion');
    assert.equal(await page.inputValue('#search'),lang==='he'?'חלב':'milk');
    await page.click('#product-filters summary');
    const order=()=>page.locator('#cards .product-name').evaluateAll(nodes=>nodes.map(n=>n.dataset.id));
    const initial=await order();
    await page.selectOption('#catalog-sort','name');
    const labels=await page.locator('#cards .product-name').allTextContents();
    assert.deepEqual(labels,labels.slice().sort(new Intl.Collator(lang,{numeric:true}).compare));
    await page.selectOption('#catalog-sort','ascending');
    assert.deepEqual(await order(),[b,a,c]);
    await page.selectOption('#catalog-sort','descending');
    assert.deepEqual(await order(),[a,b,c]);
    await page.click('#cards .product-name[data-id="'+c+'"]');
    delayed.resolve();
    await page.locator('[data-range-id="'+c+'"] .pair-price [data-low="700"]').first().waitFor({state:'attached'});
    await page.click('#dialog-content .close');
    assert.deepEqual(await order(),[a,c,b]);
    await page.selectOption('#catalog-sort','relevance');
    assert.deepEqual(await order(),initial);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.click('#cards [data-action="add"][data-id="'+b+'"]');
    await page.click('#nav-basket');
    await page.click('#basket [data-action="decrease"]');
    await page.click('#basket [data-action="undo-remove"]');
    assert.equal(await page.textContent('#basket-count'),'1');
    assert.equal(await page.locator('#basket [data-action="undo-remove"]').count(),0);
    assert.deepEqual(writes,[{},{[a]:3},{}]);
    console.log('PASS',lang,'360px saved undo, switch, spelling and price sort');
    await context.close();
  }
}finally{await browser?.close();previewServer.close();}
