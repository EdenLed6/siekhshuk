// Tests the production event handlers with small DOM and network doubles. Layout is covered in shopper browser QA.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate, setTimeout as pause } from 'node:timers/promises';
import { readFile } from 'node:fs/promises';

class Surface {
  constructor() {
    this.listeners = new Map();this.dataset={};
    this.classList = { add(){}, remove(){}, toggle(){} };
    this.value = ''; this.innerHTML = ''; this.textContent = ''; this.isConnected = true; this.hidden = false;
  }
  addEventListener(type, fn) {
    this.listeners.set(type, [...(this.listeners.get(type) || []),fn]);
  }
  async emit(type,extra={}) {
    for (const fn of this.listeners.get(type) || []) await fn({target:this,preventDefault(){},...extra});
  }
  showModal(){ this.open = true; }
  after(node){ this.nextElementSibling = node; }
  close(){ this.open = false; }
  setAttribute(){}
  querySelectorAll(){ return []; }
  querySelector(key){return document.querySelector(key)}
  createElement(){const node=new Surface();node.isConnected=false;return node}
  get lastChild(){return this}
  get parentElement(){return this}
  append(...children){this.children=children}
  replaceChildren(...children){this.children=children}
  before(){}
  insertAdjacentHTML(){}
  insertAdjacentElement(){}
  removeAttribute(){}
  closest(){ return this; }
  focus(){}
  scrollIntoView(){}
}

let imports = 0;
const code='7290000066318', savedKey='sal-katan:area:v1', city='רמת גן';
const offerDay=new Date().toISOString().slice(0,10);
const otherCode='7290000000999';
function nearbyFixture(){
  const branches=['a','b','c'].map((id,i)=>({id,city:i===2?'חיפה':city,status:'physical',name:'חנות '+id,address:'רחוב א'}));
  const offer=(id,amount)=>[id,amount,offerDay,'https://example.org/source'];
  return {branches,localOffers:{stores:{
    a:[offer(code,725),offer(otherCode,475)],b:[offer(code,935)],c:[offer(code,115),offer(otherCode,1235)]
  }}};
}
async function mount(savedMode, onlineFails=false, settings={}) {
  const nodes = new Map();
  const get = key => {if(!nodes.has(key)) nodes.set(key,new Surface()); return nodes.get(key);};
  const doc = new Surface();
  doc.querySelector = get;
  globalThis.MutationObserver=class {observe(){}};
  doc.documentElement=get('html');
  Object.assign(globalThis,{window:globalThis,document:doc,location:new URL(settings.pageUrl||'https://qa.example/'),isSecureContext:true,HTMLDetailsElement:Surface});
  const saved = settings.saved||new Map([['sal-katan:basket:v1',JSON.stringify(settings.basket||{[code]:2})]]);
  if (savedMode) saved.set(savedKey,JSON.stringify(settings.savedArea||{city,mode:savedMode}));
  globalThis.localStorage={getItem:k=>saved.get(k) || null,setItem:(k,v)=>saved.set(k,v)};
  let gpsRequests = 0;
  Object.defineProperty(globalThis,'navigator',{configurable:true,value:{geolocation:{getCurrentPosition(ok,err){gpsRequests++;if (settings.gpsPoint) ok({coords:settings.gpsPoint});else err({code:settings.gpsError||1});}}}});
  if(settings.policyDenied)doc.permissionsPolicy={allowsFeature:()=>false};
  const calls=[];
  const localRequests=[];
  const product=settings.product||{id:code,name:'במבה QA',brand:'QA',category:'חטיפים',size:'80 גרם'};
  const physical={id:'phys',name:'סניף ידוע',chain:'רשת פיזית',city,address:'רחוב א',prices:{[code]:500},asOf:'2026-11-24',sourceUrl:'https://example.org/'};
  globalThis.fetch=async (raw,options={})=>{
    const url = new URL(String(raw),'https://qa.example/');
    if(url.pathname==='/data/local-offers.json'){
      localRequests.push([url.search,options.method||'GET',options.body]);
      if(settings.offerResponse)return settings.offerResponse(options);
      return Response.json(await (settings.localOffers||{stores:{}}));
    }
    if(url.pathname==='/data/catalog.json') return Response.json({stores:[physical],products:[product],asOf:'2026-11-24'});
    if(url.pathname==='/data/online-stores.json')return Response.json({stores:settings.onlineStores||[]});
    if(url.pathname==='/data/produce.json')return Response.json({products:settings.produce || []});
    if(url.pathname==='/data/price-ranges.json')return Response.json({stores:['qa|1|1','qa|1|2'],dates:[offerDay],rows:{
      [code]:[300,1500,2,0,0,1,0,1],[otherCode]:[420,1700,2,0,0,1,0,1]
    }});
    if(url.pathname==='/api/product-range')return Response.json({id:url.searchParams.get('id'),range:null});
    if(url.pathname==='/api/area-services')return Response.json({city,stores:[],kiosks:[],deliveryOptions:[]});
    if(url.pathname==='/data/branches.json')return Response.json({stores:settings.branches||[],offerRegions:settings.regions?.()});
    if(url.pathname==='/data/local-kiosks.json')return Response.json({stores:[]});
    if(url.pathname==='/data/product-identities.json')return Response.json(settings.identities||{rows:{}});
    if(url.pathname==='/data/assortment.json')return Response.json({rows:await (settings.assortmentRows || []),preserved:settings.preserved});
    if(url.pathname==='/api/products' && settings.productSearch)return Response.json(await settings.productSearch(url,options));
    if(url.pathname==='/data/localities.json'||url.pathname.startsWith('/data/places/')) return new Response(await readFile(new URL('../dist'+url.pathname,import.meta.url)));
    url.method=options.method||'GET';
    url.credentials=options.credentials;
    url.body=options.body;
    calls.push(url);
    if(url.pathname==='/api/basket'&&settings.branchRequest)return settings.branchRequest();
    if(url.pathname==='/api/online' && onlineFails) return Response.json({error:'upstream'},{status:503});
    const online = {...physical,id:'on',city,channel:'online',name:'ספק אונליין',chain:'רשת מקוונת',
      prices:{[code]:310},minimumAgorot:null,deliveryFeeAgorot:null};
    const records=url.pathname==='/api/basket'?settings.physicalResults:settings.onlineResults;
    const fixtures=records||[url.pathname==='/api/basket'?physical:online];
    return Response.json({results:fixtures.map(store=>({store})),totalStores:fixtures.length,asOf:physical.asOf,...(url.pathname==='/api/online'?settings.onlineMetadata:{})});
  };
  await import('../dist/app.js?qa='+(++imports));
  await setImmediate();
  return {get,doc,saved,calls,localRequests,gpsRequests:()=>gpsRequests};
}

test('Saved baskets show prior names and warn about disputed packages after the larger index loads',async()=>{
  const id='036000291452', missing='054881006972';
  const {get,doc,saved}=await mount('physical',false,{
    basket:{[id]:2,[missing]:1},
    assortmentRows:[[id,'אריזה חדשה','','2 קג','מזון']],
    preserved:[[[id,'אריזה מקורית','','1 קג','מזון'],'2026-12-01','changed'],
      [[missing,'אורז ישן','','','מזון'],'2026-12-01','missing']]
  });
  const body=get('#basket-body').innerHTML;
  assert.match(body,/אריזה מקורית/);
  assert.match(body,/אורז ישן/);
  assert.match(body,/פרטים קודמים/);
  assert.doesNotMatch(body,/אריזה חדשה/);
  assert.deepEqual(JSON.parse(saved.get('sal-katan:basket:v1')),{[id]:2,[missing]:1});
  await clickAction(doc,'product',{id});
  assert.match(get('#dialog-content').innerHTML,/יש לבדוק את המוצר והאריזה/);
  await get('#nav-compare').emit('click');
  assert.match(get('#comparison').innerHTML,/אריזה מקורית/);
});

test('בהפעלה ראשונה נדרשים אופן קנייה ויישוב. GPS מבקש אישור רק אחרי לחיצה ומאפשר הזנה ידנית בסירוב',async()=>{
  const requested=Promise.withResolvers();
  const {get,doc,saved,gpsRequests}=await mount(undefined,false,{
    offerResponse({headers}){
      requested.resolve(headers['X-Offer-Format']);
      return Response.json({stores:{}});
    }
  });
  assert.ok(!get('#dialog').open);
  await clickAction(doc,'area');
  assert.equal(get('#dialog').open,true);
  const html=get('#dialog-content').innerHTML;
  assert.notEqual(get('#dialog-content .dialog-header').nextElementSibling,get('#pwa-offer'));
  assert.deepEqual([...html.matchAll(/name="shop-mode" value="([^"]+)"/g)].map(x=>x[1]).sort(),['both','online','physical']);
  assert.match(html,/id="city"[^>]*required/);
  assert.equal(gpsRequests(),0);
  await doc.emit('click',{target:{closest:()=>({dataset:{action:'gps'}})}});
  await setImmediate();
  assert.equal(gpsRequests(),1);
  assert.match(get('#area-error').textContent,/ידנית/);
  await get('#city-form').emit('submit');
  assert.equal(saved.has(savedKey),false);
  get('#city').value=city;get('input[name="shop-mode"]:checked').value='both';
  await get('#city-form').emit('submit');
  assert.equal(get('#dialog').open,false);
  assert.deepEqual(JSON.parse(saved.get(savedKey)),{city,mode:'both'});
  // Finish the initial directory lookup before the next test installs its fetch double.
  assert.equal(await requested.promise,'groups-v1');
  assert.doesNotMatch(html,/כרטיס אשראי|מועדון/);
});

test('a price release during area loading refreshes the directory once and never loops',async()=>{
  const sid='qa|1|1',day=new Date().toISOString().slice(0,10);
  for(const available of [true,false]){
    let reads=0;
    const versions=[];
    const {get}=await mount('physical',false,{
      branches:[{id:sid,city,status:'physical',name:'חנות סמוכה',address:'רחוב א'}],
      regions(){return {revision:String(++reads).repeat(64),stores:{[sid]:0},sizes:[1],total:100};},
      offerResponse({headers}){
        versions.push(headers['X-Offer-Format']);
        if(reads===1||!available)return new Response(null,{status:409});
        return Response.json([{codes:[code],sources:['https://example.org/verified'],stores:{[sid]:[[day,0,[0],[325]]]}}]);
      }
    });
    assert.deepEqual(versions,['1','2'].map(key=>'regions-v1.'+key.repeat(64)+'.0'));
    assert.equal(reads,2);
    assert.equal(get('#local-only').disabled,!available);
  }
});

test('an incomplete online check cannot rule out a complete basket',async()=>{
  const {get}=await mount('online',false,{onlineResults:[],onlineMetadata:{truncated:true}});
  await get('#nav-compare').emit('click');
  assert.match(get('#online-results').innerHTML,/הבדיקה חלקית/);
  assert.doesNotMatch(get('#online-results').innerHTML,/אין תוצאת אונליין|אף הצעת אונליין/);
});

test('a selected city scopes both ends on cards, product details and basket lines',async()=>{
  const {get,doc}=await mount('physical',false,nearbyFixture());
  await clickAction(doc,'product',{id:code});
  for(const id of ['#cards','#dialog-content','#basket-body']){
    const html=get(id).innerHTML;
    assert.match(html,/data-low="725".*data-high="935"/s,id);
    assert.doesNotMatch(html,/data-(?:low|high)="(?:300|1500|115)"|מחיר שמור באזור|local-offer/,id);
  }
  assert.match(get('#dialog-content').innerHTML,/example.org\/source/);
  assert.doesNotMatch(get('#basket-body').innerHTML,/טווח ארצי|אומדן ארצי/);
});

test('a missing city price stays missing even when a valid national estimate exists',async()=>{
  const before=await mount();
  assert.match(before.get('#cards').innerHTML,/data-low="300".*data-high="1500"/s);
  const {get}=await mount('physical');
  assert.match(get('#cards').innerHTML,/אין מחיר באזור/);
  for(const id of ['#cards','#basket-body']){
    assert.doesNotMatch(get(id).innerHTML,/data-low="300"|data-high="1500"|טווח ארצי|אומדן ארצי/,id);
  }
});

test('a city switch replaces the card and basket range and discards a superseded response',async()=>{
  const first=Promise.withResolvers();
  const {branches,localOffers}=nearbyFixture();
  let requests=0;
  const {get,doc}=await mount('physical',false,{
    branches,offerResponse(){return ++requests===1?first.promise:Response.json(localOffers);}
  });
  assert.equal(requests,1);
  await clickAction(doc,'area');
  get('#city').value='חיפה';
  get('input[name="shop-mode"]:checked').value='physical';
  get('#physical-scope').value='city';
  await get('#city-form').emit('submit');
  await setImmediate();
  assert.equal(requests,2);
  first.resolve(Response.json(localOffers));
  await setImmediate();
  for(const id of ['#cards','#basket-body']){
    assert.match(get(id).innerHTML,/data-low="115"/,id);
    assert.doesNotMatch(get(id).innerHTML,/data-low="(?:725|300)"|data-high=/,id);
  }
});

test('delivery needs explicit coverage and contributes to both endpoints only in the selected channel',async()=>{
  const book=(id,place,amount)=>({chainId:'shop',subChainId:'0',storeId:id,name:'משלוחים',cities:[place],
    pricebookScope:'delivery',coverageUrl:'https://example.org/coverage',priceSourceUrl:'https://example.org/prices',
    asOf:offerDay,prices:{[code]:amount}});
  const settings={...nearbyFixture(),onlineStores:[book('1',city,650),book('2','חיפה',100),book('3','חיפה',3250)]};
  for(const [mode,low,high] of [['online',650,null],['physical',725,935],['both',650,935]]){
    const {get}=await mount(mode,false,settings);
    const html=get('#cards').innerHTML;
    assert.deepEqual([...html.matchAll(/data-low="(\d+)"/g)].map(m=>Number(m[1])),[low],mode);
    assert.deepEqual([...html.matchAll(/data-high="(\d+)"/g)].map(m=>Number(m[1])),high?[high]:[],mode);
    if(mode!=='physical')assert.match(html,/לפני משלוח/);
  }
});

test('price sort and ceiling use local minima even with the availability checkbox off',async()=>{
  const {get}=await mount('physical',false,{...nearbyFixture(),assortmentRows:[
    [otherCode,'במבה מתוקה','','25 גרם','חטיפים']
  ]});
  get('#search').value='ב';
  await get('#search').emit('input');
  assert.ok(!get('#local-only').checked);
  for(const [order,expected] of [['ascending',[475,725]],['descending',[725,475]]]){
    get('#catalog-sort').value=order;
    await get('#catalog-sort').emit('change');
    assert.deepEqual([...get('#cards').innerHTML.matchAll(/data-low="(\d+)"/g)].map(m=>Number(m[1])),expected);
  }
  get('#price-filter').value='500';
  await get('#price-filter').emit('change');
  assert.ok(!get('#cards').innerHTML.includes('data-id="'+code+'"'));
  assert.ok(get('#cards').innerHTML.includes('data-id="'+otherCode+'"'));
  assert.doesNotMatch(get('#cards').innerHTML,/data-high=/);
});

test('manual group includes local extremes across variants without using national or distant offers',async()=>{
  const {get}=await mount('physical',false,{...nearbyFixture(),assortmentRows:[
    [otherCode,'במבה QA','QA','80 גרם','חטיפים']
  ]});
  const html=get('#cards').innerHTML;
  assert.match(html,/data-range-group=/);
  assert.match(html,/data-low="475".*data-high="935"/s);
  assert.doesNotMatch(html,/data-(?:low|high)="(?:115|1235|300|1700)"/);
});

test('basket uses one complete dated branch estimate, drops it on failure and labels units',async()=>{
  const sid='qa|1|1',day=new Date().toISOString().slice(0,10);
  const {get}=await mount('physical',false,{
    branches:[{id:sid,city,status:'physical',name:'חנות סמוכה',address:'רחוב א'}],
    localOffers:{stores:{[sid]:[[code,325,day,'https://example.org/verified']]}},
    branchRequest:()=>new Response('',{status:503})
  });
  const body=get('#basket-body');
  assert.match(body.innerHTML,/מוצר אחד.*2 יחידות/);
  const cards=get('#cards').innerHTML;
  assert.equal(cards.match(/3[.,]25/g)?.length,1);
  assert.match(cards,/data-low="325"/);
  assert.doesNotMatch(cards,/data-high=|local-offer|חנות סמוכה|מחיר שמור באזור/);
  assert.match(body.innerHTML,/class="basket-line">.*3[.,]25.*חנות סמוכה.*<time/);
  assert.match(body.innerHTML,/6[.,]50/);
  assert.match(body.innerHTML,/example.org\/verified/);
  await get('#nav-compare').emit('click');
  assert.match(get('#comparison').innerHTML,/מוצר אחד.*2 יחידות/);
  assert.doesNotMatch(body.innerHTML,/example.org\/verified/);
});

test('a pending branch check shows a dated local estimate without a second request and clears it on failure',async()=>{
  const sid='qa|1|1',day=new Date().toISOString().slice(0,10);
  const started=Promise.withResolvers(),wait=Promise.withResolvers();
  const {get,calls}=await mount('physical',false,{
    branches:[{id:sid,city,status:'physical',name:'חנות סמוכה',address:'רחוב א'}],
    localOffers:{stores:{[sid]:[[code,325,day,'https://example.org/verified']]}},
    branchRequest(){started.resolve();return wait.promise;}
  });
  const panel=get('#physical-results');
  const comparison=get('#nav-compare').emit('click');
  await started.promise;
  await setImmediate();
  const pending=panel.innerHTML;
  wait.resolve(new Response('',{status:503}));
  await comparison;
  assert.equal(calls.length,1);
  assert.match(pending,/אומדן שמור/);
  assert.match(pending,/6[.,]50/);
  assert.match(pending,/https:\/\/example.org\/verified/);
  assert.match(pending,/חנות סמוכה/);
  assert.doesNotMatch(pending,/ranked-physical/);
  assert.match(panel.innerHTML,/לא הצלחנו לאמת/);
  assert.doesNotMatch(panel.innerHTML,/6[.,]50|אומדן שמור/);
});

test('an outage before the saved index loads cannot revive that quote in a subsequent comparison',async()=>{
  const sid='qa|1|1',day=new Date().toISOString().slice(0,10);
  const index=Promise.withResolvers(),started=Promise.withResolvers(),wait=Promise.withResolvers();
  let first=true;
  const {get}=await mount('physical',false,{
    branches:[{id:sid,city,status:'physical',name:'חנות סמוכה',address:'רחוב א'}],
    localOffers:index.promise,
    branchRequest(){
      if(first){first=false;return new Response('',{status:503});}
      started.resolve();return wait.promise;
    }
  });
  const panel=get('#physical-results');
  await get('#nav-compare').emit('click');
  const comparison=get('#nav-compare').emit('click');
  await started.promise;
  index.resolve({stores:{[sid]:[[code,325,day,'https://example.org/verified']]}});
  await setImmediate();
  const pending=panel.innerHTML;
  wait.resolve(Response.json({dataMode:'live',results:[]}));
  await comparison;
  assert.doesNotMatch(pending,/אומדן שמור|6[.,]50/);
  assert.doesNotMatch(panel.innerHTML,/אומדן שמור|6[.,]50/);
});

test('online comparison starts before resolving the branch location',async()=>{
  const {get,calls}=await mount('both');
  const comparison=get('#nav-compare').emit('click');
  const immediate=calls.map(url=>url.pathname);
  await comparison;
  assert.ok(immediate.includes('/api/online'));
  assert.equal(calls.filter(url=>url.pathname==='/api/basket').length,1);
});

function cityBasket(request,city){
  assert.equal(request.credentials,'omit');
  assert.equal(request.method,'POST');
  assert.equal(request.search,'');
  assert.deepEqual(JSON.parse(request.body),{city,items:{[code]:2}});
}

test('סניפים, אונליין וגם וגם פונים רק לערוצים שנבחרו, עם אותו סל ואותו יישוב',async()=>{
  for (const [mode, expected] of [['physical',['/api/basket']],['online',['/api/online']],['both',['/api/basket','/api/online']]]) {
    const {get,calls,gpsRequests,localRequests}=await mount(mode);
    assert.deepEqual(localRequests,mode==='online'?[]:[['','GET',undefined]]);
    assert.ok(!get('#dialog').open);
    await get('#nav-compare').emit('click');
    assert.deepEqual(calls.map(u=>u.pathname).sort(),expected);
    for(const request of calls)cityBasket(request,city);
    assert.equal(gpsRequests(),0);
    if(mode!=='online') assert.match(get('#physical-results').innerHTML,/סניף ידוע/);
    if(mode!=='physical') {
      assert.match(get('#online-results').innerHTML,/ספק אונליין/);
      assert.doesNotMatch(get('#online-results').innerHTML,/סה״כ כולל משלוח:/);
    }
    if(mode==='both') {
      assert.match(get('#comparison').innerHTML,/id="physical-results"/);
      assert.match(get('#comparison').innerHTML,/id="online-results"/);
      assert.doesNotMatch(get('#physical-results').innerHTML,/ספק אונליין/);
      assert.doesNotMatch(get('#online-results').innerHTML,/סניף ידוע/);
    }
  }
});

test('כשל אונליין במצב משולב אינו מוחק את מחירי הסניפים או משתמש במחירי סניפים בתור אונליין',async()=>{
  const {get}=await mount('both',true);
  await get('#nav-compare').emit('click');
  assert.match(get('#physical-results').innerHTML,/סניף ידוע/);
  assert.match(get('#online-results').innerHTML,/אינו זמין/);
  assert.doesNotMatch(get('#online-results').innerHTML,/סניף ידוע/);
});

test('סלים חלקיים מוסתרים בשני הערוצים, ופתיחת אפשרות הפיצול מגלה תכנית מלאה',async()=>{
  const other='7290000066134', basket={[code]:2,[other]:1};
  const std={chain:'רשת בדיקה',city,address:'רחוב א',asOf:'2026-11-24',lat:32.08,lon:34.81};
  const a={...std,id:'A',name:'חנות אלון',prices:{[code]:198}};
  const b={...std,id:'B',lat:32.081,name:'חנות רימון',prices:{[other]:310}};
  const {get}=await mount('both',false,{basket,physicalResults:[a,b],onlineResults:[{...a,channel:'online',name:'ספק חלקי נסתר'}]});
  await get('#nav-compare').emit('click');
  const physicalMarkup=get('#physical-results').innerHTML;
  assert.match(physicalMarkup,/<details class="comparison-secondary partial-offers"><summary>/);
  assert.doesNotMatch(physicalMarkup,/id="ranked-physical"/);
  assert.match(physicalMarkup,/חנות אלון/);
  const onlineMarkup=get('#online-results').innerHTML;
  assert.match(onlineMarkup,/<details class="comparison-secondary partial-offers"><summary>/);
  assert.match(onlineMarkup,/data-result-group="online-partial"/);
  assert.match(onlineMarkup,/ספק חלקי נסתר/);
  assert.doesNotMatch(onlineMarkup,/data-result-group="online-full"/);
  const unopened=get('#split-choice').innerHTML;
  assert.match(unopened,/data-split/);
  assert.doesNotMatch(unopened,/חנות אלון|חנות רימון/);
  const body=new Surface(), details=new Surface();
  details.open=true;details.matches=selector=>selector==='[data-split]';details.querySelector=()=>body;
  await get('#comparison').emit('toggle',{target:details});await setImmediate();
  assert.match(body.innerHTML,/חנות אלון/);
  assert.match(body.innerHTML,/חנות רימון/);
  assert.match(body.innerHTML,/7\.06/);
});

const clickAction=(doc,action,data={})=>doc.emit('click',{target:{closest:()=>({dataset:{action,...data}})}});

test('per-product swap consent survives undo and reload, and can be revoked without changing quantities',async()=>{
  const id='723098308338',other='7290001988114',key='swap:'+id+':eggs-l-12';
  const storage='sal-katan:basket:v1';
  const first=await mount('physical',false,{basket:{[id]:2,[other]:1}});
  assert.match(first.get('#basket-body').innerHTML,/data-action="allow-swap"/);
  assert.doesNotMatch(first.get('#basket-body').innerHTML,/ checked/);
  const change=(doc,checked)=>doc.emit('click',{target:{closest:()=>({dataset:{action:'allow-swap',id},checked})}});
  await change(first.doc,true);
  const expected={[key]:2,[other]:1};
  assert.deepEqual(JSON.parse(first.saved.get(storage)),expected);
  await clickAction(first.doc,'remove-item',{id});
  assert.deepEqual(JSON.parse(first.saved.get(storage)),{[other]:1});
  await clickAction(first.doc,'undo-remove');
  assert.deepEqual(JSON.parse(first.saved.get(storage)),expected);
  const store={id:'shop',name:'Test',city,chain:'QA',prices:{[key]:500,[other]:500},asOf:'2026-12-08',
    originalQuotes:{[key]:{amount:800,date:'2026-12-08'}},selectedSkus:{[key]:other}};
  const next=await mount('physical',false,{saved:first.saved,physicalResults:[store]});
  assert.match(next.get('#basket-body').innerHTML,/data-action="allow-swap"[^>]+ checked/);
  await next.get('#nav-compare').emit('click');
  assert.deepEqual(JSON.parse(next.calls.find(x=>x.pathname==='/api/basket').body).items,expected);
  const html=next.get('#physical-results').innerHTML;
  assert.match(html,/חיסכון במוצרים/);
  assert.match(html,/6\.00/);
  assert.match(html,/21\.00/);
  await next.get('#nav-basket').emit('click');
  await change(next.doc,false);
  assert.deepEqual(JSON.parse(first.saved.get(storage)),{[id]:2,[other]:1});
});

test('brand picker omits supplier and address records without dropping distinct SKUs',async()=>{
  const brands=['אופרה','אופרה בע"מ','היצרן: אופרה','דרך השוקולד 1, צפת 1340401','רחוב הדקל 3','מונדלז','מונדלייז','מונדלז אוקראינה'];
  const {get}=await mount('physical',false,{assortmentRows:brands.map((brand,i)=>[String(10000000+i),'ריבה '+i,brand,'','מזווה'])});
  get('#search').value='ריבה';
  await get('#search').emit('input');
  const picker=get('#brand-picker');picker.open=true;await picker.emit('toggle');
  const menu=get('#brand-picker-options');
  assert.equal(menu.innerHTML,'');
  assert.doesNotMatch(get('#cards').innerHTML,/1340401|רחוב|היצרן|בע&quot;מ|אופרה|מונדל/);
  for(const i of brands.keys())assert.match(get('#cards').innerHTML,new RegExp('data-id="'+(10000000+i)+'"'));
  get('#search').value='';
  await get('#search').emit('input');
});

test('partial groups prioritize coverage then store name instead of basket sum',async()=>{
  const other='7290000066134',basket={[code]:1,[other]:1,'7290004131074':1};
  const stores=['גימל','בית','אלף'].map((name,i)=>({id:name,name,city,prices:i?{[code]:i*500,[other]:700}:{[code]:100},asOf:'2026-11-24'}));
  const {get}=await mount('both',false,{basket,physicalResults:stores,onlineResults:stores.map(s=>({...s,channel:'online'}))});
  await get('#nav-compare').emit('click');
  for(const id of ['#physical-results','#online-results']){
    const body=get(id).innerHTML;
    assert.match(body,/אלף.*בית.*גימל/);
  }
});

test('the first area choice allows browsing, discloses storage and still requires an area to compare',async()=>{
  for(const lang of ['he','en']){
    const {doc,get,calls,gpsRequests}=await mount(null,false,{pageUrl:'https://qa.example/?lang='+lang});
    assert.ok(!get('#dialog').open);
    await clickAction(doc,'area');
    const html=get('#dialog-content').innerHTML;
    assert.match(html,/id="area-options"/);
    assert.ok(html.includes('href="'+(lang==='en'?'/en':'')+'/privacy/"'));
    get('#dialog').close();
    assert.equal(get('#dialog').open,false);
    await get('#nav-compare').emit('click');
    assert.equal(get('#dialog').open,true);
    assert.ok(!calls.some(url=>url.pathname==='/api/basket'));
    assert.equal(gpsRequests(),0);
  }
});

test('result counts wait for the local index and each national query',async()=>{
  const {promise,resolve}=Promise.withResolvers();
  const {get}=await mount('physical',false,{assortmentRows:promise,productSearch:()=>({products:[]})});
  assert.doesNotMatch(get('#result-count').textContent,/\d|אחת/);
  resolve([['9999999','לחם','מותג','','לחמים']]);
  await setImmediate();
  assert.match(get('#result-count').textContent,/2/);
  get('#search').value='XYZ-Q';
  await get('#search').emit('input');
  assert.doesNotMatch(get('#result-count').textContent,/\d/);
  get('#search').value='';
  await get('#search').emit('input');
  assert.match(get('#result-count').textContent,/2/);
});

test('city-only comparison labels the locality reference and distinguishes missing distances',async()=>{
  const store={chain:'רשת',city,prices:{[code]:500},asOf:'2026-11-24'};
  const {get,doc}=await mount('physical',false,{physicalResults:[
    {...store,id:'1',name:'mapped',lat:32.08,lon:34.81},{...store,id:'2',name:'unknown'}
  ]});
  const title=doc.title;
  await get('#nav-compare').emit('click');
  assert.match(get('#physical-results').innerHTML,/נקודת הייחוס המשוערת/);
  assert.match(get('#physical-results').innerHTML,/מרחק לא ידוע/);
  assert.notEqual(doc.title,title);
});

test('basket item has a dedicated remove action affecting only that product',async()=>{
  const {get,doc}=await mount('physical',false,{basket:{[code]:2,'7290000066134':1}});
  assert.match(get('#basket-body').innerHTML,/data-action="remove-item"/);
  await clickAction(doc,'remove-item',{id:code});
  assert.doesNotMatch(get('#basket-body').innerHTML,/במבה QA/);
  assert.match(get('#basket-body').innerHTML,/7290000066134/);
});
async function until(predicate) {
  for(let attempt=0;attempt<150;attempt++){if(predicate())return;await pause(10);}
  assert.fail('Asynchronous user-facing update never appeared');
}

test('מסלול GPS מאושר עם נקודה מוזרקת עובר דרך גבולות הלמ״ס, בחירת רדיוס ובקשת חנויות עם הקואורדינטות בפועל',async()=>{
  const device={latitude:32.07148,longitude:34.78005,accuracy:11};
  const {get,doc,calls,saved}=await mount(null,false,{gpsPoint:device});
  await clickAction(doc,'area');
  await clickAction(doc,'gps');
  await until(()=>get('#city').value.includes('תל אביב'));
  assert.match(get('#selection-info').textContent,/11/);
  get('#radius').value='2';get('#remember-precise').checked=true;get('input[name="shop-mode"]:checked').value='both';
  await get('#city-form').emit('submit');
  const pref=JSON.parse(saved.get(savedKey));
  assert.equal(pref.locationType,'gps');
  assert.deepEqual(pref.position,{lat:device.latitude,lon:device.longitude});
  assert.equal(pref.radiusKm,2);
  assert.equal(pref.useRadius,true);
  await get('#nav-compare').emit('click');
  const nearby=calls.find(u=>u.pathname==='/api/basket'&&u.method==='POST');
  assert.ok(nearby);
  const payload=JSON.parse(nearby.body);
  assert.deepEqual([payload.lat,payload.lon,payload.radiusKm],[device.latitude,device.longitude,2]);
  assert.equal(payload.items[code],2);
  const online=calls.find(u=>u.pathname==='/api/online');
  const deliveryPlace=JSON.parse(online.body);
  assert.ok(deliveryPlace.city.includes('תל אביב'));
  assert.deepEqual([deliveryPlace.lat,deliveryPlace.lon],[device.latitude,device.longitude]);
  assert.equal('radiusKm' in deliveryPlace,false);
});

test('מסגרת שחוסמת GPS אינה מזמנת את החיישן ומציעה קישור נפרד והזנת עיר מידית',async()=>{
  const {get,doc,gpsRequests,saved}=await mount(null,false,{policyDenied:true});
  await clickAction(doc,'area');
  await clickAction(doc,'gps');await setImmediate();
  assert.equal(gpsRequests(),0);
  assert.match(get('#area-error').textContent,/חלון/);
  assert.equal(get('#geo-new-tab').hidden,false);
  assert.equal(get('#place-type').value,'city');
  get('#city').value='חיפה';get('input[name="shop-mode"]:checked').value='physical';
  await get('#city-form').emit('submit');
  assert.deepEqual(JSON.parse(saved.get(savedKey)),{city:'חיפה',mode:'physical'});
});

test('כרטיסי המוצר והתוצרת מציגים רק איורים מקומיים גם כשמגיע קישור ישן לתמונה',async()=>{
  const fresh={id:'produce:orange',name:'תפוזים בתפזורת',category:'פירות וירקות',unit:'kg',kind:'weighed',
    image:'/assets/produce/orange.webp',imageCaption:'תיאור תמונה ישן'};
  const {get,doc,calls}=await mount('physical',false,{produce:[fresh]});
  const cards=get('#cards').innerHTML;
  assert.equal(calls.filter(url=>url.pathname.includes('photo')).length,0);
  assert.ok(cards.includes('data-id="'+code+'"'));
  assert.ok(cards.includes('data-art="orange"'));
  assert.equal(cards.match(/class="sku-art"/g)?.length,2);
  assert.equal(cards.match(/להמחשה בלבד/g)?.length,2);
  assert.ok(!cards.includes('<img'));
  await clickAction(doc,'product',{id:fresh.id});
  assert.match(get('#dialog-content').innerHTML,/תפוזים בתפזורת/);
  assert.doesNotMatch(get('#dialog-content').innerHTML,/תיאור תמונה ישן|צילום/);
});

test('בהשוואת אונליין בנקודה, מחיר זול מספק שעירו ידועה אינו מקבל הכרזה במקום הצעה עם פוליגון תקף',async()=>{
  const base={city,channel:'online',address:'',chain:'בדיקה',asOf:'2026-11-24',minimumAgorot:0,deliveryFeeAgorot:null};
  const l={...base,id:'local',name:'מכוסה בנקודה',coverageMatch:'published-area',prices:{[code]:600}};
  const other={...base,id:'pending',name:'עיר בלבד',coverageMatch:'city',prices:{[code]:100}};
  const savedArea={city,mode:'online',rememberPrecise:true,position:{lat:32.0858421,lon:34.8101425},useRadius:true,locationType:'pin',radiusKm:2,locationLabel:'נקודה במפה'};
  const {get}=await mount('online',false,{savedArea,onlineResults:[other,l]});
  await get('#nav-compare').emit('click');
  const contents=get('#online-results').innerHTML;
  assert.match(contents,/סלים שמחכים לאימות הכתובת/);
  const fullStart=contents.indexOf('data-result-group="online-full"');
  const pendingStart=contents.indexOf('data-result-group="online-address"');
  assert.ok(fullStart>=0&&pendingStart>fullStart);
  const full=contents.slice(fullStart,pendingStart),pending=contents.slice(pendingStart);
  assert.match(full,/מכוסה בנקודה/);
  assert.match(full,/12\.00/);
  assert.doesNotMatch(full,/עיר בלבד|(^|[^1-9])2\.00/);
  assert.match(pending,/עיר בלבד/);
  assert.match(pending,/(^|[^0-9])2\.00/);
  assert.doesNotMatch(pending,/מכוסה בנקודה/);
});

test('קישור ליד מחיר היחידה כולל את הברקוד, תת-הרשת, הסניף ותאריך רשומת המחיר המדויקת',async()=>{
  const milk='7290004131074';
  const branch={id:'shufersal:shufersal|7|380',name:'מרמורק',chain:'שופרסל',city:'תל אביב-יפו',
    address:'מרמורק 10',prices:{[milk]:735},priceDates:{[milk]:'2026-11-24'},asOf:'2026-11-22'};
  const {get}=await mount('physical',false,{basket:{[milk]:2},physicalResults:[branch]});
  await get('#nav-compare').emit('click');
  const resultId=get('#physical-results').innerHTML.match(/data-result="(\d+)"/)[1];
  const body=new Surface(),details=new Surface();body.childNodes=[];
  details.open=true;details.matches=()=>false;details.dataset.result=resultId;details.querySelector=()=>body;
  await get('#comparison').emit('toggle',{target:details});
  const recordUrl=body.innerHTML.match(/href="(https:\/\/www\.over\.org\.il\/api\/prices\/table\/prices_market[^"]+)"/)?.[1];
  assert.ok(recordUrl,body.innerHTML);
  const url=new URL(recordUrl.replaceAll('&amp;','&'));
  assert.deepEqual(['chain','sub_chain_id','store_id','item_code','date'].map(k=>url.searchParams.get(k)),
    ['shufersal:shufersal','7','380',milk,'2026-11-24']);
});

test('הזנת שם מושב בלבד מובילה להשוואת הסניפים הקרובים, ואינה משתמשת בנקודת הייחוס בתור כתובת למשלוח',async()=>{
  const {get,calls,saved,doc}=await mount();
  await clickAction(doc,'area');
  get('#city').value='נתיב העשרה';
  get('input[name="shop-mode"]:checked').value='both';
  await get('#city-form').emit('submit');
  const chosen=JSON.parse(saved.get(savedKey));
  assert.equal(chosen.physicalScope,'nearest');
  assert.equal(chosen.physicalPreference,'auto');
  assert.ok(chosen.settlementAnchor.lat>31.57&&chosen.settlementAnchor.lat<31.58);
  assert.equal(chosen.position,undefined);
  await get('#nav-compare').emit('click');
  const physical=calls.find(u=>u.pathname==='/api/basket'),online=calls.find(u=>u.pathname==='/api/online');
  const payload=JSON.parse(physical.body);
  assert.equal(payload.searchMode,'nearest');
  assert.equal(payload.radiusKm,undefined);
  assert.equal(payload.lat,chosen.settlementAnchor.lat);
  cityBasket(online,'נתיב העשרה');
});

test('בחירת סניפים בתוך המושב בלבד מכבדת את גבולות היישוב, ורדיוס של 50 ק״מ נשמר לבקשה נפרדת',async()=>{
  for(const mode of ['city','radius']){
    const {get,calls,doc}=await mount();
    await clickAction(doc,'area');
    get('#city').value='גן הדרום';
    get('input[name="shop-mode"]:checked').value='physical';
    get('#physical-scope').value=mode;
    get('#radius').value='50';
    await get('#city-form').emit('submit');
    await get('#nav-compare').emit('click');
    const req=calls.find(u=>u.pathname==='/api/basket');
    if(mode==='city'){
      cityBasket(req,'גן הדרום');
    }else{
      const body=JSON.parse(req.body);
      assert.equal(body.radiusKm,50);
      assert.equal(body.searchMode,undefined);
      assert.ok(body.lat>31.80&&body.lat<31.81);
    }
  }
});

test('מסנן פירות טריים נשאר פעיל כשמגיע משקה מהחיפוש הארצי, ומותג מצמצם רק את התוצאות המתאימות',async()=>{
  let finishSearch;
  const pending=new Promise(resolve=>{finishSearch=resolve;});
  const fresh={id:'produce:orange',name:'תפוזים בתפזורת',category:'פירות וירקות',size:'לפי ק״ג',unit:'kg',kind:'weighed'};
  const drink=['7290000000042','מיץ תפוזים 1 ליטר','מותג א','1 ליטר','משקאות'];
  const searches=[];
  const {get,doc}=await mount('physical',false,{produce:[fresh],assortmentRows:[drink],productSearch:(url,options)=>{
    searches.push([url.search,options.method,options.body]);
    return pending;
  }});
  get('#search').value='תפוז';await get('#search').emit('input');
  await clickAction(doc,'filter-intent',{intent:'fresh'});
  assert.match(get('#cards').innerHTML,/תפוזים בתפזורת/);
  assert.doesNotMatch(get('#cards').innerHTML,/מיץ תפוזים/);
  finishSearch({products:[{id:'7290000000001',name:'קריסטל מוגז תפוזים 2 ליטר פיקדון',category:'פירות וירקות',brand:'קריסטל',size:'2 ליטר'}],nextCursor:null});
  await pause(330);
  assert.deepEqual(searches,[['','POST',JSON.stringify({q:'תפוז'})]]);
  assert.match(get('#product-intents').innerHTML,/data-intent="fresh" aria-pressed="true"/);
  assert.doesNotMatch(get('#cards').innerHTML,/קריסטל/);
  await clickAction(doc,'filter-intent',{intent:'drinks'});
  assert.match(get('#cards').innerHTML,/קריסטל/);assert.match(get('#cards').innerHTML,/מיץ תפוזים/);
  const picker=get('#brand-picker');picker.open=true;await picker.emit('toggle');
  const brand=get('#brand-picker-options');
  assert.match(brand.innerHTML,/קריסטל/);
  await brand.emit('change',{target:{value:'0',checked:true}});
  assert.match(get('#cards').innerHTML,/קריסטל/);assert.doesNotMatch(get('#cards').innerHTML,/מיץ תפוזים/);
  await clickAction(doc,'reset-filters');assert.match(get('#cards').innerHTML,/מיץ תפוזים/);
});

test('delivery savings require full price coverage, a known fee, a met minimum and a covered point',async()=>{
  const id='723098308338',other='7290001988114',key='swap:'+id+':eggs-l-12';
  const store={id:'online',name:'Market',city,chain:'Market',channel:'online',coverageMatch:'published-area',
    prices:{[key]:500},asOf:'2026-12-08',deliveryFeeAgorot:1000,minimumAgorot:1000,
    originalQuotes:{[key]:{amount:800,date:'2026-12-08'}},selectedSkus:{[key]:other}};
  const results=async(overrides,basket={[key]:2})=>{
    const {get}=await mount('online',false,{basket,onlineResults:[{...store,...overrides}]});
    await get('#nav-compare').emit('click');
    return get('#online-results').innerHTML.replaceAll('\u200f','');
  };
  const complete=await results({});
  assert.match(complete,/חיסכון במוצרים 6\.00/);
  assert.match(complete,/סה״כ כולל משלוח: 20\.00/);
  const noFee=await results({deliveryFeeAgorot:null});
  assert.match(noFee,/דמי משלוח: לא ידועים/);
  assert.doesNotMatch(noFee,/חיסכון במוצרים|סה״כ כולל משלוח/);
  const address=await results({coverageMatch:null});
  assert.match(address,/נדרש אימות כתובת/);
  assert.doesNotMatch(address,/חיסכון במוצרים/);
  const minimum=await results({minimumAgorot:2500});
  assert.match(minimum,/15\.00/);
  assert.doesNotMatch(minimum,/חיסכון במוצרים|סה״כ כולל משלוח|סל מלא/);
  const partial=await results({},{[key]:2,[code]:1});
  assert.match(partial,/חסרים: במבה QA/);
  assert.doesNotMatch(partial,/חיסכון במוצרים|סה״כ כולל משלוח|online-full/);
});

test('late prices from the previous basket cannot replace an edited comparison',async()=>{
  const pending=Promise.withResolvers(),requested=Promise.withResolvers();
  let count=0;
  const response=name=>Response.json({results:[{store:{id:'test',name,city,prices:{[code]:300},asOf:'2026-12-08'}}]});
  const {doc,get}=await mount('physical',false,{branchRequest(){
    if(count++)return response('בדיקה חדשה');
    requested.resolve();
    return pending.promise;
  }});
  const original=get('#nav-compare').emit('click');
  await requested.promise;
  await get('#nav-basket').emit('click');
  await clickAction(doc,'add',{id:code});
  await get('#nav-compare').emit('click');
  pending.resolve(response('בדיקה ישנה'));
  await original;
  assert.match(get('#physical-results').innerHTML,/בדיקה חדשה/);
  assert.match(get('#physical-results').innerHTML,/9\.00/);
  assert.doesNotMatch(get('#physical-results').innerHTML,/בדיקה ישנה/);
});

test('online prompt follows the selected order site and cart and supports both clipboard paths',async()=>{
  const options={physicalResults:[],onlineResults:[{
    id:'online',channel:'online',name:'חנות א',orderUrl:'https://shop.example/a',prices:{[code]:400}}],
    onlineMetadata:{deliveryOptions:[{name:'חנות ב',orderUrl:'https://shop.example/b'}],references:[{name:'בירור בלבד',coverageUrl:'https://info.example/'}]}};
  const {doc,get}=await mount('both',false,options);
  const click=(action,data={})=>doc.emit('click',{target:{closest:()=>({dataset:{action,...data}})}});
  await get('#nav-compare').emit('click');
  const cards=get('#online-results').innerHTML;
  assert.equal((cards.match(/data-action="order-prompt"/g)||[]).length,2);
  assert.doesNotMatch(get('#physical-results').innerHTML,/data-action="order-prompt"/);
  await click('order-prompt',{store:'0'});
  const text=get('#order-prompt-text');
  assert.doesNotMatch(text.value,/shop\.example|Computer Use|4\.00 ₪/);
  assert.match(text.value,/במבה QA/);
  await click('assistant-prompt');
  assert.match(text.value,/shop\.example\/a/);
  assert.match(text.value,/במבה QA/);
  assert.match(text.value,/4\.00 ₪/);
  await click('order-prompt',{store:'1'});
  assert.doesNotMatch(text.value,/shop\.example|Computer Use|4\.00 ₪/);
  await click('assistant-prompt');
  assert.match(text.value,/shop\.example\/b/);
  assert.doesNotMatch(text.value,/shop\.example\/a|4\.00 ₪|info\.example/);
  let copied; navigator.clipboard={writeText:async value=>{copied=value;}};
  await click('copy-order-prompt');await setImmediate();
  assert.equal(copied,text.value);
  assert.match(get('#order-copy-status').textContent,/הועתק/);
  let selected=false;text.select=()=>{selected=true;};
  navigator.clipboard.writeText=async()=>{throw Error('blocked');};
  await click('copy-order-prompt');await setImmediate();
  assert.equal(selected,true);
  assert.match(get('#order-copy-status').textContent,/הטקסט סומן/);
});


const englishPage='https://qa.example/?lang=en';
const displayedText=markup=>markup.replace(/<[^>]*>/g,' ').replace(/&[^; ]+;/g,' ').trim();

test('English shopping preferences accept an English village name and compare the same basket in both channels',async()=>{
  const {get,calls,saved,doc}=await mount(null,false,{pageUrl:englishPage});
  await clickAction(doc,'area');
  const chooser=displayedText(get('#dialog-content').innerHTML).replaceAll('עברית','');
  assert.doesNotMatch(chooser,/[א-ת]/);
  assert.match(chooser,/online/i);
  get('#city').value='Netiv HaAsara';
  get('input[name="shop-mode"]:checked').value='both';
  await get('#city-form').emit('submit');
  const preference=JSON.parse(saved.get(savedKey));
  assert.equal(preference.city,'נתיב העשרה');
  assert.equal(preference.physicalScope,'nearest');
  await get('#nav-compare').emit('click');
  const physical=calls.find(request=>request.pathname==='/api/basket');
  assert.equal(JSON.parse(physical.body).items[code],2);
  const online=calls.find(request=>request.pathname==='/api/online');
  cityBasket(online,'נתיב העשרה');
  for(const panel of ['#physical-results','#online-results']){
    const text=displayedText(get(panel).innerHTML);
    assert.ok(text.length>50);
    assert.doesNotMatch(text,/[א-ת]/);
  }
});

test('switching between Hebrew and English preserves the cart and selected retailer prompt in the active language',async()=>{
  const milk='7290004131074',fruit='produce:orange',basket={[milk]:2,[fruit]:1};
  const setup={
    basket,
    product:{id:milk,name:'חלב טרי 3% מהדרין',brand:'תנובה',size:'1 ליטר',category:'חלב וביצים'},
    produce:[{id:fruit,name:'תפוזים בתפזורת',category:'פירות וירקות',size:'לפי ק״ג',unit:'kg',kind:'weighed'}],
    onlineResults:[{id:'online',name:'רמי לוי',channel:'online',orderUrl:'https://shop.example/order',
      prices:{[milk]:720,[fruit]:590},minimumAgorot:null,deliveryFeeAgorot:null}],
    savedArea:{city:'נתיב העשרה',mode:'online'}
  };
  const first=await mount('online',false,setup);
  assert.match(displayedText(first.get('#basket-body').innerHTML),/[א-ת]/);
  const en=await mount(null,false,{...setup,saved:first.saved,pageUrl:englishPage});
  assert.ok(!en.get('#dialog').open);
  assert.deepEqual(JSON.parse(en.saved.get('sal-katan:basket:v1')),basket);
  assert.doesNotMatch(displayedText(en.get('#basket-body').innerHTML),/[א-ת]/);
  await en.get('#nav-compare').emit('click');
  await clickAction(en.doc,'order-prompt',{store:'0'});
  const list=en.get('#order-prompt-text').value;
  assert.doesNotMatch(list,/Computer Use|https:|approval|delivery town/i);
  assert.match(list,/2 packs/);
  assert.match(list,/1 kg/);
  await clickAction(en.doc,'assistant-prompt');
  const prompt=en.get('#order-prompt-text').value;
  assert.ok(prompt.includes('https://shop.example/order'));
  assert.ok(prompt.includes(milk));
  assert.match(prompt,/2 (?:pack|unit)/i);
  assert.match(prompt,/1 (?:kg|kilo)/i);
  assert.match(prompt,/confirm|approval/i);
  assert.doesNotMatch(prompt,/[א-ת]/);
  const he=await mount(null,false,{...setup,saved:en.saved,pageUrl:'https://qa.example/?lang=he'});
  assert.match(displayedText(he.get('#basket-body').innerHTML),/[א-ת]/);
  assert.deepEqual(JSON.parse(he.saved.get('sal-katan:basket:v1')),basket);
});

test('catalog, basket and comparison are mutually exclusive on both storefronts; returning preserves quantities',async()=>{
  for(const pageUrl of ['https://qa.example/','https://qa.example/en/']){
    const {get,saved}=await mount('physical',false,{pageUrl});
    const view=(name)=>{
      assert.equal(get('#catalog').hidden,name!=='catalog');
      assert.equal(get('#basket').hidden,name!=='basket');
      assert.equal(get('#comparison').hidden,name!=='comparison');
      assert.equal(get('.hero').hidden,name!=='catalog');
      assert.equal(get('.workspace').hidden,name==='comparison');
    };
    view('catalog');
    await get('#nav-basket').emit('click');view('basket');
    assert.ok(!get('#dialog').open);
    await get('#nav-compare').emit('click');view('comparison');
    await get('#nav-basket').emit('click');view('basket');
    await get('#nav-catalog').emit('click');view('catalog');
    await get('#mobile-basket').emit('click');view('basket');
    assert.deepEqual(JSON.parse(saved.get('sal-katan:basket:v1')),{[code]:2});
  }
});

test('a saved basket deep link opens only the basket',async()=>{
  const {get}=await mount('physical',false,{pageUrl:'https://qa.example/#basket'});
  assert.equal(get('#basket').hidden,false);
  assert.equal(get('#catalog').hidden,true);
  assert.equal(get('#comparison').hidden,true);
});

test('comparison separates grocery offers from unrelated specialties and duplicate references',async()=>{
  const {get}=await mount('both',false,{
    physicalResults:[{id:'cerberus:paz_bo|1|100',chainId:'cerberus:paz_bo',name:'שם פנימי',chain:'פז קמעונאות ואנרגיה בע"מ',address:'רחוב בדיקה 1',prices:{[code]:400}}],
    onlineResults:[{id:'rami-checkout|online|1197',chain:'רמי לוי',name:'רמי לוי באינטרנט',channel:'online',orderUrl:'https://www.rami-levy.co.il/he/online/market',prices:{[code]:400}}],
    onlineMetadata:{deliveryOptions:[
      {id:'salsela',name:'הסלסילה שלי',category:'מגשי פירות',orderUrl:'https://salsela.co.il/',maximumDeliveryFeeAgorot:13700},
      {name:'רמי לוי באינטרנט',chain:'רמי לוי',orderUrl:'https://www.rami-levy.co.il/he/online/market/'},
      {name:'סופר נוסף',orderUrl:'https://other.example/shop'}
    ],references:[
      {name:'מרלוג אינטרנט',chain:'רמי לוי',orderUrl:'https://www.rami-levy.co.il/he/online/market'},
      {name:'מחסן פנימי',chain:'סופר נוסף',orderUrl:'https://other.example/shop'}
    ]}
  });
  await get('#nav-compare').emit('click');
  const physical=get('#physical-results').innerHTML,online=get('#online-results').innerHTML;
  assert.match(physical,/Yellow/);assert.match(physical,/חנות נוחות/);assert.doesNotMatch(physical,/פז קמעונאות|שם פנימי/);
  assert.doesNotMatch(online,/הסלסילה שלי|מרלוג אינטרנט|מחסן פנימי|137/);
  assert.equal((online.match(/<strong>סופר נוסף<\/strong>/g)||[]).length,1);
  assert.equal((online.match(/data-action="order-prompt"/g)||[]).length,2);
  assert.equal((online.match(/class="comparison-secondary online-reference"/g)||[]).length,1);
});


test('precise location is used in this visit but not persisted without opt-in',async()=>{
  const device={latitude:32.07148,longitude:34.78005,accuracy:11};
  const {get,doc,calls,saved}=await mount(null,false,{gpsPoint:device});
  await clickAction(doc,'area');
  await clickAction(doc,'gps');await until(()=>get('#city').value.includes('תל אביב'));
  get('#radius').value='2';get('input[name="shop-mode"]:checked').value='both';
  await get('#city-form').emit('submit');
  const pref=JSON.parse(saved.get(savedKey));assert.equal(pref.position,undefined);assert.equal(pref.locationLabel,undefined);assert.equal(pref.houseNumber,undefined);
  await get('#nav-compare').emit('click');
  const near=calls.find(u=>u.pathname==='/api/basket'&&u.method==='POST');
  assert.equal(JSON.parse(near.body).lat,device.latitude);
  await clickAction(doc,'forget-location');
  assert.equal(JSON.parse(saved.get(savedKey)).position,undefined);
  assert.deepEqual(JSON.parse(saved.get('sal-katan:basket:v1')),{[code]:2});
});

test('one-line address does not require a second city and switching methods clears obsolete fields',async()=>{
  const {get,doc}=await mount(null,false,{pageUrl:'https://qa.example/en/'});
  await clickAction(doc,'area');
  const type=get('#place-type');
  type.value='address';await type.emit('change');
  assert.equal(get('#city').required,false);
  assert.equal(get('#city-field').hidden,true);
  assert.equal(get('#full-address-field').hidden,false);
  await get('#separate-address').emit('click');
  assert.equal(get('#city-field').hidden,false);
  assert.equal(get('#full-address-field').hidden,true);
  get('#place-query').value='Marmorek';get('#house-number').value='10';
  type.value='neighborhood';await type.emit('change');
  assert.equal(get('#place-query').value,'');
  assert.equal(get('#house-number').value,'');
  assert.equal(get('#place-query-label').textContent,'Neighborhood or area name');
  type.value='pin';await type.emit('change');
  assert.equal(get('#city').required,false);
});

test('a unique exact address is previewed, never saved automatically, and can be restored after editing',async()=>{
  for(const [pageUrl,fullAddress,unknownAddress,expected] of [
    ['https://qa.example/','מרמורק 10, תל אביב','מרמורק 98864, תל אביב',/מרמורק 10/],
    ['https://qa.example/en/','10 Marmorek, Tel Aviv','98864 Marmorek, Tel Aviv',/Marmorek 10/]
  ]){
    const {get,doc,saved,calls}=await mount(null,false,{pageUrl});
    await clickAction(doc,'area');
    get('#place-type').value='address';
    await get('#place-type').emit('change');
    get('input[name="shop-mode"]:checked').value='physical';
    get('#full-address').value=fullAddress;
    await get('#full-address').emit('input');
    await get('#city-form').emit('submit');
    assert.equal(get('#place-results').innerHTML,'');
    assert.equal(saved.has(savedKey),false);
    assert.equal(get('#location-editor').hidden,true);
    assert.equal(get('#chosen-address-card').hidden,false);
    assert.match(get('#chosen-address-label').textContent,expected);

    await clickAction(doc,'edit-address');
    assert.equal(get('#location-editor').hidden,false);
    assert.equal(get('#cancel-address-edit').hidden,false);
    get('#full-address').value=unknownAddress;
    await get('#full-address').emit('input');
    await get('#city-form').emit('submit');
    assert.equal(get('#place-results').innerHTML,'');
    assert.equal(get('#chosen-address-card').hidden,true);
    assert.equal(saved.has(savedKey),false);
    assert.equal(calls.some(url=>url.pathname==='/api/geocode'),false);

    await clickAction(doc,'cancel-address-edit');
    assert.equal(get('#location-editor').hidden,true);
    assert.match(get('#chosen-address-label').textContent,expected);
    await get('#city-form').emit('submit');
    assert.equal(get('#dialog').open,false);
    assert.equal(JSON.parse(saved.get(savedKey)).position,undefined);
    assert.equal(JSON.parse(saved.get(savedKey)).houseNumber,undefined);
    await get('#nav-compare').emit('click');
    const request=calls.find(url=>url.pathname==='/api/basket'&&url.method==='POST');
    const nearby=JSON.parse(request.body);
    assert.ok(nearby.lat>32&&nearby.lat<33);
    assert.ok(nearby.lon>34&&nearby.lon<35);
  }
});
