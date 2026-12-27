import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';

// Keep every test local. Include two products with the same supplier but different labels.
const rows=[
  ['10000001','משקה שוקו יטבתה','מחלבת יטבתה','250 מ״ל','משקאות'],
  ['10000002','משקה שוקו יוטבתה','שטראוס','500 מ״ל','משקאות'],
  ['10000003','משקה שוקו תנובה','תנובה בע"מ','250 מ״ל','משקאות'],
  ['10000004','משקה שוקו שופרסל','שטראוס','330 מ״ל','משקאות'],
  ['10000005','עוגיות חמאה','ספק מקומי','100 גרם','עוגיות'],
  ['10000006','עוגיות בטעם אוראו','לוריאל','100 גרם','עוגיות'],
  ...['10000007','10000008'].map(id=>[id,'עוגיות אוראו','ספק מקומי','100 גרם','עוגיות'])
];
previewServer.listen(0,'127.0.0.1');
await once(previewServer,'listening');
const origin='http://127.0.0.1:'+previewServer.address().port;
let browser;
try{
  browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL,headless:true});
  for(const lang of ['he','en'])for(const width of [390,1280]){
    const page=await browser.newPage({viewport:{width,height:844},locale:lang,serviceWorkers:'block'});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    page.setDefaultTimeout(9000);
    await page.addInitScript(lang=>{
      localStorage.setItem('sal-katan:area:v1',JSON.stringify({city:'פתח תקווה',mode:'both'}));
      localStorage.setItem('siekhshuk:language',lang);
      localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
    },lang);
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin)return route.abort();
      if(url.pathname==='/data/assortment.json')return route.fulfill({json:{rows}});
      if(url.pathname==='/data/product-identities.json')return route.fulfill({json:{
        chains:['first','second','third','fourth'],
        rows:{'10000005':[...rows[4].slice(1,4),'','מאפיית הגבעה',0,3,'הגבעה בע"מ',12]}
      }});
      if(!url.pathname.startsWith('/api/'))return route.continue();
      const response={
        '/api/products':{products:[],nextCursor:null},'/api/saved-baskets':{enabled:false},
        '/api/area-services':{stores:[],kiosks:[],deliveryOptions:[]},'/api/product-range':{range:null}
      }[url.pathname];
      return response?route.fulfill({json:response}):route.fulfill({status:404,body:''});
    });
    await page.goto(origin+(lang==='en'?'/en/':'/'));
    await page.locator('#departments button').first().waitFor();
    await page.locator('#search').fill('משקה שוקו');
    const byId=id=>page.locator('#cards [data-action="add"][data-id="'+id+'"]');
    await byId('10000004').waitFor();
    const brandTag=id=>page.locator('#cards article.product:has(.product-name[data-id="'+id+'"]) .catalog-brand');
    for(const id of ['10000001','10000002']){
      assert.deepEqual(await brandTag(id).allInnerTexts(),[lang==='he'?'יטבתה':'Yotvata']);
      assert.ok(await brandTag(id).isVisible());
    }
    await page.locator('#brand-picker summary').click();
    const search=page.locator('#brand-picker-name');
    const option=page.locator('#brand-picker-options input');
    for(const alias of ['יוטבתה','יטבתה','Yotvata']){
      await search.fill(alias);
      assert.equal(await option.count(),1);
      assert.equal(await page.locator('#brand-picker-options small').innerText(),'2');
    }
    await option.check();
    for(const id of ['10000001','10000002'])await byId(id).waitFor();
    assert.equal(await byId('10000003').count(),0);
    await search.fill('Tnuva');
    await option.check();
    await byId('10000003').waitFor();
    assert.equal(await byId('10000004').count(),0);
    await page.locator('#brand-picker-done').click();
    assert.equal(await page.locator('#brand-filter').count(),0);
    const chips=page.locator('#active-filters [data-filter="brand"]');
    assert.equal(await chips.count(),2);
    await page.locator('#cards .product-name[data-id="10000003"]').click();
    await page.keyboard.press('Escape');
    assert.equal(await chips.count(),2);
    await chips.last().click();
    assert.equal(await byId('10000003').count(),0);
    assert.equal(await page.locator('#search').inputValue(),'משקה שוקו');
    await page.locator('#brand-picker summary').click();
    await search.fill('Tnuva');
    await option.check();
    await page.locator('#brand-picker-done').click();
    await byId('10000001').click();
    await page.locator('#nav-basket').click();
    await page.locator('#basket [data-action="increase"][data-id="10000001"]').waitFor();
    await page.goBack();
    await byId('10000003').waitFor();
    assert.equal(await byId('10000004').count(),0);
    await page.locator('#brand-picker summary').click();
    await page.locator('#brand-picker-options input:checked').nth(1).waitFor();
    assert.equal(await page.locator('#brand-picker-options input:checked').count(),2);
    await page.locator('#brand-picker-clear').click();
    await byId('10000004').waitFor();
    await search.fill('Shufersal');
    await option.check();
    assert.equal(await byId('10000002').count(),0);
    await byId('10000004').waitFor();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    await search.press('Escape');
    if(process.env.CATALOG_SHOTS)await page.screenshot({path:process.env.CATALOG_SHOTS+'/cat-'+lang+width+'-brands.png'});
    assert.equal(await page.locator('#brand-picker[open]').count(),0);
    await page.locator('#brand-picker summary').click();
    await page.locator('#brand-picker-clear').click();
    await page.locator('#brand-picker-done').click();
    await page.locator('#search').fill('עוגיות');
    for(const id of ['10000005','10000006']){
      await byId(id).waitFor();
      assert.equal(await brandTag(id).count(),0,id);
    }
    const maker=page.locator('#cards article:has(.product-name[data-id="10000005"]) .catalog-maker');
    assert.equal(await maker.innerText(),lang==='he'?'יצרן מדווח מאפיית הגבעה':'Reported maker מאפיית הגבעה');
    assert.equal(await page.locator('#cards article:has(.product-name[data-id="10000006"]) .catalog-maker').count(),0);
    for(const id of ['10000005','10000006']){
      await page.locator('#cards .product-name[data-id="'+id+'"]').click();
      const details=page.locator('#dialog .detail-grid');
      await details.locator('..').locator('summary').click();
      const field=label=>details.locator('dt',{hasText:label}).locator('+ dd');
      const manufacturer=field(lang==='he'?'יצרן מדווח':'Reported manufacturer');
      const importer=field(lang==='he'?'יבואן מדווח':'Reported importer');
      if(id==='10000005'){
        assert.equal(await manufacturer.innerText(),'מאפיית הגבעה');
        assert.equal(await importer.innerText(),'הגבעה בע"מ');
      }else{
        assert.equal(await manufacturer.innerText(),lang==='he'?'לא אומת':'Unverified');
        assert.equal(await importer.count(),0);
      }
      assert.equal(await field(lang==='he'?'מותג':'Brand').count(),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.locator('#dialog-content .close').click();
    }
    const group=page.locator('#cards .variant-card');
    const oreo=lang==='he'?'אוראו':'Oreo';
    assert.deepEqual(await group.locator('.catalog-brand').allInnerTexts(),[oreo]);
    await group.click();
    await page.locator('.variant-info[data-id="10000008"]').waitFor();
    assert.deepEqual(await page.locator('.variant-row .catalog-brand').allInnerTexts(),[oreo,oreo]);
    assert.deepEqual(errors,[]);
    console.log('Brand selection passed',lang,width);
    await page.close();
  }
}finally{await browser?.close();previewServer.close();}
