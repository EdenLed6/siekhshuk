import {once} from 'node:events';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {previewServer} from '../scripts/preview.mjs';
import {activeKey,basketKey,areaKey} from '../dist/privacy.mjs';

const milk='7290004131074',pasta='7290000060880';
const original={[milk]:2,[pasta]:1};
const action=name=>'[data-saved-action="'+name+'"]';
const entry=(name,items={})=>({id:crypto.randomUUID(),name,items,version:1,description:'',tag:'',updatedAt:1});
previewServer.listen(0,'127.0.0.1');
await once(previewServer,'listening');
const host='http://127.0.0.1:'+previewServer.address().port;
let browser;
try{
  browser=await chromium.launch({headless:true});
  for(const [lang,width] of [['he',390],['en',320],['he',360],['en',768],['he',1440],['en',1440]]){
    if(process.env.QA_WIDTHS&&!process.env.QA_WIDTHS.split(',').includes(String(width)))continue;
    const en=lang==='en',base=host+(en?'/en/':'/');
    const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block',isMobile:width<600,hasTouch:width<600});
    const page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(8500);
    const home=entry(en?'Home':'בית'),office=entry(en?'Office':'משרד',{[pasta]:2});
    const rows=[home,office],posts=[],writes=[],seen=new Map();
    let status=0,failResponse=true,signedIn=true,block;
    await context.addInitScript(({basketKey,original,areaKey})=>{
      if(!sessionStorage.getItem('init')){
        sessionStorage.setItem('init','1');
        localStorage.setItem('siekhshuk:install-offer:v1','dismissed');
        localStorage.setItem(basketKey,JSON.stringify(original));
        localStorage.setItem(areaKey,JSON.stringify({city:'פתח תקווה',mode:'both'}));
      }
      const write=Storage.prototype.setItem;
      Storage.prototype.setItem=function(key,value){
        if(this===localStorage&&window.quota||this===sessionStorage&&window.noDraft)throw new DOMException('Quota','QuotaExceededError');
        write.call(this,key,value);
      };
    },{basketKey,areaKey,original});
    await context.route('**/*',async route=>{
      const req=route.request(),url=new URL(req.url()),path=url.pathname;
      if(url.origin!==host)return route.abort();
      if(!path.startsWith('/api/'))return req.method()==='GET'?route.continue():route.abort();
      if(!path.startsWith('/api/saved-baskets'))return route.fulfill({json:path==='/api/products'?{products:[],nextCursor:null}:{enabled:false}});
      if(req.method()==='GET')return route.fulfill({json:{enabled:true,signedIn,baskets:signedIn?rows:[],draftScope:signedIn?'qa-session':undefined}});
      const data=req.postDataJSON();
      if(req.method()==='POST'){
        posts.push(data);
        if(!seen.has(data.requestId)){
          const row=entry(data.name,data.items);
          rows.unshift(row);seen.set(data.requestId,row);
        }
        if(failResponse){failResponse=false;return route.abort();}
        return route.fulfill({status:201,json:{basket:seen.get(data.requestId)}});
      }
      assert.equal(req.method(),'PATCH');
      writes.push(data);
      if(block)await block.promise;
      const row=rows.find(r=>r.id===path.split('/').at(-1));
      const error=status||(row.version!==data.version?409:0);
      if(error)return route.fulfill({status:error,json:{error:'failed'}});
      Object.assign(row,data,{version:row.version+1});
      return route.fulfill({json:{basket:row}});
    });
    const snap=async label=>{
      assert.deepEqual(errors,[]);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),label+' '+lang+width);
      if(process.env.QA_OUTPUT)await page.screenshot({path:process.env.QA_OUTPUT+'/basket-'+lang+width+'-'+label+'.png'});
    };
    const get=key=>page.evaluate(k=>JSON.parse(localStorage.getItem(k)),key);
    const wait=state=>page.waitForSelector('#active-sync[data-state="'+state+'"]');
    const select=row=>page.click(action('open')+'[data-saved-id="'+row.id+'"]');
    const picker=()=>page.click('#basket-title');
    const adjust=()=>page.click('#basket [data-action=increase][data-id="'+milk+'"]');
    const save=()=>page.click('#active-sync [data-action=save-active]');
    const input=page.locator('#new-saved-basket-name');
    const name=en?'Friday shop':'קניות לשישי';
    await page.goto(base+'basket/');
    await wait('temporary');await snap('temporary');
    await save();await input.fill(name);await snap('save');
    if(width<=390){
      await page.evaluate(()=>document.documentElement.style.fontSize='125%');
      await page.setViewportSize({width,height:440});
      const reachable=()=>page.evaluate(()=>{
        const el=document.activeElement,r=el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      });
      await input.focus();
      assert.ok(await reachable(),'unobstructed basket name');
      await snap('keyboard');
      for(const target of ['.saved-notice a','[data-saved-create=active]',action('create-cancel')]){
        await page.keyboard.press('Tab');
        assert.ok(await page.locator(target).evaluate(el=>document.activeElement===el),target);
        assert.ok(await reachable(),target);
      }
      await page.evaluate(()=>document.documentElement.style.removeProperty('font-size'));
      await page.setViewportSize({width,height:844});
    }
    await input.press('Enter');
    await page.waitForSelector('#saved-baskets .dialog-status:not(:empty)');
    assert.equal(await input.inputValue(),name);assert.deepEqual(await get(basketKey),original);
    await page.goto(base+'basket/');await save();await input.fill(name);
    await input.press('Enter');await wait('saved');
    assert.equal(posts.length,2);
    assert.deepEqual(posts[0],posts[1]);assert.deepEqual(posts[1].items,original);
    assert.equal(rows.length,3);await snap('saved');
    const first=rows[0];
    block=Promise.withResolvers();
    await adjust();await wait('saving');await snap('saving');
    await picker();await select(home);
    await page.waitForSelector('#saved-baskets .dialog-status:not(:empty)');
    assert.equal((await get(activeKey)).id,first.id);
    block.resolve();block=null;
    await page.waitForFunction(()=>document.documentElement.dataset.shopView==='basket');
    await wait('saved');
    assert.equal((await get(activeKey)).id,home.id);
    assert.deepEqual(first.items,{...original,[milk]:3});
    assert.deepEqual(await get(basketKey),{});await snap('empty');
    await page.click('#basket [data-action=new-temporary]');
    await page.evaluate(({basketKey,original})=>localStorage.setItem(basketKey,JSON.stringify(original)),{basketKey,original});
    await page.reload();await wait('temporary');
    await page.evaluate(()=>{window.noDraft=true;});
    await picker();await select(home);
    await page.waitForSelector(action('save-switch'));await snap('choice');
    await page.click(action('cancel'));assert.deepEqual(await get(basketKey),original);
    await page.evaluate(()=>{window.noDraft=false;});
    await select(home);await wait('saved');await page.reload();await wait('saved');
    await picker();await page.waitForSelector(action('restore'));await snap('picker');
    await page.click(action('restore'));await wait('temporary');
    assert.deepEqual(await get(basketKey),original);
    assert.equal(await get(activeKey),null);
    await picker();await select(first);await wait('saved');
    status=503;await page.evaluate(()=>{window.quota=true;});
    await adjust();await wait('offline');await snap('quota');
    const label=await page.innerText('#active-sync');
    assert.match(label,/Changes not saved|השינויים לא נשמרו/);
    await page.click('#active-sync [data-action=keep-local]');
    await wait('offline');assert.deepEqual(await get(basketKey),first.items);
    await page.evaluate(()=>{window.quota=false;});
    await adjust();await wait('offline');
    assert.match(await page.innerText('#active-sync'),/on this device only|במכשיר בלבד/);
    await page.click('#nav-catalog:visible, #basket [data-action=catalog-nav]');
    await page.waitForSelector('#catalog-sync[data-state=offline]');await snap('catalog');
    await page.click('#catalog-sync [data-action=basket-nav]');
    status=429;await page.click('#active-sync [data-action=sync-retry]');await wait('limited');
    assert.ok(await page.isDisabled('#active-sync [data-action=sync-retry]'));
    const before=writes.length;await page.reload();await wait('limited');assert.equal(writes.length,before);
    await snap('limited');
    await page.click('#active-sync [data-action=keep-local]');await wait('temporary');
    status=0;await picker();await select(first);
    // The previous draft is still available. A second different copy needs consent.
    await page.click(action('discard-switch'));await wait('saved');
    await context.addInitScript(()=>sessionStorage.setItem('init','1'));
    const second=await context.newPage();
    await second.goto(base+'basket/');await second.waitForSelector('#active-sync[data-state=saved]');
    await adjust();await wait('saved');
    await second.click('#basket [data-action=increase][data-id="'+milk+'"]');
    await second.waitForSelector('#active-sync[data-state=conflict]');
    assert.equal(first.version,3);
    await second.close();
    status=401;await adjust();await wait('signed-out');
    assert.equal(await get(activeKey),null);await snap('expired');
    signedIn=false;await save();await page.waitForSelector(action('sign-in'));await snap('guest');
    signedIn=true;await page.goto(base+'account/');
    await page.waitForSelector(action('logout'));await snap('account');
    await page.click('#account [data-action=privacy-info]');
    await page.waitForSelector('#dialog[open]');
    assert.equal(await page.locator('#dialog [data-action=forget-location]').count(),0);
    await snap('storage');
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.action),'privacy-info');
    await page.click(action('delete-account'));
    assert.equal(await page.evaluate(()=>document.activeElement.dataset.savedAction),'cancel');
    await page.click(action('cancel'));
    assert.ok(await page.evaluate(()=>document.activeElement.dataset.savedAction==='delete-account'));
    if(width===390||width===320){
      const previous=await get(basketKey);
      const beforePost=posts.length;
      // Model an OAuth redirect locally, never contact Google.
      await page.evaluate(async items=>{
        const {tabDrafts}=await import('/privacy.mjs');
        tabDrafts().login('After login',items);
      },previous);
      await page.goto(base+'saved-baskets/?saved-baskets=ok');
      await input.waitFor();assert.equal(await input.inputValue(),'After login');
      assert.equal(posts.length,beforePost);
      await page.click(action('create-cancel'));
      await wait('temporary');
      assert.deepEqual(await get(basketKey),previous);
      await picker();await select(first);await wait('saved');
      status=404;
      await adjust();await wait('missing');
      assert.equal(await get(activeKey),null);
      assert.equal((await get(basketKey))[milk],first.items[milk]+1);
      await snap('missing');
      status=0;
    }
    while(rows.length<100)rows.push(entry(rows.length===99?'X'.repeat(80):'List '+rows.length));
    await page.goto(base+'saved-baskets/');await page.fill('#saved-filter','XXXX');
    assert.equal(await page.locator('.saved-card:visible').count(),1);
    await snap('list');
    for(const n of [12,80]){
      await page.evaluate(({n,basketKey,activeKey})=>{
        localStorage.removeItem(activeKey);
        localStorage.setItem(basketKey,JSON.stringify(Object.fromEntries(Array.from({length:n},(_,i)=>[String(7290000000010+i),1]))));
      },{n,basketKey,activeKey});
      const delivery=Promise.withResolvers();
      await page.route('**/data/online-stores.json',async route=>{
        await delivery.promise;
        await route.fulfill({json:{stores:[]}});
      },{times:1});
      await page.goto(base+'basket/');await page.waitForSelector('.basket-action');
      assert.equal(await page.locator('#basket .basket-line').count(),n);
      const middle=await page.locator('.basket-line').nth(n/2).elementHandle();
      assert.match(await middle.innerText(),/טוענים מחירים|Loading prices/);
      delivery.resolve();
      await page.waitForFunction(()=>/אין מחיר באזור|No price in this area/.test(document.querySelector('.basket-line').innerText));
      assert.ok(await middle.evaluate(el=>el.isConnected),'area prices must not detach a row during scroll');
      await page.locator('.basket-line').nth(n/2).scrollIntoViewIfNeeded();
      assert.ok(await page.locator('.basket-action').evaluate(el=>{
        const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
      }),'reachable comparison button');
      await snap('long'+n);
      const last=page.locator('.basket-line [data-action=increase]').last();
      await last.focus();
      await last.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      assert.ok(await last.evaluate(el=>{
        const b=el.getBoundingClientRect();return el.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2));
      }),'last quantity button reachable');
      const y=await page.evaluate(()=>scrollY);
      await last.press('Enter');
      assert.ok(Math.abs(y-await page.evaluate(()=>scrollY))<80);
      assert.equal((await get(basketKey))[String(7290000000010+n-1)],2);
    }
    await context.close();
    console.log('Basket QA passed',lang,width);
  }
}finally{await browser?.close();previewServer.closeAllConnections();previewServer.close();}
