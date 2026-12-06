import {loadPriceRanges,getSavedRange} from './price-ranges.mjs';
import {basketEstimate} from './estimates.mjs';
import {guideMarkup,merchantOptions} from './area-guide.mjs';
import {mappedBranches,nearestCount,radii} from './physical-scope.mjs';
import {compareBasket,selectStores,validItems,distanceKm} from './compare.mjs';
import {icon} from './icons.mjs';
import {facetCounts,indexItem,isIngredientSearch,productFacet,searchIndexed,skuIdentity} from './catalog-search.mjs';
import {onlineCosts} from './online.mjs';
import {orderLink,orderPrompt} from './order-prompt.mjs';
import {cityNames,geoFailureMessage,locateDevice,localityAnchor,localityCenter,searchPlaces,suggestLocality,validGeoPoint} from './location.mjs';
import {bestTwoStoresAsync} from './split.mjs';

const $ = selector => document.querySelector(selector);
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function safeUrl(value, local=false) {
  if (!value || typeof value !== 'string') return '';
  try {
    const url = new URL(value, location.href);
    return url.protocol === 'https:' || (local && url.origin === location.origin) ? url.href : '';
  } catch {return '';}
}
const isolatedDemo=window.parent!==window&&new URLSearchParams(location.search).get('demo')==='design';
function readSaved(key, fallback) {
  if(isolatedDemo)return fallback;
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
function save(key,value) { if(isolatedDemo)return;try {localStorage.setItem(key, JSON.stringify(value));} catch {} }
const basketKey='sal-katan:basket:v1', productKey='sal-katan:products:v1', areaKey='sal-katan:area:v1';
let basket=Object.fromEntries(validItems(readSaved(basketKey,{})));
const savedProducts=readSaved(productKey,[]);
const products=new Map((Array.isArray(savedProducts)?savedProducts:[]).filter(p=>p&&typeof p.id==='string').map(p=>[p.id,p]));
let catalog={products:[],stores:[]}, photos={}, area={city:'',mode:''}, category='', query='', limit=18;
let selectedIntent='',selectedBrand='',selectedSize='';
let networkProducts=[], searchState='idle', searchEpoch=0, searchTimer, searchController;
let extraCatalog=[], expandedDate='', expandedFailed=false, nextSearchCursor=null, lastSearchList=null, filteredSearchList=[];
let firstSetup=true;
let compareEpoch=0, comparisonOpen=false, comparisonTimer, currentDialog='';
let snapshotFailed=false, resultDetails=new Map(), pendingGroups=new Map(), noticeTimer;
const currencyFormatter=new Intl.NumberFormat('he-IL',{style:'currency',currency:'ILS',minimumFractionDigits:2});
const publishedDateFormatter=new Intl.DateTimeFormat('he-IL',{timeZone:'Asia/Jerusalem'});
const money = amount => currencyFormatter.format(amount/100);
const dateFmt = value => {
  if (!value) return 'מועד לא ידוע';
  const date = new Date(value); return Number.isNaN(date.valueOf()) ? 'מועד לא ידוע' : publishedDateFormatter.format(date);
};
const categoriesArt = [
  ['eggs',/ביצים|ביצה/,'#f7edd8'],['coffee',/קפה|תה\b|תה ירוק|חליט/,'#f2e5d9'],
  ['dairy',/חלב|גבינ|קוטג|חמאה|יוגורט|מעדן|שמנת|מחלבה/,'#e5efe7'],
  ['bakery',/לחם|מאפ|פיתות|לחמני|לחמי|חלה|חלה/,'#f5ebd4'],
  ['snacks',/חטיפ|ממתק|שוקולד|במבה|ביסלי|עוגי|מתוק/,'#f5e7d9'],
  ['drinks',/משקא|שתייה|משקה|מיץ|מיצים|קולה|מים מינרליים|מים מוגז/,'#e7edf4'],
  ['household',/ניקי|הבית|כביסה|כלים|טיפוח|סבון|היגיינה/,'#eee9f2'],
  ['pantry',/מזווה|יבש|אורז|פסטה|שמן|ספגטי|קטניות|קמח|שימור|מלח|סוכר|דגני|טונה/,'#f0ecd8']
];
function artFor(product){
  return categoriesArt.find(([,rule])=>rule.test(product.name||'')) ||
    categoriesArt.find(([,rule])=>rule.test(product.category||'')) || ['package',null,'#edf0e6'];
}
function sourceLink(url,text='למקור המחירים') {
  const safe=safeUrl(url);return safe ? '<a href="'+escapeHtml(safe)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(text)+'</a>' : '';
}
function physicalPoint(preference=area){return preference.position || preference.settlementAnchor || null;}
function storeScope(){
  const point=physicalPoint();
  // The small price snapshot alone cannot establish the nationally nearest branch identities.
  if(area.physicalScope==='nearest')return [];
  return selectStores(catalog.stores,point?{position:point,radiusKm:area.radiusKm}:{city:area.city});
}
function applyCityAnchor(target,anchor,requested){
  const mode=requested==='auto'?(anchor?.rural?'nearest':'city'):requested;
  if(mode==='city'){
    if(requested==='city')target.physicalScope='city';
    return true;
  }
  if(!anchor)return false;
  target.settlementAnchor={lat:anchor.lat,lon:anchor.lon,source:anchor.source,year:anchor.year};
  target.physicalScope=mode;
  if(requested==='auto')target.physicalPreference='auto';
  return true;
}

function readyArea(){return Boolean(area.mode&&(area.city||(area.useRadius&&area.position)));}
function areaName(){
  if(!readyArea())return 'העדפות קנייה';
  const place=[area.locationLabel,area.city].filter(Boolean).join(' · ');
  return place+' · '+(modeLabels[area.mode]||'בחירת אופן קנייה');
}
function cachedProduct(id){return products.get(id)||{id,name:id,category:'',size:'',brand:''};}
function detailsLine(product){return [...new Set([product.brand,product.size].filter(Boolean))].join(' · ');}
function snapshotDates(){
  if(!catalog.asOf)return '';
  return catalog.oldestAsOf&&catalog.oldestAsOf!==catalog.asOf ? dateFmt(catalog.oldestAsOf)+'–'+dateFmt(catalog.asOf) : dateFmt(catalog.asOf);
}
function unitsLabel(n){return n===1?'יחידה אחת':n+' יחידות';}
function quantities(){return validItems(basket).reduce((sum,[,count])=>sum+count,0);}
function basketQuantityLabel(){
  let packages=0,kilograms=0;
  for(const [id,qty] of validItems(basket)) {
    if(weighedItem(id))kilograms+=qty;
    else packages+=qty;
  }
  if(!kilograms)return unitsLabel(packages);
  return [packages?unitsLabel(packages):'',kilograms+' ק״ג'].filter(Boolean).join(' + ');
}
function stepper(id, quantity, name){
  const key=escapeHtml(id), label=escapeHtml(name), step=weighedItem(id)?'ק״ג':'יחידה';
  return '<div class="stepper" dir="ltr"><button data-action="decrease" data-id="'+key+'" aria-label="הפחתת '+step+' של '+label+'">'+icon('minus')+'</button><span>'+quantity+(weighedItem(id)?' ק״ג':'')+'</span><button data-action="increase" data-id="'+key+'" aria-label="הוספת '+step+' של '+label+'">'+icon('plus')+'</button></div>';
}
function rememberBasket(){
  save(basketKey,basket);
  save(productKey,validItems(basket).map(([id])=>cachedProduct(id)));
}
function showNotice(message){
  const el=$('#notice');el.textContent=message;el.hidden=false;
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{el.hidden=true;},5500);
}
function updateQuantity(id,delta){
  if (!id) return;
  const count=(basket[id]||0)+delta;
  if (count>999) {showNotice('אפשר להוסיף עד 999 יחידות מאותו מוצר.');return;}
  if(delta>0&&!basket[id]&&validItems(basket).length>=80){showNotice('אפשר להשוות עד 80 מוצרים שונים בסל.');return;}
  if (count>0) basket[id]=count; else delete basket[id];
  rememberBasket();
  const focused=document.activeElement, parentScope=focused?.closest('dialog,.catalog,.basket');
  const oldAction=focused?.dataset?.action;
  renderCatalog();renderBasket();
  if(currentDialog==='basket')showBasketDialog(false);
  if(currentDialog==='product')showProduct(id,false);
  if(parentScope && oldAction){
    const match=[...parentScope.querySelectorAll('[data-id]')].find(btn=>btn.dataset.id===id &&
      (btn.dataset.action===oldAction || (oldAction==='add'&&btn.dataset.action==='increase') || (!count&&btn.dataset.action==='add')));
    match?.focus({preventScroll:true});
  }
  $('#announcer').textContent=cachedProduct(id).name+' · '+(count?(weighedItem(id)?count+' ק״ג':unitsLabel(count))+' בסל':'הוסר מהסל');
  if(comparisonOpen) scheduleRecompare();
}
const fetchedRanges=new Map();
const pendingRanges=new Map();
const rangeJobs=new Set();
let rangeIndexReady=false, rangeObserver, rangeWorkers=0, openProductId='';
const weighedItem=id=>id.startsWith('produce:');
const rangeFor=id=>fetchedRanges.get(id) || getSavedRange(id);
function amountRange(low,high) {
  return low===high?money(low):money(low)+'–'+money(high);
}
function rangeLabel(id) {
  const r=rangeFor(id);
  if(!r) return rangeIndexReady?(fetchedRanges.has(id)?'טרם פורסם אומדן':'בודקים מחירים…'):'טוענים אומדן…';
  const scope=r.channel==='online'?'מחיר אונליין לפני משלוח':r.branchCount===1?'מחיר מדווח בסניף אחד':r.minAgorot===r.maxAgorot?'מחיר אחיד במדגם':'טווח ארצי משוער';
  return '<small>'+scope+(r.unit==='kg'?' לק״ג':' לאריזה')+'</small><strong><bdi>'+amountRange(r.minAgorot,r.maxAgorot)+'</bdi></strong>';
}
function estimateDetails(id) {
  const r=rangeFor(id);
  if(!r)return '<p class="product-estimate" data-range-id="'+escapeHtml(id)+'">'+rangeLabel(id)+'</p>';
  const dates=r.asOf===r.latestAsOf?dateFmt(r.asOf):dateFmt(r.asOf)+'–'+dateFmt(r.latestAsOf);
  const proofs=r.maxSourceUrl&&r.sourceUrl!==r.maxSourceUrl?sourceLink(r.sourceUrl,'מקור המחיר הנמוך')+' · '+sourceLink(r.maxSourceUrl,'מקור המחיר הגבוה'):sourceLink(r.sourceUrl,'מקור המחיר');
  return '<section class="product-estimate"><h3>'+rangeLabel(id)+'</h3><p>'+escapeHtml(r.scope)+' · '+(r.branchCount===1?'מקור אחד':r.branchCount+' סניפים')+' · '+dates+'</p>'+proofs+'</section>';
}
function requestRange(id) {
  if(rangeFor(id)||fetchedRanges.has(id)||pendingRanges.has(id))return pendingRanges.get(id);
  const job=(async()=>{
    try {
      const response=await fetch('/api/product-range?'+new URLSearchParams({id}),{signal:AbortSignal.timeout(15000)});
      const r=response.ok?await response.json():null;
      if(r?.id===id&&r.minAgorot>0&&r.maxAgorot>=r.minAgorot)fetchedRanges.set(id,r);
      else if(response.ok)fetchedRanges.set(id,null);
      for(const el of document.querySelectorAll('[data-range-id]'))if(el.dataset.rangeId===id)el.innerHTML=fetchedRanges.has(id)?rangeLabel(id):'אומדן אינו זמין כרגע';
      if(basket[id])renderBasket();
      if(currentDialog==='product'&&openProductId===id&&rangeFor(id))showProduct(id,false);
    }catch{for(const el of document.querySelectorAll('[data-range-id]'))if(el.dataset.rangeId===id)el.textContent='אומדן אינו זמין כרגע';}
    finally {pendingRanges.delete(id);}
  })();
  pendingRanges.set(id,job);
  return job;
}
function observePriceCards(){
  if(!rangeIndexReady||typeof IntersectionObserver==='undefined')return;
  rangeObserver?.disconnect();
  rangeJobs.clear();
  rangeObserver=new IntersectionObserver(entries=>{
    for(const e of entries) {
      const id=e.target.dataset.rangeId;
      if(e.isIntersecting&&!rangeFor(id)&&!fetchedRanges.has(id)){rangeJobs.add(id);rangeObserver.unobserve(e.target);}
      else if(!e.isIntersecting)rangeJobs.delete(id);
    }
    runRangeJobs();
  },{rootMargin:'80px'});
  for(const el of document.querySelectorAll('#cards [data-range-id]'))if(!rangeFor(el.dataset.rangeId))rangeObserver.observe(el);
}
function runRangeJobs(){
  while(rangeJobs.size&&rangeWorkers<3){
    const id=rangeJobs.values().next().value;rangeJobs.delete(id);rangeWorkers++;
    Promise.resolve(requestRange(id)).finally(()=>{rangeWorkers--;runRangeJobs();});
  }
}
function estimateBasket(items){
  if(!items.length)return '';
  const result=basketEstimate(items,rangeFor);
  if(!result.count)return '<p class="basket-estimate muted">עדיין אין אומדן לסל.</p>';
  const title=result.complete?'אומדן הסל לפני השוואה':'אומדן ל־'+result.count+' מתוך '+items.length+' מוצרים';
  const online=items.some(([id])=>rangeFor(id)?.channel==='online');
  const origin=online?'כולל פריטים עם אומדן ממחירון אונליין, לפני משלוח.':'לפי טווחי המחיר של המוצרים, לפני משלוח.';
  return '<div class="basket-estimate"><span>'+title+'</span><strong><bdi>'+amountRange(result.low,result.high)+'</bdi></strong><small>'+origin+'</small></div>';
}
let guideEpoch=0;
let currentGuide=null;
async function refreshGuide(){
  const node=$('#area-guide');if(!node)return;
  const epoch=++guideEpoch;
  currentGuide=null;node.hidden=true;
  if(!readyArea())return;
  const precise=area.locationType&&area.locationType!=='city'&&area.position;
  try{
    const response=await fetch('/api/area-services',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({city:area.city,...(precise?{lat:precise.lat,lon:precise.lon}:{})})});
    if(!response.ok)return;
    const data=await response.json();
    if(epoch!==guideEpoch)return;
    currentGuide=data;
    node.innerHTML=guideMarkup(data,area.mode,escapeHtml,sourceLink,money);node.hidden=!node.innerHTML;
  }catch{}
}
function buildCard(product){
  const id=String(product.id), name=escapeHtml(product.name || id), escaped=escapeHtml(id);
  const [art,,bg]=artFor(product);
  const photo=safeUrl(photos[id] || product.image || (product.unit==='kg'?'':'/api/photo?'+new URLSearchParams({barcode:id})),true);
  const image=photo?'<img class="pack" loading="lazy" decoding="async" data-sku="'+escaped+'" src="'+escapeHtml(photo)+'" alt="">':icon('package')+'<span class="art-label">צילום המוצר חסר</span>';
  const price='<span class="price-from estimated-range" data-range-id="'+escaped+'">'+rangeLabel(id)+'</span>';
  return '<article class="product"><button class="product-art" style="--art-bg:'+bg+'" data-action="product" data-id="'+escaped+'" aria-label="פרטים על '+name+'">'+image+(photo && product.imageCaption?'<small class="produce-caption">צילום להמחשה</small>':'')+'</button><div class="product-info"><button class="product-name" data-action="product" data-id="'+escaped+'">'+name+'</button><p class="product-meta">'+escapeHtml(product.size?detailsLine(product):[product.brand,'ברקוד '+id].filter(Boolean).join(' · '))+'</p><div class="product-actions">'+price+(basket[id]?stepper(id,basket[id],product.name):'<button class="add" data-action="add" data-id="'+escaped+'" aria-label="הוספת '+name+' לסל">'+icon('plus')+'</button>')+'</div></div></article>';
}
function listProducts(){
  if(!lastSearchList) {
    lastSearchList=searchIndexed(extraCatalog.length?extraCatalog:catalog.products,networkProducts,query);

  }
  return lastSearchList;
}
const intentLabels={fresh:'פירות וירקות טריים',drinks:'מיצים ומשקאות',other:'מוצרים אחרים'};
function filterOptions(node,items,field,selected,all) {
  const values=[...new Set(items.map(p=>p[field]).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'he',{numeric:true}));
  if(!values.includes(selected))selected='';
  node.innerHTML='<option value="">'+all+'</option>'+values.map(v=>'<option value="'+escapeHtml(v)+'"'+(v===selected?' selected':'')+'>'+escapeHtml(v)+'</option>').join('');
  node.value=selected;node.disabled=!values.length;
  return selected;
}
function renderCatalog(){
  const base=listProducts();
  const hasIntent=Boolean(query && isIngredientSearch(query));
  const counts=hasIntent?facetCounts(base):{};
  const kinds=Object.keys(intentLabels).filter(k=>counts[k]);
  if(!kinds.includes(selectedIntent))selectedIntent='';
  const intents=$('#product-intents');
  intents.hidden=!hasIntent || kinds.length<2;
  intents.innerHTML=intents.hidden?'':['',...kinds].map(k=>'<button type="button" class="intent-choice" data-action="filter-intent" data-intent="'+k+'" aria-pressed="'+(selectedIntent===k)+'">'+(intentLabels[k]||'כל הסוגים')+' <span>'+Number(k?counts[k]:base.length).toLocaleString('he-IL')+'</span></button>').join('');
  const group=selectedIntent?base.filter(p=>productFacet(p)===selectedIntent):base;
  const cats=[...new Set(group.map(p=>p.category).filter(Boolean))];
  if(category&&!cats.includes(category))category='';
  $('#categories').innerHTML=['',...cats].map(cat=>'<button class="chip" aria-pressed="'+(category===cat)+'" data-action="category" data-category="'+escapeHtml(cat)+'">'+icon(cat?artFor({category:cat})[0]:'grid')+escapeHtml(cat||'הכול')+'</button>').join('');
  const department=category?group.filter(p=>p.category===category):group;
  $('#product-filters').hidden=!query || !department.length;
  if(query){
    selectedBrand=filterOptions($('#brand-filter'),department,'brand',selectedBrand,'כל המותגים');
    const brands=selectedBrand?department.filter(p=>p.brand===selectedBrand):department;
    selectedSize=filterOptions($('#size-filter'),brands,'size',selectedSize,'כל הגדלים');
    filteredSearchList=selectedSize?brands.filter(p=>p.size===selectedSize):brands;
  }else filteredSearchList=department;
  $('#reset-product-filters').hidden=!selectedBrand && !selectedSize;
  const size=filteredSearchList.length;
  $('#result-count').textContent=size===1?'מוצר אחד':size.toLocaleString('he-IL')+' מוצרים';
  $('#catalog-title').textContent=query?'תוצאות החיפוש':'קטלוג המוצרים';
  let status;
  if(searchState==='loading')status='מחפשים גם במאגר הארצי…';
  else if(searchState==='error')status='המקור הארצי אינו זמין. מוצגים המוצרים שנמצאו עד כה.';
  else if(query&&searchState==='done')status='תוצאות מהקטלוג ומהמחירונים הארציים. ניתן לחפש גם באמצעות הברקוד המלא.';
  else if(expandedDate)status='מוצרים לפי ברקוד ופירות וירקות לפי ק״ג · הקטלוג עודכן ב־'+dateFmt(expandedDate)+'. המחיר נבדק לפי הסניף והסל.';
  else if(snapshotFailed)status='הקטלוג השמור אינו זמין. אפשר לחפש במאגר הארצי.';
  else if(expandedFailed)status='הקטלוג המורחב לא נטען. מוצגים מוצרי הפתיחה. אפשר לחפש גם במאגר הארצי.';
  else status=catalog.products.length?'מוצרים לפי ברקוד ופירות וירקות לפי ק״ג. הסכום הסופי מוצג בהשוואת הסל.':'';
  $('#catalog-status').textContent=status;
  const emptyTitle=searchState==='loading'?'מחפשים מוצרים…':searchState==='error'?'החיפוש הארצי לא הושלם':'לא נמצאו מוצרים';
  const emptyAction=searchState==='error'?'<button data-action="retry-search">ניסיון חוזר</button>':query?'<button data-action="clear-search">חזרה לקטלוג</button>':'';
  $('#cards').innerHTML=size?filteredSearchList.slice(0,limit).map(buildCard).join('') : '<div class="empty-search">'+icon('search')+'<h3>'+emptyTitle+'</h3><p>אפשר לנסות שם מותג, מילים אחרות או ברקוד מדויק.</p>'+emptyAction+'</div>';
  observePriceCards();
  $('#cards').setAttribute('aria-busy',String(searchState==='loading'));
  const more=$('#load-more');
  more.hidden=size<=limit&&(category!==''||selectedBrand||selectedSize||selectedIntent||nextSearchCursor===null);
  more.disabled=searchState==='loading'&&size<=limit;
  $('#search-clear').hidden=!query;
}
async function loadSearchPage(epoch,cursor){
  const controller=new AbortController();searchController=controller;
  const timer=setTimeout(()=>controller.abort(),22000);
  const params=new URLSearchParams({q:query});
  if(cursor!==null)params.set('cursor',cursor);
  try{
    const resp=await fetch('/api/products?'+params,{signal:controller.signal});
    if(!resp.ok)throw Error();
    const data=await resp.json();
    if(!Array.isArray(data.products))throw Error();
    if(epoch!==searchEpoch)return;
    const seen=new Set(networkProducts.map(p=>skuIdentity(p.id)));
    for(const product of data.products){
      if(!product?.id||!product.name)continue;
      const key=skuIdentity(product.id);
      if(seen.has(key))continue;
      seen.add(key);
      const p=indexItem({...product,id:String(product.id)});
      networkProducts.push(p);
      if(!products.has(p.id))products.set(p.id,p);
    }
    nextSearchCursor=data.nextCursor??null;
    searchState='done';lastSearchList=null;
  }catch{if(epoch===searchEpoch)searchState='error';}
  finally{clearTimeout(timer);if(epoch===searchEpoch)renderCatalog();}
}
function runSearch(){
  query=$('#search').value.trim();category='';selectedIntent='';selectedBrand='';selectedSize='';limit=18;networkProducts=[];lastSearchList=null;nextSearchCursor=null;searchState='idle';
  clearTimeout(searchTimer);searchController?.abort();
  const epoch=++searchEpoch;
  if(query.length>=2){searchState='loading';searchTimer=setTimeout(()=>loadSearchPage(epoch,null),280);}
  renderCatalog();
}
function showMoreProducts(){
  limit+=18;
  if(!category && !selectedBrand && !selectedSize && !selectedIntent && nextSearchCursor!==null && filteredSearchList.length<limit && searchState!=='loading'){
    searchState='loading';loadSearchPage(searchEpoch,nextSearchCursor);
  }
  renderCatalog();
}
function clearSearch(){
  $('#search').value='';runSearch();$('#search').focus({preventScroll:true});
}
function basketContent(){
  const items=validItems(basket);
  const body=items.length?'<div class="basket-items">'+items.map(([id,qty])=>{
    const p=cachedProduct(id);
    return '<div class="basket-line"><div><strong>'+escapeHtml(p.name)+'</strong><span class="unit">'+escapeHtml(detailsLine(p)||id)+'</span></div>'+stepper(id,qty,p.name)+'</div>';
  }).join('')+'</div>' : '<div class="empty-basket"><div class="basket-art">'+icon('basket')+'</div><h3>הסל עדיין ריק</h3><p>לחיצה על הפלוס ליד מוצר תוסיף אותו לסל שלך.</p></div>';
  return body+estimateBasket(items)+'<div class="basket-bottom"><button class="primary wide basket-action" data-action="compare" '+(!items.length?'disabled':'')+'>'+icon('scale')+' השוואת מחירי הסל</button><button class="location-link" data-action="area">'+icon('map-pin')+escapeHtml(areaName())+'</button></div>';
}
function renderBasket(){
  const qty=quantities();
  $('#basket-count').textContent=qty;$('#nav-count').textContent=qty;
  $('#nav-basket').setAttribute('aria-label','פתיחת סל הקניות, '+basketQuantityLabel());
  $('#basket-body').innerHTML=basketContent();
  $('#mobile-count').textContent='הסל שלי · '+basketQuantityLabel();
  $('#mobile-basket').hidden=!qty;
  $('#area-label').innerHTML=readyArea()?'<span class="selected-city">'+escapeHtml(area.locationLabel || area.city)+'</span><span class="selected-mode"> · '+escapeHtml(area.mode==='both'?'גם וגם':modeLabels[area.mode]||'בחירה')+'</span>':'העדפות קנייה';
  const preferenceButton=$('.area-button');
  preferenceButton.setAttribute('aria-label','בחירת מיקום ואופן הקנייה, '+areaName());
  preferenceButton.title=areaName();
}
function showDialog(type,title,content,open=true){
  const dialog=$('#dialog');
  currentDialog=type;dialog.classList.toggle('sheet',type==='basket');
  $('#dialog-content').innerHTML='<div class="dialog-header"><h2 id="dialog-title">'+escapeHtml(title)+'</h2><button class="close" data-action="close" aria-label="סגירה">'+icon('x')+'</button></div>'+content;
  if(open&&!dialog.open)dialog.showModal();
}
const orderStores=new Map();
function orderButton(store) {
  if(!orderLink(store.orderUrl))return '';
  const key=String(orderStores.size);
  orderStores.set(key,store);
  return '<button type="button" class="secondary order-prompt-button" data-action="order-prompt" data-store="'+key+'" aria-label="'+escapeHtml('הכנת פרומפט להזמנה בחנות '+(store.name||store.chain||'חנות'))+'">הכנת פרומפט להזמנה</button>';
}
function showOrderPrompt(key) {
  const store=orderStores.get(key);
  if(!store||area.mode==='physical')return;
  const text=orderPrompt(store,area.city,basket,cachedProduct);
  if(!text)return;
  showDialog('order-prompt','הזמנה בחנות '+(store.name||store.chain||'חנות'),'<p class="source-p">הדביקו את ההנחיות בצ׳אט עם שליטה בדפדפן. הצ׳אט ירכיב את הסל ויבקש אישור לפני ביצוע ההזמנה.</p>'+
    '<label for="order-prompt-text">הפרומפט לסל שלך</label><textarea id="order-prompt-text" class="order-prompt-text" rows="8" readonly dir="rtl"></textarea>'+
    '<button type="button" class="primary" data-action="copy-order-prompt">העתקת הפרומפט</button><p id="order-copy-status" role="status" aria-live="polite"></p>');
  $('#order-prompt-text').value=text;
}
async function copyOrderPrompt() {
  const field=$('#order-prompt-text'), status=$('#order-copy-status');
  if(!field||!status)return;
  try{
    await navigator.clipboard.writeText(field.value);
    status.textContent='הפרומפט הועתק. אפשר להדביק אותו בצ׳אט.';
  }catch{
    field.focus();field.select();
    status.textContent='הטקסט סומן. בחרו ״העתקה״ בתפריט או לחצו Ctrl+C או ⌘C.';
  }
}
function showBasketDialog(open=true){showDialog('basket','הסל שלי · '+basketQuantityLabel(),basketContent(),open);}
function showProduct(id,open=true){
  openProductId=id;
  if(rangeIndexReady&&!rangeFor(id))void requestRange(id);
  const p=cachedProduct(id), button=basket[id]?stepper(id,basket[id],p.name):'<button class="primary" data-action="add" data-id="'+escapeHtml(id)+'">'+icon('plus')+' הוספה לסל</button>';
  let details=p.unit==='kg'?'<dt>אופן השוואה</dt><dd>מחיר לק״ג לפי סוג הפרי או הירק וקוד המוצר שפרסמה הרשת.</dd>':'<dt>ברקוד</dt><dd><bdi>'+escapeHtml(id)+'</bdi></dd>';
  if(p.imageCaption)details+='<dt>צילום</dt><dd>'+escapeHtml(p.imageCaption)+'</dd>';
  for(const [key,label] of [['brand','מותג / יצרן'],['size',p.unit==='kg'?'יחידת תמחור':'גודל אריזה'],['category','קטגוריה']]) if(p[key])details+='<dt>'+label+'</dt><dd>'+escapeHtml(p[key])+'</dd>';
  showDialog('product',p.name,'<dl class="detail-grid">'+details+'</dl>'+estimateDetails(id)+'<div class="dialog-action">'+button+'</div>',open);
}
const commonCities=['תל אביב-יפו','ירושלים','חיפה','באר שבע','רמת גן','גבעתיים','פתח תקווה','ראשון לציון','נתניה','אשדוד','אשקלון','חולון','בת ים','הרצליה'];
const modeLabels={physical:'בסניפים',online:'באונליין',both:'בסניפים ובאונליין'};
const modeIcons={physical:'store',online:'truck',both:'scale'};
const locationModes={city:'עיר או יישוב',address:'כתובת מלאה',street:'רחוב',neighborhood:'שכונה או אזור',gps:'המיקום הנוכחי',pin:'נקודה במפה'};
let draftSettlement=null, draftPlace=null, placeRevision=0, gpsRequest=0, placeCandidates=[], locationMap=null, mapPin=null, mapLoading;
function liveLocationForm(node,revision){
  return node?.isConnected && $('#dialog').open && currentDialog==='area' && revision===placeRevision;
}
function showLocationNote(message,offerTab=false){
  $('#area-error').textContent=message;
  $('#geo-new-tab').hidden=!offerTab;
}
function selectedPlaceType(){return $('#place-type').value || 'city';}
function selectedChannel(){return $('input[name="shop-mode"]:checked')?.value;}
function updatePlaceInputs(){
  const kind=selectedPlaceType();
  const textual=['street','address','neighborhood'].includes(kind);
  const cityOptional=Boolean(draftPlace&&['gps','pin'].includes(kind));
  $('#city').required=!cityOptional;
  $('#city-label').textContent=cityOptional?'עיר או יישוב (רשות)':'עיר או יישוב';
  $('#detail-fields').hidden=!textual;
  $('#house-field').hidden=kind!=='address';
  $('#place-query-label').textContent=kind==='neighborhood'?'שם השכונה או האזור':'שם הרחוב';
  $('#place-query').placeholder=kind==='neighborhood'?'למשל, פלורנטין':'למשל, החשמונאים';
  $('#pin-fields').hidden=kind!=='pin';
  const physical=$('#physical-scope');
  if(kind!=='city'&&['auto','city',''].includes(physical.value))physical.value='radius';
  $('#scope-auto').hidden=kind!=='city';$('#scope-city').hidden=kind!=='city';
  $('#physical-scope-field').hidden=selectedChannel()==='online';
  $('#radius-settings').hidden=selectedChannel()==='online'||physical.value!=='radius';
  $('#physical-scope-note').textContent=physical.value==='nearest'
    ? 'נשווה את 12 הסניפים הממופים הקרובים, גם מעבר לגבול היישוב.'
    : physical.value==='radius'?'החיפוש כולל סניפים מכל היישובים בטווח שנבחר.'
      : physical.value==='city'?'ההשוואה תכלול רק סניפים בתוך היישוב.'
        :draftSettlement?.rural?'ליישוב '+draftSettlement.city+' נבדוק את 12 הסניפים הממופים הקרובים, גם ביישובים סמוכים.'
          :draftSettlement?'נבדוק את הסניפים בתוך '+draftSettlement.city+'. אפשר לבחור גם סניפים מעבר לגבול העיר.'
            :'ביישובי מועצות אזוריות נבדוק את 12 הסניפים הקרובים. בערים נבדוק את הסניפים ביישוב.';
  if(kind==='city'&&physical.value!=='city'&&!(physical.value==='auto'&&draftSettlement&&!draftSettlement.rural))$('#physical-scope-note').textContent+=' מרחק לפי יישוב נמדד בקו אווירי מנקודת ייחוס משוערת של הלמ״ס.';
  $('#selection-info').textContent=draftPlace ? draftPlace.label+
    (Number.isFinite(draftPlace.accuracy)?' · דיוק מדווח כ־'+Math.round(draftPlace.accuracy)+' מ׳':'') : '';
  if(Number.isFinite(draftPlace?.accuracy)&&selectedChannel()!=='online'&&draftPlace.accuracy>(Number($('#radius').value)||3)*1000){
    $('#selection-info').textContent+=' · אי־הוודאות גדולה מהרדיוס שנבחר. אפשר לדייק באמצעות כתובת או נקודה במפה.';
  }
  $('#pick-confirm').hidden=!draftPlace;
  $('#street-accuracy').hidden=kind!=='street'&&kind!=='neighborhood';
  $('#delivery-scope').hidden=kind==='city'||selectedChannel()==='physical';
  $('#delivery-scope').textContent=cityOptional&&!$('#city').value.trim()
    ? 'ללא שם יישוב יוצגו רק ספקים שמפת המשלוחים שלהם כוללת את הנקודה.'
    : 'נבדוק את הנקודה מול מפות משלוחים זמינות. ספקים אחרים מפרסמים כיסוי לפי יישוב. הזמינות הסופית נבדקת אצל הספק.';
}
function clearPlace(){
  ++placeRevision;draftPlace=null;placeCandidates=[];
  $('#place-results').innerHTML='';
  $('#official-search').hidden=true;
  showLocationNote('');
  if(mapPin){mapPin.remove();mapPin=null;}
}
function removeMap(){if(locationMap){locationMap.remove();locationMap=null;mapPin=null;}}
function setPlaceType(kind){
  clearPlace();$('#place-type').value=kind;
  if(kind==='city')$('#physical-scope').value='auto';
  updatePlaceInputs();
  if(kind!=='gps')$('[data-action="gps"]').disabled=false;
  if(kind==='pin')void mountLocationMap();
}
async function mountLocationMap(){
  if (locationMap){locationMap.invalidateSize();return;}
  const target=$('#point-map'), originalCity=$('#city').value;
  if(!mapLoading) mapLoading=new Promise((resolve,reject)=>{
    if(window.L){resolve();return;}
    const script=document.createElement('script');
    script.src='/assets/map/leaflet.js';script.onload=resolve;script.onerror=()=>{script.remove();reject(Error());};document.head.append(script);
  }).catch(error=>{mapLoading=undefined;throw error;});
  try{
    await mapLoading;
    const center=draftPlace || await localityCenter(originalCity).catch(()=>null);
    if(!target.isConnected||!$('#dialog').open||selectedPlaceType()!=='pin'||locationMap)return;
    const L=window.L;
    locationMap=L.map(target,{attributionControl:true,zoomControl:true,minZoom:5,maxZoom:19})
      .setView(center?[center.lat,center.lon]:[31.75,35.0],center?14:7);
    const background=L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19
    });
    let loaded=false;
    background.on('tileload',()=>{loaded=true;});
    background.on('load',()=>{
      if(!loaded&&target.isConnected&&selectedPlaceType()==='pin'){
        $('#pin-entry').open=true;
        showLocationNote('מפת הרקע אינה זמינה כרגע. אפשר להזין קואורדינטות או לבחור כתובת.');
      }
    });
    background.addTo(locationMap);
    if(draftPlace)markMap(draftPlace);
    locationMap.on('click',e=>choosePoint(e.latlng.lat,e.latlng.lng));
    locationMap.invalidateSize();
  }catch{if(target.isConnected) showLocationNote('המפה אינה זמינה כרגע. אפשר להדביק קואורדינטות או לבחור כתובת.');}
}
function markMap(point){
  if(!locationMap)return;
  if(mapPin)mapPin.remove();
  mapPin=window.L.circleMarker([point.lat,point.lon],{radius:9,fillColor:'#194d39',color:'#fff',weight:3,fillOpacity:1}).addTo(locationMap);
}
async function choosePoint(lat,lon,accuracy=null,source='pin'){
  if(!validGeoPoint(lat,lon)){showLocationNote(geoFailureMessage('outside'));return;}
  const status=$('#area-error'),rev=++placeRevision;
  draftPlace={lat,lon,accuracy,kind:source,city:'',label:source==='gps'?'המיקום שלי':'נקודה במפה'};
  $('#city').value='';
  if(source==='pin'){
    $('#pin-coordinates').value=lat.toFixed(5)+', '+lon.toFixed(5);
    markMap(draftPlace);
    if(locationMap&&!locationMap.getBounds().contains([lat,lon]))locationMap.setView([lat,lon],15);
  }
  // A valid point can be saved immediately, while the optional locality lookup runs.
  updatePlaceInputs();
  showLocationNote('הנקודה נבחרה. מאתרים את שם היישוב…');
  const suggested=await suggestLocality({lat,lon});
  if(!liveLocationForm(status,rev))return;
  draftPlace.city=suggested || '';
  $('#city').value=draftPlace.city;
  showLocationNote(suggested?'הנקודה אותרה ביישוב '+suggested+'.':selectedChannel()==='physical'?'הנקודה סומנה. הסניפים ייבדקו ברדיוס סביבה.':'הנקודה סומנה. אפשר להוסיף יישוב כדי לבדוק גם ספקים שמפרסמים כיסוי לפי יישוב.');
  updatePlaceInputs();
}
function chooseMatch(index){
  const match=placeCandidates[index];if(!match)return;
  draftPlace={...match,kind:selectedPlaceType(),query:$('#place-query').value,number:$('#house-number').value};
  $('#city').value=match.city;
  $('#place-results').innerHTML='';$('#official-search').hidden=true;
  showLocationNote('נבחרה נקודה מתוך '+match.source+'.');updatePlaceInputs();
}
async function lookupPlace(useRegister=false){
  const kind=selectedPlaceType(),city=$('#city').value.trim(),query=$('#place-query').value.trim(),number=$('#house-number').value.trim();
  if(!city||!query||(kind==='address'&&!number)){showLocationNote('יש להזין יישוב, '+(kind==='neighborhood'?'שם שכונה או אזור.':kind==='address'?'רחוב ומספר בית.':'ושם רחוב.'));return;}
  clearPlace();updatePlaceInputs();
  const status=$('#area-error'),rev=placeRevision;
  showLocationNote(useRegister?'מחפשים במרשם הכתובות…':'מחפשים במפת היישוב…');
  let completed=false;
  try{
    let matches;
    if(useRegister){
      const r=await fetch('/api/geocode',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({city,street:query,number}),signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error();
      matches=(await r.json()).matches;
    }else matches=await searchPlaces({kind,city,query,number});
    if(!liveLocationForm(status,rev))return;
    if(!Array.isArray(matches))throw Error();
    completed=true;placeCandidates=matches;
    $('#place-results').innerHTML=placeCandidates.map((p,i)=>'<button type="button" class="place-match" data-action="pick-place" data-index="'+i+'">'+icon('map-pin')+'<span>'+escapeHtml(p.label)+' · '+escapeHtml(p.city)+'</span>'+icon('arrow-left')+'</button>').join('');
    showLocationNote(matches.length?'בחרו את ההתאמה הרצויה.':'לא נמצאה התאמה ברמת הדיוק שביקשתם. אפשר לבדוק את האיות או לבחור נקודה במפה.');
  }catch{if(liveLocationForm(status,rev))showLocationNote('מקור החיפוש אינו זמין. אפשר לנסות שוב או לבחור נקודה במפה.');}
  if(liveLocationForm(status,rev))$('#official-search').hidden=kind!=='address'||(useRegister&&completed);
}
function showArea(){
  removeMap();placeRevision++;placeCandidates=[];draftSettlement=null;
  draftPlace=area.useRadius&&area.position?{...area.position,kind:area.locationType,city:area.city,label:area.locationLabel,query:area.placeQuery,number:area.houseNumber,accuracy:area.locationAccuracy}:null;
  const cities=[...new Set([...catalog.stores.map(s=>s.city).filter(Boolean),...commonCities])].sort((a,b)=>a.localeCompare(b,'he'));
  const choices=Object.keys(modeLabels).map(mode=>'<label class="mode-option"><input type="radio" name="shop-mode" value="'+mode+'" required '+(area.mode===mode?'checked':'')+'>'+icon(modeIcons[mode])+'<span>'+(mode==='both'?'גם וגם':modeLabels[mode])+'</span></label>').join('');
  const kind=area.locationType||'city';
  const options=Object.entries(locationModes).map(([value,label])=>'<option value="'+value+'" '+(value===kind?'selected':'')+'>'+label+'</option>').join('');
  const radiusOptions=radii.map(n=>'<option value="'+n+'" '+(n===(area.radiusKm||3)?'selected':'')+'>'+n+' ק״מ</option>').join('');
  const selectedScope=area.physicalPreference||area.physicalScope||(kind==='city'?'auto':'radius');
  const scopeOptions=[['auto','לפי סוג היישוב'],['nearest','הסניפים הקרובים ביותר'],['radius','לפי מרחק שאבחר'],['city','בתוך היישוב בלבד']]
    .map(([value,label])=>'<option id="scope-'+value+'" value="'+value+'" '+(selectedScope===value?'selected':'')+'>'+label+'</option>').join('');
  const sameSite=escapeHtml(location.origin+location.pathname);
  const content='<form id="city-form"><fieldset class="mode-choice"><legend>איפה קונים?</legend><div class="mode-options">'+choices+'</div></fieldset>'+
    '<div class="location-section"><label class="field-title" for="place-type">איפה להשוות?</label><div class="loc-method"><select id="place-type" aria-label="דרך בחירת האזור">'+options+'</select><button type="button" class="gps-choice" data-action="gps">'+icon('locate')+' שימוש במיקום הנוכחי</button></div>'+
    '<div class="dialog-field"><label id="city-label" for="city">עיר או יישוב</label><input id="city" required list="cities" autocomplete="off" maxlength="80" value="'+escapeHtml(area.city)+'" placeholder="למשל, רמת גן"><datalist id="cities">'+cities.map(c=>'<option value="'+escapeHtml(c)+'"></option>').join('')+'</datalist></div>'+
    '<div id="detail-fields" hidden><div class="place-search-fields"><div class="dialog-field"><label id="place-query-label" for="place-query">שם הרחוב</label><input id="place-query" maxlength="100" autocomplete="off" value="'+escapeHtml(draftPlace?.query)+'"></div>'+
    '<div class="dialog-field" id="house-field"><label for="house-number">מספר בית</label><input id="house-number" maxlength="10" autocomplete="off" value="'+escapeHtml(draftPlace?.number)+'" placeholder="למשל 12א"></div></div>'+
    '<button class="secondary wide" type="button" data-action="search-place">'+icon('search')+' איתור במפה</button><div id="place-results"></div><div id="official-search" hidden><p class="hint">לחיצה תשלח את היישוב, הרחוב ומספר הבית למרשם הכתובות דרך גרסאות לעם.</p><button type="button" class="secondary wide" data-action="search-register">חיפוש נוסף במרשם הכתובות</button></div>'+
    '<p class="hint" id="street-accuracy" hidden>הרדיוס נמדד מנקודת ייחוס ברחוב או בשכונה שבחרתם.</p><p class="hint place-credit">נתוני <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · <a href="/data/places/NOTICE.txt" target="_blank" rel="noopener noreferrer">מקורות ורישיון</a></p></div>'+
    '<div id="pin-fields" hidden><p class="hint">לחצו במפה לסימון נקודה. מפת הרקע מוצגת באמצעות OpenStreetMap.</p><div id="point-map" aria-label="מפה לבחירת נקודה" tabindex="0"></div><details class="pin-entry" id="pin-entry"><summary>הזנת קואורדינטות</summary><label for="pin-coordinates">קו רוחב, קו אורך</label><input id="pin-coordinates" dir="ltr" placeholder="32.07090, 34.78330"><button type="button" class="secondary" data-action="pin-coordinates">בחירת הנקודה</button></details></div>'+
    '<div id="pick-confirm" class="picked-place" hidden>'+icon('map-pin')+'<span id="selection-info"></span></div>'+
    '<div class="physical-scope" id="physical-scope-field"><label for="physical-scope">אילו סניפים לבדוק?</label><select id="physical-scope" aria-describedby="physical-scope-note">'+scopeOptions+'</select><p class="hint" id="physical-scope-note"></p></div>'+
    '<div id="radius-settings" class="radius-controls" hidden><label for="radius">מרחק בקו אווירי</label><select id="radius">'+radiusOptions+'</select></div>'+
    '<p class="hint" id="delivery-scope" hidden>נבדוק את הנקודה מול מפות משלוחים זמינות. ספקים אחרים מפרסמים כיסוי לפי יישוב. הזמינות הסופית נבדקת אצל הספק.</p>'+
    '<p id="area-error" class="dialog-status" role="status" aria-live="polite"></p><a id="geo-new-tab" href="'+sameSite+'" target="_blank" rel="noopener noreferrer" hidden>פתיחת האתר בלשונית דפדפן נפרדת ↗</a></div>'+
    '<button type="submit" class="primary wide">'+(firstSetup?'הצגת הקטלוג':'שמירת העדפות')+' '+icon('arrow-left')+'</button></form>';
  showDialog('area',firstSetup?'איך להשוות את הסל שלך?':'העדפות ההשוואה',content);
  if(firstSetup)$('#dialog-content .close').hidden=true;
  const form=$('#city-form');
  const edit=()=>{clearPlace();updatePlaceInputs();};
  const refreshSettlement=async()=>{
    const typed=$('#city').value.trim(),rev=placeRevision;
    if(!typed||selectedPlaceType()!=='city')return;
    const anchor=await localityAnchor(typed).catch(()=>null);
    if(liveLocationForm(form,rev)&&typed===$('#city').value.trim()){
      draftSettlement=anchor;updatePlaceInputs();
    }
  };
  $('#place-type').addEventListener('change',()=>{setPlaceType(selectedPlaceType());if(selectedPlaceType()==='gps')requestPosition();});
  $('#place-query').addEventListener('input',edit);$('#house-number').addEventListener('input',edit);
  $('#city').addEventListener('input',()=>{
    if(draftPlace&&!draftPlace.city&&['gps','pin'].includes(selectedPlaceType())){++placeRevision;showLocationNote('');updatePlaceInputs();return;}
    draftSettlement=null;edit();
    if(selectedPlaceType()==='city')void refreshSettlement();
  });
  $('#city').addEventListener('change',async()=>{
    if(selectedPlaceType()!=='pin'||!locationMap||draftPlace)return;
    const rev=placeRevision,status=$('#area-error');
    const center=await localityCenter($('#city').value).catch(()=>null);
    if(center&&locationMap&&liveLocationForm(status,rev))locationMap.setView([center.lat,center.lon],14);
  });
  form.addEventListener('change',updatePlaceInputs);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const city=$('#city').value.trim(),mode=selectedChannel(),kind=selectedPlaceType();
    if(!modeLabels[mode]||(!city&&!(draftPlace&&['gps','pin'].includes(kind)))){showLocationNote('בחרו אופן קנייה ויישוב כדי להמשיך.');return;}
    if(kind!=='city'&&!draftPlace){showLocationNote('יש לבחור נקודה או תוצאת חיפוש לפני השמירה.');return;}
    const next={city,mode};
    const requested=$('#physical-scope').value || (kind==='city'?'auto':'radius');
    if(kind==='city'&&mode!=='online'){
      const rev=placeRevision,status=$('#area-error');
      const anchor=requested==='city'?null:await localityAnchor(city).catch(()=>null);
      if(!liveLocationForm(status,rev)||city!==$('#city').value.trim()||mode!==selectedChannel()||requested!==($('#physical-scope').value||'auto'))return;
      if(!applyCityAnchor(next,anchor,requested)){
        showLocationNote('לא נמצאה נקודת ייחוס ליישוב הזה. אפשר לבחור כתובת, נקודה במפה או סניפים בתוך היישוב בלבד.');return;
      }
      if(next.physicalScope==='radius')next.radiusKm=Number($('#radius').value)||5;
    }
    if(kind!=='city'){
      next.locationType=kind;next.locationLabel=draftPlace.label;
      if(draftPlace.query)next.placeQuery=draftPlace.query;
      if(kind==='address'&&draftPlace.number)next.houseNumber=draftPlace.number;
      next.position={lat:draftPlace.lat,lon:draftPlace.lon};
      if(Number.isFinite(draftPlace.accuracy))next.locationAccuracy=draftPlace.accuracy;
      next.radiusKm=Number($('#radius').value)||3;next.useRadius=true;
      if(requested==='nearest')next.physicalScope='nearest';
    }
    changeArea(next);
  });
  const list=$('#cities');
  cityNames().then(all=>{if(list.isConnected&&all.length)list.innerHTML=[...new Set([...cities,...all])].sort((a,b)=>a.localeCompare(b,'he')).map(c=>'<option value="'+escapeHtml(c)+'"></option>').join('');});
  updatePlaceInputs();
  if(kind==='pin')void mountLocationMap();
  if(kind==='city')void refreshSettlement();
}
function changeArea(next){
  area=next;firstSetup=false;void refreshGuide();
  save(areaKey,area);
  $('#dialog').close();removeMap();renderCatalog();renderBasket();
  if(comparisonOpen)startComparison(false);
}
function requestPosition(){
  setPlaceType('gps');
  const status=$('#area-error'),rev=placeRevision,request=++gpsRequest,button=$('[data-action="gps"]');
  showLocationNote('ממתינים לאישור המיקום ולנקודה מהמכשיר…');button.disabled=true;
  locateDevice().then(point=>{
    if(liveLocationForm(status,rev))return choosePoint(point.lat,point.lon,point.accuracy,'gps');
  },error=>{
    if(!liveLocationForm(status,rev))return;
    $('#place-type').value='city';$('#physical-scope').value='auto';updatePlaceInputs();
    showLocationNote(geoFailureMessage(error.code),['policy','unsupported','insecure',1,2,3].includes(error.code));
  }).finally(()=>{if(button.isConnected&&request===gpsRequest)button.disabled=false;});
}
function about(){
  const dates=catalog.asOf?'<p class="source-p">מועדי נתוני הקטלוג השמור '+snapshotDates()+'.</p>':'';
  showDialog('about','איך ההשוואה עובדת?','<ol class="about-steps"><li>בוחרים יישוב ואופן קנייה. אפשר לשנות את ההעדפות בכל רגע.</li><li>מוסיפים אריזות לפי הברקוד או תוצרת בתפזורת לפי קילוגרם. אם נמצא מחיר מדווח, בכרטיס ובעגלה מופיע אומדן לפני ההשוואה.</li><li>משווים את סכום הסל בסניפים או באונליין. לכל ערוץ תוצאות נפרדות. פותחים תוצאה כדי לבדוק מחיר לכל מוצר.</li></ol><hr class="divider"><h3>מקורות וכיסוי</h3><p class="source-p">המחירים מבוססים על פרסומי הרשתות, מאגר over.org.il וקטלוגי משלוחים מזוהים. במדריך האזור אפשר למצוא גם פרטי מכולות ומחירי תפריטים שפורסמו. ההשוואה מציגה סלים שלמים. בסוף התוצאות אפשר לפתוח השוואה לקנייה בשני סניפים. מחיר מדווח אינו מבטיח מלאי או מחיר בקופה.</p><p class="source-p">באונליין מוצגים ספקים עם מקור לכיסוי היישוב. סכום המוצרים מופיע בנפרד מתנאי המשלוח ומינימום ההזמנה. הזמינות לכתובת המדויקת נקבעת אצל הספק.</p>'+dates+'<p class="source-p">'+sourceLink('https://www.over.org.il/api','תיעוד מאגר המחירים')+'</p>');
}
function renderComparisonHeading(){
  return '<div class="comparison-head"><h2>השוואת מחירי הסל</h2><button class="chip" data-action="area">'+icon('map-pin')+escapeHtml(areaName())+'</button></div>';
}
function eligibleRows(data, scope){
  // Recompute using the returned unit prices so the displayed line items and the ranked totals always agree.
  const stores=data.results.map(r=>r.store).filter(s=>s&&typeof s.prices==='object');
  return compareBasket(stores,scope);
}
function priceRecordUrl(store, barcode) {
  const firstParty=store.priceSourceUrls?.[barcode];
  if (firstParty && safeUrl(firstParty)) return safeUrl(firstParty);
  const rawCode=store.priceSourceCodes?.[barcode]||barcode;
  const fields = String(store.id || '').split(/[|/]/);
  const chain = store.chainId || fields[0];
  const group = store.subChainId ?? fields[1];
  const branch = store.storeId ?? fields[2];
  if (!chain || group == null || branch == null || !/^\d+$/.test(rawCode)) return '';
  const params = new URLSearchParams({
    chain,sub_chain_id:group,store_id:branch,item_code:rawCode,
    columns:'chain_name,store_name,address,city,item_code,item_name,item_price,price_update_time,as_of'
  });
  const observed = store.priceDates?.[barcode] || store.asOf;
  if (/^\d{4}-\d{2}-\d{2}$/.test(observed || '')) params.set('date',observed);
  return 'https://www.over.org.il/api/prices/table/prices_market?'+params;
}
function deliveryScopeText(store) {
  if(store.coverageMatch==='published-area')return 'הנקודה שבחרת בתוך אזור המשלוח שפרסמה החנות';
  return 'פורסם שירות ב'+(area.city || 'יישוב')+' · נדרש אימות כתובת';
}
function detailMarkup(row,scope){
  const store=row.store;
  const localSnapshot=store.dataMode==='snapshot';
  const lines=validItems(scope).map(([id,qty])=>{
    const p=cachedProduct(id), unit=store.prices?.[id], known=Number.isSafeInteger(unit)&&unit>0;
    const record = known && priceRecordUrl(store,id);
    const unitCell = record ? '<a class="unit-record" href="'+escapeHtml(record)+'" aria-label="'+escapeHtml('פתיחת מקור המחיר של '+p.name+' בסניף הזה')+'" target="_blank" rel="noopener noreferrer">'+money(unit)+'</a>' : known ? money(unit) : 'חסר מחיר';
    const savedUnit=known&&(localSnapshot||store.priceModes?.[id]==='snapshot');
    const origin=savedUnit?'<small class="price-date">עותק שמור'+(store.priceDates?.[id]?' · '+dateFmt(store.priceDates[id]):'')+'</small>':'';
    return '<tr><td>'+escapeHtml(p.name)+'</td><td>'+qty+(weighedItem(id)?' ק״ג':'')+'</td><td>'+unitCell+(weighedItem(id)?' לק״ג':'')+origin+'</td><td>'+(known?money(qty*unit):'—')+'</td></tr>';
  }).join('');
  const source=sourceLink(store.sourceUrl || catalog.sourceUrl);
  const online=store.channel==='online';
  const recordMode=localSnapshot?' · עותק שמור':store.dataMode==='mixed'?' · חלק מהשורות מעותק שמור':'';
  const links=online?[sourceLink(store.coverageUrl,'אזורי משלוח'),sourceLink(store.orderUrl,'לאתר ההזמנות')].filter(Boolean).join(' · '):'';
  const filename=store.retailerFilename?'<div class="source-line">קובץ המחירים של הסניף · <bdi>'+escapeHtml(store.retailerFilename)+'</bdi></div>':'';
  let delivery='';
  if(online)delivery=onlineFacts(row)+'<p class="source-line">'+escapeHtml([deliveryScopeText(store),store.deliveryNote,store.deliveryCondition].filter(Boolean).join(' · '))+'</p><p class="source-line">'+links+'</p>';
  return delivery+'<table class="item-prices"><thead><tr><th>מוצר</th><th>כמות</th><th>ליחידה</th><th>סה״כ</th></tr></thead><tbody>'+lines+'</tbody></table><div class="source-line">מועד הנתון: '+dateFmt(store.asOf)+recordMode+' '+(source?' · '+source:'')+'</div>'+filename;
}
function storeMarkup(row,bestLabel,scope){
  const {store,matched,complete,totalAgorot}=row;
  const name=store.name||store.chain||'סניף';
  const heading=[store.chain,store.name].filter((v,i,a)=>v && a.indexOf(v)===i).join(' · ') || name;
  const address=Array.from(new Set([store.address,store.city].filter(Boolean))).join(', ');
  const online=store.channel==='online';
  const dist=!online&&physicalPoint()?distanceKm(physicalPoint(),store):null;
  const extra=Number.isFinite(dist)?' · '+dist.toFixed(1)+' ק״מ בקו אווירי':'';
  const items=validItems(scope), tally=complete?'סל מלא':'מחיר ל־'+matched+' מתוך '+items.length+' מוצרים';
  const badge=bestLabel?'<span class="result-badge">'+escapeHtml(bestLabel)+'</span>':'';
  const index=resultDetails.size;
  resultDetails.set(index,{row,scope});
  const card='<details class="result '+(bestLabel?'best':'')+'" data-result="'+index+'"><summary><div>'+badge+'<h4>'+escapeHtml(heading)+'</h4><div class="branch-info">'+escapeHtml(online?deliveryScopeText(store):address+extra)+'</div><div class="result-subtitle">'+tally+(online?' · לפני משלוח':'')+'</div>'+(online?onlineFacts(row):'')+'</div><div class="result-total">'+(matched?money(totalAgorot):'—')+icon('chevron-down')+'</div></summary><div class="result-body"></div></details>';
  return online?'<div class="online-offer">'+card+orderButton(store)+'</div>':card;
}
function moreButton(key,remaining){
  return '<button class="load-more group-more" data-action="more-results" data-group="'+key+'">הצגת סניפים נוספים ('+remaining+') '+icon('chevron-down')+'</button>';
}
function resultGroup(key,title,rows,scope,makeLabel,description=''){
  const visible=rows.slice(0,5);
  if(rows.length>visible.length)pendingGroups.set(key,{rows,scope,makeLabel,shown:visible.length});
  return '<div class="result-group" data-result-group="'+key+'"><h3>'+escapeHtml(title)+' ('+rows.length+')</h3>'+
    (description?'<p class="comparison-note">'+escapeHtml(description)+'</p>':'')+
    '<div class="branch-list">'+visible.map(row=>storeMarkup(row,makeLabel(row),scope)).join('')+'</div>'+
    (rows.length>visible.length?moreButton(key,rows.length-visible.length):'')+'</div>';
}
function expandGroup(button){
  const key=button.dataset.group, group=pendingGroups.get(key);
  if(!group)return;
  const expanded=group.rows.slice(group.shown,group.shown+10);
  const cards=expanded.map(row=>storeMarkup(row,group.makeLabel(row),group.scope)).join('');
  const list=button.previousElementSibling;
  const firstIndex=list.children.length;
  list.insertAdjacentHTML('beforeend',cards);group.shown+=expanded.length;
  if(group.shown===group.rows.length){pendingGroups.delete(key);button.remove();}
  else button.outerHTML=moreButton(key,group.rows.length-group.shown);
  list.children[firstIndex]?.querySelector('summary')?.focus({preventScroll:true});
}
function branchDates(rows,defaultDate){
  const dates=rows.map(row=>row.store.asOf).filter(Boolean).sort();
  if(!dates.length)return defaultDate?'תאריך המקור '+dateFmt(defaultDate):'';
  const earliest=dates[0],latest=dates.at(-1);
  return earliest===latest?'מועד הנתונים בסניפים עם מחיר '+dateFmt(earliest):
    'מועדי הנתונים בסניפים עם מחיר: '+dateFmt(earliest)+'–'+dateFmt(latest);
}
let splitContext = null;
let splitController = null;

function resetSplit() {
  splitController?.abort();
  splitController = null;
  splitContext = null;
}

function offerSplit(stores, scope, bestSingle) {
  const panel = $('#split-choice');
  if (!panel) return;
  resetSplit();
  const unitCount = validItems(scope).reduce((sum,[,qty]) => sum + qty,0);
  if (unitCount < 2 || stores.length < 2) {
    panel.innerHTML = '';
    return;
  }
  splitContext = {stores,scope,bestSingle};
  panel.innerHTML = '<details class="split-option" data-split><summary>'+
    '<span>בדיקת פיצול בין שני סניפים</span>'+icon('chevron-down')+
    '</summary><div class="split-body" aria-live="polite"></div></details>';
}

function splitMarkup(plan,bestSingle) {
  if (!plan) return '<p>לא נמצא צמד סניפים באזור עם מחיר לכל המוצרים והכמויות שבסל.</p>';
  const delta = bestSingle ? bestSingle.totalAgorot-plan.totalAgorot : null;
  let comparison = 'כל הכמויות שבסל מחולקות בין שתי הקניות.';
  if (delta > 0) comparison = 'חיסכון של '+money(delta)+' במחיר המוצרים לעומת הסניף הזול ביותר לקנייה אחת.';
  if (delta === 0) comparison = 'המחיר הכולל זהה למחיר הסל השלם בסניף הזול ביותר.';
  if (delta < 0) comparison = 'קנייה בסניף אחד זולה יותר ב־'+money(-delta)+'.';
  const stops = plan.stops.map(stop => {
    const {store} = stop;
    const heading = [store.chain,store.name].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ');
    const address = [store.address,store.city].filter(Boolean).join(', ');
    const lines = stop.lines.map(line => {
      const product = cachedProduct(line.id);
      return '<tr><td>'+escapeHtml(product.name)+'<small>'+escapeHtml(detailsLine(product))+'</small></td>'+
        '<td>'+line.quantity+(weighedItem(line.id)?' ק״ג':'')+'</td><td>'+money(line.unitAgorot)+'</td><td>'+money(line.lineAgorot)+'</td></tr>';
    }).join('');
    return '<section class="split-stop"><h4>'+escapeHtml(heading)+'</h4><p class="branch-info">'+escapeHtml(address)+'</p>'+
      '<table class="item-prices"><thead><tr><th>מוצר</th><th>כמות</th><th>ליחידה</th><th>סכום</th></tr></thead>'+
      '<tbody>'+lines+'</tbody></table><strong>סכום בסניף '+money(stop.subtotalAgorot)+'</strong>'+
      '<div class="source-line">'+dateFmt(store.asOf)+' · '+sourceLink(store.sourceUrl || catalog.sourceUrl)+'</div></section>';
  }).join('');
  const ties = plan.tieCount > 1 ? '<p class="fine-print">'+plan.tieCount+' צמדי סניפים מגיעים למחיר הזה. מוצגת אחת האפשרויות.</p>' : '';
  return '<div class="split-heading"><h3>הסל המלא בשתי קניות</h3><strong>'+money(plan.totalAgorot)+'</strong></div>'+
    '<p>'+escapeHtml(comparison)+'</p><div class="split-stops">'+stops+'</div>'+ties+
    '<p class="fine-print">הסכום כולל את מחירי המוצרים בשני הסניפים. עלות הנסיעה ביניהם תלויה במסלול שלך.</p>';
}

async function showSplit(details) {
  const body = details.querySelector('.split-body');
  if (!body || !splitContext) return;
  if (!details.open) { splitController?.abort(); return; }
  if (body.dataset.ready === 'true') return;
  const {stores,scope,bestSingle} = splitContext;
  splitController?.abort();
  const controller = new AbortController();
  splitController = controller;
  body.textContent = 'בודקים אילו שני סניפים מכסים את כל הסל…';
  body.setAttribute('aria-busy','true');
  const plan = await bestTwoStoresAsync(stores,scope,controller.signal);
  if (controller.signal.aborted || !body.isConnected) return;
  body.innerHTML = splitMarkup(plan,bestSingle);
  body.dataset.ready = 'true';
  body.setAttribute('aria-busy','false');
}

function locationList(locations,rows){
  if(!locations.length)return '';
  const coverage=new Map(rows.map(row=>[row.store.id,row]));
  const ordered=[...locations].sort((a,b)=>a.distanceKm-b.distanceKm);
  const item=store=>{
    const row=coverage.get(store.id);
    const availability=row?.complete?'יש מחיר לכל הסל':row?.matched?'אין מחיר מאומת לכל הסל':'לא נמצא מחיר מאומת למוצרי הסל';
    const name=[store.chain,store.name].filter((v,i,arr)=>v&&arr.indexOf(v)===i).join(' · ');
    return '<li><strong>'+escapeHtml(name)+'</strong> · '+store.distanceKm.toFixed(1)+' ק״מ'+
      '<small>'+escapeHtml([store.address,store.city,availability].filter(Boolean).join(' · '))+'</small></li>';
  };
  const rest=ordered.length>3?'<details><summary>עוד '+(ordered.length-3)+' סניפים לפי מרחק</summary><ul>'+ordered.slice(3).map(item).join('')+'</ul></details>':'';
  return '<section class="branch-locations"><h3>הסניפים הקרובים לפי מרחק</h3><ul>'+ordered.slice(0,3).map(item).join('')+'</ul>'+rest+'</section>';
}
async function compareNearest(){
  const target=area;
  if(!physicalPoint(target)){
    const anchor=await localityAnchor(target.city).catch(()=>null);
    if(target!==area)return;
    if(!anchor){showArea();showLocationNote('לחיפוש לפי קרבה, בחרו כתובת או נקודה במפה.');return;}
    target.settlementAnchor={lat:anchor.lat,lon:anchor.lon,source:anchor.source,year:anchor.year};
  }
  target.physicalScope='nearest';delete target.physicalPreference;
  save(areaKey,target);renderCatalog();startComparison(false);
}
function renderComparison(rows,scope,{mode,totalStores,truncated,asOf,sourceUrl,coverageNote,coverage:directoryCoverage,unavailableStores,dataMode,locations=[],priceSourceUnavailable=false}){
  const container=$('#physical-results');
  const valid=rows.filter(r=>r.matched>0), full=valid.filter(r=>r.complete);
  const ties=full.length?full.filter(r=>r.totalAgorot===full[0].totalAgorot).length:0;
  const count=Number.isSafeInteger(totalStores)?totalStores:rows.length;
  const byRadius=['nearby','gps','fallback-radius'].includes(mode);
  const place=area.locationLabel || area.city;
  const nearest=byRadius&&area.physicalScope==='nearest';
  const reference=area.settlementAnchor&&!area.position?'נקודת הייחוס המשוערת של הלמ״ס ב'+area.city:place;
  const radiusScope=!byRadius?'':nearest?'עד '+nearestCount+' הסניפים הממופים הקרובים ל'+reference+' · מרחק בקו אווירי':'רדיוס '+area.radiusKm+' ק״מ בקו אווירי סביב '+reference;
  const saved=dataMode==='snapshot'||['fallback','fallback-radius','gps'].includes(mode);
  const origin=[radiusScope,priceSourceUnavailable?'מיקומי הסניפים זמינים. מקור המחירים אינו זמין כעת':saved?'נתוני סניפים מהעותק השמור':dataMode==='mixed'?'מחירים מדווחים מהרשתות ומעותק שמור · הפירוט לצד כל מחיר':'מחירים מדווחים ממאגר הרשתות'].filter(Boolean).join(' · ');
  const date=branchDates(valid,asOf);
  let html=channelHeading('physical')+'<p class="comparison-note">'+escapeHtml(origin)+(date?' · '+escapeHtml(date):'')+'</p>';
  if(truncated||coverageNote){
    const notice=Number.isInteger(unavailableStores)&&unavailableStores>0?'מחירי '+unavailableStores+' סניפים לא התקבלו בסבב הזה.':'המקור החזיר כיסוי מוגבל באזור שנבחר.';
    html+='<p class="source-p data-notice">'+escapeHtml(coverageNote || notice)+'</p>';
  }
  if(full.length){
    const winner=full[0], amount=money(winner.totalAgorot);
    let conclusion='סל מלא אחד נמצא במחיר '+amount;
    if(ties>1)conclusion=ties+' סניפים חולקים את המחיר הנמוך לסל מלא · '+amount;
    else if(full.length>1)conclusion='הסל המלא הזול ביותר · '+amount+' ב'+[winner.store.chain,winner.store.name].filter((v,i,a)=>v&&a.indexOf(v)===i).join(' · ');
    html+='<div class="verdict">'+icon('scale')+'<strong>'+escapeHtml(conclusion)+'</strong></div>';
    if(byRadius){
      const closest=[...full].sort((a,b)=>distanceKm(physicalPoint(),a.store)-distanceKm(physicalPoint(),b.store))[0];
      const distance=distanceKm(physicalPoint(),closest.store);
      if(Number.isFinite(distance))html+='<p class="closest-full">הסל המלא הקרוב ביותר מבין הסניפים שנבדקו · '+
        escapeHtml([closest.store.chain,closest.store.name].filter(Boolean).join(' · '))+' · '+distance.toFixed(1)+' ק״מ · '+money(closest.totalAgorot)+'</p>';
    }
    const coverage=full.length===1?'בסניף אחד נמצא מחיר לכל הסל.':'ב־'+full.length+' סניפים נמצא מחיר לכל הסל.';
    html+='<p class="pricing-terms">נבדקו '+count+(byRadius?' סניפים בעלי מיקום מאומת בטווח. ':' סניפים באזור. ')+coverage+' מחירי המדף המדווחים אינם מבטיחים מלאי בפועל.</p>';
    html+=resultGroup('full','סלים מלאים',full,scope,row=>row.totalAgorot!==winner.totalAgorot?'':full.length===1?'הסל המלא היחיד':ties>1?'המחיר הנמוך במשותף':'הסל המלא הזול ביותר');
  }else{
    const title=count?'לא נמצא סניף אחד עם מחיר לכל הסל':'לא נמצאו סניפים עם נתונים בתחום שנבחר';
    const note=count?'נבדקו '+count+' סניפים. אפשר לשנות את האזור ולהשוות שוב.':'אפשר להרחיב את אזור החיפוש. המוצרים והכמויות שבסל יישמרו.';
    html+='<div class="compare-empty">'+icon('map-pin')+'<h3>'+title+'</h3><p>'+note+'</p><button class="secondary" data-action="area">שינוי אזור החיפוש</button></div>';
  }
  if(!full.length&&!nearest)html+='<button class="secondary" data-action="compare-nearest">בדיקת 12 הסניפים הקרובים</button>';
  if(byRadius)html+=locationList(locations,rows);
  if(byRadius&&area.settlementAnchor?.source&&!area.position){
    html+='<p class="fine-print">'+sourceLink(area.settlementAnchor.source,'מקור נקודת הייחוס של היישוב · הלמ״ס '+area.settlementAnchor.year)+'</p>';
  }
  if(byRadius&&directoryCoverage?.physical>0){
    const nationwide=n=>Number(n).toLocaleString('he-IL');
    html+='<p class="fine-print">בחיפוש לפי מרחק נכללים סניפים בעלי נקודת מיקום מאומתת. ברחבי הארץ מופו '+nationwide(directoryCoverage.mapped)+' מתוך '+nationwide(directoryCoverage.physical)+' סניפים פיזיים במאגר. <a href="/project/coverage/" target="_blank" rel="noopener">כיסוי לפי רשת</a></p>';
  }
  if(sourceUrl)html+='<p class="fine-print">'+sourceLink(sourceUrl,'מקור הנתונים')+'</p>';
  container.innerHTML=html;
  offerSplit(valid.map(r=>r.store),scope,full[0]);
}
function onlineFacts(row){
  const {minimum,fee,belowMinimum,deliveredTotal}=onlineCosts(row);
  return '<div class="delivery-facts"><span>דמי משלוח: '+(fee===null?'לא ידועים':money(fee))+'</span><span>מינימום הזמנה: '+(minimum===null?'לא ידוע':money(minimum))+'</span>'+
  (belowMinimum?'<strong>סכום המוצרים נמוך ממינימום ההזמנה</strong>':'')+
  (deliveredTotal===null?'':'<strong>סה״כ כולל משלוח: '+money(deliveredTotal)+'</strong>')+'</div>';
}
function renderOnline(rows,scope,data){
  const container=$('#online-results');
  const valid=rows.filter(r=>r.matched>0&&r.store.channel==='online');
  const precise=Boolean(area.useRadius&&area.position);
  const orderCandidates=valid.filter(r=>r.complete&&!onlineCosts(r).belowMinimum);
  const full=orderCandidates.filter(r=>!precise||r.store.coverageMatch==='published-area');
  const needsAddress=precise?orderCandidates.filter(r=>r.store.coverageMatch!=='published-area'):[];
  const below=valid.filter(r=>r.complete&&onlineCosts(r).belowMinimum);
  const date=branchDates(valid,data.asOf);
  let html=channelHeading('online')+'<p class="comparison-note">'+escapeHtml(data.coverageNote||'נבדקו ספקי אונליין עם מקור לכיסוי היישוב. הזמינות לכתובת המדויקת נבדקת אצל הספק.')+'</p>';
  const savedMode=data.dataMode==='snapshot'||data.dataMode==='mixed';
  if(savedMode)html+='<p class="source-p data-notice">'+escapeHtml(data.dataMode==='snapshot'?'המחירים מבוססים על העותק השמור':'חלק מהמחירים מבוססים על העותק השמור')+(date?' · '+escapeHtml(date):'')+'</p>';
  if(!valid.length&&savedMode){
    html+='<div class="compare-empty">'+icon('truck')+'<h3>לא נמצאו מחירים למוצרי הסל בעותק השמור</h3><p>מקור המחירים החי אינו זמין לחלק מהספקים. אפשר לנסות שוב או לשנות יישוב.</p><button class="secondary" data-action="compare">ניסיון נוסף</button></div>';
  }else if(!valid.length&&data.deliveryOptions?.length){
    html+='<p class="source-p">נמצאו אפשרויות הזמנה ליישוב. אין עדיין מחיר מאומת לכל הסל אצל הספקים האלה.</p>';
  }else if(!valid.length){
    html+='<div class="compare-empty">'+icon('truck')+'<h3>אין תוצאת אונליין מאומתת לסל באזור הזה</h3><p>אין כרגע נתוני מחיר וכיסוי מספיקים להשוואת הסל באונליין ליישוב שבחרת.</p><button class="secondary" data-action="area">שינוי העדפות</button></div>';
  }else{
    if(full.length){const best=full[0].totalAgorot;
      const tied=full.filter(row=>row.totalAgorot===best).length;
      const lead=full.length===1?'סכום המוצרים בסל המלא היחיד':tied>1?'סכום המוצרים הנמוך משותף ל־'+tied+' הצעות אונליין':'סכום המוצרים הנמוך לסל מלא';
      html+='<div class="verdict">'+icon('truck')+'<strong>'+escapeHtml(lead)+' · '+money(best)+' לפני משלוח</strong></div>';
    }
    if(!full.length&&!below.length&&!needsAddress.length)html+='<div class="compare-empty"><h3>אף הצעת אונליין באזור לא כוללת מחיר לכל הסל</h3><button class="secondary" data-action="area">שינוי אזור החיפוש</button></div>';
    html+='<div class="result-counts"><span><b>'+full.length+'</b> סלים מלאים</span>'+(below.length?'<span><b>'+below.length+'</b> מתחת למינימום</span>':'')+'</div>'+
    '<p class="pricing-terms">הדירוג לפי סכום המוצרים לפני משלוח. דמי משלוח, מינימום הזמנה וזמינות לכתובת משפיעים על העלות בפועל.'+(date?' '+escapeHtml(date)+'.':'')+'</p>';
    if(full.length)html+=resultGroup('online-full','סלים מלאים לפני משלוח',full,scope,()=> '');
    if(needsAddress.length)html+=resultGroup('online-address','סלים שמחכים לאימות הכתובת',needsAddress,scope,()=> '', 'הרשת מפרסמת כיסוי ליישוב. כדי לדעת אם היא מגיעה לנקודה שלך יש לבדוק את הכתובת באתר ההזמנות.');
    if(below.length)html+=resultGroup('online-below','סלים מתחת למינימום ההזמנה',below,scope,()=> 'מתחת למינימום');
  }
  if(Array.isArray(data.unavailableStores)&&data.unavailableStores.length)html+='<p class="source-p">מקורות שלא החזירו מחירון חי בעת הבדיקה: '+escapeHtml(data.unavailableStores.join(' · '))+'.</p>';
  if(data.deliveryOptions?.length)html+='<section class="delivery-discovery"><h3>משלוחים נוספים ליישוב</h3><p>החנויות הבאות מפרסמות שירות ליישוב. ניתן לבדוק אצלן את המחירים ואת זמינות המשלוח.</p><ul>'+merchantOptions(data.deliveryOptions,escapeHtml,sourceLink,orderButton)+'</ul></section>';
  if(Array.isArray(data.references)&&data.references.length){
    html+='<details class="online-reference"><summary>ספקים עם כיסוי אזורי וללא מחירון תואם ('+data.references.length+')</summary><p class="source-p">הספקים האלה מפרסמים כיסוי ליישוב. לא נמצא מחירון מאומת לכתובת ולכן אינם נכללים בדירוג.</p>'+data.references.map(ref=>'<p class="source-p"><strong>'+escapeHtml(ref.name||ref.chain)+'</strong> · '+[sourceLink(ref.coverageUrl,'אזורי משלוח'),sourceLink(ref.orderUrl,'לאתר ההזמנות')].filter(Boolean).join(' · ')+orderButton(ref)+'</p>').join('')+'</details>';
  }
  if(data.sourceUrl)html+='<p class="fine-print">'+sourceLink(data.sourceUrl,'מקור מחירי האונליין')+'</p>';
  container.innerHTML=html;
}
function channelHeading(channel){
  return '<h3 class="channel-heading">'+icon(modeIcons[channel])+(channel==='online'?'השוואה באונליין':'השוואה בסניפים')+'</h3>';
}
function channelSlot(channel){
  return '<section class="channel-result" id="'+channel+'-results">'+channelHeading(channel)+'<p class="comparison-note" role="status">משווים מחירים באזור…</p></section>';
}
let physicalDirectoryPromise;
async function fallbackPhysical(point,mode,radiusKm){
  if(!physicalDirectoryPromise)physicalDirectoryPromise=fetch('/data/branches.json',{signal:AbortSignal.timeout(6000)})
    .then(r=>{if(!r.ok)throw Error();return r.json();}).catch(error=>{physicalDirectoryPromise=null;throw error;});
  const directory=await physicalDirectoryPromise;
  const locations=mappedBranches(directory.stores,point,mode,radiusKm);
  const prices=new Map(catalog.stores.map(store=>[store.id.replaceAll('/','|'),store]));
  const stores=locations.map(place=>({...prices.get(place.id),...place,prices:prices.get(place.id)?.prices || {},dataMode:'snapshot'}));
  return {locations,stores,coverage:directory.coverage};
}
async function fetchChannel(channel,epoch,scope,city){
  if(channel==='physical'&&!physicalPoint()&&!area.physicalScope){
    const target=area,anchor=await localityAnchor(city).catch(()=>null);
    if(epoch!==compareEpoch||target!==area)return;
    if(anchor?.rural){applyCityAnchor(target,anchor,'auto');save(areaKey,target);}
  }
  // A locality reference is sufficient to measure branch distances. Delivery requires the shopper's own point.
  const point=channel==='physical'?physicalPoint():area.position;
  const nearby=channel==='physical'&&point;
  const nearest=nearby&&area.physicalScope==='nearest';
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.min(180000,30000+Object.keys(scope).length*1800));
  try {
    const path=channel==='online'?'/api/online':'/api/basket';
    const res=point ? await fetch(path,{method:'POST',headers:{'content-type':'application/json'},signal:controller.signal,
      body:JSON.stringify({city,items:scope,lat:point.lat,lon:point.lon,...(nearest?{searchMode:'nearest'}:nearby?{radiusKm:area.radiusKm}:{})})})
      : await fetch(path+'?'+new URLSearchParams({city,items:JSON.stringify(scope)}),{signal:controller.signal});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(!Array.isArray(data.results))throw Error();
    if(epoch!==compareEpoch)return;
    if(nearby){
      const acceptable=store=>store&&Number.isFinite(distanceKm(point,store))&&(nearest||distanceKm(point,store)<=area.radiusKm);
      const locations=(data.locations||[]).filter(acceptable).map(store=>({...store,distanceKm:distanceKm(point,store)}))
        .sort((a,b)=>a.distanceKm-b.distanceKm);
      data.locations=nearest?locations.slice(0,nearestCount):locations;
      const nearbyIds=new Set(data.locations.map(s=>s.id));
      data.results=data.results.filter(row=>acceptable(row.store)&&(!nearest||nearbyIds.has(row.store.id)));
    }
    const rows=eligibleRows(data,scope);
    if(channel==='online')renderOnline(rows,scope,data);
    else renderComparison(rows,scope,{...data,mode:nearby?'nearby':'live'});
  }catch{
    if(epoch!==compareEpoch)return;
    if(channel==='online'){
      if(currentGuide?.deliveryOptions?.length){
        renderOnline([],scope,{deliveryOptions:currentGuide.deliveryOptions,coverageNote:'מקור מחירי האונליין אינו זמין כרגע. אפשר לבדוק משלוח ישירות אצל הספקים באזור.'});
        $('#online-results').insertAdjacentHTML('beforeend','<button class="secondary" data-action="compare">ניסיון נוסף</button>');
      }else{
      $('#online-results').innerHTML=channelHeading('online')+'<div class="compare-empty"><h3>מקור מחירי האונליין אינו זמין כרגע</h3><p>אפשר לנסות שוב עם אותו סל ויישוב.</p><button class="secondary" data-action="compare">ניסיון נוסף</button></div>';
      }
    }else{
      let fallback={stores:storeScope().map(s=>({...s,dataMode:'snapshot'}))};
      if(nearby){
        try {fallback=await fallbackPhysical(point,nearest?'nearest':'radius',area.radiusKm);}
        catch {fallback.coverageNote='מדריך המיקומים אינו זמין כרגע. היקף התוצאות מוגבל לעותק המקומי.';}
      }
      if(epoch!==compareEpoch)return;
      renderComparison(compareBasket(fallback.stores,scope),scope,{...fallback,mode:nearby?'fallback-radius':'fallback',
        totalStores:fallback.stores.length,asOf:catalog.asOf,sourceUrl:catalog.sourceUrl});
    }
  }finally{clearTimeout(timer);}
}
function clearComparison(){
  ++compareEpoch;comparisonOpen=false;$('#comparison').hidden=true;$('#nav-compare').classList.remove('current');$('#nav-catalog').classList.add('current');
}
function scheduleRecompare(){
  ++compareEpoch; clearTimeout(comparisonTimer);
  if(!validItems(basket).length){clearComparison();return;}
  $('#comparison').innerHTML=renderComparisonHeading()+'<p class="comparison-note" role="status">מעדכנים את ההשוואה…</p>';
  comparisonTimer=setTimeout(()=>startComparison(false),300);
}
async function startComparison(scroll=true){
  clearTimeout(comparisonTimer);
  if(!validItems(basket).length){
    if(scroll){if($('#dialog').open)$('#dialog').close();showBasketDialog();}
    return;
  }
  if(scroll&&$('#dialog').open)$('#dialog').close();
  if(!readyArea()){comparisonOpen=true;showArea();return;}
  const epoch=++compareEpoch, scope={...basket},city=area.city;
  const container=$('#comparison');container.hidden=false;comparisonOpen=true;container.classList.toggle('loading-panel',scroll);
  resultDetails=new Map();pendingGroups=new Map();orderStores.clear();resetSplit();
  $('#nav-compare').classList.add('current');$('#nav-catalog').classList.remove('current');
  const channels=area.mode==='both'?['physical','online']:[area.mode];
  const jump=channels.length>1?'<div class="channel-nav"><a href="#physical-results">'+icon('store')+' לסניפים</a><a href="#online-results">'+icon('truck')+' לאונליין</a></div>':'';
  container.innerHTML=renderComparisonHeading()+jump+channels.map(channelSlot).join('')+(channels.includes('physical')?'<div id="split-choice"></div>':'');
  if(scroll){container.focus({preventScroll:true});container.scrollIntoView({block:'start'});}
  await Promise.all(channels.map(channel=>fetchChannel(channel,epoch,scope,city)));
  if(epoch===compareEpoch)container.classList.remove('loading-panel');
}
function catalogNav(){
  $('#nav-compare').classList.remove('current');$('#nav-catalog').classList.add('current');
  $('#catalog').focus({preventScroll:true});$('#catalog').scrollIntoView({block:'start'});
}
function basketNav(){
  if(matchMedia('(max-width:680px)').matches){showBasketDialog();return;}
  const box=$('#basket');box.focus({preventScroll:true});box.scrollIntoView({block:'center'});
}
$('#comparison').addEventListener('toggle',event=>{
  const card=event.target;
  if(!(card instanceof HTMLDetailsElement))return;
  if(card.matches('[data-split]')){showSplit(card);return;}
  if(!card.open)return;
  const body=card.querySelector('.result-body'),record=resultDetails.get(Number(card.dataset.result));
  if(record&&body&&!body.childNodes.length)body.innerHTML=detailMarkup(record.row,record.scope);
},true);
document.addEventListener('click',event=>{
  const btn=event.target.closest('[data-action]');if(!btn)return;
  const id=btn.dataset.id;
  switch(btn.dataset.action){
    case 'order-prompt':showOrderPrompt(btn.dataset.store);break;
    case 'copy-order-prompt':void copyOrderPrompt();break;
    case 'compare-nearest':void compareNearest();break;
    case 'filter-intent':{
      selectedIntent=btn.dataset.intent||'';category='';selectedBrand='';selectedSize='';limit=18;
      renderCatalog();[...$('#product-intents').querySelectorAll('button')].find(b=>b.dataset.intent===selectedIntent)?.focus({preventScroll:true});break;
    }
    case 'reset-filters':selectedBrand='';selectedSize='';limit=18;renderCatalog();break;
    case 'category':{
      category=btn.dataset.category||'';selectedBrand='';selectedSize='';limit=18;renderCatalog();
      [...$('#categories').querySelectorAll('button')].find(b=>b.dataset.category===category)?.focus({preventScroll:true});break;
    }
    case 'add':case 'increase':updateQuantity(id,1);break;
    case 'decrease':updateQuantity(id,-1);break;
    case 'product':showProduct(id);break;
    case 'about':about();break;
    case 'area':showArea();break;
    case 'close':$('#dialog').close();break;
    case 'gps':requestPosition();break;
    case 'search-place':lookupPlace();break;
    case 'search-register':lookupPlace(true);break;
    case 'pick-place':chooseMatch(Number(btn.dataset.index));break;
    case 'pin-coordinates':{
      const parts=$('#pin-coordinates').value.trim().split(/[,;\s]+/).map(Number);
      if(parts.length===2)choosePoint(parts[0],parts[1]);
      else showLocationNote('יש להזין קו רוחב וקו אורך, למשל 32.07090, 34.78330.');
      break;
    }
    case 'compare':startComparison();break;
    case 'more-results':expandGroup(btn);break;
    case 'clear-search':clearSearch();break;
    case 'retry-search':runSearch();break;
  }
});
$('#dialog').addEventListener('close',()=>{if(!$('#dialog').open)currentDialog='';});
$('#dialog').addEventListener('cancel',event=>{if(firstSetup&&currentDialog==='area')event.preventDefault();});
$('#dialog').addEventListener('click',event=>{if(event.target===$('#dialog')&&!(firstSetup&&currentDialog==='area'))$('#dialog').close();});
$('#brand-filter').addEventListener('change',event=>{selectedBrand=event.target.value;selectedSize='';limit=18;renderCatalog();});
$('#size-filter').addEventListener('change',event=>{selectedSize=event.target.value;limit=18;renderCatalog();});
$('#search').addEventListener('input',runSearch);
$('#search-clear').addEventListener('click',clearSearch);
$('#search-form').addEventListener('submit',event=>{event.preventDefault();catalogNav();});
$('#nav-catalog').addEventListener('click',catalogNav);
$('#nav-compare').addEventListener('click',()=>startComparison());
$('#nav-basket').addEventListener('click',basketNav);
$('#mobile-basket').addEventListener('click',()=>showBasketDialog());
$('#load-more').addEventListener('click',showMoreProducts);
for(const node of document.querySelectorAll('[data-icon]')){node.outerHTML=icon(node.dataset.icon);}
document.addEventListener('error',event=>{
  const image=event.target;
  if(image instanceof HTMLImageElement && image.closest('.product-art')){
    const target=image.closest('.product-art');
    const code=image.dataset.sku;
    if(code && !code.startsWith('produce:') && !image.src.includes('/api/photo?') && !image.dataset.retried){
      image.dataset.retried='1';image.src='/api/photo?'+new URLSearchParams({barcode:code});return;
    }
    image.remove();
    if(!target.querySelector('svg'))target.insertAdjacentHTML('afterbegin',icon('package')+'<span class="art-label">'+(code?.startsWith('produce:')?'צילום המוצר חסר':'צילום אריזה חסר')+'</span>');
  }
},true);
async function fetchJson(path){
  const resp=await fetch(path);
  if(!resp.ok)throw Error(path);
  return resp.json();
}
async function initialize(){
  const [snapshot,mapping,produce]=await Promise.allSettled([fetchJson('./data/catalog.json'),fetchJson('./data/photos.json'),fetchJson('./data/produce.json')]);
  if(snapshot.status==='fulfilled'&&Array.isArray(snapshot.value?.products)&&Array.isArray(snapshot.value?.stores)) catalog=snapshot.value;
  else snapshotFailed=true;
  photos=mapping.status==='fulfilled'&&typeof mapping.value==='object'&&mapping.value?mapping.value:{};
  const loose=produce.status==='fulfilled' && Array.isArray(produce.value?.products)?produce.value.products.filter(p=>p.kind==='weighed' && p.unit==='kg'):[];
  catalog.products=[...catalog.products,...loose].map(p=>indexItem({...p,id:String(p.id)}));
  lastSearchList=null;
  for(const p of catalog.products){products.set(p.id,p);}
  const saved=readSaved(areaKey,{});
  area={city:typeof saved?.city==='string'?saved.city:'',mode:Object.hasOwn(modeLabels,saved?.mode)?saved.mode:''};
  if(Object.hasOwn(locationModes,saved?.locationType)&&saved.locationType!=='city'&&validGeoPoint(saved?.position?.lat,saved?.position?.lon)){
    Object.assign(area,{position:{lat:saved.position.lat,lon:saved.position.lon},useRadius:true,locationType:saved.locationType,
      locationLabel:String(saved.locationLabel||locationModes[saved.locationType]).slice(0,160),
      locationAccuracy:Number.isFinite(saved.locationAccuracy)?saved.locationAccuracy:null,placeQuery:String(saved.placeQuery||'').slice(0,100),houseNumber:String(saved.houseNumber||'').slice(0,10),radiusKm:radii.includes(saved.radiusKm)?saved.radiusKm:3});
  }
  if(['nearest','radius','city'].includes(saved?.physicalScope))area.physicalScope=saved.physicalScope;
  if(!area.position && ['nearest','radius'].includes(area.physicalScope)&&validGeoPoint(saved?.settlementAnchor?.lat,saved?.settlementAnchor?.lon)){
    const {lat,lon,source,year}=saved.settlementAnchor;
    area.settlementAnchor={lat,lon,source,year};
    if(saved.physicalPreference==='auto')area.physicalPreference='auto';
    if(area.physicalScope==='radius')area.radiusKm=radii.includes(saved.radiusKm)?saved.radiusKm:5;
  }
  firstSetup=!readyArea();
  renderCatalog();renderBasket();
  if(firstSetup)showArea();else void refreshGuide();
  loadPriceRanges().catch(()=>{}).finally(()=>{
    rangeIndexReady=true;renderCatalog();renderBasket();
    if(currentDialog==='product'&&openProductId)showProduct(openProductId,false);
    for(const [id] of validItems(basket))if(!rangeFor(id)){rangeJobs.add(id);}
    runRangeJobs();
  });
  // Load the larger searchable index separately; first-use location and saved baskets work while it downloads.
  try{
    const expanded=await fetchJson('./data/assortment.json');
    if(!Array.isArray(expanded.rows)||!expanded.rows.length)throw Error('Invalid product index');
    const seen=new Set(catalog.products.map(p=>skuIdentity(p.id)));
    extraCatalog=[...catalog.products];
    const pinned=new Map(extraCatalog.map((p,i)=>[skuIdentity(p.id),i]));
    for(const [id,name,brand,size,category] of expanded.rows){
      const key=skuIdentity(id);
      if(!id||!name)continue;
      if(seen.has(key)){
        const i=pinned.get(key);
        if(i!==undefined){
          const item=extraCatalog[i];
          extraCatalog[i]=indexItem({...item,searchTerms:[...(item.searchTerms||[]),name]});
        }
        continue;
      }
      const p=indexItem({id,name,brand,size,category});
      seen.add(key);extraCatalog.push(p);products.set(id,p);
    }
    expandedDate=expanded.updated||'';
    lastSearchList=null;renderCatalog();
  }catch{expandedFailed=true;renderCatalog();}

}
initialize();
