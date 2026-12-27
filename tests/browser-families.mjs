import assert from 'node:assert/strict';
import {once} from 'node:events';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';
import {familyById} from '../dist/equivalents.mjs';
import reviewed from '../scripts/reviewed-equivalents.json' with {type:'json'};

const id='family:eggs-l-12',exact='7290001201589',winner=familyById(id).ids[0];
const items={[id]:1,[exact]:1};
const live=process.env.SHOP_SMOKE_ORIGIN;
if(!live){
  previewServer.listen(0,'127.0.0.1');
  await once(previewServer,'listening');
}
const origin=live||'http://127.0.0.1:'+previewServer.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true});
  for(const [lang,width] of [['he',390],['en',1280]]){
    const errors=[],sent=[];
    const context=await browser.newContext({viewport:{width,height:844},isMobile:width===390,hasTouch:width===390,serviceWorkers:'block'});
    await context.addInitScript(lang=>{
      localStorage.setItem('sal-katan:area:v1',JSON.stringify({city:'פתח תקווה',mode:'both'}));
      localStorage.setItem('siekhshuk:language',lang);
      localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
    },lang);
    await context.route('**/*',route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;
      if(/^\/(?:api\/photo|data\/photos\.json|assets\/(?:products|produce)\/)/.test(path))errors.push('Unexpected product photo request');
      if(url.origin!==origin)return route.abort();
      const day=new Date().toISOString().slice(0,10);
      const [first,second]=familyById(id).ids;
      if(!live&&path==='/data/branches.json')return route.fulfill({json:{stores:[
        {id:'demo|1|1',name:'סניף הבדיקה',address:'רחוב א',city:'פתח תקווה',status:'physical'}
      ]}});
      if(!live&&path==='/data/local-offers.json')return route.fulfill({json:{stores:{
        'demo|1|1':[[first,950,day,'https://example.org/branch?item_code='+first]]
      }}});
      if(!live&&path==='/data/online-stores.json')return route.fulfill({json:{stores:[
        {chainId:'vendor',subChainId:'0',storeId:'1',name:'Delivery',pricebookScope:'delivery',cities:['פתח תקווה'],
          coverageUrl:'https://example.org/coverage',priceSourceUrl:'https://example.org/prices',asOf:day,prices:{[second]:2450}},
        {chainId:'other',subChainId:'0',storeId:'2',name:'Out of area',pricebookScope:'delivery',cities:['חיפה'],
          coverageUrl:'https://example.org/elsewhere',priceSourceUrl:'https://example.org/other',asOf:day,prices:{[first]:100,[second]:3500}}
      ]}});
      if(!live&&path==='/data/price-ranges.json'){
        return route.fulfill({json:{
          dates:[day],
          stores:['demo|1|1','demo|1|2','demo|1|3'],onlineStoreId:'demo|1|3',onlineSourceUrl:'https://example.org/prices',
          rows:{[first]:[850,1200,2,0,0,1,0,1],[second]:[2950,2950,1,0,0,1,2,2]}
        }});
      }
      if(!live&&path==='/data/assortment.json')return route.fulfill({json:{
        rows:reviewed.flatMap(g=>g[3].map(p=>p.slice(0,5))),updated:'2026-12-13'
      }});
      if(!path.startsWith('/api/'))return route.continue();
      if(path==='/api/basket'||path==='/api/online'){
        sent.push(req.method()==='POST'?req.postDataJSON().items:JSON.parse(url.searchParams.get('items')));
        const snapshot=req.headers()['x-price-mode']==='snapshot';
        const store={id:'example|1|1',chainId:'example',chain:'סופר',city:'פתח תקווה',name:'סופר',address:'הדקל 1',
          lat:32.091798,lon:34.859482,asOf:'2026-12-10',prices:{[id]:1200,[exact]:1450},
          selectedSkus:{[id]:winner},priceSourceCodes:{[id]:winner},dataMode:snapshot?'snapshot':'live'};
        if(path==='/api/online')Object.assign(store,{channel:'online',orderUrl:'https://example.org'});
        return route.fulfill({json:{results:[{store}],totalStores:1,asOf:store.asOf,dataMode:store.dataMode}});
      }
      if(path==='/api/area-services')return route.fulfill({json:{stores:[],kiosks:[],deliveryOptions:[]}});
      if(path==='/api/products')return route.fulfill({json:{products:[],nextCursor:null}});
      if(path==='/api/product-range')return route.fulfill({json:{range:null}});
      if(path==='/api/saved-baskets')return route.fulfill({json:{enabled:false}});
      return route.fulfill({status:404,body:''});
    });
    const page=await context.newPage();
    page.setDefaultTimeout(12500);
    page.on('pageerror',err=>errors.push(err.message));
    const search=page.locator('#search');
    const add=sku=>page.locator('#cards [data-action="add"][data-id="'+sku+'"]');
    const basket=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('sal-katan:basket:v1')));
    await page.goto(origin+(lang==='en'?'/en/':'/')+'?lang='+lang);
    await page.locator('#departments [data-dept="eggs"]').click();
    await page.locator('#subdepartments [data-sub="dozen"]').click();
    await add(id).waitFor();
    assert.equal(await add(id).count(),1);
    if(!live){
      const card=page.locator('.flexible').filter({has:page.locator('[data-id="'+id+'"]')});
      await card.locator('.sku-art[data-visual="eggs"].visual-loaded').waitFor();
      const cover=await card.locator('.sku-art').evaluate(el=>getComputedStyle(el).backgroundImage);
      assert.ok(cover.includes(origin+'/assets/visuals/eggs.webp'));
      await card.locator('[data-low="950"] + small + [data-high="2450"]').waitFor();
      assert.equal(await card.locator('.local-offer').count(),0);
      const [low,high]=await card.locator('.pair-price bdi').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().x));
      assert.ok(lang==='he'?low>high:low<high,'The minimum starts the range in the reading direction');
      assert.match(await card.innerText(),/סניפים ואונליין|Stores \+ online/);
      await card.locator('.pick-brand').click();
      assert.match(await page.locator('.group-estimate').innerText(),lang==='he'?/סניפים ואונליין · לפני משלוח/:/Stores \+ online · before delivery/);
      const variants=page.locator('.variant-row .variant-art');
      assert.ok(await variants.count());
      assert.ok(await variants.evaluateAll(items=>items.every(item=>{
        const drawing=item.querySelector('.sku-art svg')?.getBoundingClientRect();
        const caption=item.querySelector('.sku-caption')?.getBoundingClientRect();
        return !item.querySelector('img')&&drawing?.height>24&&drawing.bottom<=caption?.top+1;
      })),'Every variant shows a local drawing clear of its caption');
      const proofs=page.locator('.group-estimate a');
      assert.equal(await proofs.count(),2);
      assert.deepEqual((await proofs.evaluateAll(nodes=>nodes.map(a=>a.href))).sort(),
        ['https://example.org/branch?item_code='+winner,'https://example.org/prices']);
      assert.equal(await page.locator('.group-estimate time[datetime]').count(),2);
      await page.keyboard.press('Escape');
      await page.locator('#dialog').waitFor({state:'hidden'});
    }
    await page.locator('.image-notice strong').waitFor();
    assert.equal(await page.locator('#cards .product:not(:has(.sku-caption))').count(),0);
    assert.equal(await page.locator('#cards .product:not(:has(.sku-art svg))').count(),0);
    assert.equal(await page.locator('#cards .product img').count(),0);
    if(process.env.SHOP_SCREENSHOTS)await page.screenshot({path:'../choice-'+lang+'.png'});
    await add(id).click();
    if(!live&&lang==='en'){
      await search.fill('blueberry 125');
      await add('family:blueberries-125g').waitFor();
      await search.fill('large eggs');
      await page.locator('#cards [data-action="increase"][data-id="'+id+'"]').waitFor();
      assert.doesNotMatch(await page.locator('#cards').innerText(),/\bXL\b|extra[- ]large/i);
    }
    await search.fill(lang==='he'?'ביצים L מלסר':'eggs L Leser');
    await add(exact).waitFor();
    await search.press('Enter');
    await add(exact).scrollIntoViewIfNeeded();
    assert.equal(await page.locator('#cards .flexible').count(),0);
    assert.equal(await page.locator('#cards .product img').count(),0);
    assert.equal(await page.locator('#cards .product:not(:has(.sku-art svg))').count(),0);
    assert.equal(await page.locator('#cards .product').first().locator('[data-action="add"]').getAttribute('data-id'),exact);
    assert.doesNotMatch(await page.locator('#cards').innerText(),/XL/);
    await page.locator('#cards .product-name[data-id="'+exact+'"]').click();
    await page.locator('#dialog details:has(.detail-grid) summary').click();
    assert.match(await page.locator('#dialog').innerText(),/יצרן מדווח|Reported manufacturer/);
    await page.keyboard.press('Escape');
    await page.locator('#dialog').waitFor({state:'hidden'});
    if(process.env.SHOP_SCREENSHOTS)await page.screenshot({path:'../leser-'+lang+'.png'});
    await add(exact).click();
    assert.deepEqual(await basket(),items);
    await page.reload();
    await page.locator('#nav-basket').click();
    await page.locator('#basket [data-action="increase"][data-id="'+id+'"]').waitFor();
    assert.deepEqual(await basket(),items);
    await page.locator('#basket [data-action="compare"]').click();
    const physical=page.locator('#simple-best .offer').first();
    await physical.locator('button').click();
    const sheet=page.locator('#branch-sheet[open]');
    await sheet.locator('[data-priced=true] details summary').first().click();
    assert.ok((await sheet.innerText()).includes(winner));
    await sheet.locator('[data-close-branch]').click();
    const advanced=page.locator('#near-tools');
    if(!await advanced.evaluate(details=>details.open))await advanced.locator(':scope > summary').click();
    for(const channel of ['physical','online']){
      const result=page.locator('#'+channel+'-results .result').first();
      assert.ok(await result.locator('summary').isVisible(),await result.evaluate(el=>{
        const nodes=[];
        for(let p=el;p;p=p.parentElement)nodes.push([p.localName,p.id,p.className,p.open,p.hidden,getComputedStyle(p).display]);
        return JSON.stringify(nodes);
      }));
      await result.locator('summary').click();
      await result.locator('.chosen-pack').waitFor();
      assert.ok((await result.locator('.chosen-pack').innerText()).includes(winner));
      assert.match(await result.innerText(),/26[.,]50/);
    }
    assert.ok(sent.length>=2);
    for(const lines of sent)assert.deepEqual(lines,items);
    assert.deepEqual(errors,[]);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await context.close();
    console.log(lang,width,'passed brand search, illustrated groups, basket restore, physical and delivery winners');
  }
}finally{
  await browser?.close();
  if(!live)previewServer.close();
}

