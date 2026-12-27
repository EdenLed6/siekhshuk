import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';

// Keep the test independent of weekly catalog replacements and retailer connections.
const milk='7290004131074',otherMilk='7290000522326',eggs='7290001201602',tomato='produce:tomato';
const berries=['1230000292009','710497311007'],organic='7290018758359';
const ranges={
  stores:['example|1|1'],dates:[new Date().toISOString().slice(0,10)],
  rows:{[berries[0]]:[2500,2500,1,0,0,1,0,0],[berries[1]]:[1500,1500,1,0,0,1,0,0]}
};
const rows=[
  ['6977681740485','פטה בטעם טונה 100 גרם','','1 קילוגרם','חלב וביצים'],
  ...berries.map(id=>[id,'אוכמניות 125 גרם','','125 גרם','מוצרים נוספים']),
  [organic,'אוכמניות אורגניות 125גרם','כללי','125 גרם','מוצרים נוספים'],
  ['7290014525306','חטיף דגנים במילוי בטעם אוכמניות','','125 גרם','חטיפים ומתוקים'],
  [otherMilk,'חלב טרי מהגולן 1% 1 ליטר','מחלבות רמת הגולן','1 ליטר','חלב וביצים'],
  [eggs,'ביצים ארוזות 18יח L','','1 יחידות','חלב וביצים']
];

previewServer.listen(0,'127.0.0.1');
await once(previewServer,'listening');
const origin='http://127.0.0.1:'+previewServer.address().port;
let browser;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,headless:true});
  for(const lang of ['he','en'])for(const width of [390,1440]){
    const mobile=width===390;
    const context=await browser.newContext({viewport:{width,height:mobile?844:900},
      isMobile:mobile,hasTouch:mobile,locale:lang==='he'?'he-IL':'en-US',serviceWorkers:'block'});
    try {
      const errors=[],queries=[];
      await context.addInitScript(lang=>{
        localStorage.setItem('sal-katan:area:v1',JSON.stringify({city:'פתח תקווה',mode:'both'}));
        localStorage.setItem('siekhshuk:language',lang);
        localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
      },lang);
      await context.route('**/*',route=>{
        const url=new URL(route.request().url()),path=url.pathname;
        if(url.origin!==origin)return route.abort();
        if(path==='/data/assortment.json')return route.fulfill({json:{rows,updated:'2026-12-13'}});
        if(path==='/data/price-ranges.json')return route.fulfill({json:ranges});
        if(path==='/data/branches.json')return route.fulfill({json:{stores:[
          {id:'near',status:'physical',city:'פתח תקווה',address:'רחוב א',name:'אזור הבדיקה'}
        ]}});
        if(path==='/data/local-offers.json')return route.fulfill({json:{stores:{
          near:berries.map((id,i)=>[id,i?2500:1500,ranges.dates[0],'https://example.org/berries'])
        }}});
        if(path==='/data/online-stores.json')return route.fulfill({json:{stores:[]}});
        if(!path.startsWith('/api/'))return route.continue();
        if(path==='/api/products'){
          assert.equal(route.request().method(),'POST');
          assert.equal(url.search,'');
          queries.push(route.request().postDataJSON().q);
          return route.fulfill({json:{products:[],nextCursor:null}});
        }
        if(path==='/api/area-services')return route.fulfill({json:{stores:[],kiosks:[],deliveryOptions:[]}});
        if(path==='/api/product-range')return route.fulfill({json:{range:null}});
        if(path==='/api/saved-baskets')return route.fulfill({json:{enabled:false}});
        return route.fulfill({status:404,body:''});
      });
      const page=await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(origin+(lang==='en'?'/en/':'/')+'?lang='+lang);
      const dept=id=>page.locator('#departments [data-dept="'+id+'"]');
      const sub=id=>page.locator('#subdepartments [data-sub="'+id+'"]');
      const add=id=>page.locator('#cards [data-action="add"][data-id="'+id+'"]');
      const variants=page.locator('#cards [data-action="variants"]');
      const showFilters=async()=>{
        const filters=page.locator('#product-filters');
        if(!await filters.evaluate(el=>el.open))await filters.locator('summary').click();
      };
      const basket=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sal-katan:basket:v1')));
      const fits=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),
        'Page overflow in '+lang+' at '+width);
      await dept('fruit').waitFor();
      assert.equal(await page.locator('html').getAttribute('lang'),lang);
      const hero=page.locator('.hero'),photo=hero.locator('img[src="/assets/design/grocery-hero.webp"]');
      await photo.evaluate(img=>img.decode());
      const banner=await hero.boundingBox(),art=await photo.boundingBox(),search=await page.locator('#search').boundingBox();
      assert(banner&&art&&art.width>=90&&art.height>=60,'Catalog illustration must be visible');
      assert(art.x>=banner.x-1&&art.x+art.width<=banner.x+banner.width+1&&art.y>=banner.y-1&&
        art.y+art.height<=banner.y+banner.height+1,'Keep the illustration inside the banner');
      assert.equal((await hero.locator('.hero-copy').innerText()).trim(),lang==='he'?'שיקשוק':'ChicShuk');
      assert(banner.y>=-1&&search&&search.y>=banner.y+banner.height-1&&search.y+search.height<=page.viewportSize().height);
      assert(await page.locator('#search').isEditable());
      await fits();
      await dept('fruit').click();
      await sub('berries').click();
      await variants.waitFor();
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.locator('a.skip').press('Enter');
      assert(await page.evaluate(()=>document.activeElement.id==='catalog'&&scrollY>0));
      await page.locator('[data-home]').click();
      assert.equal(await page.evaluate(()=>scrollY),0,'Logo returns above the catalog search');
      assert((await hero.boundingBox()).y>=0);
      await page.emulateMedia({reducedMotion:'no-preference'});
      assert.equal(await variants.count(),1);
      assert.equal(await page.locator('#cards .product').count(),2);
      await add(organic).waitFor();
      await page.locator('#cards [data-range-group] [data-low="1500"] + small + [data-high="2500"]').waitFor();
      // Filter individual offers before grouping. Unknown and over-budget SKUs must not slip in.
      await showFilters();
      await page.locator('#price-filter').selectOption('2000');
      await add(berries[0]).waitFor();
      assert.equal(await page.locator('#cards [data-low="1500"]').count(),1);
      assert.equal(await page.locator('#cards [data-high]').count(),0);
      assert.equal(await page.locator('#cards .product').count(),1);
      await page.locator('#reset-product-filters').click();
      await variants.waitFor();
      await variants.click();
      const choices=page.locator('#dialog [data-action="add"]');
      await choices.first().waitFor();
      assert.deepEqual((await choices.evaluateAll(nodes=>nodes.map(n=>n.dataset.id))).sort(),[...berries].sort());
      await fits();
      await page.locator('#dialog [data-action="add"][data-id="'+berries[1]+'"]').click();
      await page.locator('#dialog').waitFor({state:'hidden'});
      assert.deepEqual(await basket(),{[berries[1]]:1});
      await page.locator('#nav-basket').click();
      await page.locator('#basket [data-action="increase"][data-id="'+berries[1]+'"]').waitFor();
      await page.goBack();
      await variants.waitFor();
      assert.equal(await page.locator('#cards .product').count(),2);
      await dept('vegetables').click();
      await add(tomato).click();
      await dept('eggs').click();
      await add(eggs).click();
      await dept('dairy').click();
      await sub('milk').click();
      await add(otherMilk).waitFor();
      await page.locator('#brand-picker summary').click();
      await page.locator('#brand-picker-name').fill('Tnuva');
      await page.locator('#brand-picker-options input').check();
      await page.locator('#brand-picker-done').click();
      assert.equal(await add(otherMilk).count(),0);
      await add(milk).click();
      assert.equal(await page.locator('#search').inputValue(),'');
      assert.deepEqual(queries,[]);
      const expected={[berries[1]]:1,[tomato]:1,[eggs]:1,[milk]:1};
      assert.deepEqual(await basket(),expected);
      await fits();
      await page.locator('#active-filters [data-filter="brand"]').click();
      await page.locator('[data-action="all-departments"]').click();
      await dept('fruit').waitFor();
      await page.locator('#search').fill(berries[0]);
      await add(berries[0]).waitFor();
      await page.locator('#cards[aria-busy="false"]').waitFor();
      assert.equal(await page.locator('#cards .product').count(),1);
      assert.equal(await variants.count(),0);
      await add(berries[0]).click();
      assert.deepEqual(await basket(),{...expected,[berries[0]]:1});
      await page.locator('#search').fill('6977681740485');
      await add('6977681740485').waitFor();
      const warning=lang==='en'?'Conflicting weights':'דיווחי משקל סותרים';
      assert.ok((await page.locator('#cards .product-meta').innerText()).includes(warning));
      assert.equal(await page.locator('#size-filter option[value="1 קילוגרם"]').count(),0);
      await page.locator('#cards [data-action="product"][data-id="6977681740485"]').first().click();
      assert.ok((await page.locator('#dialog-content').innerText()).includes(warning));
      await fits();
      assert.deepEqual(errors,[]);
      console.log('Department shopping passed',lang,width);
    } finally { await context.close(); }
  }
} finally {
  await browser?.close();
  previewServer.close();
}
