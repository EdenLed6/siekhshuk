import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';

const charges=[
  ['7290000000091','דמי משלוח - אתר אינט'],
  ['7290000223124','משלוחים נשר 24שח'],
  ['7290000474922','ארגז פקדון.'],
  ['7290000799810','פיקדון חוזר 2.70 ש"ח'],
  ['7290011133450','בקבוק חוזר 500מל פקד'],
  ['7290110557676','ה.נ קופון יוגורט גבי'],
  ['7290112345981','ה.נ קופון מתנה דלי ח'],
  ['7290115675894','ה.נ קופון חלב הארץ י'],
  ['7290116931975','ה.נ קופון יוגורט גול'],
  ['7290118663768','תרומה שמחה לילד'],
  ['7290123821399','ה.נ קופון ריו מרה טו'],
  ['7296073248750','זיכוי/חיוב שיקלי'],
  ['7296073384298','משלוח ענק אונליין','כללי'],
  ['7290019865896','ה.נ קופון חליטה קרה'],
  ['7290014855397','הנ.קופון מגבוני בייב'],
  ['7290003119509','בקבוק בירה חוזר ריק'],
  ['7290011018849','בקבוק בירה חוזר ריק'],
  ['7290013584328','בקבוק בירה חוזר ריק'],
  ['7290117903933','גמר מלאי 10שח'],
  ['7290113196308','10שח מבצע מאפית']
].map(([id,name,brand=''])=>[id,name,brand,'1 יחידות','מוצרים נוספים']);
const [fee]=charges[0],[coupon,label]=charges[7];
const milk='7290004131074',bottle='7290117774007',gift='7290118631804';
const legacy={[coupon]:2,[milk]:1,'7290003119509':1,'7290117903933':1};
const stock=[
  [bottle,'מים מינרליים כולל פיקדון','','500 מיליליטר','משקאות'],
  ['4067892595980','אדידס יבואן רשמי','','1 קילוגרם','מוצרים נוספים'],
  [gift,'דלי למשלוח מנות דגם מסיכה','','1 יחידות','מוצרים נוספים']
];
const rowProduct=([id,name,brand,size,category])=>({id,name,brand,size,category});
previewServer.listen(0,'127.0.0.1');
await once(previewServer,'listening');
const origin='http://127.0.0.1:'+previewServer.address().port;
let browser;
try {
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,headless:true});
  for(const lang of ['he','en']){
    const mobile=lang==='he';
    const context=await browser.newContext({viewport:{width:mobile?390:1440,height:900},
      isMobile:mobile,hasTouch:mobile,locale:mobile?'he-IL':'en-US',serviceWorkers:'block'});
    try{
      const errors=[],requests=[],returned=new Set();
      await context.addInitScript(({lang,legacy,coupon,label})=>{
        localStorage.setItem('sal-katan:area:v1',JSON.stringify({city:'פתח תקווה',mode:'physical'}));
        localStorage.setItem('siekhshuk:language',lang);
        localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
        if(!localStorage.getItem('sal-katan:basket:v1')){
          localStorage.setItem('sal-katan:basket:v1',JSON.stringify(legacy));
          localStorage.setItem('sal-katan:products:v1',JSON.stringify([{id:coupon,name:label}]));
        }
      },{lang,legacy,coupon,label});
      // The same barcode can designate an actual item in a different listing.
      const rows=mobile?[...stock,...charges]:[...stock,[fee,'קישוא עגול','','1 קילוגרם','פירות וירקות']];
      await context.route('**/*',route=>{
        const req=route.request(),url=new URL(req.url()),path=url.pathname;
        if(url.origin!==origin)return route.abort();
        if(path==='/data/assortment.json')return route.fulfill({json:{rows,updated:'2026-12-13'}});
        if(!path.startsWith('/api/'))return route.continue();
        if(path==='/api/products'){
          assert.equal(route.request().method(),'POST');
          assert.equal(url.search,'');
          const {q}=route.request().postDataJSON();
          const products=mobile?[]:charges.filter(([id,name])=>id===q||name.includes(q)).map(rowProduct);
          if(mobile&&q==='רחפן')products.push({id:fee,name:'רחפן מצלמה וויפי',size:'1 יחידות'});
          for(const p of products)returned.add(p.id);
          return route.fulfill({json:{products,nextCursor:null}});
        }
        if(path==='/api/basket'){
          requests.push(req.method()==='POST'?req.postDataJSON().items:JSON.parse(url.searchParams.get('items')));
          return route.fulfill({json:{results:[]}});
        }
        if(path==='/api/area-services')return route.fulfill({json:{stores:[],kiosks:[],deliveryOptions:[]}});
        if(path==='/api/product-range')return route.fulfill({json:{range:null}});
        if(path==='/api/saved-baskets')return route.fulfill({json:{enabled:false}});
        return route.fulfill({status:404,body:''});
      });
      const page=await context.newPage();
      page.setDefaultTimeout(10000);
      page.on('pageerror',e=>errors.push(e.message));
      await page.goto(origin+(mobile?'/':'/en/')+'?lang='+lang);
      const search=async q=>{
        await page.locator('#search').fill(q);
        await page.locator('#cards[aria-busy="false"]').waitFor();
      };
      const basket=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sal-katan:basket:v1')));
      const add=id=>page.locator('#cards [data-action="add"][data-id="'+id+'"]');
      await page.locator('#departments [data-dept="drinks"]').waitFor();
      await search(gift);
      await add(gift).waitFor();
      assert.deepEqual(await basket(),legacy);
      await page.locator('#search-clear').click();
      await page.locator('#departments [data-dept="other"]').click();
      await add('4067892595980').waitFor();
      assert.equal(await page.locator('#subdepartments [data-sub="services"]').count(),0);
      for(const [id] of charges)assert.equal(await page.locator('#cards [data-id="'+id+'"]').count(),0);
      await page.locator('[data-action="all-departments"]').click();
      for(const q of ['קופון',...charges.map(([id])=>id)]){
        await search(q);
        if(!mobile&&q===fee)await add(fee).waitFor();
        else assert.equal(await page.locator('#cards .product').count(),0,'Checkout line leaked for '+q+' in '+lang);
      }
      if(!mobile)assert.deepEqual(returned,new Set(charges.map(([id])=>id)));
      await search(bottle);
      await add(bottle).click();
      const expected={...legacy,[bottle]:1};
      assert.deepEqual(await basket(),expected);
      await page.reload();
      await page.locator('#departments [data-dept="drinks"]').waitFor();
      await page.locator('#nav-basket').click();
      await page.locator('#basket [data-action="increase"][data-id="'+bottle+'"]').waitFor();
      assert.equal(await page.locator('#basket [data-action="increase"][data-id="'+coupon+'"]').count(),0);
      assert.equal(await page.locator('#basket [data-action="remove-receipt"][data-id="'+coupon+'"]').count(),1);
      const compared=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/basket');
      await page.locator('#basket [data-action="compare"]').click();
      await compared;
      assert.ok(requests.length);
      for(const items of requests)assert.deepEqual(items,{[milk]:1,[bottle]:1});
      assert.deepEqual(await basket(),expected);
      if(mobile){
        await page.goto(origin+'/?lang=he');
        await page.locator('#departments [data-dept="drinks"]').waitFor();
        await search('רחפן');
        await add(fee).click();
        assert.deepEqual(await basket(),{...expected,[fee]:1},'A remote product must not inherit a local checkout label');
      }
      assert.deepEqual(errors,[]);
      console.log('Checkout line isolation, genuine products, basket retention and comparison passed',lang);
    }finally{await context.close();}
  }
}finally{
  await browser?.close();
  previewServer.close();
}
