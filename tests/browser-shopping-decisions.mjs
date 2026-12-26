import assert from 'node:assert/strict';

const items={'7290001201589':1,'7290000066318':2,'7290004131074':1};
const prices={'7290001201589':1130,'7290000066318':500,'7290004131074':590};
const city='תל אביב-יפו';

async function checkMoneyCells(result){
  await result.locator('summary').click();
  const cells=result.locator('.item-prices tbody tr td:nth-last-child(-n+2)');
  await cells.first().waitFor();
  assert.equal(await cells.count(),6);
  const broken=await cells.evaluateAll(nodes=>nodes.filter(node=>{
    const range=document.createRange();
    range.selectNodeContents(node);
    return new Set(Array.from(range.getClientRects(),rect=>Math.round(rect.top))).size>1;
  }).map(node=>node.textContent));
  assert.deepEqual(broken,[],'A price must fit on one line');
}

export async function checkShoppingDecisions(browser,origin,lang,viewport){
  const mobile=viewport.width<600,he=lang==='he';
  const context=await browser.newContext({viewport,isMobile:mobile,hasTouch:mobile,locale:he?'he-IL':'en-US',serviceWorkers:'block'});
  const requests=[],errors=[];
  try{
    await context.addInitScript(({items,lang,city})=>{
      // Older saved addresses include the point and radius but omit physicalScope.
      localStorage.setItem('sal-katan:area:v1',JSON.stringify({
        city,mode:'both',locationType:'address',rememberPrecise:true,
        position:{lat:32.074,lon:34.792},radiusKm:1
      }));
      localStorage.setItem('sal-katan:basket:v1',JSON.stringify(items));
      localStorage.setItem('siekhshuk:language',lang);
    },{items,lang,city});
    await context.route('https://**/*',route=>route.abort());
    await context.route('**/api/**',route=>{
      const req=route.request(),path=new URL(req.url()).pathname;
      if(path==='/api/basket'||path==='/api/online'){
        const body=req.postDataJSON(),{lat,lon}=body;
        requests.push({path,body});
        const store={lat,lon,city,chain:'QA',name:'QA',address:'QA 1',prices,asOf:'2026-11-24'};
        if(path==='/api/basket'){
          const close={...store,id:'near',lat:lat+0.001,prices:{...prices,'7290000066318':600}};
          const cheap={...store,id:'cheap',lat:lat+0.005};
          const partial={...store,id:'missing',prices:{'7290000066318':100}};
          return route.fulfill({json:{results:[partial,close,cheap].map(store=>({store})),totalStores:3}});
        }
        const extended=req.headers()['x-price-wait']==='extended';
        const online={...store,id:'rami-checkout|online|1197',channel:'online',orderUrl:'https://www.rami-levy.co.il/he/online/market',prices:extended?prices:{'7290000066318':500}};
        return route.fulfill({headers:extended?{}:{'X-Price-Retry':'extended'},json:{results:[{store:online}],totalStores:1}});
      }
      if(path==='/api/area-services')return route.fulfill({json:{city,stores:[],kiosks:[],deliveryOptions:[]}});
      if(path==='/api/saved-baskets')return route.fulfill({json:{enabled:false}});
      return route.fulfill({status:404,body:''});
    });
    const page=await context.newPage();
    page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin+(he?'/basket/':'/en/basket/'));
    const totals=he?'3 מוצרים · 4 יחידות':'3 items · 4 units';
    await page.locator('#basket .basket-summary').waitFor();
    assert.equal(await page.locator('#basket .basket-summary').innerText(),totals);
    assert.equal(await page.locator('#basket-count').textContent(),'4');
    assert.equal(await page.locator(mobile?'#dock-count':'#nav-count').innerText(),'4');
    await page.locator('#basket [data-action="compare"]').click();
    const ranked=page.locator('#ranked-physical .result'),online=page.locator('#online-results');
    const retry=online.locator('.comparison-note button');
    await ranked.first().waitFor();
    await retry.waitFor();
    assert.equal(requests.find(r=>r.path==='/api/basket').body.radiusKm,1);
    assert.equal(await ranked.count(),2);
    const partialText=await online.innerText();
    assert.doesNotMatch(partialText,/אף הצעת אונליין באזור|No online store in the area/);
    assert.match(partialText,he?/הבדיקה חלקית/:/check is incomplete/i);
    await retry.click();
    const settings=page.locator('#near-tools > summary');
    await settings.waitFor();
    const offers=page.locator('#simple-best .offer');
    assert.equal(await offers.count(),2,'exclude partial baskets and unverified delivery from complete offers');
    assert.equal(await offers.locator('button[aria-haspopup="dialog"]:visible').count(),2);
    for(const [kind,index,price] of [['budget',0,/27[.,]20/],['closest',1,/29[.,]20/]]){
      const pick=page.locator('.near-highlights .'+kind);
      assert.match(await pick.innerText(),price);
      await pick.click();
      const sheet=page.locator('#branch-sheet[open]');
      await sheet.waitFor();
      assert.equal(await sheet.getAttribute('data-store-id'),index?'near':'cheap');
      assert.match(await offers.nth(index).innerText(),price);
      assert.match(await sheet.locator('[data-branch-total]').innerText(),price);
      assert.equal(await sheet.locator('[data-priced=true]').count(),3);
      await page.keyboard.press('Escape');
      assert.ok(await pick.evaluate(node=>document.activeElement===node));
      await offers.nth(index).locator('button').click();
      assert.equal(await sheet.getAttribute('data-store-id'),index?'near':'cheap');
      await sheet.locator('[data-close-branch]').click();
      assert.ok(await offers.nth(index).locator('button').evaluate(node=>document.activeElement===node));
    }
    await settings.click();
    const recovered=online.locator('.result:visible').first();
    await recovered.waitFor();
    assert.match(await recovered.locator('summary').innerText(),/27[.,]20/);
    await checkMoneyCells(recovered);
    assert.equal(await page.locator('#comparison-radius').inputValue(),'1');
    await page.locator('.atlas-basket-head').waitFor();
    assert.equal(await page.locator('.atlas-basket-head small').innerText(),totals);
    assert.match(await page.locator('.pick-note').innerText(),/2[.,]00/);
    for(const [weight,price] of [[100,/27[.,]20/],[0,/29[.,]20/]]){
      const pick=page.locator('.comparison-picks button[data-weight="'+weight+'"]');
      assert.match(await pick.innerText(),price);
      await pick.click();
      assert.equal(await pick.getAttribute('aria-pressed'),'true');
      assert.equal(await page.locator('.comparison-picks [aria-pressed=true]').count(),1);
      assert.equal(await page.locator('#comparison-weight').inputValue(),String(weight));
      assert.match(await ranked.first().locator('summary').innerText(),price);
    }
    await checkMoneyCells(ranked.first());
    for(const {body} of requests)assert.deepEqual(body.items,items);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    assert.deepEqual(errors,[]);
  }finally{await context.close();}
}
