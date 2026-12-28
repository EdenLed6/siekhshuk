import test from 'node:test';
import {displayName} from '../dist/english-data.mjs';
import assert from 'node:assert/strict';
import {readFile, readdir} from 'node:fs/promises';

const root=new URL('../dist/',import.meta.url);
const page=path=>readFile(new URL(path,root),'utf8');

test('price coverage filter and its active chip name the selected area',async()=>{
  const app=await page('app.js');
  for(const [file,label] of [['index.html','מחירים באזור שנבחר'],['en/index.html','Prices in this area']]){
    const html=await page(file);
    assert.equal(html.match(/<label><input type="checkbox" id="local-only" aria-describedby="local-info">\s*([^<]+)<\/label>/)?.[1],label);
    assert.ok(app.split('\n').find(line=>line.includes("filters.push(['local'"))?.includes(label));
  }
});

function title(html) {
  return html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]||'';
}

test('both shopping entry points name the same project, set native document direction, and expose the language switch',async()=>{
  const [he,en]=await Promise.all([page('index.html'),page('en/index.html')]);
  assert.match(title(he),/שיקשוק/);
  assert.match(title(en),/ChicShuk/i);
  for(const [html,lang,dir] of [[he,'he','rtl'],[en,'en','ltr']]){
    const element=html.match(/<html\b[^>]*>/i)?.[0]||'';
    assert.ok(element.includes('lang="'+lang+'"')&&element.includes('dir="'+dir+'"'),element);
    assert.match(html,/id="language-switch"/);
    assert.doesNotMatch(html,/סל מקומי|Sal Mekomi/i);
  }
  const fields=[...en.matchAll(/(?:placeholder|aria-label)="([^"]+)"/g)].map(hit=>hit[1]);
  assert.ok(fields.length>5);
  assert.ok(fields.every(a=>!/[א-ת]/.test(a)||a.includes('עברית')),fields.join(' | '));
});

test('archived project material, design guide and credits retain their English counterparts',async()=>{
  const folders=await readdir(new URL('project/',root),{withFileTypes:true});
  const paths=['project/index.html','design-system/index.html','photo-credits/index.html',
    ...folders.filter(entry=>entry.isDirectory()).map(entry=>'project/'+entry.name+'/index.html')];
  for(const path of paths){
    const html=await page('en/'+path);
    const top=html.match(/<html\b[^>]*>/i)?.[0]||'';
    assert.match(top,/lang="en"/,path);
    assert.match(top,/dir="ltr"/,path);
    assert.match(title(html),/[a-zA-Z]/,path);
    assert.doesNotMatch(title(html),/[א-ת]|Sal Mekomi/i,path);
  }
});

test('storefront links to bilingual notices and never points customers at internal documents',async()=>{
  for (const prefix of ['', 'en/']) {
    const home=await page(prefix+'index.html');
    const footer=home.match(/<footer>[\s\S]*?<\/footer>/)[0];
    assert.doesNotMatch(home+await page('app.js'),/\/(?:en\/)?(?:project|design-system)\b|עדכוני הפרויקט|Project updates/i);
    assert.ok(home.match(/<nav class="shop-menu-panel"[\s\S]*?<\/nav>/)[0].includes('href="/'+prefix+'accessibility/"'));
    for (const name of ['privacy','terms','accessibility']) {
      assert.ok(footer.includes('href="/'+prefix+name+'/"'),name);
      const html=await page(prefix+name+'/index.html');
      assert.ok(html.includes('dir="'+(prefix?'ltr':'rtl')+'"'));
      assert.ok(html.includes('href="/'+(prefix?'':'en/')+name+'/"'));
      assert.doesNotMatch(html,/\/project|github|TODO|placeholder|@example\./i);
      assert.equal((html.match(/<h1>/g)||[]).length,1);
      const mailbox='chic.shuk.inquiries@gmail.com';
      assert.equal(html.split('href="mailto:'+mailbox+'"').length,2,name);
      assert.ok(html.includes('<bdi dir="ltr">'+mailbox+'</bdi>'),name);
      assert.ok(html.includes(prefix?'Contact ChicShuk':'יצירת קשר עם שיקשוק'),name);
      if(name==='accessibility') assert.ok(html.includes(prefix?'request an accommodation':'בקשת התאמה'));
      if(name==='privacy') for(const term of ['Cloudflare','OpenStreetMap','Google Maps',prefix?'correction':'תיקון',
        prefix?'Western Europe':'מערב אירופה',prefix?'Sign out and clear shopping data':'יציאה וניקוי נתוני הקנייה',
        prefix?'search term or its translation':'מונח החיפוש או תרגומו',
        prefix?'backups':'גיבוי']) assert.ok(html.includes(term),term);
    }
  }
});

test('both privacy pages explain sign-in expiry separately from database cleanup and inbox contact',async()=>{
  const auth=await readFile(new URL('../server/basket-auth.mjs',root),'utf8');
  const cookies=Array.from(auth.matchAll(/const \w+Cookie = '(__Host-[^']+)'/g),m=>m[1]);
  assert.equal(cookies.length,2);
  for (const prefix of ['', 'en/']) {
    const html=await page(prefix+'privacy/index.html');
    for(const part of [...cookies,prefix?'10 minutes':'10 דקות',prefix?'next sign-in':'התחברות הבאה',
      prefix?'analytics':'אנליטיקה',prefix?'email address and message':'כתובת המייל ותוכן הפנייה',
      prefix?'correction or deletion of inaccurate':'תיקון או מחיקה של מידע שאינו נכון']){
      assert.ok(html.includes(part),part);
    }
  }
});

test('terms distinguish guest and saved baskets, external purchases and price reports, in both languages',async()=>{
  for (const prefix of ['', 'en/']) {
    const html=await page(prefix+'terms/index.html');
    for(const part of ['Google','id="contact"',prefix?'automatically':'אוטומטית',prefix?'barcode':'ברקוד',
      prefix?'pay the retailer':'משלמים ישירות לחנות',prefix?'account':'חשבון']) {
      assert.ok(html.includes(part),part);
    }
  }
});

test('accessibility statements identify review scope, common map barrier and list alternative',async()=>{
  for (const prefix of ['', 'en/']) {
    const html=await page(prefix+'accessibility/index.html');
    for(const part of ['5568','AA',prefix?'screen reader':'קורא מסך',prefix?'zoom':'הגדלה',
      prefix?'store list':'רשימת החנויות'])assert.ok(html.includes(part),part);
  }
});

test('language selection keeps the current route, query, fragment and saved basket when redirecting',async()=>{
  const {runInNewContext}=await import('node:vm');
  const code=await page('language.js');
  const saved=new Map([['sal-katan:basket:v1','{"007":2}']]);
  const visit=href=>{
    let target;
    const localStorage={getItem:key=>saved.get(key)??null,setItem:(key,value)=>saved.set(key,value)};
    runInNewContext(code,{URL,localStorage,window:{location:{href,replace:value=>{target=new URL(value);}}}});
    return target;
  };
  let next=visit('https://shop.test/project/qa/?view=full&lang=en#cases');
  assert.equal(next.pathname,'/en/project/qa/');
  assert.equal(next.hash,'#cases');
  assert.equal(next.searchParams.get('view'),'full');
  assert.equal(visit(next.href),undefined,'redirect loops on the English route');
  assert.equal(visit('https://shop.test/').pathname,'/en/');
  next=visit('https://shop.test/en/project/qa/?lang=he#cases');
  assert.equal(next.pathname,'/project/qa/');
  assert.equal(next.hash,'#cases');
  assert.equal(visit(next.href),undefined,'redirect loops on the Hebrew route');
  assert.equal(visit('https://shop.test/'),undefined,'Hebrew selection must survive a return visit');
  assert.equal(saved.get('sal-katan:basket:v1'),'{"007":2}');
});


test('both storefronts explain the three shopping steps and disclose incomplete coverage',async()=>{
  for(const path of ['index.html','en/index.html']){
    const html=await page(path);
    const steps=html.match(/<ol class="shopping-steps">([\s\S]*?)<\/ol>/)?.[1]||'';
    assert.equal((steps.match(/<li>/g)||[]).length,3);
    const scope=html.match(/<p class="coverage-disclaimer">([^<]+)<\/p>/)?.[1];
    assert.equal(scope,path.startsWith('en/')?
      'Comparisons include only products and stores with published prices. Prices and availability may differ at checkout.':
      'ההשוואה כוללת רק מוצרים וסניפים עם מחירים שפורסמו. המחירים והזמינות עשויים להשתנות בקופה.');
    assert.doesNotMatch(html,/Not all stores or products are covered|לא כל החנויות והמוצרים מכוסים/);
  }
});
test('dietary descriptions translate without changing claims or numeric pack details',()=>{
  assert.equal(displayName('תות שדה כ-240 גרם'),'Strawberry approx. 240 g');
  assert.equal(displayName('תות שדה כ240 גרם'),'Strawberry approx. 240 g');
  assert.equal(displayName('נטול לקטוז'),'Lactose-free');
  assert.equal(displayName('נטולת לקטוז'),'Lactose-free');
  assert.equal(displayName('חלב נטול לקטוז 3%'),'Milk Lactose-free 3%');
  assert.equal(displayName('דל לקטוז'),'Low-lactose');
  assert.equal(displayName('נטול גלוטן'),'Gluten-free');
  assert.equal(displayName('נטול סוכר'),'Sugar-free');
  assert.equal(displayName('ללא תוספת סוכר'),'No added sugar');
});
