import {regulatedPrice,controlSource,verifiedOn,validThrough} from './regulated-shop.mjs';
import {ui,isEnglish,displayName,displayCity,storeHeading,productLabel} from './locale.mjs';
import {loadPriceRanges,getSavedRange,validRange} from './price-ranges.mjs';
import {basketEstimate} from './estimates.mjs';
import {progressivePrices} from './progressive-prices.mjs';
import {guideMarkup,merchantOptions,deliveryText} from './area-guide.mjs';
import {nearestCount,radii} from './physical-scope.mjs';
import {areaPrices,localRows,updatePrices,reportUrl,pendingEstimate} from './local-search.mjs';
import {loadOfferDirectory,loadAreaIndex} from './region-loader.mjs';
import {compareBasket,validItems,distanceKm,cityKey} from './compare.mjs';
import {icon} from './icons.mjs';
import {renderDepartments} from './department-browser.mjs';
import {brandEvidence,createBrandPicker} from './brand-picker.mjs';
import {departmentLabel,departments} from './departments.mjs';
import {checkoutLine,inactiveBasketLine} from './shopping-eligibility.mjs';
import {identityFor} from './product-identities.mjs';
import {productImage,variantImage,loadVisuals} from './catalog-images.mjs';
import {familyById,familyForSku,skuInfo,swapKey,originalSku,packSwaps,unpackSwaps,swapSummary} from './equivalents.mjs';
import {combinedRange,comparablePack,groupCards,priceMatches,splitChoices} from './catalog-groups.mjs';
import {browseProducts,facetCounts,indexItem,isIngredientSearch,packSizeConflict,productFacet,searchIndexed,searchSuggestion,skuIdentity,sortCatalogCards} from './catalog-search.mjs';
import {onlineCosts,additionalDeliveryOptions,recentDeliveryReview} from './online.mjs';
import {orderLink,orderPrompt} from './order-prompt.mjs';
import {canonicalCity,canonicalStreet,cityNames,geoFailureMessage,locateDevice,localityAnchor,localityCenter,parseFullAddress,searchPlaces,suggestLocality,validGeoPoint} from './location.mjs';
import {bestTwoStoresAsync} from './split.mjs';
import {nearbyStoreMap,mapCoverage,storeMapId,labelStoreMarker,reservePriceLabel} from './store-map.mjs';
import {googleMapsDestination} from './directions.mjs';
import {rankCompleteBaskets,basketChoices} from './comparison-ranking.mjs';
import {areaForStorage,shoppingStorage,basketKey,productKey,areaKey,activeKey} from './privacy.mjs';
import {connectSavedBaskets,savedBasketRequest} from './saved-baskets.mjs';
import {activeBasket} from './active-basket.mjs';
import {shopPage,shopPath} from './shop-routes.mjs';

const $ = selector => document.querySelector(selector);
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function safeUrl(value) {
  if (!value || typeof value !== 'string') return '';
  try {
    const url = new URL(value, location.href);
    return url.protocol === 'https:' ? url.href : '';
  } catch {return '';}
}
const isolatedDemo=window.parent!==window&&new URLSearchParams(location.search).get('demo')==='design';
function readSaved(key, fallback) {
  if(isolatedDemo)return fallback;
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; }
}
const device=shoppingStorage();
function save(key,value) { if(isolatedDemo)return;try {device.write(key, JSON.stringify(key===areaKey?areaForStorage(value):value));} catch {} }
function reloadIfCleared(){
  if(!isolatedDemo && device.expired()){
    document.body.hidden=true;
    location.replace(shopPath('account',isEnglish()));
  }
}
window.addEventListener?.('storage',reloadIfCleared);
window.addEventListener?.('pageshow',reloadIfCleared);
let basket,allowedSwaps;
function loadItems(items){
  ({items:basket,allowed:allowedSwaps}=unpackSwaps(Object.fromEntries(validItems(items))));
}
function basketPayload(){return packSwaps(basket,allowedSwaps);}
loadItems(readSaved(basketKey,{}));
let removedItem=null;
function canUndoRemoval(){
  return removedItem&&removedItem.basket===basket&&removedItem.link===linked.id&&
    !basket[removedItem.id]&&!['conflict','loading'].includes(linked.status)&&!inactiveBasketLine(cachedProduct(removedItem.id));
}
const linked=activeBasket({
  request:savedBasketRequest,
  persist:value=>save(activeKey,value),
  changed(status){
    if(status==='saved' && JSON.stringify(basketPayload())!==JSON.stringify(linked.items)){
      removedItem=null;
      loadItems(linked.items);
      rememberBasket();
      storePriceCoverage=new Map();
      renderCatalog();
      renderBasket();
    }else if(removedItem&&!canUndoRemoval()){
      removedItem=null;
      renderBasket();
    }else renderSync();
  }
});
const savedProducts=readSaved(productKey,[]);
const products=new Map((Array.isArray(savedProducts)?savedProducts:[]).filter(p=>p&&typeof p.id==='string').map(p=>[p.id,p]));
const disputedKeys=new Set();
let catalog={products:[],stores:[]}, area={city:'',mode:''}, category='', query='', limit=18;
let selectedIntent='',selectedBrand='',selectedSize='';
const brandPicker=createBrandPicker($,ui,()=>{limit=18;renderCatalog();});
let departmentId='',subId='',ceiling='',catalogScroll=0;
let foldedSource,foldedCards,activeChoices;
let networkProducts=[], searchState='idle', searchEpoch=0, searchTimer, searchController;
let extraCatalog=[], expandedDate='', expandedFailed=false, nextSearchCursor=null, lastSearchList=null, filteredSearchList=[];
let firstSetup=true;
let compareEpoch=0, comparisonOpen=false, comparisonTimer, currentDialog='';
let activeView='catalog';
let savedComparison=null, savedComparisonRequest=0;
let snapshotFailed=false, resultDetails=new Map(), pendingGroups=new Map(), noticeTimer;
const locale=ui('he-IL','en-IL');
const currencyFormatter=new Intl.NumberFormat(locale,{style:'currency',currency:'ILS',minimumFractionDigits:2});
const labelCollator=new Intl.Collator(locale,{numeric:true});
const publishedDateFormatter=new Intl.DateTimeFormat(locale,{timeZone:'Asia/Jerusalem'});
const money = amount => currencyFormatter.format(amount/100);
const dateFmt = value => {
  if (!value) return ui('מועד לא ידוע','Date unknown');
  const date = new Date(value); return Number.isNaN(date.valueOf()) ? ui('מועד לא ידוע','Date unknown') : publishedDateFormatter.format(date);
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
function sourceLink(url,text=ui('למקור המחירים','Price source')) {
  const safe=safeUrl(url);return safe ? '<a href="'+escapeHtml(safe)+'" target="_blank" rel="noopener noreferrer">'+escapeHtml(text)+'</a>' : '';
}
function physicalPoint(preference=area){return preference.position || preference.settlementAnchor || null;}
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
function localizedPlaceLabel(kind,label){
  if(kind==='gps') return ui('המיקום שלי','My location');
  if(kind==='pin') return ui('נקודה במפה','Point on map');
  return displayName(label);
}
function areaName(){
  if(!readyArea())return ui('העדפות קנייה','Shopping preferences');
  const place=[localizedPlaceLabel(area.locationType,area.locationLabel),displayCity(area.city)].filter(Boolean).join(' · ');
  return place+' · '+(modeLabels[area.mode]||ui('בחירת אופן קנייה','Choose a shopping mode'));
}
function choiceTitle(info){
  const he=info.he.replace(/^(ביצי.+?), (\d+) יחידות/,'$2 $1');
  return ui(he,info.en);
}
function cachedProduct(id){
  id=originalSku(id)||id;
  const family=familyById(id);
  if(family)return {id,name:choiceTitle(family),flexible:true};
  return products.get(id)||{id,name:id,category:'',size:'',brand:''};
}
function productTitle(p){
  const info=skuInfo(p.id);
  if(!info)return productLabel(p.alias||p.fullName||p.name||p.id);
  const brand=info.he.includes(' · ')?'':displayName(p.brand);
  return [choiceTitle(info),brand].filter(Boolean).join(' · ');
}
function localizedDepartment(label){
  const d=departments.find(d=>d.he===label);
  return d?ui(d.he,d.en):displayName(label);
}
function selectedPack(store,id){
  const code=store.selectedSkus?.[id];
  if(!code||!familyById(id))return '';
  const p=cachedProduct(code);
  const original=originalSku(id);
  if(original===code){
    const label=store.keptForMinimum?.includes(id)?ui('המקורי נשמר כדי להגיע למינימום הזמנה','Original kept to meet order minimum'):ui('ללא החלפה','Original item');
    return '<small class="chosen-pack">'+label+' · <bdi>'+escapeHtml(code)+'</bdi></small>';
  }
  const quote=store.originalQuotes?.[id];
  const before=quote?.date&&quote.amount>0?ui('מחיר מקורי ליחידה ','Original unit price ')+money(quote.amount)+' · '+dateFmt(quote.date):
    ui('אין מחיר מקורי להשוואה','Original price unavailable');
  const source=quote?.source&&safeUrl(quote.source)?sourceLink(quote.source,ui('מקור','Source')):'';
  const note=original?'<small class="price-date">'+before+(source?' · '+source:'')+'</small>':'';
  const label=original?ui('חלופה: ','Substitute: '):'';
  const undo=original&&!savedComparison&&allowedSwaps.has(original)?'<button type="button" class="chip" data-action="reject-swap" data-id="'+escapeHtml(original)+'">'+ui('רק המקורי','Keep original')+'</button>':'';
  return note+'<small class="chosen-pack">'+label+(p.name===code&&!skuInfo(code)?'':escapeHtml(productTitle(p))+' · ')+ui('ברקוד ','Barcode ')+'<bdi>'+escapeHtml(code)+'</bdi></small>'+undo;
}
function packLabel(product){
  return packSizeConflict(product)?ui('דיווחי משקל סותרים. בדקו את האריזה','Conflicting weights. Check the pack'):displayName(product.size);
}
function detailsLine(product){
  if(product.flexible&&!familyById(product.id)?.ids.length)return ui('אין כרגע מוצר תואם מאומת','No verified matches right now');
  if(product.flexible)return ui('המחיר הנמוך בכל סניף, ללא העדפת מותג','Lowest price per store, any brand');
  const info=skuInfo(product.id);
  if(info?.warning)return ui('יש הבדל בין הדיווחים. בדקו את האריזה','Listings differ. Check the pack');
  if(info)return ui('ברקוד ','Barcode ')+product.id;
  const labels=[product.brand,product.manufacturer].filter(Boolean).map(displayName);
  const parts=[...new Set([...labels,packLabel(product)].filter(Boolean))];
  if(product.previousDate)parts.unshift(ui('פרטים קודמים מיום ','Previous listing from ')+dateFmt(product.previousDate));
  return parts.join(' · ');
}
function snapshotDates(){
  if(!catalog.asOf)return '';
  return catalog.oldestAsOf&&catalog.oldestAsOf!==catalog.asOf ? dateFmt(catalog.oldestAsOf)+'–'+dateFmt(catalog.asOf) : dateFmt(catalog.asOf);
}
function unitsLabel(n){return n===1?ui('יחידה אחת','1 item'):n+ui(' יחידות',' items');}
function shoppingItems(source=basket){
  return validItems(source).filter(([id])=>!inactiveBasketLine(cachedProduct(id)));
}
function quantities(){return shoppingItems().reduce((sum,[,count])=>sum+count,0);}
function basketQuantityLabel(items=shoppingItems()){
  let packages=0,kilograms=0;
  for(const [id,qty] of items) {
    if(weighedItem(id))kilograms+=qty;
    else packages+=qty;
  }
  const units=packages===1?ui('יחידה אחת','1 unit'):packages+ui(' יחידות',' units');
  if(!kilograms)return units;
  return [packages?units:'',kilograms+ui(' ק״ג',' kg')].filter(Boolean).join(' + ');
}
function basketSummary(items){
  const products=items.length===1?ui('מוצר אחד','1 item'):items.length+ui(' מוצרים',' items');
  return products+' · '+basketQuantityLabel(items);
}
function stepper(id, quantity, name){
  const key=escapeHtml(id), label=escapeHtml(displayName(name)), step=weighedItem(id)?ui('ק״ג','1 kg'):ui('יחידה','one pack');
  return '<div class="stepper" dir="ltr"><button data-action="decrease" data-id="'+key+'" aria-label="'+ui('הפחתת ','Remove ')+step+ui(' של ',' of ')+label+'">'+icon('minus')+'</button><span>'+quantity+(weighedItem(id)?ui(' ק״ג',' kg'):'')+'</span><button data-action="increase" data-id="'+key+'" aria-label="'+ui('הוספת ','Add ')+step+ui(' של ',' of ')+label+'">'+icon('plus')+'</button></div>';
}
function rememberBasket(){
  save(basketKey,basketPayload());
  save(productKey,validItems(basket).map(([id])=>cachedProduct(id)));
}
function showNotice(message){
  const el=$('#notice');el.textContent=message;el.hidden=false;
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{el.hidden=true;},5500);
}
function updateQuantity(id,delta,allowUndo=true){
  if (!id||delta>0&&inactiveBasketLine(cachedProduct(id))) return;
  const count=(basket[id]||0)+delta;
  if (count>999) {showNotice(ui('אפשר להוסיף עד 999 יחידות מאותו מוצר.','You can add up to 999 units of one product.'));return;}
  if(delta>0&&!basket[id]&&validItems(basket).length>=80){showNotice(ui('אפשר להשוות עד 80 מוצרים שונים בסל.','You can compare up to 80 different products in one basket.'));return;}
  removedItem=allowUndo&&count===0&&basket[id]&&!inactiveBasketLine(cachedProduct(id))&&linked.status!=='conflict'
    ?{basket,link:linked.id,id,quantity:basket[id],allowed:allowedSwaps.has(id)}:null;
  if (count>0) basket[id]=count; else {delete basket[id];allowedSwaps.delete(id);}
  rememberBasket();linked.edit(basketPayload());storePriceCoverage=new Map();
  const focused=document.activeElement, parentScope=focused?.closest('dialog,.catalog,.basket');
  const oldAction=focused?.dataset?.action;
  renderCatalog();renderBasket();
  if(currentDialog==='basket')showBasketDialog(false);
  if(currentDialog==='product')showProduct(id,false);
  if(parentScope && oldAction){
    const match=[...parentScope.querySelectorAll('[data-id]')].find(btn=>btn.dataset.id===id &&
      (btn.dataset.action===oldAction || (oldAction==='add'&&btn.dataset.action==='increase') || (!count&&btn.dataset.action==='add')));
    // Removing the last unit removes its control from the DOM. Keep keyboard
    // focus inside the basket, on another row or the continue-shopping action.
    const fallback=!match&&count<=0&&['decrease','remove-item'].includes(oldAction)&&parentScope.id==='basket'
      ?parentScope.querySelector('[data-action="decrease"], [data-action="catalog-nav"]'):null;
    (match||fallback)?.focus({preventScroll:true});
  }
  $('#announcer').textContent=productTitle(cachedProduct(id))+' · '+(count?(weighedItem(id)?count+ui(' ק״ג',' kg'):unitsLabel(count))+ui(' בסל',' in basket'):ui('הוסר מהסל','removed from basket'));
  if(comparisonOpen) scheduleRecompare();
}
const fetchedRanges=new Map();
const pendingRanges=new Map();
const rangeJobs=new Set();
let localData,localLoad,localArea,localState,localFailure=false;
const localSession={};
let localController;
function physicalDirectory(){
  return physicalDirectoryPromise??=loadOfferDirectory().catch(error=>{physicalDirectoryPromise=null;throw error;});
}
async function localPrices(selection,signal){
  for(let attempt=0;attempt<2;attempt++){
    const directory=await physicalDirectory();
    signal.throwIfAborted();
    try{
      const index=await loadAreaIndex(selection,directory,fetch,signal);
      if(!index?.stores)throw Error('Local prices unavailable');
      return {branches:directory.stores,index,byId:new Map(directory.stores.map(s=>[s.id,s]))};
    }catch(error){
      if(signal.aborted||error.status!==409||attempt)throw error;
      physicalDirectoryPromise=null;
    }
  }
}
const localEnabled=()=>readyArea()&&area.mode!=='online';
const areaIdentity=()=>JSON.stringify([area.city,area.mode,area.physicalScope,area.radiusKm,physicalPoint()]);
function syncLocal(){
  const key=areaIdentity();
  if(localArea!==key){
    localState?.request?.abort();
    localController?.abort();
    localArea=key;localState=null;localData=null;localLoad=null;localFailure=false;
    $('#local-only').checked=false;
  }
  if(localEnabled()&&!localData&&!localLoad&&!localFailure){
    const controller=localController=new AbortController();
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]);
    localLoad=localPrices({...area},signal).then(data=>{
      if(!controller.signal.aborted)localData=data;
    }).catch(()=>{if(!controller.signal.aborted)localFailure=true;}).finally(()=>{
      if(controller.signal.aborted)return;
      localLoad=null;renderCatalog();renderBasket();
      if(currentDialog==='product'&&openProductId)showProduct(openProductId,false);
    });
  }
  if(localData&&localEnabled()&&!localState)localState=areaPrices(area,localData.branches,localData.index,new Date(),localSession);
  $('#local-filter').hidden=!localEnabled();
  $('#local-only').disabled=!localState;
  $('#local-info').textContent=localFailure?ui('המחירים באזור לא נטענו','Area prices unavailable'):
    !localState?ui('טוענים מחירים באזור','Loading area prices'):
    ui('לפי מחירים שמורים ובדיקות בסניפים. אין אישור מלאי.','Saved and checked branch prices. Stock unconfirmed.');
}
function nearbyQuotes(p){
  return localRows(localState,p);
}
function localBadge(rows){
  if(!rows.length)return '';
  const best=rows.reduce((a,b)=>a.amount<=b.amount?a:b);
  const label=best.saved?ui('מחיר שמור באזור','Saved nearby'):ui('נבדק באזור','Checked nearby');
  const source=escapeHtml(storeHeading(best.store))+' · <time datetime="'+escapeHtml(best.date)+'">'+escapeHtml(dateFmt(best.date))+'</time>';
  return '<span class="local-offer">'+label+(rows.length>1?ui(' החל מ־',' from '):' · ')+'<bdi>'+money(best.amount)+'</bdi><small>'+source+'</small></span>';
}
function quoteDetails(p){
  if(!localState||p.review==='changed'||!/^(?:\d+|produce:[a-z-]+)$/.test(p.id))return '';
  const quotes=[...nearbyQuotes(p)].sort((a,b)=>a.amount-b.amount);
  const items=quotes.map(({store,amount,date,url,saved})=>
    '<li><strong>'+escapeHtml(storeHeading(store))+'</strong> · <bdi>'+money(amount)+'</bdi>'+(p.unit==='kg'?ui(' לק״ג',' per kg'):'')+'<br>'+
    escapeHtml([displayCity(store.city),displayName(store.address)].filter(Boolean).join(' · '))+
    '<br>'+escapeHtml(dateFmt(date))+' · '+sourceLink(reportUrl(url,date,date),saved?ui('מקור מחיר שמור','Saved price source'):ui('מקור הבדיקה','Checked price source'))+'</li>').join('');
  const list=items?'<ul>'+items+'</ul>':'';
  return '<section class="local-sources"><h3>'+ui('סניפים באזור שלך','Stores in your area')+'</h3>'+
    '<p role="status">'+(items?ui('מחיר מדווח אינו אישור מלאי.','A price report does not confirm stock.'):
      ui('אין הצעה מקומית להצגה. אפשר לבדוק עכשיו מול הסניפים.','No local quote to show. Check stores now.'))+'</p>'+
    '<button class="secondary" data-action="check-local" data-id="'+escapeHtml(p.id)+'"'+(localState.pending===p.id?' disabled':'')+'>'+ui('בדיקת מחיר באזור','Check local price')+'</button>'+list+'</section>';
}
// Keep the basket and location out of request URLs, including city-only checks.
function postShoppingRequest(path,fields,headers,signal){
  return fetch(path,{method:'POST',credentials:'omit',headers:{...headers,'content-type':'application/json'},signal,body:JSON.stringify(fields)});
}
async function checkLocal(id){
  if(!localState||localState.pending===id||!/^(?:\d+|produce:[a-z-]+)$/.test(id)||cachedProduct(id).review==='changed')return;
  const state=localState;
  const status=msg=>{
    if(state!==localState||currentDialog!=='product'||openProductId!==id)return;
    const panel=$('#dialog .local-sources');
    if(!panel)return;
    panel.querySelector('button').disabled=!!state.pending;
    panel.querySelector('p').textContent=msg;
  };
  state.request?.abort();
  const request=state.request=new AbortController();
  state.pending=id;status(ui('בודקים מול הסניפים…','Checking stores…'));
  try{
    const point=area.physicalScope==='city'?null:physicalPoint();
    const fields={city:area.city,items:{[id]:1}};
    const headers={'X-Price-Wait':'extended'},signal=AbortSignal.any([state.request.signal,AbortSignal.timeout(30000)]);
    if(point)Object.assign(fields,{lat:point.lat,lon:point.lon},area.physicalScope==='nearest'?{searchMode:'nearest'}:{radiusKm:area.radiusKm});
    const res=await postShoppingRequest('/api/basket',fields,headers,signal);
    if(!res.ok)throw Error('Price check failed');
    const data=await res.json();
    if(!Array.isArray(data.results))throw Error('Missing results');
    if(state!==localState||state.request!==request)return;
    updatePrices(state,[id],data,priceRecordUrl);
    state.pending=false;
    renderCatalog();
    if(currentDialog==='product'&&openProductId===id)showProduct(id,false);
    if(data.truncated||data.dataMode==='snapshot')status(ui('הבדיקה חלקית. מוצגים רק מחירים שאומתו.','Partial check. Only verified prices are shown.'));
    else if(!nearbyQuotes(cachedProduct(id)).length)status(ui('לא התקבל מחיר מהסניפים באזור. אין מידע על המלאי.','No local price returned. Stock is unknown.'));
  }catch{
    if(state!==localState||state.request!==request)return;
    updatePrices(state,[id],{results:[],truncated:true},priceRecordUrl);
    state.pending=false;
    renderCatalog();
    if(currentDialog==='product'&&openProductId===id)showProduct(id,false);
    status(ui('הבדיקה לא הושלמה. אפשר לנסות שוב.','Could not complete the check. Try again.'));
  }
}
let rangeIndexReady=false, rangeObserver, rangeWorkers=0, openProductId='';
const weighedItem=id=>id.startsWith('produce:');
const exactRange=id=>products.get(id)?.review==='changed'?undefined:fetchedRanges.get(id)||getSavedRange(id);
function rangeFor(id){
  const family=familyById(id);
  return family?combinedRange(family.ids.map(cachedProduct),exactRange):exactRange(id);
}
function priceExtremes(r){
  if(r.minAgorot===r.maxAgorot)return '<strong><bdi>'+money(r.maxAgorot)+'</bdi></strong>';
  return '<strong class="extremes"><bdi data-high="'+r.maxAgorot+'">'+money(r.maxAgorot)+'</bdi> <small>'+ui('עד','to')+'</small> <bdi data-low="'+r.minAgorot+'">'+money(r.minAgorot)+'</bdi></strong>';
}
function channelName(channel){
  if(channel==='mixed')return ui('אומדן ארצי · סניפים ואונליין לפני משלוח','National estimate · In store and online before delivery');
  return channel==='online'?ui('אונליין לפני משלוח','Online before delivery'):ui('אומדן ארצי','National estimate');
}
function rangeProof(price,max){
  const label=max?ui('מקור המחיר הגבוה','Highest price source'):ui('מקור המחיר הנמוך','Lowest price source');
  const channel=(max?price.highChannel:price.lowChannel)||price.channel;
  const dates=price.asOf===price.latestAsOf?dateFmt(price.asOf):dateFmt(price.asOf)+' / '+dateFmt(price.latestAsOf);
  const store=localData?.byId.get(max?price.maxStoreId:price.minStoreId);
  const branch=channel==='physical'&&store?.status==='physical'&&!store.retainedAsOf?
    ' · '+escapeHtml([storeHeading(store),displayCity(store.city)].filter(Boolean).join(' · ')):'';
  const url=reportUrl(max?price.maxSourceUrl:price.sourceUrl,price.asOf,price.latestAsOf);
  return '<div>'+sourceLink(url,label)+' · '+channelName(channel)+branch+
    (price.unit==='kg'?'':' · <bdi>'+escapeHtml(price.id)+'</bdi>')+' · '+escapeHtml(dates)+'</div>';
}
function displayedFamily(choices){
  const family=familyForSku(choices[0].id);
  return family?.ids.every(id=>choices.some(p=>p.id===id&&!p.review))?family:null;
}
function groupEstimate(choices,details=false){
  const r=combinedRange(choices,exactRange);
  if(!r)return localBadge(choices.flatMap(nearbyQuotes))||(rangeIndexReady?ui('אין כרגע מחיר מאומת','No verified price available'):ui('טוענים מחירים','Loading prices'));
  const family=displayedFamily(choices);
  const extendsFamily=family&&family.ids.length<choices.length;
  const scope=(extendsFamily?ui('כל האפשרויות · ','All options · '):'')+channelName(r.channel);
  const sizes=family?'':'<small>'+ui('האפשרויות עשויות להיות שונות בגודל או בסוג','Sizes or varieties may differ')+'</small>';
  const cover=r.count===r.total?'':ui('מחירים ל־','Prices for ')+r.count+ui(' מתוך ',' of ')+r.total;
  const summary=localBadge(choices.flatMap(nearbyQuotes))+'<small>'+scope+'</small>'+priceExtremes(r)+(cover?'<small class="sample-count">'+cover+'</small>':'')+sizes;
  if(!details)return summary;
  const auto=extendsFamily&&combinedRange(choices.filter(p=>family.ids.includes(p.id)),exactRange);
  return summary+rangeProof(r.high,true)+rangeProof(r.low,false)+
    (auto?'<div>'+ui('בטווח הבחירה האוטומטית בלבד','Eligible for automatic selection')+priceExtremes(auto)+'</div>':'');
}
function groupPrice(choices,index){
  return '<span class="price-from estimated-range grouped-price" data-range-group="'+index+'">'+groupEstimate(choices)+'</span>';
}
function amountRange(low,high) {
  return low===high?money(low):money(low)+'–'+money(high);
}
function rangeLabel(id) {
  if(products.get(id)?.review==='changed')return ui('יש לבדוק את המוצר והאריזה','Verify product and pack');
  const r=rangeFor(id);
  const local=localState?.noQuote.has(skuIdentity(id))?
    '<small>'+ui('לא התקבל מחיר באזור בבדיקה האחרונה','No local price in the last check')+'</small>':
    localBadge(nearbyQuotes(cachedProduct(id)));
  if(!r)return local||(rangeIndexReady?(fetchedRanges.has(id)?ui('טרם פורסם אומדן','No estimate available'):ui('בודקים מחירים…','Checking prices…')):ui('טוענים אומדן…','Loading estimate…'));
  const label=r.channel==='online'?ui('מחיר אונליין לפני משלוח','Online price before delivery'):
    r.channel==='mixed'?channelName(r.channel):r.branchCount===1?
      ui('אומדן ארצי מסניף אחד','National estimate, one store'):ui('אומדן ארצי','National estimate');
  return local+'<small>'+label+(r.unit==='kg'?ui(' לק״ג',' per kg'):ui(' לאריזה',' per pack'))+'</small>'+priceExtremes(r);
}
function estimateDetails(id) {
  const r=rangeFor(id);
  if(!r)return '<p class="product-estimate" data-range-id="'+escapeHtml(id)+'">'+rangeLabel(id)+'</p>';
  if(r.combined)return '<section class="product-estimate"><h3>'+rangeLabel(id)+'</h3>'+rangeProof(r,true)+rangeProof(r,false)+'</section>';
  const dates=r.asOf===r.latestAsOf?dateFmt(r.asOf):dateFmt(r.asOf)+'–'+dateFmt(r.latestAsOf);
  const proofs=r.maxSourceUrl&&r.sourceUrl!==r.maxSourceUrl?sourceLink(r.sourceUrl,ui('מקור המחיר הנמוך','Lowest price source'))+' · '+sourceLink(r.maxSourceUrl,ui('מקור המחיר הגבוה','Highest price source')):sourceLink(r.sourceUrl,ui('מקור המחיר','Price source'));
  return '<section class="product-estimate"><h3>'+rangeLabel(id)+'</h3><p>'+escapeHtml(r.channel==='online'?ui(r.scope,r.scope?.includes('שופרסל')?'Shufersal online prices before delivery':'Online prices before delivery'):ui(r.scope,r.retail?'Saved physical store prices':'Reported prices at physical stores nationwide'))+' · '+(r.branchCount===1?ui('מקור אחד','One source'):r.branchCount+ui(' סניפים',' stores'))+' · '+dates+'</p>'+(r.channel==='physical'?rangeProof(r,false)+(r.maxStoreId!==r.minStoreId?rangeProof(r,true):''):proofs)+'</section>';
}
function requestRange(id) {
  if(familyById(id)||products.get(id)?.review==='changed')return;
  if(rangeFor(id)||fetchedRanges.has(id)||pendingRanges.has(id))return pendingRanges.get(id);
  const job=(async()=>{
    try {
      const response=await fetch('/api/product-range?'+new URLSearchParams({id}),{signal:AbortSignal.timeout(15000)});
      const r=response.ok?await response.json():null;
      if(r?.id===id&&validRange(r))fetchedRanges.set(id,r);
      else if(response.ok)fetchedRanges.set(id,null);
      if(fetchedRanges.get(id)&&['ascending','descending'].includes($('#catalog-sort').value)&&
        !$('#local-only').checked&&filteredSearchList.some(card=>card.id===id||card.choices?.some(p=>p.id===id)))renderCatalog();
      for(const el of document.querySelectorAll('[data-range-id]'))if(el.dataset.rangeId===id)el.innerHTML=fetchedRanges.has(id)?rangeLabel(id):ui('אומדן אינו זמין כרגע','Price estimate currently unavailable');
      for(const el of document.querySelectorAll('[data-range-group]')){
        const choices=filteredSearchList[Number(el.dataset.rangeGroup)]?.choices;
        if(choices?.some(p=>p.id===id))el.innerHTML=groupEstimate(choices);
      }
      if(currentDialog==='variants'&&activeChoices?.some(p=>p.id===id)){
        const panel=$('#dialog .group-estimate');
        if(panel)panel.innerHTML=groupEstimate(activeChoices,true);
      }
      if(basket[id]||basket[familyForSku(id)?.id])renderBasket();
      if(currentDialog==='product'&&openProductId===id&&rangeFor(id))showProduct(id,false);
    }catch{for(const el of document.querySelectorAll('[data-range-id]'))if(el.dataset.rangeId===id)el.textContent=ui('אומדן אינו זמין כרגע','Price estimate currently unavailable');}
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
      if(e.target.dataset.rangeGroup!==undefined){
        const choices=filteredSearchList[Number(e.target.dataset.rangeGroup)]?.choices||[];
        for(const p of choices){
          if(!e.isIntersecting)rangeJobs.delete(p.id);
          else if(comparablePack(p)&&!exactRange(p.id)&&!fetchedRanges.has(p.id))rangeJobs.add(p.id);
        }
        continue;
      }
      const id=e.target.dataset.rangeId;
      if(e.isIntersecting&&!rangeFor(id)&&!fetchedRanges.has(id)){rangeJobs.add(id);rangeObserver.unobserve(e.target);}
      else if(!e.isIntersecting)rangeJobs.delete(id);
    }
    runRangeJobs();
  },{rootMargin:'80px'});
  for(const el of document.querySelectorAll('#cards [data-range-id]'))if(!rangeFor(el.dataset.rangeId))rangeObserver.observe(el);
  for(const el of document.querySelectorAll('#cards [data-range-group]'))rangeObserver.observe(el);
}
function runRangeJobs(){
  while(rangeJobs.size&&rangeWorkers<3){
    const id=rangeJobs.values().next().value;rangeJobs.delete(id);rangeWorkers++;
    Promise.resolve(requestRange(id)).finally(()=>{rangeWorkers--;runRangeJobs();});
  }
}
function estimateBasket(items){
  if(!items.length)return '';
  const local=area.mode==='physical'&&pendingBranchMarkup(Object.fromEntries(items),true);
  const summary='<p class="basket-summary">'+escapeHtml(basketSummary(items))+'</p>';
  const result=basketEstimate(items,rangeFor);
  if(!result.count)return summary+(local||'<p class="basket-estimate muted">'+ui('עדיין אין אומדן לסל.','No basket estimate yet.')+'</p>');
  const title=result.complete?ui('אומדן ארצי לסל','National basket estimate'):ui('אומדן ארצי ל־','National estimate for ')+result.count+ui(' מתוך ',' of ')+items.length+ui(' מוצרים',' products');
  const online=items.some(([id])=>['online','mixed'].includes(rangeFor(id)?.channel));
  const origin=online?ui('כולל פריטים עם אומדן ממחירון אונליין, לפני משלוח.','Includes items estimated from online prices, before delivery.'):ui('לפי טווחי המחיר של המוצרים, לפני משלוח.','Based on the items’ price ranges, before delivery.');
  const national='<div class="basket-estimate"><span>'+title+'</span><strong><bdi>'+amountRange(result.low,result.high)+'</bdi></strong><small>'+origin+'</small></div>';
  return summary+(local?local+comparisonDisclosure(ui('טווח ארצי להשוואה','National range'),national):national);
}
let guideEpoch=0;
let currentGuide=null;
async function refreshGuide(){
  const node=$('#area-guide');if(!node)return;
  const epoch=++guideEpoch;
  currentGuide=null;node.hidden=true;node.innerHTML='';
  if(!readyArea())return;
  const precise=area.locationType&&area.locationType!=='city'&&area.position;
  try{
    const response=await fetch('/api/area-services',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({city:area.city,...(precise?{lat:precise.lat,lon:precise.lon}:{})})});
    if(!response.ok)return;
    const data=await response.json();
    if(epoch!==guideEpoch)return;
    currentGuide=data;
    node.innerHTML=guideMarkup(data,area.mode,escapeHtml,sourceLink,money);node.hidden=activeView!=='catalog'||!node.innerHTML;
  }catch{}
}
let regulatedOnly=false;
function priceCeiling(product){
  const rate=regulatedPrice(product);
  if(!rate)return '';
  const date=dateFmt(rate.effective);
  return '<a class="ceiling" href="'+controlSource+'" target="_blank" rel="noopener noreferrer">'+
    ui('תקרת מחיר','Price cap')+' <bdi>'+money(rate.agorot)+'</bdi> · '+ui('באילת','Eilat')+
    ' <bdi>'+money(rate.eilat)+'</bdi><small>'+ui('בתוקף מ־','Effective ')+date+' ↗</small></a>';
}
function buildCard(product,index){
  if(product.choices){
    const choices=product.choices,added=choices.reduce((n,p)=>n+(basket[p.id]||0),0);
    const name=escapeHtml(displayName(product.name));
    const art=variantImage(product);
    if(product.family){
      const {id}=product.family,title=choiceTitle(product.family);
      const control=basket[id]?stepper(id,basket[id],title):
        '<button class="add" data-action="add" data-id="'+escapeHtml(id)+'" aria-label="'+escapeHtml(ui('הוספת ','Add ')+title+ui(' ללא העדפת מותג',' with any brand'))+'">'+icon('plus')+'</button>';
      return '<article class="product flexible"><span class="variant-art">'+art+'</span><div class="product-info">'+
        '<strong class="product-name">'+escapeHtml(title)+'</strong><p class="product-meta">'+ui('הזול בכל סניף מבין ','Lowest price per store across ')+product.family.ids.length+ui(' מוצרים תואמים',' matching items')+'</p>'+
        groupPrice(choices,index)+
        '<div class="product-actions"><button class="pick-brand" data-action="variants" data-group="'+index+'" aria-haspopup="dialog">'+ui('בחירה ידנית','Choose item')+icon('chevron-down')+'</button>'+control+'</div></div></article>';
    }
    return '<article class="product"><button type="button" class="variant-card" data-action="variants" data-group="'+index+
      '" aria-haspopup="dialog"><span class="variant-art">'+art+'</span><span class="product-info"><span class="product-name">'+name+
      '</span><span class="product-meta">'+choices.length+ui(' אפשרויות',' options')+(added?' · '+added+ui(' בסל',' in basket'):'')+
      '</span>'+groupPrice(choices,index)+'<span class="variant-cta">'+ui('בחירת מוצר','Choose product')+icon('chevron-down')+'</span></span></button></article>';
  }
  const id=String(product.id), name=escapeHtml(productTitle(product)), escaped=escapeHtml(id);
  const [art,,bg]=artFor(product);
  const image=productImage(product);
  const price='<span class="price-from estimated-range" data-range-id="'+escaped+'">'+rangeLabel(id)+'</span>';
  return '<article class="product"><button class="product-art" style="--art-bg:'+bg+'" data-action="product" data-id="'+escaped+'" aria-label="'+ui('פרטים על ','Details for ')+name+'">'+image+'</button><div class="product-info"><button class="product-name" data-action="product" data-id="'+escaped+'">'+name+'</button><p class="product-meta">'+escapeHtml(skuInfo(id)||product.size||product.previousDate?detailsLine(product):[displayName(product.brand),ui('ברקוד ','Barcode ')+id].filter(Boolean).join(' · '))+'</p>'+(!product.manufacturer&&product.unit!=='kg'?'<span class="maker-status">'+ui('היצרן לא אומת','Manufacturer unverified')+'</span>':'')+priceCeiling(product)+'<div class="product-actions">'+price+(basket[id]?stepper(id,basket[id],product.name):'<button class="add" data-action="add" data-id="'+escaped+'" aria-label="'+ui('הוספת ','Add ')+name+ui(' לסל',' to basket')+'">'+icon('plus')+'</button>')+'</div></div></article>';
}
function showChoices(choices,open=true){
  activeChoices=choices;
  const {inBasket,current,review}=splitChoices(choices,basket);
  const family=displayedFamily(choices);
  const manual=family?current.filter(p=>!family.ids.includes(p.id)):[];
  const automatic=family?current.filter(p=>family.ids.includes(p.id)):current;
  const rows=list=>list.map(p=>{
    const id=escapeHtml(p.id),r=rangeFor(p.id);
    const price='<span data-range-id="'+id+'">'+(r?rangeLabel(p.id)+' <small>'+escapeHtml(dateFmt(r.latestAsOf||r.asOf))+'</small>':localBadge(nearbyQuotes(p))||ui('אין אומדן שמור','No saved estimate'))+'</span>';
    const control=basket[p.id]?stepper(p.id,basket[p.id],p.name):
      '<button class="add" data-action="add" data-id="'+id+'" aria-label="'+ui('הוספת ברקוד ','Add barcode ')+id+'">'+icon('plus')+'</button>';
    return '<div class="variant-row"><span class="variant-art">'+variantImage(p)+'</span><button type="button" class="variant-info" data-action="product" data-id="'+id+'">'+
      '<strong>'+escapeHtml(productTitle(p))+'</strong><span>'+escapeHtml(detailsLine(p))+'</span>'+
      (skuInfo(p.id)&&!skuInfo(p.id).warning?'':'<span>'+ui('ברקוד ','Barcode ')+'<bdi>'+id+'</bdi></span>')+
      (p.review==='changed'?ui('בדקו את פרטי האריזה','Check pack details'):price)+'</button>'+control+'</div>';
  }).join('');
  const more=(label,list)=>list.length?'<details class="variant-more"><summary>'+label+' ('+list.length+')</summary>'+rows(list)+'</details>':'';
  const content='<section class="group-estimate">'+groupEstimate(choices,true)+'</section>'+
    '<p class="variant-hint">'+ui('בחרו לפי האריזה והברקוד. ההשוואה תתבצע עבור המוצר שבחרתם.','Check the pack and barcode. Only the product you choose will be compared.')+'</p>'+
    (inBasket.length?'<h3>'+ui('בסל שלך','In your basket')+'</h3>'+rows(inBasket):'')+
    rows(automatic.slice(0,4))+more(ui('אפשרויות נוספות','More options'),automatic.slice(4))+
    more(ui('לבחירה ידנית בלבד','Manual selection only'),manual)+
    more(ui('פרטים קודמים או אריזה שדורשת בדיקה','Previous listings or packs to check'),review);
  showDialog('variants',family?choiceTitle(family):displayName(choices[0].name),content,open);
  loadVisuals($('#dialog-content'));
}
function browseDepartment(id,sub){
  departmentId=id;subId=sub||'';selectedBrand='';selectedSize='';ceiling='';limit=18;
  $('#product-filters').open=false;
  renderCatalog();
  const target=sub!==undefined
    ?$('#subdepartments [aria-pressed="true"]'):id?$('#departments [aria-pressed="true"]'):$('#departments button');
  target?.focus({preventScroll:true});
  target?.scrollIntoView({block:'nearest',inline:'center'});
  $('#catalog').scrollIntoView({block:'start'});
}
function listProducts(){
  if(!lastSearchList) {
    const remote=networkProducts.filter(p=>!disputedKeys.has(skuIdentity(p.id))&&
      !(basket[p.id]&&inactiveBasketLine(cachedProduct(p.id))));
    lastSearchList=searchIndexed(extraCatalog.length?extraCatalog:catalog.products,remote,query);

  }
  return lastSearchList;
}
const intentLabels={fresh:ui('פירות וירקות טריים','Fresh fruit and vegetables'),drinks:ui('מיצים ומשקאות','Juices and drinks'),other:ui('מוצרים אחרים','Other products')};
function filterValue(p,field){
  if(field==='size')return packSizeConflict(p)?'':p.size;
  // Keep original supplier labels for identity and exact search. Only normalize the menu.
  const label=(p.brand||'').replace(/^(?:ה?יצרן\s*:|מיוצר ע["״]י)\s*/,'')
    .split(/(?:\.\s*יבואן|,\s*(?:רחוב|רח['׳]|ח\.צ|ת\.ד\.)|\s+CIF:)/)[0]
    .replace(/\s+בע["״]מ$/,'').trim();
  if(/^(?:רחוב\s|רח['׳]\s|ת\.ד\.|דרך .+\d)|\d{6,}/.test(label))return '';
  return /^(?:מונדלז|מונדליז|מונדלייז)$/.test(label)?'מונדלייז':label;
}
function filterOptions(node,items,field,selected,all) {
  const values=[...new Set(items.map(p=>filterValue(p,field)).filter(Boolean))]
    .map(value=>({value,label:displayName(value)})).sort((a,b)=>labelCollator.compare(a.label,b.label));
  if(!values.some(v=>v.value===selected))selected='';
  node.innerHTML='<option value="">'+all+'</option>'+values.map(({value,label})=>'<option value="'+escapeHtml(value)+'"'+(value===selected?' selected':'')+'>'+escapeHtml(label)+'</option>').join('');
  node.value=selected;node.disabled=!values.length;
  return selected;
}
function sortedCatalogName(card){
  return card.family?choiceTitle(card.family):card.choices?displayName(card.name):productTitle(card);
}
function lowestCatalogPrice(card,localOnly){
  if(localOnly){
    const quotes=(card.choices||[card]).flatMap(nearbyQuotes);
    return quotes.reduce((min,row)=>Math.min(min,row.amount),Infinity);
  }
  const range=card.choices?combinedRange(card.choices,exactRange):exactRange(card.id);
  return range?.minAgorot;
}
function renderCatalog(){
  syncLocal();
  const browser=$('#department-browser');
  const loadingIndex=!extraCatalog.length&&!expandedFailed;
  const loading=loadingIndex||searchState==='loading';
  browser.hidden=!!query||loadingIndex||regulatedOnly&&!departmentId;
  const section=query?{list:listProducts(),title:''}:renderDepartments(listProducts(),departmentId,subId);
  const base=section.list;
  const hasIntent=Boolean(query && isIngredientSearch(query));
  const counts=hasIntent?facetCounts(base):{};
  const kinds=Object.keys(intentLabels).filter(k=>counts[k]);
  if(!kinds.includes(selectedIntent))selectedIntent='';
  const intents=$('#product-intents');
  intents.hidden=!hasIntent || kinds.length<2;
  intents.innerHTML=intents.hidden?'':['',...kinds].map(k=>'<button type="button" class="intent-choice" data-action="filter-intent" data-intent="'+k+'" aria-pressed="'+(selectedIntent===k)+'">'+(intentLabels[k]||ui('כל הסוגים','All types'))+(loading?'':' <span>'+Number(k?counts[k]:base.length).toLocaleString(locale)+'</span>')+'</button>').join('');
  const group=selectedIntent?base.filter(p=>productFacet(p)===selectedIntent):base;
  $('#categories').hidden=!query;
  const cats=query?[...new Set(group.map(departmentLabel))]:[];
  if(category&&!cats.includes(category))category='';
  $('#categories').innerHTML=['',...cats].map(cat=>'<button class="chip" aria-pressed="'+(category===cat)+'" data-action="category" data-category="'+escapeHtml(cat)+'">'+icon(cat?artFor({category:cat})[0]:'grid')+escapeHtml(localizedDepartment(cat)||ui('הכול','All'))+'</button>').join('');
  const byCategory=category?group.filter(p=>departmentLabel(p)===category):group;
  const scanDay=new Date().toISOString().slice(0,10);
  const current=scanDay<=validThrough&&scanDay>=verifiedOn;
  $('#regulated').hidden=!current;
  if(!current)regulatedOnly=false;
  const department=regulatedOnly?byCategory.filter(p=>regulatedPrice(p,scanDay)):byCategory;
  $('#regulated').setAttribute('aria-pressed',String(regulatedOnly));
  const note=$('#control-note');
  note.hidden=!regulatedOnly;
  if(regulatedOnly)note.innerHTML=ui('אריזות שאומתו בלבד. התקרה אינה מחיר בחנות. ','Verified packs only. The cap is not a store price. ')+
    '<a href="'+controlSource+'" target="_blank" rel="noopener noreferrer">'+ui('מקור ממשלתי','Official source')+' · '+dateFmt(verifiedOn)+' ↗</a>';
  $('#product-filters').hidden=!(query||departmentId) || !department.length;
  if(query||departmentId){
    selectedBrand=filterOptions($('#brand-filter'),department,'brand',selectedBrand,ui('הכול','All'));
    const brands=selectedBrand?department.filter(p=>filterValue(p,'brand')===selectedBrand):department;
    selectedSize=filterOptions($('#size-filter'),brands,'size',selectedSize,ui('כל הגדלים','All sizes'));
    filteredSearchList=selectedSize?brands.filter(p=>!packSizeConflict(p)&&p.size===selectedSize):brands;
  }else filteredSearchList=department;
  $('#price-filter').value=ceiling;
  $('#price-filter').disabled=!rangeIndexReady;
  $('#price-filter-note').hidden=!ceiling;
  const onlyLocal=$('#local-only').checked&&localState;
  if(onlyLocal)filteredSearchList=filteredSearchList.filter(p=>nearbyQuotes(p).some(x=>!ceiling||x.amount<=Number(ceiling)));
  else if(ceiling)filteredSearchList=filteredSearchList.filter(p=>p.review!=='changed'&&priceMatches(ceiling,getSavedRange(p.id)));
  if(onlyLocal)$('#price-filter-note').hidden=true;
  filteredSearchList=brandPicker.filter(filteredSearchList);
  if(foldedSource!==filteredSearchList){
    foldedSource=filteredSearchList;
    foldedCards=regulatedOnly?filteredSearchList.slice():groupCards(filteredSearchList,!brandPicker.active&&!selectedBrand&&!selectedSize&&!ceiling&&!onlyLocal,query);
    if(departmentId&&!query)foldedCards.sort((a,b)=>Number(!!b.family)-Number(!!a.family));
  }
  const sort=$('#catalog-sort');
  if(!query&&!departmentId)sort.value='relevance';
  const priceSort=['ascending','descending'].includes(sort.value);
  $('#sort-scope').hidden=!priceSort;
  $('#sort-scope').textContent=onlyLocal?ui('לפי המחיר הנמוך באזור שנבחר.','Sorted by lowest price in your selected area.'):
    ui('לפי המחיר הנמוך באומדן הארצי, לפני משלוח. מוצרים ללא אומדן בסוף.','Sorted by lowest national estimate before delivery. Items without estimates appear last.');
  filteredSearchList=sortCatalogCards(foldedCards,sort.value,sortedCatalogName,card=>lowestCatalogPrice(card,onlyLocal),labelCollator);
  $('#reset-product-filters').hidden=!brandPicker.active && !selectedBrand && !selectedSize && !ceiling && !onlyLocal;
  const size=filteredSearchList.length;
  $('#result-count').textContent=loading?ui('טוענים…','Loading…'):size===1?ui('תוצאה אחת','1 result'):size.toLocaleString(locale)+ui(' תוצאות',' results');
  $('#catalog-title').textContent=regulatedOnly?ui('מוצרים בפיקוח','Price-controlled products'):query?ui('תוצאות החיפוש','Search results'):section.title||ui('קנייה לפי מחלקה','Shop by department');
  let status;
  if(loadingIndex)status=ui('טוענים את הקטלוג…','Loading the catalog…');
  else if(searchState==='loading')status=ui('מחפשים גם במאגר הארצי…','Searching the national catalog…');
  else if(searchState==='error')status=ui('המקור הארצי אינו זמין. מוצגים המוצרים שנמצאו עד כה.','The national catalog is unavailable. Showing the products found so far.');
  else if(query&&searchState==='done')status=ui('תוצאות מהקטלוג ומהמחירונים הארציים. ניתן לחפש גם באמצעות הברקוד המלא.','Results from the catalog and national price lists. You can also search by full barcode.');
  else if(expandedDate)status=ui('מוצרים לפי ברקוד ופירות וירקות לפי ק״ג · הקטלוג עודכן ב־','Packaged products by barcode and fresh produce by kg. Catalog updated ')+dateFmt(expandedDate)+ui('. המחיר נבדק לפי הסניף והסל.','. Compare your basket for prices at individual stores.');
  else if(snapshotFailed)status=ui('הקטלוג השמור אינו זמין. אפשר לחפש במאגר הארצי.','The saved catalog is unavailable. You can still search the national catalog.');
  else if(expandedFailed)status=ui('הקטלוג המורחב לא נטען. מוצגים מוצרי הפתיחה. אפשר לחפש גם במאגר הארצי.','The full catalog could not be loaded. Showing featured products. You can also search the national catalog.');
  else status=catalog.products.length?ui('מוצרים לפי ברקוד ופירות וירקות לפי ק״ג. הסכום הסופי מוצג בהשוואת הסל.','Packaged products by barcode and fresh produce by kg. Compare your basket for store totals.'):'';
  $('#catalog-status').textContent=status;
  $('#catalog-status').hidden=!loading&&searchState!=='error'&&!snapshotFailed&&!expandedFailed;
  const emptyTitle=loading?ui('מחפשים מוצרים…','Searching for products…'):onlyLocal&&department.length?ui('לא נמצאו מחירים באזור בסינון שנבחר','No matching local prices'):searchState==='error'?ui('החיפוש הארצי לא הושלם','The national search did not finish'):ui('לא נמצאו מוצרים','No products found');
  const emptyAction=onlyLocal?'<button data-action="reset-filters">'+ui('הצגת כל המוצרים','Show all products')+'</button>':searchState==='error'?'<button data-action="retry-search">'+ui('ניסיון חוזר','Try again')+'</button>':query?'<button data-action="clear-search">'+ui('חזרה לקטלוג','Back to catalog')+'</button>':'';
  $('#cards').innerHTML=size?filteredSearchList.slice(0,limit).map(buildCard).join('') : '<div class="empty-search">'+icon('search')+'<h3>'+emptyTitle+'</h3><p>'+ui('אפשר לנסות שם מותג, מילים אחרות או ברקוד מדויק.','Try a brand name, another search term or the full barcode.')+'</p>'+emptyAction+'</div>';
  loadVisuals($('#cards'));
  if(!loading&&!base.length&&!onlyLocal&&!ceiling&&searchState==='done'&&nextSearchCursor===null){
    const suggestion=searchSuggestion(query,extraCatalog.length?extraCatalog:catalog.products);
    if(suggestion){
      const button=document.createElement('button');
      button.type='button';
      button.className='search-suggestion';
      button.textContent=ui('התכוונת ל־','Did you mean ')+suggestion+'?';
      button.addEventListener('click',()=>{
        $('#search').value=suggestion;
        $('#search').focus({preventScroll:true});
        runSearch();
      });
      $('#cards .empty-search p').replaceWith(button);
    }
  }
  observePriceCards();
  $('#cards').setAttribute('aria-busy',String(loading));
  const more=$('#load-more');
  more.hidden=size<=limit&&(category!==''||selectedBrand||selectedSize||ceiling||selectedIntent||nextSearchCursor===null);
  more.disabled=searchState==='loading'&&size<=limit;
  $('#search-clear').hidden=!query;
}
async function loadSearchPage(epoch,cursor){
  const controller=new AbortController();searchController=controller;
  const timer=setTimeout(()=>controller.abort(),22000);
  const params={q:query};
  if(cursor!==null)params.cursor=String(cursor);
  try{
    const resp=await postShoppingRequest('/api/products',params,{},controller.signal);
    if(!resp.ok)throw Error();
    const data=await resp.json();
    if(!Array.isArray(data.products))throw Error();
    if(epoch!==searchEpoch)return;
    const seen=new Set(networkProducts.map(p=>skuIdentity(p.id)));
    for(const product of data.products){
      if(!product?.id||!product.name||checkoutLine(product))continue;
      const key=skuIdentity(product.id);
      if(seen.has(key))continue;
      seen.add(key);
      const p=indexItem({...product,id:String(product.id)});
      networkProducts.push(p);
      if(!products.has(p.id)||(!basket[p.id]&&inactiveBasketLine(cachedProduct(p.id))))products.set(p.id,p);
    }
    nextSearchCursor=data.nextCursor??null;
    searchState='done';lastSearchList=null;
  }catch{if(epoch===searchEpoch)searchState='error';}
  finally{clearTimeout(timer);if(epoch===searchEpoch)renderCatalog();}
}
function runSearch(){
  ceiling='';
  query=$('#search').value.trim();category='';selectedIntent='';selectedBrand='';selectedSize='';limit=18;networkProducts=[];lastSearchList=null;nextSearchCursor=null;searchState='idle';
  clearTimeout(searchTimer);searchController?.abort();
  const epoch=++searchEpoch;
  if(query.length>=2){searchState='loading';searchTimer=setTimeout(()=>loadSearchPage(epoch,null),280);}
  renderCatalog();
  if(query&&$('#search')===document.activeElement&&$('#search').getBoundingClientRect().top<0)
    $('#catalog').scrollIntoView({block:'start',behavior:'instant'});
}
function showMoreProducts(){
  limit+=18;
  if(!category && !selectedBrand && !selectedSize && !ceiling && !selectedIntent && nextSearchCursor!==null && filteredSearchList.length<limit && searchState!=='loading'){
    searchState='loading';loadSearchPage(searchEpoch,nextSearchCursor);
  }
  renderCatalog();
}
function clearSearch(){
  $('#search').value='';runSearch();$('#search').focus({preventScroll:true});
}
function swapControl(item){
  if(item.review||!swapKey(item.id))return '';
  const label=ui('אפשר להחליף מותג','Allow brand swaps');
  return '<label class="chip"><input type="checkbox" data-action="allow-swap" data-id="'+escapeHtml(item.id)+'" aria-label="'+
    escapeHtml(label+' · '+productTitle(item))+'"'+(allowedSwaps.has(item.id)?' checked':'')+'>'+label+'</label>';
}
function setSwap(id,allow){
  if(!basket[id]||!swapKey(id)||allow&&cachedProduct(id).review)return;
  if(allow)allowedSwaps.add(id);else allowedSwaps.delete(id);
  rememberBasket();linked.edit(basketPayload());
  $('#announcer').textContent=productTitle(cachedProduct(id))+' · '+(allow?ui('אפשר להחליף מותג','Brand swaps allowed'):ui('רק המוצר המקורי','Original item only'));
  if(comparisonOpen&&!savedComparison){renderBasket();scheduleRecompare();}
}
function basketContent(){
  const items=shoppingItems();
  const undo=canUndoRemoval()?'<button type="button" class="secondary wide" data-action="undo-remove">'+ui('ביטול ההסרה האחרונה','Undo last removal')+'</button>':'';
  const excluded=validItems(basket).filter(([id])=>inactiveBasketLine(cachedProduct(id)));
  const notice=undo+(excluded.length?'<details class="basket-estimate"><summary>'+
    ui('שורות קופה שנשמרו ואינן בהשוואה','Saved checkout entries excluded from comparison')+' ('+excluded.length+')</summary>'+
    excluded.map(([id,n])=>'<div>'+escapeHtml(cachedProduct(id).name)+' × '+n+' <button type="button" class="chip" data-id="'+escapeHtml(id)+'" data-action="remove-receipt">'+ui('הסרה מהסל','Remove from basket')+'</button></div>').join('')+'</details>':'');
  const body=items.length?'<div class="basket-items">'+items.map(([id,qty])=>{
    const p=cachedProduct(id);
    const estimate=rangeFor(id)||nearbyQuotes(p).length?'<span class="unit">'+rangeLabel(id)+'</span>':'';
    const remove='<button type="button" class="chip" data-action="remove-item" data-id="'+escapeHtml(id)+'" aria-label="'+escapeHtml(ui('הסרה מהסל של ','Remove ')+productTitle(p))+'">'+ui('הסרה','Remove')+'</button>';
    return '<div class="basket-line"><div><strong>'+escapeHtml(productTitle(p))+'</strong><span class="unit">'+escapeHtml(detailsLine(p)||id)+'</span>'+estimate+swapControl(p)+remove+'</div>'+stepper(id,qty,p.name)+'</div>';
  }).join('')+'</div>' : '<div class="empty-basket"><div class="basket-art">'+icon('basket')+'</div><h3>'+ui('הסל עדיין ריק','Your basket is empty')+'</h3><p>'+ui('לחיצה על הפלוס ליד מוצר תוסיף אותו לסל שלך.','Use the plus button next to a product to add it to your basket.')+'</p></div>';
  return notice+body+estimateBasket(items)+'<div class="basket-bottom"><button type="button" class="secondary wide" data-action="catalog-nav">'+ui('המשך קנייה','Continue shopping')+'</button><button class="primary wide basket-action" data-action="compare" '+(!items.length?'disabled':'')+'>'+icon('scale')+ui(' השוואת מחירי הסל',' Compare basket prices')+'</button>'+(!isolatedDemo?'<button type="button" class="secondary wide" data-action="saved-baskets">'+ui('סלים שמורים','Saved baskets')+'</button>':'')+'<button class="location-link" data-action="area">'+icon('map-pin')+escapeHtml(areaName())+'</button></div>';
}
function renderSync(){
  const status=linked.status, sync=$('#active-sync');
  const name=linked.name || ui('הסל שלי','My basket');
  $('#basket-title').textContent=name;
  $('#mobile-count').textContent=name+' · '+basketQuantityLabel();
  sync.hidden=!linked.id;
  if(sync.hidden){sync.innerHTML='';return;}
  const conflict=status==='conflict', offline=status==='offline'||status==='limited';
  const label=conflict?ui('הסל השתנה במכשיר אחר. השינויים שלך נשמרו רק כאן.','This basket changed elsewhere. Your edits are only on this device.'):
    status==='limited'?ui('השינויים טרם סונכרנו. נסו שוב בעוד דקה.','Changes have not synced. Try again in a minute.'):
    offline?ui('הסל נשמר במכשיר. הסנכרון לא הושלם.','Saved on this device. Sync incomplete.'):
    status==='loading'?ui('טוענים סל שמור…','Loading saved basket…'):
    status==='saving'?ui('שומרים שינויים…','Saving changes…'):ui('השינויים נשמרים אוטומטית','Changes save automatically');
  sync.dataset.problem=String(conflict||offline);
  sync.dataset.state=status;
  sync.innerHTML='<span>'+label+'</span>'+
    (offline?'<button type="button" data-action="sync-retry">'+ui('ניסיון נוסף','Retry')+'</button>':'')+
    (conflict||offline?'<button type="button" data-action="keep-local">'+ui('המשך כעותק זמני','Keep as a temporary copy')+'</button>':
      status==='saved'?'<button type="button" data-action="new-temporary">'+ui('מעבר לסל זמני חדש','Start a temporary basket')+'</button>':'');
}
function renderBasket(){
  const qty=quantities();
  $('#basket-count').textContent=qty;$('#nav-count').textContent=qty;
  $('#dock-count').textContent=qty;$('#dock-count').hidden=!qty;
  $('#nav-basket').setAttribute('aria-label',ui('פתיחת סל הקניות, ','Open shopping basket, ')+basketQuantityLabel());
  $('#basket-body').innerHTML=basketContent();
  renderSync();
  $('#mobile-basket').hidden=!qty||activeView!=='catalog';
  $('#area-label').innerHTML=readyArea()?'<span class="selected-city">'+escapeHtml(localizedPlaceLabel(area.locationType,area.locationLabel) || displayCity(area.city))+'</span><span class="selected-mode"> · '+escapeHtml(area.mode==='both'?ui('גם וגם','Both'):modeLabels[area.mode]||ui('בחירה','Choose'))+'</span>':ui('בחירת אזור','Set area');
  const preferenceButton=$('.area-button');
  preferenceButton.setAttribute('aria-label',ui('בחירת מיקום ואופן הקנייה, ','Choose a location and shopping mode, ')+areaName());
  preferenceButton.title=areaName();
}
function showDialog(type,title,content,open=true){
  const dialog=$('#dialog');
  currentDialog=type;dialog.classList.toggle('sheet',type==='basket');
  $('#dialog-content').innerHTML='<div class="dialog-header"><h2 id="dialog-title">'+escapeHtml(title)+'</h2><button class="close" data-action="close" aria-label="'+ui('סגירה','Close')+'">'+icon('x')+'</button></div>'+content;
  if(open&&!dialog.open)dialog.showModal();
}
function renderAccountPage(view,loginFailed=false){
  const panel=$(view==='account'?'#account-panel':'#saved-baskets-panel');
  if(isolatedDemo){
    panel.textContent=ui('ניהול חשבון וסלים זמין בגרסת הבדיקה המלאה.','Account and basket management are available in the full test version.');
    return;
  }
  panel.replaceChildren();
  const content=document.createElement('div');
  panel.append(content);
  connectSavedBaskets(content,{ui,escapeHtml,isEnglish,getBasket:basketPayload,loginFailed,
    view:view==='account'?'account':'saved',
    getActiveId:()=>linked.id,
    beforeAction:linked.flush,
    returnToBasket:basketNav,
    onList:linked.reconcile,
    onSignOut:linked.detach,
    clearDevice(){device.clear();reloadIfCleared();},
    onSavedChange(item){if(item.id===linked.id)linked.reconcile([item]);},
    onSavedRemove(id){if(id===linked.id)linked.detach();},
    compareBasket(item){void startComparison(true,item);},
    loadBasket(item){
      if(activeView!=='saved-baskets'||!content.isConnected)return;
      loadItems(item.items);
      linked.open(item);
      rememberBasket();
      clearComparison();
      storePriceCoverage=new Map();
      renderCatalog();renderBasket();
      basketNav();
      showNotice(ui('הסל נפתח. שינויים במוצרים יישמרו אוטומטית.','Basket opened. Product changes save automatically.'));
      for(const [id] of shoppingItems())if(!rangeFor(id))rangeJobs.add(id);
      runRangeJobs();
    }
  });
}
const orderStores=new Map();
function orderButton(store) {
  if(!orderLink(store.orderUrl))return '';
  const key=String(orderStores.size);
  orderStores.set(key,store);
  return '<button type="button" class="secondary order-prompt-button" data-action="order-prompt" data-store="'+key+'" aria-label="'+escapeHtml(ui('הכנת רשימה להזמנה בחנות ','Prepare an order list for ')+(displayName(store.name||store.chain)||ui('חנות','store')))+'">'+ui('הכנת רשימה להזמנה','Prepare order list')+'</button>';
}
function showOrderPrompt(key) {
  const store=orderStores.get(key);
  if(!store||area.mode==='physical')return;
  const text=orderPrompt(store,area.city,comparisonItems(savedComparison),cachedProduct);
  if(!text)return;
  showDialog('order-prompt',ui('הזמנה בחנות ','Order from ')+(displayName(store.name||store.chain)||ui('חנות','store')),'<p class="source-p">'+ui('הדביקו את ההנחיות בצ׳אט עם שליטה בדפדפן. הצ׳אט ירכיב את הסל ויבקש אישור לפני ביצוע ההזמנה.','Paste these instructions into a chat that can control a browser. It will prepare your basket and ask for approval before placing the order.')+'</p>'+
    '<label for="order-prompt-text">'+ui('רשימת המוצרים והנחיות להזמנה','Shopping list and ordering instructions')+'</label><textarea id="order-prompt-text" class="order-prompt-text" rows="8" readonly dir="'+ui('rtl','ltr')+'"></textarea>'+
    '<button type="button" class="primary" data-action="copy-order-prompt">'+ui('העתקת הרשימה','Copy list')+'</button><p id="order-copy-status" role="status" aria-live="polite"></p>');
  $('#order-prompt-text').value=text;
}
async function copyOrderPrompt() {
  const field=$('#order-prompt-text'), status=$('#order-copy-status');
  if(!field||!status)return;
  try{
    await navigator.clipboard.writeText(field.value);
    status.textContent=ui('הרשימה הועתקה. אפשר להדביק אותה בצ׳אט.','List copied. Paste it into your chat.');
  }catch{
    field.focus();field.select();
    status.textContent=ui('הטקסט סומן. בחרו ״העתקה״ בתפריט או לחצו Ctrl+C או ⌘C.','Text selected. Choose Copy from the menu or press Ctrl+C or ⌘C.');
  }
}
function showBasketDialog(open=true){showDialog('basket',ui('הסל שלי · ','My basket · ')+basketQuantityLabel(),basketContent(),open);}
function showProduct(id,open=true){
  openProductId=id;
  if(rangeIndexReady&&!rangeFor(id))void requestRange(id);
  const p=cachedProduct(id), button=basket[id]?stepper(id,basket[id],p.name):'<button class="primary" data-action="add" data-id="'+escapeHtml(id)+'">'+icon('plus')+ui(' הוספה לסל',' Add to basket')+'</button>';
  let details=p.unit==='kg'?'<dt>'+ui('אופן השוואה','How prices are compared')+'</dt><dd>'+ui('מחיר לק״ג לפי סוג הפרי או הירק וקוד המוצר שפרסמה הרשת.','Price per kg for the same produce variety, using each retailer’s product code.')+'</dd>':'<dt>'+ui('ברקוד','Barcode')+'</dt><dd><bdi>'+escapeHtml(id)+'</bdi></dd>';
  if(p.previousDate)details+='<dt>'+ui('פרטים קודמים מיום','Previous listing from')+'</dt><dd>'+escapeHtml(dateFmt(p.previousDate))+'</dd>';
  const fields=[
    [ui('מותג','Brand'),displayName(brandEvidence(p)?.brand||'')],
    [ui('שם ספק בנתוני המקור','Source label'),p.brand!==brandEvidence(p)?.brand?displayName(p.brand):''],
    [ui('יצרן מדווח','Reported manufacturer'),p.unit==='kg'?'':displayName(p.manufacturer)||ui('לא אומת','Unverified')],
    [p.unit==='kg'?ui('יחידת תמחור','Pricing unit'):ui('גודל אריזה','Pack size'),packLabel(p)],
    [ui('קטגוריה','Department'),localizedDepartment(departmentLabel(p))],
    [ui('שם נוסף במחירון','Additional listing'),p.fullName&&p.fullName!==p.alias&&(p.alias||skuInfo(id))?displayName(p.fullName):''],
    [ui('שם בקטלוג','Catalog label'),p.alias||(p.fullName&&p.fullName!==p.name)||skuInfo(id)?displayName(p.name):'']
  ];
  for(const [label,value] of fields)if(value)details+='<dt>'+label+'</dt><dd>'+escapeHtml(value)+'</dd>';
  if(skuInfo(id)?.warning)details+='<dt>'+ui('שימו לב','Please check')+'</dt><dd>'+detailsLine(p)+'</dd>';
  showDialog('product',productTitle(p),'<dl class="detail-grid">'+details+'</dl>'+priceCeiling(p)+quoteDetails(p)+estimateDetails(id)+reportPriceLink()+'<div class="dialog-action">'+button+'</div>',open);
}
const commonCities=['תל אביב-יפו','ירושלים','חיפה','באר שבע','רמת גן','גבעתיים','פתח תקווה','ראשון לציון','נתניה','אשדוד','אשקלון','חולון','בת ים','הרצליה'];
const modeLabels={physical:ui('בסניפים','In store'),online:ui('באונליין','Online'),both:ui('בסניפים ובאונליין','In store and online')};
const modeIcons={physical:'store',online:'truck',both:'scale'};
const locationModes={city:ui('עיר או יישוב','City or town'),address:ui('כתובת מלאה','Full address'),street:ui('רחוב','Street'),neighborhood:ui('שכונה או אזור','Neighborhood or area'),gps:ui('המיקום הנוכחי','Current location'),pin:ui('נקודה במפה','Point on map')};
let addressBeforeEditing=null, separateAddress=false;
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
function hasSelectedAddress(){
  return draftPlace?.kind==='address' && validGeoPoint(draftPlace.lat,draftPlace.lon);
}
function updatePlaceInputs(){
  const kind=selectedPlaceType();
  const selectedAddress=hasSelectedAddress();
  $('#location-editor').hidden=selectedAddress;
  $('#chosen-address-card').hidden=!selectedAddress;
  $('#cancel-address-edit').hidden=!addressBeforeEditing;
  $('#chosen-address-label').textContent=selectedAddress
    ? [localizedPlaceLabel('address',draftPlace.label),displayCity(draftPlace.city).replace(/\s+-\s*/g,'-')].filter(Boolean).join(', ')
    : '';
  const textual=['street','address','neighborhood'].includes(kind);
  const cityOptional=kind==='gps'||kind==='pin';
  const oneLine=kind==='address'&&!separateAddress;
  $('#city-field').hidden=oneLine||selectedAddress||(kind==='gps'&&!draftPlace);
  $('#city').required=!cityOptional&&!$('#city-field').hidden;
  $('#separate-address').hidden=kind!=='address';
  $('#separate-address').textContent=oneLine?ui('הזנה בשדות נפרדים','Enter details separately'):ui('הזנה בשורה אחת','Enter on one line');
  $('#separate-address').setAttribute('aria-expanded',String(!oneLine));
  $('#address-parts').hidden=oneLine;
  $('#location-privacy').hidden=kind==='city';
  $('#city-label').textContent=cityOptional?ui('עיר או יישוב (רשות)','City or town (optional)'):ui('עיר או יישוב','City or town');
  $('#detail-fields').hidden=!textual;
  $('#house-field').hidden=kind!=='address';
  $('#full-address-field').hidden=!oneLine;
  $('#place-query-label').textContent=kind==='neighborhood'?ui('שם השכונה או האזור','Neighborhood or area name'):ui('שם הרחוב','Street name');
  $('#place-query').placeholder=kind==='neighborhood'?ui('למשל, פלורנטין','e.g. Florentin'):ui('למשל, החשמונאים','e.g. HaHashmonaim');
  $('#pin-fields').hidden=kind!=='pin';
  const physical=$('#physical-scope');
  const townAvailable=kind==='city'||Boolean(draftPlace&&$('#city').value.trim());
  if(kind!=='city'&&(!physical.value||physical.value==='auto'||(physical.value==='city'&&!townAvailable)))physical.value='radius';
  $('#scope-auto').disabled=$('#scope-auto').hidden=kind!=='city';
  $('#scope-city').disabled=$('#scope-city').hidden=!townAvailable;
  $('#physical-scope-field').hidden=selectedChannel()==='online';
  $('#radius-settings').hidden=selectedChannel()==='online'||physical.value!=='radius';
  const approximate=kind==='city'&&(['nearest','radius'].includes(physical.value)||(physical.value==='auto'&&draftSettlement?.rural));
  const note=physical.value==='auto'&&!draftSettlement
    ?ui('בעיר נבדוק סניפים בעיר. ביישוב כפרי נבדוק את 12 הקרובים.','All stores in a city, or the nearest 12 in a rural area.')
    :physical.value==='auto'&&draftSettlement
      ?(draftSettlement.rural?ui('12 הסניפים הקרובים','12 nearest stores'):ui('סניפים ביישוב בלבד','Stores in this town only'))
      :'';
  $('#physical-scope-note').textContent=[note,approximate?ui('המרחק נמדד מנקודה משוערת ביישוב לפי הלמ״ס.','Distances use an approximate town center from the Central Bureau of Statistics.'):''].filter(Boolean).join(' · ');
  $('#physical-scope-note').hidden=selectedChannel()==='online'||!$('#physical-scope-note').textContent;
  $('#selection-info').textContent=draftPlace ? localizedPlaceLabel(draftPlace.kind,draftPlace.label)+
    (Number.isFinite(draftPlace.accuracy)?ui(' · דיוק מדווח כ־',' · Reported accuracy about ')+Math.round(draftPlace.accuracy)+ui(' מ׳',' m'):'') : '';
  if(physical.value==='radius'&&Number.isFinite(draftPlace?.accuracy)&&selectedChannel()!=='online'&&draftPlace.accuracy>(Number($('#radius').value)||3)*1000){
    $('#selection-info').textContent+=ui(' · אי־הוודאות גדולה מהרדיוס שנבחר. אפשר לדייק באמצעות כתובת או נקודה במפה.',' · The location uncertainty exceeds the radius. Choose an address or a point on the map for a more precise search.');
  }
  $('#pick-confirm').hidden=!draftPlace||selectedAddress;
  $('#street-accuracy').hidden=kind!=='street'&&kind!=='neighborhood';
  $('#delivery-scope').hidden=kind==='city'||selectedChannel()==='physical';
  $('#delivery-scope').textContent=cityOptional&&!$('#city').value.trim()
    ? ui('ללא שם יישוב יוצגו רק ספקים שמפת המשלוחים שלהם כוללת את הנקודה.','Without a town name, only providers whose delivery map covers this point will appear.')
    : ui('כיסוי המשלוח לפי נקודה או יישוב. החנות מאשרת זמינות לכתובת.','Delivery coverage uses a point or town. The store confirms availability at your address.');
}
function clearPlace(){
  ++placeRevision;draftPlace=null;placeCandidates=[];
  $('#place-results').innerHTML='';
  $('#official-search').hidden=true;
  showLocationNote('');
  if(mapPin){mapPin.remove();mapPin=null;}
}
function beginAddressEdit(){
  if(!hasSelectedAddress())return;
  addressBeforeEditing={place:draftPlace,scope:$('#physical-scope').value};
  separateAddress=false;
  clearPlace();
  updatePlaceInputs();
  $('#full-address').focus();
}
function cancelAddressEdit(){
  if(!addressBeforeEditing)return;
  const {place,scope}=addressBeforeEditing;
  addressBeforeEditing=null;
  setPlaceType('address');
  draftPlace=place;
  $('#city').value=displayCity(place.city);
  $('#place-query').value=displayName(place.query)||'';
  $('#house-number').value=place.number||'';
  $('#physical-scope').value=scope;
  updatePlaceInputs();
  $('#change-address').focus();
}

let storePriceCoverage=new Map(), storeMap=null, storeMapRevision=0, localDirectoryPromise, mapPriceRows=new Map(), currentPhysical=null, rankWeight=50, comparisonOrigin=null, mapTilesAllowed=false;
function removeStoreMap(){
  ++storeMapRevision;
  if(storeMap){storeMap.remove();storeMap=null;}
}
function loadLeaflet(){
  if(!mapLoading)mapLoading=new Promise((resolve,reject)=>{
    if(window.L){resolve();return;}
    const script=document.createElement('script');
    script.src='/assets/map/leaflet.js';script.onload=resolve;script.onerror=()=>{script.remove();reject(Error('map'));};document.head.append(script);
  }).catch(error=>{mapLoading=undefined;throw error;});
  return mapLoading;
}
const storeMapStates={
  full:['#19764b',()=>ui('מחיר לכל הסל','Full basket price')],
  partial:['#b56c14',()=>ui('מחיר לחלק מהסל','Partial basket price')],
  none:['#8d3f48',()=>ui('אין מחיר מאומת לסל','No verified basket price')],
  unchecked:['#64748b',()=>ui('טרם נבדק עבור הסל','Not checked for this basket')]
};
function storeMapName(s){return storeHeading(s);}
function approximateStoreLabel(){return ui('מיקום משוער','Approximate location');}
function directionsMarkup(store){
  const link=googleMapsDestination(store);
  if(!link)return '';
  const label=link.kind==='search'?ui('חיפוש ב-Google Maps','Search Google Maps'):
    link.kind==='approximate'?ui('מסלול לנקודה משוערת ב-Google Maps','Route to approximate pin in Google Maps'):
      ui('ניווט ב-Google Maps','Directions in Google Maps');
  const context=[label,storeHeading(store),displayName(store.address),displayCity(store.city),
    ui('נפתח באפליקציה או בלשונית חדשה','Opens in the app or a new tab')].filter(Boolean).join(' · ');
  return '<a class="store-directions" href="'+escapeHtml(link.href)+'" target="_blank" rel="noopener noreferrer" aria-label="'+
    escapeHtml(context)+'">'+icon(link.kind==='search'?'search':'map-pin')+'<span>'+escapeHtml(label)+'</span></a>';
}
function storeMapDescription(s,withPrices=true){
  const [color,label]=storeMapStates[s.priceStatus];
  const approximate=s.locationPrecision==='approximate';
  const distance=Number.isFinite(s.distanceKm)?(approximate?ui('כ־','About '):'')+s.distanceKm.toFixed(1)+ui(' ק״מ',' km'):'';
  return '<strong>'+escapeHtml(storeMapName(s))+'</strong><br>'+escapeHtml([displayName(s.address),displayCity(s.city),distance].filter(Boolean).join(' · '))+
    (approximate?'<br><small class="hint">'+escapeHtml(approximateStoreLabel())+'</small>':'')+
    (withPrices?'<br><span style="color:'+color+'">'+escapeHtml(label())+'</span>':'')+
    (s.locationSourceUrl&&!/[?&]loginOrRegister=/i.test(s.locationSourceUrl)?'<br>'+sourceLink(s.locationSourceUrl,ui('מקור המיקום','Location source')):'')+
    (s.orderUrl?'<br>'+sourceLink(s.orderUrl,ui('לאתר ההזמנות','Shop online')):'')+directionsMarkup(s);
}
function comparisonMapMarkup(){
  return '<details class="comparison-secondary comparison-map" id="comparison-map-details"><summary>'+
    icon('map-pin')+'<span>'+ui('מפת חנויות ומחירים','Store and price map')+'</span>'+icon('chevron-down')+'</summary>'+
    storeMapContent(true)+'</details>';
}
function renderNearbyStores(){
  const panel=$('#nearby-store-map');
  if(!area.city&&!physicalPoint()){
    panel.innerHTML='<button type="button" class="primary" data-action="area">'+
      icon('map-pin')+ui('בחירת אזור להצגת חנויות','Choose an area to see stores')+'</button>';
    return;
  }
  panel.innerHTML=storeMapContent(false);
  void showStoresMap();
}
function storeMapContent(withPrices){
  const prefix=withPrices?'stores-map':'nearby-map';
  const radius=area.physicalScope==='radius'?(area.radiusKm||5):5;
  return '<div class="comparison-map-content"><p class="hint">'+(withPrices?
    ui('מחירי הסל מוצגים לצד החנויות. המרחקים בקו אווירי.','Basket prices appear by each store. Distances are straight-line.'):
    ui('חנויות עד '+radius+' ק״מ מהמיקום שנבחר, לפי מרחק בקו אווירי.','Stores within '+radius+' km of the selected location, by straight-line distance.'))+'</p>'+
    '<button type="button" class="secondary" data-action="enable-map-tiles" '+(mapTilesAllowed?'hidden':'')+'>'+ui('הצגת מפת רחובות (OpenStreetMap)','Show street map (OpenStreetMap)')+'</button><small class="map-privacy">'+ui('טעינת מפת רחובות פונה לספק חיצוני ועשויה לחשוף את אזור המפה ואת כתובת ה-IP.','Street map loading contacts an external provider and may disclose the map area and IP address.')+'</small>'+
    (withPrices?'<div class="store-map-legend">'+Object.values(storeMapStates).map(([color,label])=>'<span><i style="background:'+color+'"></i>'+escapeHtml(label())+'</span>').join('')+'</div>':'')+
    '<div id="'+prefix+'-status" role="status"></div><div id="'+prefix+'-canvas" hidden aria-label="'+ui('מפת חנויות','Store map')+'"></div><details class="map-list-details" '+(withPrices?'':'open')+'><summary>'+ui('רשימת חנויות במפה','Stores on the map')+'</summary><div id="'+prefix+'-list"></div></details></div>';
}
function mapPriceLabel(s){
  const row=mapPriceRows.get(storeMapId(s.id));
  if(row?.matched>0)return money(row.totalAgorot)+(row.complete?'':ui(' חלקי ',' partial ')+row.matched+'/'+(row.matched+row.missing.length));
  return s.priceStatus==='unchecked'?ui('לא נבדק','Not checked'):ui('אין מחיר','No price');
}
async function showStoresMap(){
  const disclosure=$('#comparison-map-details');
  const nearby=activeView==='nearby';
  if(!nearby&&(activeView!=='comparison'||!disclosure?.open))return;
  const prefix=nearby?'#nearby-map':'#stores-map';
  const status=$(prefix+'-status'),target=$(prefix+'-canvas'),list=$(prefix+'-list');
  if(!status||!target||!list)return;
  removeStoreMap();const revision=storeMapRevision;
  target.hidden=true;
  status.textContent=ui('טוענים חנויות…','Loading stores…');
  const stillOpen=()=>status.isConnected&&revision===storeMapRevision&&
    (nearby?activeView==='nearby':activeView==='comparison'&&disclosure.open);
  try{
    const selectedPoint=physicalPoint();
    const origin=(!nearby&&comparisonOrigin)||selectedPoint||await localityAnchor(area.city);
    if(!stillOpen())return;
    const townOnly=nearby&&origin==null&&area.city;
    if(!townOnly&&!validGeoPoint(origin?.lat,origin?.lon))throw Error('location');
    physicalDirectory();
    if(!localDirectoryPromise)localDirectoryPromise=fetch('/data/local-kiosks.json',{signal:AbortSignal.timeout(10000)}).then(r=>{if(!r.ok)throw Error();return r.json();}).catch(e=>{localDirectoryPromise=null;throw e;});
    const [directory,local]=await Promise.allSettled([physicalDirectoryPromise,localDirectoryPromise]);
    if(!stillOpen())return;
    if(directory.status==='rejected'&&local.status==='rejected')throw Error('directory');
    const radius=area.physicalScope==='radius'?(area.radiusKm||5):(nearby?5:50);
    const cityOnly=!area.physicalScope||area.physicalScope==='city';
    const all=nearbyStoreMap(directory.value?.stores||[],local.value?.stores||[],{origin,city:area.city,radiusKm:radius,
      coverage:nearby?undefined:storePriceCoverage,reviewedLocations:nearby&&directory.status==='fulfilled'});
    const data=nearby?all:{mapped:all.mapped.filter(s=>cityOnly?cityKey(s.city)===cityKey(area.city):area.physicalScope==='nearest'?storePriceCoverage.has(s.id)||s.independent&&s.distanceKm<=5:true),unmapped:all.unmapped};
    if(!nearby){
      const ranks=new Map(rankCompleteBaskets([...mapPriceRows.values()],origin,rankWeight).map((row,i)=>[storeMapId(row.store.id),i]));
      data.mapped.sort((a,b)=>(ranks.get(a.id)??Infinity)-(ranks.get(b.id)??Infinity)||a.distanceKm-b.distanceKm);
    }
    const summary=townOnly?ui('אין נקודת ייחוס ליישוב. אפשר לחפש לפי כתובת החנות.','No town reference point. You can search by store address.'):
      data.mapped.length+ui(' חנויות ממופות',' mapped stores')+(area.position?ui(' · מרחק מהנקודה שנבחרה',' · from the selected point'):ui(' · מרחק מנקודת ייחוס משוערת ביישוב',' · from the approximate town reference point'))+
      (nearby?'':ui(' · המפה כוללת רק חנויות עם מיקום, גם אם חסר מחיר',' · only stores with coordinates are mapped, including those without a price'));
    status.textContent=summary+((directory.status==='rejected'||local.status==='rejected')?ui(' · כיסוי חלקי',' · partial coverage'):'');
    const line=s=>'<li>'+storeMapDescription(s,!nearby)+(nearby?'':'<strong class="map-list-price">'+escapeHtml(mapPriceLabel(s))+'</strong>')+'</li>';
    const mappedList='<ul class="store-map-list">'+data.mapped.map(line).join('')+'</ul>';
    const unmappedList=data.unmapped.length?'<details><summary>'+data.unmapped.length+
      (data.unmapped.length===1?ui(' חנות ביישוב ללא נקודה מאומתת',' store in town without verified coordinates'):ui(' חנויות ביישוב ללא נקודה מאומתת',' stores in town without verified coordinates'))+
      '</summary><ul class="store-map-list">'+data.unmapped.map(line).join('')+'</ul></details>':'';
    list.innerHTML=nearby?unmappedList+mappedList:mappedList+unmappedList;
    if(data.mapped.length+data.unmapped.length>1){
      const label=ui('סינון הרשימה לפי חנות או רחוב','Filter list by store or street');
      list.insertAdjacentHTML('afterbegin','<label>'+label+' <input type="search" aria-controls="'+prefix.slice(1)+'-list"></label><span role="status"></span>');
      const input=list.querySelector('input'),count=list.querySelector('[role="status"]'),entries=[...list.querySelectorAll('li')];
      const missing=list.querySelector('details');
      input.addEventListener('input',()=>{
        const query=input.value.trim().toLowerCase();
        for(const entry of entries)entry.hidden=!entry.textContent.toLowerCase().includes(query);
        if(missing){
          missing.hidden=!missing.querySelector('li:not([hidden])');
          if(query&&!missing.hidden)missing.open=true;
        }
        count.textContent=query?ui(' תוצאות ברשימה ',' List matches ')+entries.filter(e=>!e.hidden).length:'';
      });
    }
    target.hidden=!data.mapped.length;
    if(!data.mapped.length)return;
    try{
      const L=await loadLeaflet().then(()=>window.L);
      if(!stillOpen())return;
      storeMap=L.map(target,{minZoom:5,maxZoom:19,scrollWheelZoom:false}).setView([origin.lat,origin.lon],13);
      if(mapTilesAllowed)L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19}).addTo(storeMap);
      L.circleMarker([origin.lat,origin.lon],{radius:7,color:'#2563eb',fillOpacity:1}).bindPopup(ui('נקודת החיפוש','Search location')).addTo(storeMap);
      const priceMarkers=[];
      for(const s of data.mapped){
        const approximate=s.locationPrecision==='approximate';
        const color=approximate?'#805617':nearby?'#194d39':storeMapStates[s.priceStatus][0];
        const label=nearby?'':mapPriceLabel(s);
        const priced=!nearby&&(s.priceStatus==='full'||s.priceStatus==='partial');
        const title=[storeMapName(s),approximate?approximateStoreLabel():label].filter(Boolean).join(' · ');
        const marker=L.marker([s.lat,s.lon],{icon:L.divIcon({className:'store-price-marker',html:'<span style="background:'+color+'">'+escapeHtml(priced?label:approximate?'≈':'•')+'</span>',iconSize:[priced?100:24,26],iconAnchor:[priced?50:12,13]}),title});
        marker.bindPopup(storeMapDescription(s,!nearby)+(label?'<br><strong>'+escapeHtml(label)+'</strong>':'')).addTo(storeMap);
        labelStoreMarker(marker.getElement(),storeMapName(s),displayName(s.address),displayCity(s.city),approximate?approximateStoreLabel():'',label);
        if(priced)priceMarkers.push({marker,label});
      }
      if(priceMarkers.length){
        const layout=()=>{
          const accepted=[];
          for(const {marker,label} of priceMarkers){
            const point=storeMap.latLngToLayerPoint(marker.getLatLng());
            const node=marker.getElement(),text=node.firstElementChild;
            const width=Math.max(100,label.length*8+20);
            const show=reservePriceLabel(accepted,point,width);
            text.textContent=show?label:'•';
            node.style.width=(show?width:24)+'px';
            node.style.marginLeft=-(show?width/2:12)+'px';
            node.style.zIndex=String(Math.round(point.y)+(show?10000:0));
          }
        };
        storeMap.on('zoomend',layout);
        layout();
      }
      storeMap.fitBounds(L.latLngBounds([[origin.lat,origin.lon],...data.mapped.map(s=>[s.lat,s.lon])]),{padding:[24,24],maxZoom:16,animate:false});
      storeMap.invalidateSize({pan:false});
    }catch{if(stillOpen()){target.hidden=true;status.textContent+=ui(' · המפה אינה זמינה, הרשימה זמינה',' · map unavailable; list remains available');}}
  }catch{if(stillOpen())status.textContent=ui('מיקומי החנויות אינם זמינים כרגע','Store locations are currently unavailable');}
}

function removeMap(){if(locationMap){locationMap.remove();locationMap=null;mapPin=null;}}
function setPlaceType(kind){
  clearPlace();draftSettlement=null;separateAddress=false;
  $('#place-type').value=kind;
  for(const selector of ['#full-address','#place-query','#house-number','#pin-coordinates'])$(selector).value='';
  $('#pin-entry').open=false;
  if(kind==='city')$('#physical-scope').value='auto';
  updatePlaceInputs();
  if(kind!=='gps')$('[data-action="gps"]').disabled=false;
  if(kind==='pin')void mountLocationMap();else removeMap();
}
async function mountLocationMap(){
  if (locationMap){locationMap.invalidateSize();return;}
  const target=$('#point-map'), originalCity=$('#city').value;
  try{
    await loadLeaflet();
    const center=draftPlace || await localityCenter(await canonicalCity(originalCity)).catch(()=>null);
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
        showLocationNote(ui('מפת הרקע אינה זמינה כרגע. אפשר להזין קואורדינטות או לבחור כתובת.','The map tiles are unavailable. Enter coordinates or choose an address.'));
      }
    });
    background.addTo(locationMap);
    if(draftPlace)markMap(draftPlace);
    locationMap.on('click',e=>choosePoint(e.latlng.lat,e.latlng.lng));
    locationMap.invalidateSize();
  }catch{if(target.isConnected) showLocationNote(ui('המפה אינה זמינה כרגע. אפשר להדביק קואורדינטות או לבחור כתובת.','The map is unavailable. Paste coordinates or choose an address.'));}
}
function markMap(point){
  if(!locationMap)return;
  if(mapPin)mapPin.remove();
  mapPin=window.L.circleMarker([point.lat,point.lon],{radius:9,fillColor:'#194d39',color:'#fff',weight:3,fillOpacity:1,interactive:false}).addTo(locationMap);
}
async function choosePoint(lat,lon,accuracy=null,source='pin'){
  if(!validGeoPoint(lat,lon)){showLocationNote(geoFailureMessage('outside'));return;}
  const status=$('#area-error'),rev=++placeRevision;
  draftPlace={lat,lon,accuracy,kind:source,city:'',label:source==='gps'?'המיקום שלי':'נקודה במפה'};
  $('#city').value='';draftSettlement=null;
  if(source==='pin'){
    $('#pin-coordinates').value=lat.toFixed(5)+', '+lon.toFixed(5);
    markMap(draftPlace);
    if(locationMap&&!locationMap.getBounds().contains([lat,lon]))locationMap.setView([lat,lon],15);
  }
  // A valid point can be saved immediately, while the optional locality lookup runs.
  updatePlaceInputs();
  showLocationNote(ui('הנקודה נבחרה. מאתרים את שם היישוב…','Point selected. Looking up the town…'));
  const suggested=await suggestLocality({lat,lon}).catch(()=>null);
  if(!liveLocationForm(status,rev))return;
  draftPlace.city=suggested || '';
  $('#city').value=displayCity(draftPlace.city);
  showLocationNote(suggested?'':ui('הנקודה נבחרה. ניתן להוסיף יישוב.','Point selected. You can add a town.'));
  updatePlaceInputs();
}
function chooseMatch(index){
  const match=placeCandidates[index];if(!match||!validGeoPoint(match.lat,match.lon))return;
  draftPlace={...match,kind:selectedPlaceType(),query:$('#place-query').value,number:$('#house-number').value};
  $('#city').value=displayCity(match.city);
  $('#place-results').innerHTML='';$('#official-search').hidden=true;
  if(hasSelectedAddress()){
    addressBeforeEditing=null;
    $('#full-address').value='';
    showLocationNote('');
    updatePlaceInputs();
    $('#city-form button[type="submit"]').focus();
    return;
  }
  showLocationNote(ui('נבחרה נקודה מתוך ','Selected a point from ')+(match.source==='מרשם הכתובות · גרסאות לעם'?ui(match.source,'Address registry · Girsot La’am'):displayName(match.source))+'.');updatePlaceInputs();
}
async function lookupFullAddress(){
  if(selectedPlaceType()!=='address')return;
  const input=$('#full-address'),typed=input.value.trim();
  clearPlace();draftSettlement=null;updatePlaceInputs();
  const status=$('#area-error'),rev=placeRevision;
  showLocationNote(ui('מפרקים את הכתובת…','Reading the address…'));
  const names=await cityNames();
  if(!liveLocationForm(status,rev)||input.value.trim()!==typed||selectedPlaceType()!=='address')return;
  if(!names.length){
    showLocationNote(ui('אינדקס היישובים אינו זמין. אפשר להזין עיר, רחוב ומספר בית בנפרד.','The town index is unavailable. Enter the town, street and house number separately.'));return;
  }
  const parsed=parseFullAddress(typed,names);
  if(!parsed){
    showLocationNote(ui('לא זוהתה כתובת מלאה חד-משמעית. הזינו רחוב, מספר בית ועיר, או השתמשו בשדות הנפרדים.','No unambiguous full address was found. Enter street, house number and town, or use the separate fields.'));return;
  }
  $('#city').value=displayCity(parsed.city);
  $('#place-query').value=parsed.street;
  $('#house-number').value=parsed.number;
  await lookupPlace();
}
async function lookupPlace(useRegister=false){
  const kind=selectedPlaceType(),typedCity=$('#city').value.trim(),query=$('#place-query').value.trim(),number=$('#house-number').value.trim();
  if(!typedCity||!query||(kind==='address'&&!number)){showLocationNote(ui('יש להזין יישוב, ','Enter a town and ')+(kind==='neighborhood'?ui('שם שכונה או אזור.','the neighborhood or area name.'):kind==='address'?ui('רחוב ומספר בית.','the street and house number.'):ui('ושם רחוב.','the street name.')));return;}
  clearPlace();updatePlaceInputs();
  const status=$('#area-error'),rev=placeRevision;
  showLocationNote(useRegister?ui('מחפשים במרשם הכתובות…','Searching the address registry…'):ui('מחפשים במפת היישוב…','Searching the local map…'));
  let completed=false;
  try{
    const city=await canonicalCity(typedCity);
    if(!liveLocationForm(status,rev))return;
    let matches;
    if(useRegister){
      const street=await canonicalStreet(query,city);
      if(!liveLocationForm(status,rev))return;
      const r=await fetch('/api/geocode',{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({city,street,number}),signal:AbortSignal.timeout(15000)});
      if(!r.ok)throw Error();
      matches=(await r.json()).matches;
    }else matches=await searchPlaces({kind,city,query,number});
    if(!liveLocationForm(status,rev))return;
    if(!Array.isArray(matches))throw Error();
    completed=true;placeCandidates=matches;
    const hints=kind==='address'?addressPointHints(placeCandidates):[];
    $('#place-results').innerHTML=placeCandidates.map((p,i)=>'<button type="button" class="place-match" data-action="pick-place" data-index="'+i+'">'+icon('map-pin')+'<span>'+escapeHtml(displayName(p.label))+' · '+escapeHtml(displayCity(p.city))+(hints[i]?'<br><small>'+escapeHtml(hints[i])+'</small>':'')+'</span>'+icon('arrow-left')+'</button>').join('');
    showLocationNote(matches.length?ui('בחרו את ההתאמה הרצויה.','Choose a matching location.'):ui('לא נמצאה התאמה ברמת הדיוק שביקשתם. אפשר לבדוק את האיות או לבחור נקודה במפה.','No match at the requested level of detail. Check the spelling or choose a point on the map.'));
    if(matches.length)$('#place-results').scrollIntoView({block:'nearest'});
  }catch{if(liveLocationForm(status,rev))showLocationNote(ui('מקור החיפוש אינו זמין. אפשר לנסות שוב או לבחור נקודה במפה.','The location source is unavailable. Try again or choose a point on the map.'));}
  if(liveLocationForm(status,rev))$('#official-search').hidden=kind!=='address'||(useRegister&&completed);
}
function addressPointHints(matches){
  if(matches.length!==2)return [];
  const [a,b]=matches,metres=Math.round(distanceKm(a,b)*1000);
  if(!Number.isFinite(metres)||!metres)return [];
  const vertical=Math.abs(a.lat-b.lat)>=Math.abs(a.lon-b.lon);
  const labels=vertical?[ui('נקודה צפונית','Northern point'),ui('נקודה דרומית','Southern point')]:
    [ui('נקודה מזרחית','Eastern point'),ui('נקודה מערבית','Western point')];
  if(vertical?a.lat<b.lat:a.lon<b.lon)labels.reverse();
  return labels.map(label=>label+ui(' · כ־'+metres+' מ׳ בין הנקודות',' · about '+metres+' m apart'));
}
function cityOptions(names){
  return [...new Set(names.map(name=>displayCity(name).replace(/\s+-\s*/g,'-')))].sort(labelCollator.compare).map(label=>'<option value="'+escapeHtml(label)+'"></option>').join('');
}
function showArea(){
  removeMap();placeRevision++;placeCandidates=[];draftSettlement=null;addressBeforeEditing=null;separateAddress=false;
  draftPlace=area.useRadius&&area.position?{...area.position,kind:area.locationType,city:area.city,label:area.locationLabel,query:area.placeQuery,number:area.houseNumber,accuracy:area.locationAccuracy}:null;
  const cities=[...catalog.stores.map(s=>s.city).filter(Boolean),...commonCities];
  const choices=Object.keys(modeLabels).map(mode=>'<label class="mode-option"><input type="radio" name="shop-mode" value="'+mode+'" required '+(area.mode===mode?'checked':'')+'>'+icon(modeIcons[mode])+'<span>'+(mode==='both'?ui('גם וגם','Both'):modeLabels[mode])+'</span></label>').join('');
  const kind=area.locationType||'city';
  const options=Object.entries(locationModes).map(([value,label])=>'<option value="'+value+'" '+(value===kind?'selected':'')+'>'+label+'</option>').join('');
  const radiusOptions=radii.map(n=>'<option value="'+n+'" '+(n===(area.radiusKm||3)?'selected':'')+'>'+n+ui(' ק״מ',' km')+'</option>').join('');
  const selectedScope=area.physicalPreference||area.physicalScope||(kind==='city'?'auto':'radius');
  const scopeOptions=[['auto',ui('בחירה אוטומטית','Automatic')],['nearest',ui('12 הסניפים הקרובים','12 nearest stores')],['radius',ui('ברדיוס שאבחר','Within a radius')],['city',ui('בתוך היישוב בלבד','Inside this town only')]]
    .map(([value,label])=>'<option id="scope-'+value+'" value="'+value+'" '+(selectedScope===value?'selected':'')+'>'+label+'</option>').join('');
  const sameSite=escapeHtml(location.origin+location.pathname+(isEnglish()?'?lang=en':''));
  const languageLink=firstSetup?'<a class="dialog-language" href="?lang='+ui('en','he')+'" lang="'+ui('en','he')+'">'+ui('English','עברית')+'</a>':'';
  const browseFirst=firstSetup&&activeView==='catalog';
  const welcome=firstSetup?'<p class="hint">'+ui('שיקשוק שומרת את הסל וההעדפות בדפדפן הזה.','ChicShuk stores your basket and preferences in this browser.')+' <a href="'+ui('/privacy/','/en/privacy/')+'" target="_blank" rel="noopener noreferrer">'+ui('פרטיות ואחסון','Privacy and storage')+'</a></p>':'';
  const content=(browseFirst?'<button type="button" data-action="browse-first" class="secondary wide">'+ui('עיון בקטלוג בלי בחירת אזור','Browse without choosing an area')+'</button>':'')+welcome+
    '<form id="city-form"><fieldset class="mode-choice"><legend>'+ui('איפה קונים?','How do you want to shop?')+'</legend><div class="mode-options">'+choices+'</div></fieldset>'+
    '<div class="location-section"><div class="chosen-address" id="chosen-address-card" hidden>'+icon('map-pin')+'<bdi id="chosen-address-label"></bdi><button type="button" id="change-address" class="secondary" data-action="edit-address">'+ui('שינוי כתובת','Change address')+'</button></div>'+
    '<div id="location-editor"><label class="field-title" for="place-type">'+ui('איפה להשוות?','Where to compare')+'</label><div class="loc-method"><div class="loc-select">'+icon('map-pin')+'<select id="place-type" aria-label="'+ui('דרך בחירת האזור','Location selection method')+'">'+options+'</select></div><button type="button" class="gps-choice" data-action="gps" aria-label="'+ui('שימוש במיקום הנוכחי','Use current location')+'">'+icon('locate')+' GPS</button></div>'+
    '<div id="full-address-field" class="dialog-field" hidden><label for="full-address">'+ui('רחוב, מספר בית ויישוב','Street, house number and town')+'</label><input id="full-address" dir="auto" maxlength="180" autocomplete="off" enterkeyhint="search" placeholder="'+ui('למשל, מרמורק 10, תל אביב','e.g. 10 Marmorek, Tel Aviv')+'"><button class="secondary wide" type="button" data-action="search-full-address">'+icon('search')+ui(' חיפוש כתובת',' Find address')+'</button></div>'+
    '<button type="button" id="separate-address" aria-controls="city-field address-parts" hidden></button>'+
    '<div id="city-field" class="dialog-field"><label id="city-label" for="city">'+ui('עיר או יישוב','City or town')+'</label><input id="city" dir="auto" required list="cities" autocomplete="off" maxlength="80" value="'+escapeHtml(displayCity(area.city))+'" placeholder="'+ui('למשל, רמת גן','e.g. Ramat Gan')+'"><datalist id="cities">'+cityOptions(cities)+'</datalist></div>'+
    '<div id="detail-fields" hidden><div id="address-parts"><div class="place-search-fields"><div class="dialog-field"><label id="place-query-label" for="place-query">'+ui('שם הרחוב','Street name')+'</label><input id="place-query" dir="auto" maxlength="100" autocomplete="off" value="'+escapeHtml(displayName(draftPlace?.query))+'"></div>'+
    '<div class="dialog-field" id="house-field"><label for="house-number">'+ui('מספר בית','House number')+'</label><input id="house-number" maxlength="10" autocomplete="off" value="'+escapeHtml(draftPlace?.number)+'" placeholder="'+ui('למשל 12א','e.g. 12')+'"></div></div>'+
    '<button class="secondary wide" type="button" data-action="search-place">'+icon('search')+ui(' איתור במפה',' Find location')+'</button></div><div id="place-results" aria-live="polite"></div><div id="official-search" hidden><p class="hint">'+ui('לחיצה תשלח את היישוב, הרחוב ומספר הבית למרשם הכתובות דרך גרסאות לעם.','This sends the town, street and house number to the address registry through Girsot La’am.')+'</p><button type="button" class="secondary wide" data-action="search-register">'+ui('חיפוש נוסף במרשם הכתובות','Search the address registry')+'</button></div>'+
    '<p class="hint" id="street-accuracy" hidden>'+ui('המיקום ברחוב או בשכונה משוער.','Street and neighborhood locations are approximate.')+'</p><p class="hint place-credit">'+ui('נתוני ','Map data ')+'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · <a href="/data/places/NOTICE.txt" target="_blank" rel="noopener noreferrer">'+ui('מקורות ורישיון','Sources and license')+'</a></p></div>'+
    '<div id="pin-fields" hidden><p class="hint">'+ui('לחצו במפה לסימון נקודה. טעינת רקע הרחובות של OpenStreetMap עשויה לחשוף את אזור המפה ואת כתובת ה-IP לספק. אפשר להזין קואורדינטות במקום.','Tap the map to select a point. Loading OpenStreetMap street tiles may disclose the map area and IP address to the provider. You can enter coordinates instead.')+'</p><div id="point-map" aria-label="'+ui('מפה לבחירת נקודה','Map for selecting a point')+'" tabindex="0"></div><details class="pin-entry" id="pin-entry"><summary>'+ui('הזנת קואורדינטות','Enter coordinates')+'</summary><label for="pin-coordinates">'+ui('קו רוחב, קו אורך','Latitude, longitude')+'</label><input id="pin-coordinates" dir="ltr" placeholder="32.07090, 34.78330"><button type="button" class="secondary" data-action="pin-coordinates">'+ui('בחירת הנקודה','Select this point')+'</button></details></div>'+
    '<button class="secondary" id="cancel-address-edit" type="button" data-action="cancel-address-edit" hidden>'+ui('ביטול שינוי הכתובת','Cancel address change')+'</button></div>'+
    '<div id="pick-confirm" class="picked-place" hidden>'+icon('map-pin')+'<span id="selection-info"></span></div>'+
    '<p id="area-error" class="dialog-status" role="status" aria-live="polite"></p><a id="geo-new-tab" href="'+sameSite+'" target="_blank" rel="noopener noreferrer" hidden>'+ui('פתיחת האתר בלשונית דפדפן נפרדת ↗','Open the site in a separate browser tab ↗')+'</a>'+
    '<div class="scope-row">'+
    '<div class="physical-scope" id="physical-scope-field"><label for="physical-scope">'+ui('אילו סניפים לבדוק?','Which stores should we check?')+'</label><select id="physical-scope" aria-describedby="physical-scope-note">'+scopeOptions+'</select></div>'+
    '<div id="radius-settings" class="radius-controls" hidden><label for="radius">'+ui('רדיוס אווירי','Radius')+'</label><select id="radius">'+radiusOptions+'</select></div></div><p class="hint" id="physical-scope-note"></p>'+
    '<p class="hint" id="delivery-scope" hidden></p>'+
    '<label id="location-privacy" class="hint"><input id="remember-precise" type="checkbox" '+(area.rememberPrecise?'checked':'')+'> '+ui('לזכור מיקום מדויק במכשיר זה לביקור הבא','Remember exact location on this device for future visits')+'</label>'+
    '<div class="location-disclosure"><span>'+ui('מיקום מדויק הוא רשות. שיקשוק מקבלת את האזור והסל דרך Cloudflare. לספקי המחירים נשלחים מזהי מוצרים וסניפים או יישוב.','Exact location is optional. ChicShuk receives your area and basket via Cloudflare. Price providers receive product and store IDs or a town.')+'</span> <a href="'+ui('/privacy/','/en/privacy/')+'" target="_blank" rel="noopener noreferrer">'+ui('פרטיות','Privacy')+'</a> · <a href="'+ui('/accessibility/','/en/accessibility/')+'" target="_blank" rel="noopener noreferrer">'+ui('נגישות','Accessibility')+'</a></div></div>'+
    '<button type="submit" class="primary wide">'+(firstSetup?ui('הצגת הקטלוג','View catalog'):ui('שמירת העדפות','Save preferences'))+' '+icon('arrow-left')+'</button></form>';
  showDialog('area',firstSetup?ui('הגדרת אזור הקנייה','Shopping area'):ui('העדפות ההשוואה','Comparison preferences'),content);
  if(firstSetup){
    $('#dialog-content .close').hidden=!browseFirst;
    $('#dialog-content .dialog-header').insertAdjacentHTML?.('beforeend',languageLink);
    const offer=$('#pwa-offer');
    if(offer)$('#dialog-content .dialog-header').after(offer);
  }
  const form=$('#city-form');
  const edit=()=>{clearPlace();updatePlaceInputs();};
  const refreshSettlement=async()=>{
    const typed=$('#city').value.trim(),rev=placeRevision;
    if(!typed||selectedPlaceType()!=='city')return;
    const city=await canonicalCity(typed);
    const anchor=await localityAnchor(city).catch(()=>null);
    if(liveLocationForm(form,rev)&&typed===$('#city').value.trim()){
      draftSettlement=anchor;updatePlaceInputs();
    }
  };
  $('#place-type').addEventListener('change',()=>{
    const kind=selectedPlaceType();
    if(kind==='gps'){requestPosition();return;}
    setPlaceType(kind);
    if(kind==='city')void refreshSettlement();
  });
  $('#separate-address').addEventListener('click',()=>{
    separateAddress=!separateAddress;
    $('#full-address').value='';
    edit();
    $(separateAddress?'#city':'#full-address').focus();
  });
  $('#pin-coordinates').addEventListener('input',edit);
  for(const selector of ['#place-query','#house-number','#city'])$(selector).addEventListener('keydown',event=>{
    if(event.key==='Enter'&&['address','street','neighborhood'].includes(selectedPlaceType())&&!draftPlace){
      event.preventDefault();void lookupPlace();
    }
  });
  const clearPastedAddress=()=>{$('#full-address').value='';};
  const editAddressFields=()=>{clearPastedAddress();edit();};
  $('#place-query').addEventListener('input',editAddressFields);$('#house-number').addEventListener('input',editAddressFields);
  $('#full-address').addEventListener('input',()=>{
    $('#city').value='';$('#place-query').value='';$('#house-number').value='';
    edit();
  });
  $('#full-address').addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();void lookupFullAddress();}});
  $('#city').addEventListener('input',()=>{
    clearPastedAddress();
    if(draftPlace&&['gps','pin'].includes(selectedPlaceType())){++placeRevision;showLocationNote('');updatePlaceInputs();return;}
    draftSettlement=null;edit();
    if(selectedPlaceType()==='city')void refreshSettlement();
  });
  $('#city').addEventListener('change',async()=>{
    if(selectedPlaceType()!=='pin'||!locationMap||draftPlace)return;
    const rev=placeRevision,status=$('#area-error');
    const center=await localityCenter(await canonicalCity($('#city').value)).catch(()=>null);
    if(center&&locationMap&&liveLocationForm(status,rev))locationMap.setView([center.lat,center.lon],14);
  });
  form.addEventListener('change',updatePlaceInputs);
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const typedCity=$('#city').value.trim(),mode=selectedChannel(),kind=selectedPlaceType();
    if(kind==='address'&&!draftPlace&&$('#full-address').value.trim()){
      await lookupFullAddress();return;
    }
    if(kind==='address'&&!draftPlace&&!separateAddress){
      showLocationNote(ui('הזינו כתובת מלאה או בחרו הזנה בשדות נפרדים.','Enter a full address or choose separate fields.'));
      $('#full-address').focus();return;
    }
    const revision=placeRevision;
    const city=canonicalCity(typedCity);
    if(!liveLocationForm(form,revision)||typedCity!==$('#city').value.trim()||kind!==selectedPlaceType()||mode!==selectedChannel())return;
    if(!modeLabels[mode]||(!city&&!(draftPlace&&['gps','pin'].includes(kind)))){showLocationNote(ui('בחרו אופן קנייה ויישוב כדי להמשיך.','Choose a shopping mode and a town to continue.'));return;}
    if(kind!=='city'&&!draftPlace){
      if(['street','address','neighborhood'].includes(kind)){await lookupPlace();return;}
      showLocationNote(ui('יש לבחור נקודה או תוצאת חיפוש לפני השמירה.','Select a point or a search result before saving.'));return;
    }
    const next={city,mode};
    const requested=$('#physical-scope').value || (kind==='city'?'auto':'radius');
    if(kind==='city'&&mode!=='online'){
      const rev=placeRevision,status=$('#area-error');
      const anchor=requested==='city'?null:await localityAnchor(city).catch(()=>null);
      if(!liveLocationForm(status,rev)||typedCity!==$('#city').value.trim()||mode!==selectedChannel()||requested!==($('#physical-scope').value||'auto'))return;
      if(!applyCityAnchor(next,anchor,requested)){
        showLocationNote(ui('לא נמצאה נקודת ייחוס ליישוב הזה. אפשר לבחור כתובת, נקודה במפה או סניפים בתוך היישוב בלבד.','No reference point was found for this town. Choose an address, a map point or stores inside the town only.'));return;
      }
      if(next.physicalScope==='radius')next.radiusKm=Number($('#radius').value)||5;
    }
    if(kind!=='city'){
      next.rememberPrecise=$('#remember-precise').checked===true;
      next.locationType=kind;next.locationLabel=draftPlace.label;
      if(draftPlace.query)next.placeQuery=draftPlace.query;
      if(kind==='address'&&draftPlace.number)next.houseNumber=draftPlace.number;
      next.position={lat:draftPlace.lat,lon:draftPlace.lon};
      if(Number.isFinite(draftPlace.accuracy))next.locationAccuracy=draftPlace.accuracy;
      next.radiusKm=Number($('#radius').value)||3;next.useRadius=true;
      next.physicalScope=requested==='city'&&city?'city':requested==='nearest'?'nearest':'radius';
    }
    changeArea(next);
  });
  const list=$('#cities');
  cityNames().then(all=>{if(list.isConnected&&all.length)list.innerHTML=cityOptions([...cities,...all]);});
  updatePlaceInputs();
  if(kind==='pin')void mountLocationMap();
  if(kind==='city')void refreshSettlement();
}
function changeArea(next){
  area=next;localFailure=false;storePriceCoverage=new Map();firstSetup=false;void refreshGuide();
  save(areaKey,area);
  $('#dialog').close();removeMap();renderCatalog();renderBasket();
  if(comparisonOpen)startComparison(false,savedComparison);
  if(activeView==='nearby')renderNearbyStores();
}
function requestPosition(){
  setPlaceType('gps');
  const status=$('#area-error'),rev=placeRevision,request=++gpsRequest,button=$('[data-action="gps"]');
  showLocationNote(ui('ממתינים לאישור המיקום ולנקודה מהמכשיר…','Waiting for location permission and a device reading…'));button.disabled=true;
  locateDevice().then(point=>{
    if(liveLocationForm(status,rev))return choosePoint(point.lat,point.lon,point.accuracy,'gps');
  },error=>{
    if(!liveLocationForm(status,rev))return;
    $('#place-type').value='city';$('#physical-scope').value='auto';updatePlaceInputs();
    showLocationNote(geoFailureMessage(error.code),['policy','unsupported','insecure',1,2,3].includes(error.code));
  }).finally(()=>{if(button.isConnected&&request===gpsRequest)button.disabled=false;});
}
function privacyInfo(){
  if(currentDialog==='area'){
    // Keep unfinished area settings intact; a static notice opens in a separate tab.
    return;
  }
  showDialog('privacy',ui('פרטיות ואחסון במכשיר','Privacy and device storage'),
    '<p>'+ui('בגרסת האורח הסל, פרטי המוצרים, השפה והעדפות הקנייה נשמרים באחסון המקומי של הדפדפן. מיקום מדויק נשמר לביקור הבא רק אם בחרתם בכך.','In guest mode the basket, product details, language and shopping preferences are stored in your browser. Precise location is saved for later visits only if you opt in.')+'</p>'+
    '<p>'+ui('בעת השוואה הנתונים הנחוצים נשלחים לשרת Cloudflare. חיפוש כתובת חיצוני מתבצע רק לאחר בחירה מפורשת. טעינת מפות רחובות פונה ל-OpenStreetMap; קישורים לחנויות כפופים למדיניות שלהן. אין בקוד האתר הנוכחי כלי מעקב לפרסום או אנליטיקה. ספקי תשתית עשויים לעבד נתוני תפעול, לרבות כתובת IP.','Comparison requests go to the Cloudflare server. External address lookup is only requested explicitly. Street maps contact OpenStreetMap; retailer links follow retailer policies. The current application code has no advertising or analytics trackers. Infrastructure providers may process operational data, including IP addresses.')+'</p>'+
    '<p>'+ui('ניתן להסיר את המיקום המדויק בלי למחוק את הסל, ולמחוק את נתוני האתר דרך הגדרות הדפדפן.','Remove precise location without losing your basket, or clear site data in your browser settings.')+'</p>'+
    '<button type="button" class="secondary wide" data-action="forget-location">'+ui('מחיקת מיקום מדויק ושימוש ביישוב בלבד','Forget precise location and use town only')+'</button>');
}
function forgetLocation(){
  const next={city:area.city,mode:area.mode,physicalScope:'city'};
  mapTilesAllowed=false;removeStoreMap();removeMap();
  comparisonOpen=false;changeArea(next);showView('catalog');
  if(!readyArea()){firstSetup=true;showArea();}
  else showNotice(ui('המיקום המדויק הוסר מהמכשיר. הסל נשמר.','Precise location removed. Your basket was kept.'));
}
async function showOnlineDirectory(){
  showDialog('online-directory',ui('אתרי קניות באונליין','Online grocery websites'),'<p class="hint">'+ui('רשימת אתרים מוכרים, לא הצעות מחיר לסל. זמינות ומחיר משלוח יש לאמת באתר החנות.','Known grocery websites, not basket quotes. Confirm availability and fees at the retailer.')+'</p><div id="online-directory-list" role="status">'+ui('טוענים אתרים…','Loading websites…')+'</div>');
  const target=$('#online-directory-list');
  try{
    const res=await fetch('/api/online-directory',{signal:AbortSignal.timeout(10000)});
    if(!res.ok)throw Error('directory');
    const data=await res.json();
    if(currentDialog!=='online-directory'||!target.isConnected||!$('#dialog').open)return;
    const selected=cityKey(area.city);
    const hasCity=(list)=>Boolean(selected)&&list.some(city=>cityKey(city)===selected);
    const row=s=>{
      const matches=hasCity(s.cities), priced=hasCity(s.pricebookCities);
      const localFee=Object.entries(s.cityFees||{}).find(([city])=>cityKey(city)===selected)?.[1];
      const recent=recentDeliveryReview(s.deliveryTermsCheckedAt);
      const fee=recent?(Number.isSafeInteger(localFee)?localFee:s.publishedDeliveryFeeAgorot):null;
      const minimum=recent?s.publishedMinimumAgorot:null;
      const label=Number.isSafeInteger(localFee)?ui('משלוח שפורסם ליישוב: ','Published town delivery fee: '):ui('תעריף משלוח כללי שפורסם: ','Published general delivery fee: ');
      const coverage=matches?ui('כיסוי יישוב שתועד בעבר','Previously recorded town coverage'):ui('כיסוי באזור לא אומת','Coverage in your area not verified');
      const book=priced?ui('מחירון משויך ליישוב ברשומות שלנו; נבדק מחדש בעת השוואה','A pricebook is linked to your town in our records; checked again during comparison'):s.pricebookCount?ui('מחירונים קיימים באזורים אחרים; לא אומתו ליישוב זה','Pricebooks exist for other areas; not verified for this town'):ui('אין מחירון מאומת ליישוב','No verified pricebook for this town');
      return '<li class="directory-entry"><h3>'+escapeHtml(displayName(s.name))+'</h3><p>'+escapeHtml(selected?coverage:ui('יש לבדוק כתובת באתר החנות','Check your address at the retailer'))+' · '+escapeHtml(book)+'</p>'+
        '<p class="hint">'+(Number.isSafeInteger(fee)?label+money(fee):ui('דמי משלוח: לא ידועים','Delivery fee: unknown'))+' · '+(minimum===0?ui('ללא מינימום לפי מקור הרשת','No minimum according to the retailer'):Number.isSafeInteger(minimum)?ui('מינימום שפורסם: ','Published minimum: ')+money(minimum):ui('מינימום הזמנה: לא ידוע','Order minimum: unknown'))+'</p>'+
        '<p class="hint">'+(s.coverageCheckedAt?ui('בדיקת כיסוי קודמת: ','Previous coverage review: ')+escapeHtml(s.coverageCheckedAt):'')+(s.deliveryTermsCheckedAt?' · '+ui('תנאים נבדקו: ','Terms reviewed: ')+escapeHtml(s.deliveryTermsCheckedAt):'')+'</p>'+
        '<div>'+sourceLink(s.orderUrl,ui('לאתר ההזמנות','Shop online'))+(s.coverageUrl!==s.orderUrl?' · '+sourceLink(s.coverageUrl,ui('אזורי משלוח','Delivery areas')):'')+(s.deliveryTermsUrl&&s.deliveryTermsUrl!==s.coverageUrl?' · '+sourceLink(s.deliveryTermsUrl,ui('מקור התנאים','Terms source')):'')+'</div></li>';
    };
    const nearby=data.stores.filter(s=>hasCity(s.cities)),other=data.stores.filter(s=>!hasCity(s.cities));
    target.innerHTML=(nearby.length?'<h3>'+ui('אתרים עם כיסוי שתועד באזור שבחרתם','Sites with previously recorded coverage in your area')+'</h3><ul class="online-directory">'+nearby.map(row).join('')+'</ul>':'')+
      (other.length?'<h3>'+ui('אתרים נוספים — יש לבדוק כתובת','Other websites — check your address')+'</h3><ul class="online-directory">'+other.map(row).join('')+'</ul>':'');
  }catch{if(currentDialog==='online-directory'&&target.isConnected)target.textContent=ui('לא ניתן לטעון את הרשימה כרגע','The directory is unavailable right now');}
}
function about(){
  const dates=catalog.asOf?'<p class="source-p">'+ui('מועדי נתוני הקטלוג השמור ','Saved catalog dates: ')+snapshotDates()+'.</p>':'';
  showDialog('about',ui('איך ההשוואה עובדת?','How does the comparison work?'),'<ol class="about-steps"><li>'+ui('בוחרים יישוב ואופן קנייה. אפשר לשנות את ההעדפות בכל רגע.','Choose a town and how you want to shop. You can change your preferences at any time.')+'</li><li>'+ui('מוסיפים אריזות לפי הברקוד או תוצרת בתפזורת לפי קילוגרם. אם נמצא מחיר מדווח, בכרטיס ובעגלה מופיע אומדן לפני ההשוואה.','Add packaged items by barcode or loose produce by kg. When a price has been reported, product cards and the basket show an estimate before you compare.')+'</li><li>'+ui('משווים את סכום הסל בסניפים או באונליין. לכל ערוץ תוצאות נפרדות. פותחים תוצאה כדי לבדוק מחיר לכל מוצר.','Compare basket totals in stores or online. Each shopping mode has its own results. Open a result to see individual prices.')+'</li></ol><hr class="divider"><h3>'+ui('מקורות וכיסוי','Sources and coverage')+'</h3><p class="source-p">'+ui('המחירים מבוססים על פרסומי הרשתות, מאגר over.org.il וקטלוגי משלוחים מזוהים. במדריך האזור אפשר למצוא גם פרטי מכולות וקישורים לתפריטי עסקים. ההשוואה מציגה סלים שלמים. בסוף התוצאות אפשר לפתוח השוואה לקנייה בשני סניפים. מחיר מדווח אינו מבטיח מלאי או מחיר בקופה.','Prices come from retailer publications, over.org.il and identified delivery catalogs. The area guide also lists independent shops and links to their menus. Results compare complete baskets. At the end, you can opt into splitting your basket between two stores. Reported prices do not guarantee availability or the checkout price.')+'</p><p class="source-p">'+ui('באונליין מוצגים ספקים עם מקור לכיסוי היישוב. סכום המוצרים מופיע בנפרד מתנאי המשלוח ומינימום ההזמנה. הזמינות לכתובת המדויקת נקבעת אצל הספק.','Online results include sellers with documented delivery coverage for the town. The item total is shown separately from delivery terms and minimum order requirements. The retailer confirms availability at your specific address.')+'</p>'+dates+'<p class="source-p">'+sourceLink('https://www.over.org.il/api',ui('תיעוד מאגר המחירים','Price database documentation'))+'</p>');
}
function packWarning(scope=savedComparison?.items??basket){
  const disputed=shoppingItems(scope).map(([id])=>cachedProduct(id)).filter(p=>p.review==='changed');
  const source=savedComparison?.items??basket;
  const skipped=validItems(source).length-shoppingItems(source).length;
  const note=skipped?'<p class="comparison-note" role="status">'+ui('שורות קופה נשמרו בסל ולא נכללו בהשוואה','Saved checkout entries were excluded from comparison')+' ('+skipped+')</p>':'';
  return note+(disputed.length?'<p class="comparison-note" role="status">'+
    ui('המחירים לפי ברקוד. בדקו את פרטי האריזה לפני הקנייה של ','Prices match the barcode. Check the pack before buying ')+
    escapeHtml(disputed.map(p=>displayName(p.name)).join(', '))+'</p>':'');
}
function renderComparisonHeading(scope=savedComparison?.items??basket){
  const items=basketSummary(shoppingItems(scope));
  const place=[...new Set([localizedPlaceLabel(area.locationType,area.locationLabel),displayCity(area.city)].filter(Boolean))].join(', ');
  const title=ui('השוואת מחירי הסל','Basket price comparison')+(savedComparison?.name?' · '+savedComparison.name:'');
  const editAction=savedComparison?'saved-baskets':'basket-nav';
  return '<header class="comparison-head"><div class="comparison-heading-copy"><h2>'+escapeHtml(title)+'</h2>'+
    '<p class="comparison-summary">'+escapeHtml(items)+'<span aria-hidden="true"> · </span><span class="comparison-place">'+escapeHtml(place||ui('האזור שבחרת','Your selected area'))+'</span></p></div>'+
    '<div class="comparison-head-actions"><button type="button" class="chip" data-action="'+editAction+'">'+icon('basket')+ui('עריכת סל','Edit basket')+'</button>'+
    '<button type="button" class="chip" data-action="area">'+icon('map-pin')+ui('שינוי אזור וערוץ','Change area and channel')+'</button></div></header>'+
    '<div id="pack-warning">'+packWarning(scope)+'</div>';
}
function comparisonDisclosure(title,content,className=''){
  return '<details class="comparison-secondary '+className+'"><summary><span>'+escapeHtml(title)+'</span>'+icon('chevron-down')+'</summary><div class="comparison-secondary-body">'+content+'</div></details>';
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
  if(store.coverageMatch==='published-area')return ui('הנקודה שבחרת בתוך אזור המשלוח שפרסמה החנות','Your location is inside the store’s published delivery area');
  return ui('פורסם שירות ב','Delivery is listed for ')+(displayCity(area.city) || ui('יישוב','your town'))+ui(' · נדרש אימות כתובת',' · confirm your address with the store');
}
function reportPriceLink(){
  return '<p class="source-line"><a href="'+ui('/terms/#contact','/en/terms/#contact')+'" target="_blank" rel="noopener noreferrer">'+ui('דיווח על מחיר שגוי','Report an incorrect price')+'</a></p>';
}
function detailMarkup(row,scope){
  const store=row.store;
  const localSnapshot=store.dataMode==='snapshot';
  const lines=validItems(scope).map(([id,qty])=>{
    const p=cachedProduct(id), unit=store.prices?.[id], known=Number.isSafeInteger(unit)&&unit>0;
    const record = known && priceRecordUrl(store,id);
    const unitCell = record ? '<a class="unit-record" href="'+escapeHtml(record)+'" aria-label="'+escapeHtml(ui('פתיחת מקור המחיר של ','Open the price record for ')+displayName(p.name)+ui(' בסניף הזה',' at this branch'))+'" target="_blank" rel="noopener noreferrer">'+money(unit)+'</a>' : known ? '<bdi>'+money(unit)+'</bdi>' : ui('חסר מחיר','No price');
    const savedUnit=known&&(localSnapshot||store.priceModes?.[id]==='snapshot');
    const sourceDate=store.priceDates?.[id]||store.asOf;
    const origin=known&&(savedUnit||sourceDate)?'<small class="price-date">'+(savedUnit?ui('עותק שמור','Saved price'):ui('מחיר מדווח','Reported price'))+(sourceDate?' · '+dateFmt(sourceDate):'')+'</small>':'';
    return '<tr><td>'+escapeHtml(productTitle(p))+selectedPack(store,id)+origin+'</td><td>'+qty+(weighedItem(id)?ui(' ק״ג',' kg'):'')+'</td><td>'+unitCell+(weighedItem(id)?ui(' לק״ג',' per kg'):'')+'</td><td>'+(known?money(qty*unit):'-')+'</td></tr>';
  }).join('');
  const source=sourceLink(store.sourceUrl || catalog.sourceUrl);
  const online=store.channel==='online';
  const recordMode=localSnapshot?ui(' · עותק שמור',' · saved prices'):store.dataMode==='mixed'?ui(' · חלק מהשורות מעותק שמור',' · some prices are from saved records'):'';
  const links=online?[sourceLink(store.coverageUrl,ui('אזורי משלוח','Delivery areas')),sourceLink(store.orderUrl,ui('לאתר ההזמנות','Shop online'))].filter(Boolean).join(' · '):'';
  const filename=store.retailerFilename?'<div class="source-line">'+ui('קובץ המחירים של הסניף · ','Branch price file · ')+'<bdi>'+escapeHtml(store.retailerFilename)+'</bdi></div>':'';
  let delivery=online?'':directionsMarkup(store);
  if(online)delivery=publishedTermsMarkup(store)+'<p class="source-line">'+escapeHtml([...new Set([deliveryText(store.deliveryNote),deliveryText(store.deliveryCondition)].filter(Boolean))].join(' · '))+'</p><p class="source-line">'+links+'</p>';
  return delivery+'<table class="item-prices"><thead><tr><th>'+ui('מוצר','Item')+'</th><th>'+ui('כמות','Qty')+'</th><th>'+ui('ליחידה','Unit price')+'</th><th>'+ui('סה״כ','Total')+'</th></tr></thead><tbody>'+lines+'</tbody></table><div class="source-line">'+ui('מועד הנתון: ','Price date: ')+dateFmt(store.asOf)+recordMode+' '+(source?' · '+source:'')+'</div>'+filename;
}
function distanceReference(){
  if(area.position)return ui('מהנקודה שבחרת','from your selected location');
  return ui('מנקודת הייחוס המשוערת של הלמ״ס ב','from the approximate CBS reference point in ')+displayCity(area.city);
}
function partialCoverage(rows){
  return rows.filter(r=>!r.complete).sort((a,b)=>b.matched-a.matched||labelCollator.compare(storeHeading(a.store),storeHeading(b.store)));
}
function swapsMarkup(row,scope){
  const summary=swapSummary(row,scope);
  if(!summary)return '';
  const changed=ui('החלפות: ','Swaps: ')+summary.count;
  const savings=summary.saved===null?'':ui(' · לפני החלפות ',' · Original subtotal ')+money(summary.before)+
    ui(' · חיסכון במוצרים ',' · Item savings ')+money(summary.saved);
  return '<small class="chosen-pack">'+changed+savings+'</small>';
}
function storeMarkup(row,bestLabel,scope){
  const {store,matched,complete,totalAgorot}=row;
  const heading=storeHeading(store);
  const address=Array.from(new Set([displayName(store.address),displayCity(store.city)].filter(Boolean))).join(', ');
  const online=store.channel==='online';
  const dist=!online?distanceKm(comparisonOrigin||physicalPoint(),store):Infinity;
  const extra=Number.isFinite(dist)?' · '+dist.toFixed(1)+ui(' ק״מ בקו אווירי ',' km straight-line distance ')+distanceReference():ui(' · מרחק לא ידוע',' · Distance unknown');
  const items=validItems(scope), tally=(complete?ui('סל מלא','Complete basket'):ui('מחיר ל־','Prices for ')+matched+ui(' מתוך ',' of ')+items.length+ui(' מוצרים',' items'))+swapsMarkup(row,scope);
  const badge=bestLabel?'<span class="result-badge">'+escapeHtml(bestLabel)+'</span>':'';
  const index=resultDetails.size;
  resultDetails.set(index,{row,scope});
  const card='<details class="result '+(bestLabel?'best':'')+'" data-result="'+index+'"><summary><div class="result-store">'+badge+'<h4>'+escapeHtml(heading)+'</h4><div class="branch-info">'+escapeHtml(online?deliveryScopeText(store):address+extra)+'</div><div class="result-subtitle">'+tally+'</div>'+(online?onlineFacts(row):'')+'</div><div class="result-total"><div><bdi>'+money(totalAgorot)+'</bdi>'+(online?'<small>'+ui('לפני משלוח','Before delivery')+'</small>':'')+'</div>'+icon('chevron-down')+'</div></summary><div class="result-body"></div></details>';
  return online?'<div class="online-offer">'+card+orderButton(store)+'</div>':card;
}
function moreButton(key,remaining){
  return '<button class="load-more group-more" data-action="more-results" data-group="'+key+'">'+ui('הצגת סניפים נוספים (','Show more stores (')+remaining+') '+icon('chevron-down')+'</button>';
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
  if(!dates.length)return defaultDate?ui('תאריך המקור ','Source date ')+dateFmt(defaultDate):'';
  const earliest=dates[0],latest=dates.at(-1);
  return earliest===latest?ui('מועד הנתונים בסניפים עם מחיר ','Prices reported on ')+dateFmt(earliest):
    ui('מועדי הנתונים בסניפים עם מחיר: ','Prices reported between ')+dateFmt(earliest)+'–'+dateFmt(latest);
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
    '<span>'+ui('בדיקת פיצול בין שני סניפים','Compare a two-store split')+'</span>'+icon('chevron-down')+
    '</summary><div class="split-body" aria-live="polite"></div></details>';
}

function splitMarkup(plan,bestSingle) {
  if (!plan) return '<p>'+ui('לא נמצא צמד סניפים באזור עם מחיר לכל המוצרים והכמויות שבסל.','No pair of stores in this area has prices for all the items and quantities in your basket.')+'</p>';
  const delta = bestSingle ? bestSingle.totalAgorot-plan.totalAgorot : null;
  let comparison = ui('כל הכמויות שבסל מחולקות בין שתי הקניות.','The two purchases cover every item and quantity in your basket.');
  if (delta > 0) comparison = ui('חיסכון של ','Save ')+money(delta)+ui(' במחיר המוצרים לעומת הסניף הזול ביותר לקנייה אחת.',' on items compared with the lowest-priced single store.');
  if (delta === 0) comparison = ui('המחיר הכולל זהה למחיר הסל השלם בסניף הזול ביותר.','The total matches the lowest complete basket at one store.');
  if (delta < 0) comparison = ui('קנייה בסניף אחד זולה יותר ב־','Shopping at one store costs less by ')+money(-delta)+'.';
  const stops = plan.stops.map(stop => {
    const {store} = stop;
    const heading = storeHeading(store);
    const address = [displayName(store.address),displayCity(store.city)].filter(Boolean).join(', ');
    const lines = stop.lines.map(line => {
      const product = cachedProduct(line.id);
      return '<tr><td>'+escapeHtml(productTitle(product))+(selectedPack(store,line.id)||'<small>'+escapeHtml(detailsLine(product))+'</small>')+'</td>'+
        '<td>'+line.quantity+(weighedItem(line.id)?ui(' ק״ג',' kg'):'')+'</td><td><bdi>'+money(line.unitAgorot)+'</bdi></td><td>'+money(line.lineAgorot)+'</td></tr>';
    }).join('');
    return '<section class="split-stop"><h4>'+escapeHtml(heading)+'</h4><p class="branch-info">'+escapeHtml(address)+'</p>'+directionsMarkup(store)+
      '<table class="item-prices"><thead><tr><th>'+ui('מוצר','Item')+'</th><th>'+ui('כמות','Qty')+'</th><th>'+ui('ליחידה','Unit price')+'</th><th>'+ui('סכום','Total')+'</th></tr></thead>'+
      '<tbody>'+lines+'</tbody></table><strong>'+ui('סכום בסניף ','Store subtotal ')+money(stop.subtotalAgorot)+'</strong>'+
      '<div class="source-line">'+dateFmt(store.asOf)+' · '+sourceLink(store.sourceUrl || catalog.sourceUrl)+'</div></section>';
  }).join('');
  const ties = plan.tieCount > 1 ? '<p class="fine-print">'+plan.tieCount+ui(' צמדי סניפים מגיעים למחיר הזה. מוצגת אחת האפשרויות.',' pairs of stores have this total. One option is shown.')+'</p>' : '';
  return '<div class="split-heading"><h3>'+ui('הסל המלא בשתי קניות','Your complete basket at two stores')+'</h3><strong>'+money(plan.totalAgorot)+'</strong></div>'+
    '<p>'+escapeHtml(comparison)+'</p><div class="split-stops">'+stops+'</div>'+ties+
    '<p class="fine-print">'+ui('הסכום כולל את מחירי המוצרים בשני הסניפים. עלות הנסיעה ביניהם תלויה במסלול שלך.','This total covers items at both stores. Travel costs depend on your route.')+'</p>';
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
  body.textContent = ui('בודקים אילו שני סניפים מכסים את כל הסל…','Finding two stores that cover the whole basket…');
  body.setAttribute('aria-busy','true');
  const plan = await bestTwoStoresAsync(stores,scope,controller.signal);
  if (controller.signal.aborted || !body.isConnected) return;
  body.innerHTML = splitMarkup(plan,bestSingle);
  body.dataset.ready = 'true';
  body.setAttribute('aria-busy','false');
}

function locationList(locations,rows){
  if(!locations.length)return '';
  const priced=new Set(rows.filter(row=>row.matched>0).map(row=>storeMapId(row.store.id)));
  const ordered=locations.filter(s=>!priced.has(storeMapId(s.id))).sort((a,b)=>a.distanceKm-b.distanceKm);
  if(!ordered.length)return '';
  const item=store=>{
    const name=storeHeading(store);
    return '<li><strong>'+escapeHtml(name)+'</strong> · '+store.distanceKm.toFixed(1)+ui(' ק״מ ',' km ')+escapeHtml(distanceReference())+
      '<small>'+escapeHtml([displayName(store.address),displayCity(store.city)].filter(Boolean).join(' · '))+'</small>'+directionsMarkup(store)+'</li>';
  };
  const rest=ordered.length>3?'<details><summary>'+ui('עוד ','Show ')+(ordered.length-3)+ui(' סניפים לפי מרחק',' more stores by distance')+'</summary><ul>'+ordered.slice(3).map(item).join('')+'</ul></details>':'';
  return comparisonDisclosure(ui('סניפים ללא מחיר מאומת','Stores without verified prices')+' ('+ordered.length+')',
    '<ul>'+ordered.slice(0,3).map(item).join('')+'</ul>'+rest,'branch-locations');
}
async function updateComparisonRadius(value){
  const target=area;
  if(value==='city'){
    if(!target.city)return showArea();
    delete target.settlementAnchor;
    target.physicalScope='city';delete target.physicalPreference;
  }else{
    const point=physicalPoint(target)||await localityAnchor(target.city).catch(()=>null);
    if(target!==area||activeView!=='comparison')return;
    if(!point){showArea();return;}
    if(!target.position)target.settlementAnchor={lat:point.lat,lon:point.lon,source:point.source,year:point.year};
    target.physicalScope=value==='nearest'?'nearest':'radius';
    if(value!=='nearest'){const n=Number(value);if(!radii.includes(n))return;target.radiusKm=n;}
    delete target.physicalPreference;
  }
  save(areaKey,target);renderCatalog();renderBasket();void startComparison(false);
}
async function compareNearest(){
  const target=area;
  if(!physicalPoint(target)){
    const anchor=await localityAnchor(target.city).catch(()=>null);
    if(target!==area)return;
    if(!anchor){showArea();showLocationNote(ui('לחיפוש לפי קרבה, בחרו כתובת או נקודה במפה.','Choose an address or a map point to find nearby stores.'));return;}
    target.settlementAnchor={lat:anchor.lat,lon:anchor.lon,source:anchor.source,year:anchor.year};
  }
  target.physicalScope='nearest';delete target.physicalPreference;
  save(areaKey,target);renderCatalog();startComparison(false);
}
function rankingLabel(weight){
  if(!comparisonOrigin||weight===100)return ui('הכי זול','Cheapest');
  if(weight===0)return ui('הכי קרוב','Closest');
  return weight===50?ui('מאוזן','Balanced'):ui('משולב','Custom');
}
function shoppingChoices(full){
  const {cheapest,closest,saving}=basketChoices(full,comparisonOrigin);
  if(!cheapest||!closest||full.length<2)return '';
  const pick=(row,weight)=>{
    const km=distanceKm(comparisonOrigin,row.store);
    const distance=Number.isFinite(km)?km.toFixed(1)+ui(' ק״מ',' km'):ui('מרחק לא ידוע','Distance unknown');
    return '<button type="button" data-weight="'+weight+'" aria-pressed="'+(rankWeight===weight)+'">'+
      '<span>'+rankingLabel(weight)+'</span><strong><bdi>'+money(row.totalAgorot)+'</bdi></strong>'+
      '<span class="pick-name">'+escapeHtml(storeHeading(row.store))+'</span><span>'+distance+'</span></button>';
  };
  const note=saving?ui('חיסכון לעומת הסניף הקרוב','Save vs. closest')+' <bdi>'+money(saving)+'</bdi>':
    ui('הסניף הקרוב מציע גם את המחיר הזול ביותר','The closest store also has the lowest price');
  return '<div class="comparison-picks">'+pick(cheapest,100)+pick(closest,0)+'</div>'+
    '<p class="pick-note">'+note+' · '+ui('מרחק בקו אווירי ','Straight-line distance ')+escapeHtml(distanceReference())+'</p>';
}
function renderComparison(rows,scope,{mode,totalStores,truncated,asOf,sourceUrl,coverageNote,coverage:directoryCoverage,unavailableStores,dataMode,locations=[],priceSourceUnavailable=false}){
  storePriceCoverage=mapCoverage(rows,locations);mapPriceRows=new Map(rows.map(r=>[storeMapId(r.store.id),r]));
  const container=$('#physical-results');
  const valid=rows.filter(r=>r.matched>0), full=valid.filter(r=>r.complete);
  const count=Number.isSafeInteger(totalStores)?totalStores:rows.length;
  const byRadius=['nearby','gps','fallback-radius'].includes(mode);
  const place=localizedPlaceLabel(area.locationType,area.locationLabel) || displayCity(area.city);
  const nearest=byRadius&&area.physicalScope==='nearest';
  const reference=area.settlementAnchor&&!area.position?ui('נקודת הייחוס המשוערת של הלמ״ס ב','the approximate CBS reference point in ')+displayCity(area.city):place;
  const radiusScope=!byRadius?'':nearest?ui('עד ','Up to ')+nearestCount+ui(' הסניפים הממופים הקרובים ל',' mapped stores nearest to ')+reference+ui(' · מרחק בקו אווירי',' · straight-line distance'):ui('רדיוס ','Radius of ')+area.radiusKm+ui(' ק״מ בקו אווירי סביב ',' km around ')+reference;
  const saved=dataMode==='snapshot'||['fallback','fallback-radius','gps'].includes(mode);
  const origin=[radiusScope,priceSourceUnavailable?ui('מיקומי הסניפים זמינים. מקור המחירים אינו זמין כעת','Store locations are available. The price source is currently unavailable'):saved?ui('נתוני סניפים מהעותק השמור','Store prices from saved records'):dataMode==='mixed'?ui('מחירים מדווחים מהרשתות ומעותק שמור · הפירוט לצד כל מחיר','Retailer reports and saved records · see the source beside each price'):ui('מחירים מדווחים ממאגר הרשתות','Prices reported by retailers')].filter(Boolean).join(' · ');
  const date=branchDates(valid,asOf);
  let html=channelHeading('physical');
  if(truncated||coverageNote){
    const notice=Number.isInteger(unavailableStores)&&unavailableStores>0?ui('מחירי ','Prices from ')+unavailableStores+ui(' סניפים לא התקבלו בסבב הזה.',' stores were unavailable for this comparison.'):ui('המקור החזיר כיסוי מוגבל באזור שנבחר.','The price source has limited coverage in this area.');
    html+='<p class="source-p data-notice">'+escapeHtml(deliveryText(coverageNote) || notice)+'</p>';
  }
  if(saved||priceSourceUnavailable||dataMode==='mixed')html+='<p class="source-p data-notice">'+escapeHtml(origin)+(date?' · '+escapeHtml(date):'')+'</p>';
  const radiusChoices=['<option value="city" '+(!area.physicalScope||area.physicalScope==='city'?'selected':'')+'>'+ui('בתוך היישוב','Within town')+'</option>','<option value="nearest" '+(nearest?'selected':'')+'>'+ui('12 הקרובים','12 nearest')+'</option>',...radii.map(r=>'<option value="'+r+'" '+(area.physicalScope==='radius'&&area.radiusKm===r?'selected':'')+'>'+r+ui(' ק״מ',' km')+'</option>')].join('');
  html+=shoppingChoices(full);
  html+='<div class="comparison-controls"><div><label for="comparison-weight">'+ui('סדר התוצאות','Sort order')+' · <span id="rank-mode">'+rankingLabel(rankWeight)+'</span></label><input id="comparison-weight" type="range" min="0" max="100" step="5" value="'+rankWeight+'" '+(!comparisonOrigin?'disabled':'')+'><div class="rank-labels"><span>'+ui('הכי קרוב','Closest')+'</span><span>'+ui('הכי זול','Cheapest')+'</span></div></div><label for="comparison-radius">'+ui('טווח החיפוש','Search area')+'<select id="comparison-radius">'+radiusChoices+'</select></label></div>';
  if(full.length){
    html+='<p class="pricing-terms">'+ui('מחיר מדווח אינו מבטיח מלאי.','Reported prices do not guarantee stock.')+'</p>';
    html+='<div id="ranked-physical">'+resultGroup('full',ui('סלים מלאים','Complete baskets'),rankCompleteBaskets(full,comparisonOrigin,rankWeight),scope,()=> '')+'</div>';
  }else{
    html+='<div class="compare-empty"><h3>'+ui('לא נמצא מחיר לכל הסל בטווח שנבחר','No complete basket price in the selected area')+'</h3><p>'+ui('אפשר להרחיב את הטווח או לשנות את הסל.','Expand your search area or edit your basket.')+'</p></div>';
  }
  const partial=partialCoverage(valid);
  if(!full.length&&!nearest)html+='<button class="secondary" data-action="compare-nearest">'+ui('בדיקת 12 הסניפים הקרובים','Check the 12 closest stores')+'</button>';
  if(partial.length)html+=comparisonDisclosure(ui('סלים חלקיים שאינם בדירוג','Unranked partial baskets')+' ('+partial.length+')',
    resultGroup('physical-partial',ui('מחיר לחלק מהמוצרים','Prices for some items'),partial,scope,()=> ''),'partial-offers');
  if(byRadius)html+=locationList(locations,rows);
  html+=comparisonMapMarkup();
  let coverage='<p class="source-p">'+escapeHtml(origin)+(date?' · '+escapeHtml(date):'')+'</p>'+
    '<p class="source-p">'+ui('נבדקו ','Checked ')+count+ui(' סניפים.',' stores.')+'</p>';
  if(byRadius&&area.settlementAnchor?.source&&!area.position){
    coverage+='<p class="fine-print">'+sourceLink(area.settlementAnchor.source,ui('מקור נקודת הייחוס של היישוב · הלמ״ס ','Locality reference point · Israel Central Bureau of Statistics ')+area.settlementAnchor.year)+'</p>';
  }
  if(byRadius&&directoryCoverage?.physical>0){
    const nationwide=n=>Number(n).toLocaleString(ui('he-IL','en-IL'));
    coverage+='<p class="fine-print">'+ui('בחיפוש לפי מרחק נכללים סניפים בעלי נקודת מיקום מאומתת. ברחבי הארץ מופו ','Distance searches include stores with verified coordinates. Nationwide, we have mapped ')+nationwide(directoryCoverage.mapped)+ui(' מתוך ',' of ')+nationwide(directoryCoverage.physical)+ui(' סניפים פיזיים במאגר. ',' physical stores in the directory. ')+'</p>';
  }
  if(sourceUrl)coverage+='<p class="fine-print">'+sourceLink(sourceUrl,ui('מקור הנתונים','Data source'))+'</p>';
  container.innerHTML=html+comparisonDisclosure(ui('כיסוי ומקורות המחירים','Price coverage and sources'),coverage);
  currentPhysical={full,scope};
  const slider=$('#comparison-weight'),picks=container.querySelectorAll('.comparison-picks button');
  function sortBy(weight){
    rankWeight=weight;
    slider.value=String(weight);
    $('#rank-mode').textContent=rankingLabel(weight);
    for(const pick of picks)pick.setAttribute('aria-pressed',String(Number(pick.dataset.weight)===weight));
    pendingGroups.delete('full');
    const ranked=$('#ranked-physical');
    if(full.length&&ranked)ranked.innerHTML=resultGroup('full',ui('סלים מלאים','Complete baskets'),rankCompleteBaskets(full,comparisonOrigin,rankWeight),scope,()=> '');
  }
  for(const pick of picks)pick.addEventListener('click',()=>{sortBy(Number(pick.dataset.weight));void showStoresMap();});
  slider.addEventListener('input',event=>sortBy(Number(event.target.value)));
  slider.addEventListener('change',()=>void showStoresMap());
  $('#comparison-radius').addEventListener('change',event=>void updateComparisonRadius(event.target.value));
  offerSplit(valid.map(r=>r.store),scope,full[0]);
}
function publishedTermsMarkup(store){
  if(!recentDeliveryReview(store.deliveryTermsCheckedAt))return '';
  const fee=store.publishedDeliveryFeeAgorot,minimum=store.publishedMinimumAgorot;
  const parts=[];
  if(Number.isSafeInteger(fee)&&!Number.isSafeInteger(store.deliveryFeeAgorot))parts.push(ui('תעריף משלוח כללי שפורסם: ','Published general delivery fee: ')+money(fee));
  if(Number.isSafeInteger(minimum)&&!Number.isSafeInteger(store.minimumAgorot))parts.push(minimum===0?ui('ללא מינימום לפי מקור הרשת','No minimum according to the retailer'):ui('מינימום שפורסם: ','Published minimum: ')+money(minimum));
  if(!parts.length)return '';
  return '<p class="fine-print">'+escapeHtml(parts.join(' · '))+ui(' · יש לאמת בקופה',' · confirm at checkout')+(store.deliveryTermsCheckedAt?' · '+escapeHtml(store.deliveryTermsCheckedAt):'')+' · '+sourceLink(store.deliveryTermsUrl||store.minimumTermsUrl,ui('מקור התנאים','Terms source'))+'</p>';
}
function onlineFacts(row){
  const {minimum,fee,belowMinimum,deliveredTotal}=onlineCosts(row);
  return '<div class="delivery-facts"><span>'+ui('דמי משלוח: ','Delivery fee: ')+(fee===null?ui('לא ידועים','unknown'):money(fee))+'</span><span>'+ui('מינימום הזמנה: ','Minimum order: ')+(minimum===null?ui('לא ידוע','unknown'):money(minimum))+'</span>'+
  (belowMinimum?'<strong>'+ui('סכום המוצרים נמוך ממינימום ההזמנה','Items are below the minimum order')+'</strong>':'')+
  (deliveredTotal===null?'':'<strong>'+ui('סה״כ כולל משלוח: ','Total including delivery: ')+money(deliveredTotal)+'</strong>')+'</div>';
}
function renderOnline(rows,scope,data){
  const container=$('#online-results');
  const valid=rows.filter(r=>r.matched>0&&r.store.channel==='online');
  const precise=Boolean(area.useRadius&&area.position);
  const orderCandidates=valid.filter(r=>r.complete&&!onlineCosts(r).belowMinimum);
  const full=orderCandidates.filter(r=>!precise||r.store.coverageMatch==='published-area');
  const needsAddress=precise?orderCandidates.filter(r=>r.store.coverageMatch!=='published-area'):[];
  const below=valid.filter(r=>r.complete&&onlineCosts(r).belowMinimum);
  const partial=partialCoverage(valid);
  const additional=additionalDeliveryOptions(valid,data.deliveryOptions||[],data.references||[]);
  const date=branchDates(valid,data.asOf);
  let html=channelHeading('online')+'<p class="comparison-note">'+escapeHtml(deliveryText(data.coverageNote)||ui('סכום המוצרים לפני משלוח. הזמינות והעלות הסופית נבדקות אצל החנות.','Item subtotal before delivery. Confirm availability and final cost with the retailer.'))+'</p>';
  const savedMode=data.dataMode==='snapshot'||data.dataMode==='mixed';
  if(savedMode)html+='<p class="source-p data-notice">'+escapeHtml(data.dataMode==='snapshot'?ui('המחירים מבוססים על העותק השמור','Prices are from saved records'):ui('חלק מהמחירים מבוססים על העותק השמור','Some prices are from saved records'))+(date?' · '+escapeHtml(date):'')+'</p>';
  const incomplete=data.truncated||data.pendingCheck;
  if(incomplete&&!full.length&&!below.length&&!needsAddress.length){
    html+='<p class="comparison-note" role="status">'+ui('הבדיקה חלקית. בתוצאות שהתקבלו עד כה אין מחיר לסל מלא.','The check is incomplete. No complete basket price has been returned yet.')+'</p>';
  }
  if(!valid.length&&incomplete){
    if(!data.pendingCheck)html+='<button class="secondary" data-action="compare">'+ui('ניסיון נוסף','Try again')+'</button>';
  }else if(!valid.length&&savedMode){
    html+='<div class="compare-empty">'+icon('truck')+'<h3>'+ui('לא נמצאו מחירים למוצרי הסל בעותק השמור','No prices for these items in the saved records')+'</h3><p>'+ui('מקור המחירים החי אינו זמין לחלק מהספקים. אפשר לנסות שוב או לשנות יישוב.','Some retailers’ live prices are unavailable. Try again or change your town.')+'</p><button class="secondary" data-action="compare">'+ui('ניסיון נוסף','Try again')+'</button></div>';
  }else if(!valid.length&&additional.length){
    html+='<p class="source-p">'+ui('נמצאו אפשרויות הזמנה ליישוב. אין עדיין מחיר מאומת לכל הסל אצל הספקים האלה.','These stores offer delivery to your town. A complete basket price has not yet been verified.')+'</p>';
  }else if(!valid.length){
    html+='<div class="compare-empty">'+icon('truck')+'<h3>'+ui('אין תוצאת אונליין מאומתת לסל באזור הזה','No verified online offers for your basket in this area')+'</h3><p>'+ui('אין כרגע נתוני מחיר וכיסוי מספיקים להשוואת הסל באונליין ליישוב שבחרת.','There is too little price and delivery data to compare this basket in your town.')+'</p><button class="secondary" data-action="area">'+ui('שינוי העדפות','Change preferences')+'</button></div>';
  }else{
    if(!incomplete&&!full.length&&!below.length&&!needsAddress.length)html+='<div class="compare-empty"><h3>'+ui('לא נמצא מחיר לכל הסל בהצעות שנבדקו','No complete basket price in the offers checked')+'</h3><button class="secondary" data-action="area">'+ui('שינוי אזור החיפוש','Change search area')+'</button></div>';
    if(full.length)html+=resultGroup('online-full',ui('סלים מלאים','Complete baskets'),full,scope,()=> '');
    if(needsAddress.length)html+=resultGroup('online-address',ui('סלים שמחכים לאימות הכתובת','Baskets pending address verification'),needsAddress,scope,()=> '');
    if(below.length)html+=comparisonDisclosure(ui('סלים מתחת למינימום ההזמנה','Baskets below the minimum order')+' ('+below.length+')',
      resultGroup('online-below',ui('סכום המוצרים מתחת למינימום','Item subtotal below the minimum'),below,scope,()=> ''));
    if(partial.length)html+=comparisonDisclosure(ui('סלים חלקיים שאינם בדירוג','Unranked partial baskets')+' ('+partial.length+')',
      resultGroup('online-partial',ui('מחיר לחלק מהמוצרים','Prices for some items'),partial,scope,()=> ''),'partial-offers');
  }
  if(Array.isArray(data.unavailableStores)&&data.unavailableStores.length)html+='<p class="fine-print">'+ui('מחירון חי לא היה זמין אצל חלק מהחנויות.','Live price lists were unavailable for some stores.')+'</p>';
  if(additional.length)html+=comparisonDisclosure(ui('חנויות משלוח ללא מחיר סל מאומת','Delivery stores without a verified basket price')+' ('+additional.length+')',
    '<ul>'+additional.map(s=>'<li><strong>'+escapeHtml(displayName(s.name||s.chain))+'</strong>'+publishedTermsMarkup(s)+'<div>'+[sourceLink(s.orderUrl,ui('לאתר ההזמנות','Shop online')),s.coverageUrl!==s.orderUrl?sourceLink(s.coverageUrl,ui('אזורי משלוח','Delivery areas')):''].filter(Boolean).join(' · ')+'</div>'+orderButton(s)+'</li>').join('')+'</ul>','online-reference');
  html+='<button class="secondary wide" data-action="online-directory">'+ui('כל אתרי הקניות באונליין','All online grocery websites')+'</button>';
  if(data.sourceUrl||date)html+=comparisonDisclosure(ui('כיסוי ומקורות המחירים','Price coverage and sources'),
    (date?'<p class="source-p">'+escapeHtml(date)+'</p>':'')+
    (data.sourceUrl?'<p class="source-p">'+sourceLink(data.sourceUrl,ui('מקור מחירי האונליין','Online price source'))+'</p>':''));
  container.innerHTML=html;
}
function channelHeading(channel){
  return '<h3 class="channel-heading" id="'+channel+'-heading">'+icon(modeIcons[channel])+(channel==='online'?ui('קנייה באונליין','Shop online'):ui('קנייה בסניפים','Shop in store'))+'</h3>';
}
function channelSlot(channel){
  return '<section class="channel-result" id="'+channel+'-results" aria-labelledby="'+channel+'-heading">'+channelHeading(channel)+'<p class="comparison-note" role="status">'+ui('משווים מחירים באזור…','Comparing prices in your area…')+'</p></section>';
}
let physicalDirectoryPromise;
function pendingBranchMarkup(scope,completeOnly=false){
  if(localArea!==areaIdentity())return '';
  const row=pendingEstimate(localState,scope,cachedProduct);
  if(!row||(completeOnly&&!row.complete))return '';
  const {store,matched,complete,totalAgorot}=row;
  const count=Object.keys(scope).length;
  const label=complete?ui('אומדן שמור לסל','Saved basket estimate'):
    ui('אומדן שמור לחלק מהסל','Partial saved estimate')+' ('+matched+'/'+count+')';
  const place=[storeHeading(store),displayName(store.address),displayCity(store.city)].filter(Boolean).join(' · ');
  const dates=[...new Set(Object.values(store.evidence).map(q=>q.date))].sort();
  const lines=Object.entries(store.evidence).map(([id,{sku,url,amount,date}])=>
    '<li>'+escapeHtml(productTitle(cachedProduct(sku)))+' · <bdi>'+scope[id]+' × '+money(amount)+'</bdi> · '+
    sourceLink(reportUrl(url,date,date),dateFmt(date))+'</li>').join('');
  return '<div class="comparison-note"><strong>'+label+' · <bdi>'+money(totalAgorot)+'</bdi></strong><br>'+
    escapeHtml(place)+' · '+escapeHtml(dateFmt(dates[0]))+(dates.length>1?' / '+escapeHtml(dateFmt(dates.at(-1))):'')+
    '<br>'+ui('המחיר אינו אישור למלאי.','Prices do not confirm stock.')+'</div>'+
    comparisonDisclosure(ui('מחירים ומקורות','Prices and sources'),'<ul>'+lines+'</ul>');
}
async function fetchChannel(channel,epoch,scope,city,extended=false){
  const physicalCodes=channel==='physical'?Object.keys(scope):[];
  function applyLocal(data){
    // This response was current on arrival. If loading the index overlaps
    // another comparison, still invalidate old quotes in the original area.
    const checkedArea=areaIdentity();
    const apply=()=>{
      if(!localState||checkedArea!==localArea)return;
      updatePrices(localState,physicalCodes,data,priceRecordUrl);
      renderCatalog();renderBasket();
    };
    if(!localState&&localLoad)localLoad.then(apply);
    else apply();
  }
  if(channel==='physical'){
    const target=area,point=physicalPoint(),anchor=point||await localityAnchor(city).catch(()=>null);
    if(epoch!==compareEpoch||target!==area)return;
    comparisonOrigin=anchor;
    if(!point&&!area.physicalScope&&anchor?.rural){applyCityAnchor(target,anchor,'auto');save(areaKey,target);renderCatalog();}
  }
  // A locality reference is sufficient to measure branch distances. Delivery requires the shopper's own point.
  const point=channel==='physical'?(area.physicalScope==='city'?null:physicalPoint()):area.position;
  const nearby=channel==='physical'&&point;
  const nearest=nearby&&area.physicalScope==='nearest';
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),Math.min(180000,30000+Object.keys(scope).length*1800));
  let offerRetry=false,showingSaved=false,pending=true;
  const panel=$('#'+channel+'-results'),current=()=>epoch===compareEpoch,radiusKm=area.radiusKm;
  async function request(snapshot=false,signal=controller.signal){
    const path=channel==='online'?'/api/online':'/api/basket';
    const headers=snapshot?{'X-Price-Mode':'snapshot'}:extended?{'X-Price-Wait':'extended'}:{};
    const fields={city,items:scope};
    if(point)Object.assign(fields,{lat:point.lat,lon:point.lon},nearest?{searchMode:'nearest'}:nearby?{radiusKm}:{});
    const res=await postShoppingRequest(path,fields,headers,signal);
    if(!snapshot)offerRetry=!extended&&res.headers.get('X-Price-Retry')==='extended';
    if(!res.ok)throw Error();
    const data=await res.json();
    if(!Array.isArray(data.results))throw Error();
    return data;
  }
  function display(data,preview=false){
    if(preview){
      data.results=data.results.filter(({store})=>store?.dataMode==='snapshot'&&store.prices&&
        Object.keys(store.prices).every(id=>/^\d{4}-\d{2}-\d{2}$/.test(store.priceDates?.[id]||store.asOf)&&priceRecordUrl(store,id)));
    }
    if(nearby){
      const acceptable=store=>store&&Number.isFinite(distanceKm(point,store))&&(nearest||distanceKm(point,store)<=radiusKm);
      const locations=(data.locations||[]).filter(acceptable).map(store=>({...store,distanceKm:distanceKm(point,store)}))
        .sort((a,b)=>a.distanceKm-b.distanceKm);
      data.locations=nearest?locations.slice(0,nearestCount):locations;
      const nearbyIds=new Set(data.locations.map(s=>s.id));
      data.results=data.results.filter(row=>acceptable(row.store)&&(!nearest||nearbyIds.has(row.store.id)));
    }
    const rows=eligibleRows(data,scope);
    if(channel==='physical'&&!preview)applyLocal(data);
    if(preview&&!rows.some(row=>row.matched>0)){
      panel.innerHTML=channelHeading(channel)+'<p class="comparison-note" role="status">'+ui('לא נמצא מחיר שמור מתאים. ממשיכים לבדוק מול הרשתות…','No matching saved prices. Still checking retailers…')+'</p>';
      return false;
    }
    if(channel==='online')renderOnline(rows,scope,{...data,pendingCheck:preview||offerRetry});
    else{
      if(showingSaved)removeStoreMap();
      renderComparison(rows,scope,{...data,mode:nearby?'nearby':'live'});
    }
    if(preview){
      showingSaved=true;
      panel.querySelector('.channel-heading').insertAdjacentHTML('afterend','<p class="comparison-note price-refreshing" role="status">'+
        ui('מוצגים מחירים שמורים לפי תאריך המקור. בודקים עדכונים…','Showing dated saved prices. Checking for updates…')+'</p>');
    }
    return true;
  }
  try {
    if(channel==='physical'){
      const heading=channelHeading(channel)+'<p class="comparison-note price-refreshing" role="status">'+
        ui('בודקים את המחירים בסניפים…','Checking branch prices…')+'</p>';
      panel.innerHTML=heading;
      const preview=()=>{
        if(pending&&current()&&!extended&&localState)panel.innerHTML=heading+pendingBranchMarkup(scope);
      };
      (localLoad||Promise.resolve()).then(preview);
    }
    const result=extended||channel==='physical'?{data:await request()}:await progressivePrices({
      live:()=>request(),snapshot:signal=>request(true,signal),current,preview:data=>display(data,true)
    });
    if(!current())return;
    if(result.savedOnly){
      offerRetry=true;
      panel.querySelector('.price-refreshing')?.remove();
      return;
    }
    if(channel==='physical'&&['snapshot','mixed'].includes(result.data.dataMode))throw Error('Unverified physical prices');
    display(result.data);
  }catch{
    if(epoch!==compareEpoch)return;
    if(channel==='online'){
      if(currentGuide?.deliveryOptions?.length){
        renderOnline([],scope,{deliveryOptions:currentGuide.deliveryOptions,coverageNote:ui('מקור מחירי האונליין אינו זמין כרגע. אפשר לבדוק משלוח ישירות אצל הספקים באזור.','Online prices are unavailable. Check delivery directly with the retailers in your area.')});
        $('#online-results').insertAdjacentHTML('beforeend','<button class="secondary" data-action="compare">'+ui('ניסיון נוסף','Try again')+'</button>');
      }else{
      $('#online-results').innerHTML=channelHeading('online')+'<div class="compare-empty"><h3>'+ui('מקור מחירי האונליין אינו זמין כרגע','Online prices are currently unavailable')+'</h3><p>'+ui('אפשר לנסות שוב עם אותו סל ויישוב.','Try again with the same basket and town.')+'</p><button class="secondary" data-action="compare">'+ui('ניסיון נוסף','Try again')+'</button></div>';
      }
    }else{
      applyLocal({results:[],truncated:true});
      removeStoreMap();
      panel.innerHTML=channelHeading(channel)+'<div class="compare-empty" role="status"><h3>'+
        ui('לא הצלחנו לאמת מחירים בסניפים','Could not verify branch prices')+'</h3><p>'+
        ui('הסל נשמר. אפשר לנסות שוב.','Your basket is unchanged. Try again.')+'</p>'+
        '<button class="secondary" data-action="compare">'+ui('ניסיון נוסף','Try again')+'</button></div>';
    }
  }finally{
    pending=false;
    clearTimeout(timer);
    if(offerRetry&&epoch===compareEpoch){
      panel.querySelector('[data-action="compare"]')?.remove();
      const note=document.createElement('div');
      note.className='comparison-note';
      note.innerHTML='<p>'+ui('חלק מהמחירונים לא ענו בזמן. התוצאות עשויות להיות חלקיות.','Some price feeds timed out. Results may be incomplete.')+'</p>'+
        '<button type="button" class="secondary">'+ui('חיפוש נוסף עם המתנה ארוכה יותר','Retry with a longer wait')+'</button>';
      note.querySelector('button').addEventListener('click',()=>{
        if(epoch!==compareEpoch)return;
        note.textContent=ui('ממתינים שוב למחירונים…','Checking the price feeds again…');
        void fetchChannel(channel,epoch,scope,city,true);
      },{once:true});
      panel.querySelector('h2,h3')?.after(note);
    }
  }
}
function clearComparison(){
  ++compareEpoch;clearTimeout(comparisonTimer);comparisonOpen=false;$('#comparison').hidden=true;
  if(activeView==='comparison')showView('basket',{replace:true});
}
function scheduleRecompare(){
  removeStoreMap();currentPhysical=null;
  ++compareEpoch; clearTimeout(comparisonTimer);
  if(!shoppingItems().length){clearComparison();return;}
  $('#comparison').innerHTML=renderComparisonHeading()+'<p class="comparison-note" role="status">'+ui('מעדכנים את ההשוואה…','Updating your comparison…')+'</p>';
  comparisonTimer=setTimeout(()=>startComparison(false),300);
}
function comparisonItems(selection){
  const {items,allowed}=selection?unpackSwaps(Object.fromEntries(validItems(selection.items))):{items:basket,allowed:allowedSwaps};
  const active=Object.fromEntries(shoppingItems(items));
  return packSwaps(active,new Set([...allowed].filter(id=>!cachedProduct(id).review)));
}
async function startComparison(scroll=true,selection=savedComparison){
  clearTimeout(comparisonTimer);
  if(scroll)++savedComparisonRequest;
  const scope=comparisonItems(selection);
  if(!Object.keys(scope).length){
    if(scroll||activeView==='comparison')navigate(selection?'saved-baskets':'basket');
    showNotice(ui('אין בסל מוצרים להשוואה','No products to compare in this basket'));
    return;
  }
  savedComparison=selection;
  if(scroll&&$('#dialog').open)$('#dialog').close();
  if(!readyArea()){
    showView('comparison',{historyMode:scroll?'push':'none',focus:scroll});
    comparisonOpen=true;
    $('#comparison').innerHTML=renderComparisonHeading(scope);
    showArea();
    return;
  }
  showView('comparison',{historyMode:scroll?'push':'replace',focus:scroll});
  removeStoreMap();storePriceCoverage=new Map();mapPriceRows=new Map();currentPhysical=null;comparisonOrigin=null;
  const epoch=++compareEpoch,city=area.city;
  const container=$('#comparison');comparisonOpen=true;container.classList.toggle('loading-panel',scroll);
  resultDetails=new Map();pendingGroups=new Map();orderStores.clear();resetSplit();
  const channels=area.mode==='both'?['physical','online']:[area.mode];
  const jump=channels.length>1?'<nav class="channel-nav" aria-label="'+ui('ערוצי קנייה','Shopping channels')+'"><a href="#physical-results">'+icon('store')+ui('לסניפים','In store')+'</a><a href="#online-results">'+icon('truck')+ui('לאונליין','Online')+'</a></nav>':'';
  container.innerHTML=renderComparisonHeading(scope)+jump+'<div class="comparison-channels'+(channels.length>1?' comparison-both':'')+'">'+
    channels.map(channelSlot).join('')+'</div>'+(channels.includes('physical')?'<div id="split-choice"></div>':'');
  await Promise.all(channels.map(channel=>fetchChannel(channel,epoch,scope,city)));
  if(epoch===compareEpoch)container.classList.remove('loading-panel');
}
function routeView(){
  const hash=location.hash;
  const page=shopPage(new URL(location.href).pathname);
  if(page&&page!=='catalog')return page;
  return hash==='#basket'?'basket':['#comparison','#physical-results','#online-results'].includes(hash)?'comparison':'catalog';
}
function viewUrl(view,english=isEnglish()){
  const current=new URL(location.href);
  const params=new URLSearchParams();
  if(current.searchParams.has('lang')||english!==isEnglish())params.set('lang',english?'en':'he');
  if(isolatedDemo)params.set('demo','design');
  if(view==='comparison'&&savedComparison?.id)params.set('saved',savedComparison.id);
  return shopPath(view,english)+(params.size?'?'+params:'');
}
function showView(view,{historyMode='push',focus=true,replace=false,loginFailed=false}={}){
  const returning=view==='catalog'&&activeView!=='catalog';
  if(activeView==='catalog'&&view!=='catalog')catalogScroll=globalThis.scrollY||0;
  removeStoreMap();
  if(view!=='comparison'){
    savedComparison=null;
    ++savedComparisonRequest;
    currentPhysical=null;
    ++compareEpoch;clearTimeout(comparisonTimer);comparisonOpen=false;
  }
  activeView=view;
  const pageTitle={catalog:ui('השוואת מחירי הסל','Compare grocery prices'),basket:ui('הסל שלי','My basket'),comparison:ui('תוצאות ההשוואה','Comparison results'),
    'saved-baskets':ui('סלים שמורים','Saved baskets'),nearby:ui('חנויות קרובות','Nearby stores'),account:ui('החשבון שלי','My account')};
  document.title=ui('שיקשוק','ChicShuk')+' | '+pageTitle[view];
  document.documentElement.dataset.shopView=view;
  $('.hero').hidden=view!=='catalog';
  $('.shopping-intro').hidden=view!=='catalog';
  $('.workspace').hidden=view!=='catalog'&&view!=='basket';
  for(const key of ['catalog','basket','comparison','saved-baskets','nearby','account'])$('#'+key).hidden=view!==key;
  $('#area-guide').hidden=view!=='catalog'||!$('#area-guide').innerHTML;
  $('#mobile-basket').hidden=view!=='catalog'||!quantities();
  for(const link of document.querySelectorAll('[data-shop-page]')){
    const current=view===link.dataset.shopPage;
    link.classList.toggle('current',current);
    if(current)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
  }
  const url=viewUrl(view);
  const current=new URL(location.href);
  if(historyMode!=='none'&&current.pathname+current.search!==url){
    const h=globalThis.history;
    if(h){if(replace||historyMode==='replace')h.replaceState(null,'',url);else h.pushState(null,'',url);}
  }
  $('#language-switch').href=viewUrl(view,!isEnglish());
  if(view==='saved-baskets'||view==='account')renderAccountPage(view,loginFailed);
  if(view==='nearby')renderNearbyStores();
  if(focus){
    const target=$('#'+view);
    target.focus({preventScroll:true});
    if(returning&&catalogScroll)globalThis.scrollTo?.({top:catalogScroll,behavior:'instant'});
    else if(view==='catalog')target.scrollIntoView({block:'start'});
    else globalThis.scrollTo?.({top:0,behavior:'instant'});
  }
}
function navigate(view){
  $('#shop-menu').open=false;
  if($('#dialog').open)$('#dialog').close();
  if(view==='comparison')return startComparison(true,null);
  showView(view);
  if(view==='catalog'&&firstSetup)showArea();
}
function catalogNav(){navigate('catalog');}
function basketNav(){navigate('basket');}
async function restoreRoute(initial=false){
  const view=routeView();
  const url=new URL(location.href);
  const login=url.searchParams.get('saved-baskets');
  const savedId=url.searchParams.get('saved');
  if(login){
    const returnView=view==='account'?'account':'saved-baskets';
    showView(returnView,{historyMode:'replace',focus:!initial,loginFailed:login==='error'});
    return;
  }
  if(!initial&&view===activeView&&(view!=='comparison'||(savedComparison?.id??null)===savedId))return;
  if(view!=='comparison'){
    showView(view,{historyMode:'none',focus:!initial});
    return;
  }
  if(!savedId){
      if(!shoppingItems().length){showView('basket',{historyMode:'replace'});return;}
    void startComparison(false,null);
    return;
  }
  const request=++savedComparisonRequest;
  savedComparison={id:savedId};
  showView('comparison',{historyMode:'none',focus:!initial});
  const panel=$('#comparison');
  ++compareEpoch;
  panel.innerHTML='<p class="comparison-note" role="status">'+ui('טוענים את הסל השמור…','Loading the saved basket…')+'</p>';
  try {
    const state=await savedBasketRequest();
    if(request!==savedComparisonRequest)return;
    const selection=state.baskets?.find(item=>item.id===savedId);
    if(!selection||!validItems(selection.items).length)throw Error('Unavailable basket');
    void startComparison(false,selection);
  } catch {
    if(request!==savedComparisonRequest)return;
    panel.innerHTML='<div class="compare-empty"><h2>'+ui('הסל השמור אינו זמין להשוואה','This saved basket is unavailable for comparison')+'</h2>'+
      '<button class="secondary" data-action="saved-baskets">'+ui('חזרה לסלים שמורים','Back to saved baskets')+'</button></div>';
  }
}
window.addEventListener?.('popstate',()=>void restoreRoute());
window.addEventListener?.('online',()=>{if(linked.status==='offline')void retrySync();});
async function retrySync(){
  if(!await linked.flush())return;
  if(linked.status==='offline')await linked.restore(readSaved(activeKey,null));
}
window.addEventListener?.('hashchange',()=>void restoreRoute());
$('#comparison').addEventListener('toggle',event=>{
  const card=event.target;
  if(!(card instanceof HTMLDetailsElement))return;
  if(card.matches('[data-split]')){showSplit(card);return;}
  if(card.id==='comparison-map-details'){
    if(card.open)void showStoresMap();
    else removeStoreMap();
    return;
  }
  if(!card.open)return;
  const body=card.querySelector('.result-body'),record=resultDetails.get(Number(card.dataset.result));
  if(record&&body&&!body.childNodes.length)body.innerHTML=detailMarkup(record.row,record.scope)+reportPriceLink();
},true);
document.addEventListener('click',event=>{
  const btn=event.target.closest('[data-action]');if(!btn)return;
  const id=btn.dataset.id;
  switch(btn.dataset.action){
    case 'sync-retry':void retrySync();break;
    case 'keep-local':linked.detach();break;
    case 'new-temporary':
      if(linked.status==='saved'){
        linked.detach();loadItems({});rememberBasket();storePriceCoverage=new Map();
        clearComparison();renderCatalog();renderBasket();
      }
      break;
    case 'order-prompt':showOrderPrompt(btn.dataset.store);break;
    case 'copy-order-prompt':void copyOrderPrompt();break;
    case 'compare-nearest':void compareNearest();break;
    case 'filter-intent':{
      ceiling='';
      selectedIntent=btn.dataset.intent||'';category='';selectedBrand='';selectedSize='';limit=18;
      renderCatalog();[...$('#product-intents').querySelectorAll('button')].find(b=>b.dataset.intent===selectedIntent)?.focus({preventScroll:true});break;
    }
    case 'regulated':regulatedOnly=!regulatedOnly;limit=18;renderCatalog();$('#regulated').focus({preventScroll:true});$('#catalog').scrollIntoView({block:'start'});break;
    case 'reset-filters':regulatedOnly=false;brandPicker.reset();selectedBrand='';selectedSize='';ceiling='';$('#local-only').checked=false;limit=18;renderCatalog();break;
    case 'department':browseDepartment(btn.dataset.dept);break;
    case 'all-departments':browseDepartment('');break;
    case 'subdepartment':browseDepartment(departmentId,btn.dataset.sub);break;
    case 'variants':showChoices(filteredSearchList[Number(btn.dataset.group)].choices);break;
    case 'category':{
      ceiling='';
      category=btn.dataset.category||'';selectedBrand='';selectedSize='';limit=18;renderCatalog();
      [...$('#categories').querySelectorAll('button')].find(b=>b.dataset.category===category)?.focus({preventScroll:true});break;
    }
    case 'allow-swap':setSwap(id,btn.checked);break;
    case 'reject-swap':if(!savedComparison)setSwap(id,false);break;
    case 'undo-remove':
      if(canUndoRemoval()){
        const {id:restored,quantity,allowed}=removedItem;
        if(allowed)allowedSwaps.add(restored);
        updateQuantity(restored,quantity);
        const control=[...document.querySelectorAll('#basket [data-action="remove-item"]')].find(button=>button.dataset.id===restored);
        control?.focus({preventScroll:true});
      }
      break;
    case 'remove-item':if(basket[id])updateQuantity(id,-basket[id]);break;
    case 'remove-receipt':
      if(basket[id]&&inactiveBasketLine(cachedProduct(id))){
        const replacement=networkProducts.find(p=>p.id===id);
        if(replacement)products.set(id,replacement);
        lastSearchList=null;
        updateQuantity(id,-basket[id],false);
      }
      break;
    case 'add':case 'increase':case 'decrease':{
      const before=basket[id];
      updateQuantity(id,btn.dataset.action==='decrease'?-1:1);
      if(currentDialog==='variants'&&basket[id]!==before){
        if(btn.dataset.action==='add')$('#dialog').close();
        else showChoices(activeChoices,false);
      }
      break;
    }
    case 'product':showProduct(id);break;
    case 'check-local':void checkLocal(id);break;
    case 'about':about();break;
    case 'online-directory':void showOnlineDirectory();break;
    case 'privacy-info':privacyInfo();break;
    case 'forget-location':forgetLocation();break;
    case 'enable-map-tiles':mapTilesAllowed=true;btn.hidden=true;void showStoresMap();break;
    case 'area':showArea();break;
    case 'browse-first':$('#dialog').close();$('#search').focus({preventScroll:true});break;
    case 'close':$('#dialog').close();break;
    case 'gps':requestPosition();break;
    case 'edit-address':beginAddressEdit();break;
    case 'cancel-address-edit':cancelAddressEdit();break;
    case 'search-full-address':void lookupFullAddress();break;
    case 'search-place':lookupPlace();break;
    case 'search-register':lookupPlace(true);break;
    case 'pick-place':chooseMatch(Number(btn.dataset.index));break;
    case 'pin-coordinates':{
      const parts=$('#pin-coordinates').value.trim().split(/[,;\s]+/).map(Number);
      if(parts.length===2)choosePoint(parts[0],parts[1]);
      else showLocationNote(ui('יש להזין קו רוחב וקו אורך, למשל 32.07090, 34.78330.','Enter latitude and longitude, for example 32.07090, 34.78330.'));
      break;
    }
    case 'catalog-nav':catalogNav();break;
    case 'basket-nav':basketNav();break;
    case 'saved-baskets':navigate('saved-baskets');break;
    case 'compare':startComparison(true,activeView==='comparison'?savedComparison:null);break;
    case 'more-results':expandGroup(btn);break;
    case 'clear-search':clearSearch();break;
    case 'retry-search':runSearch();break;
  }
});
$('#dialog').addEventListener('close',()=>{
  if($('#dialog').open)return;
  if(currentDialog==='area')removeMap();
  if(currentDialog==='variants'&&activeChoices){
    const index=filteredSearchList.findIndex(c=>c.choices?.some(p=>p.id===activeChoices[0].id));
    if(index>=0)$('#cards [data-group="'+index+'"]')?.focus({preventScroll:true});
  }
  activeChoices=null;
  currentDialog='';
});
const areaRequired=()=>firstSetup&&currentDialog==='area'&&activeView!=='catalog';
$('#dialog').addEventListener('cancel',event=>{if(areaRequired())event.preventDefault();});
$('#dialog').addEventListener('click',event=>{if(event.target===$('#dialog')&&!areaRequired())$('#dialog').close();});
$('#brand-filter').addEventListener('change',event=>{selectedBrand=event.target.value;selectedSize='';limit=18;renderCatalog();});
$('#size-filter').addEventListener('change',event=>{selectedSize=event.target.value;limit=18;renderCatalog();});
$('#local-only').addEventListener('change',()=>{limit=18;renderCatalog();});
$('#price-filter').addEventListener('change',event=>{ceiling=event.target.value;limit=18;renderCatalog();});
$('#catalog-sort').addEventListener('change',()=>{limit=18;renderCatalog();});
$('#search').addEventListener('input',runSearch);
$('#search-clear').addEventListener('click',clearSearch);
$('#search-form').addEventListener('submit',event=>{event.preventDefault();catalogNav();});
function followShopLink(event,view){
  if(event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||event.button>0)return;
  event.preventDefault();
  return navigate(view);
}
for(const [id,view] of [['nav-catalog','catalog'],['nav-compare','comparison'],['nav-basket','basket'],
  ['dock-basket','basket'],['dock-catalog','catalog'],['dock-nearby','nearby'],['dock-saved-baskets','saved-baskets'],
  ['nav-menu-basket','basket'],['nav-saved-baskets','saved-baskets'],['nav-nearby','nearby'],['nav-account','account']]){
  $('#'+id).addEventListener('click',event=>followShopLink(event,view));
}
const shopMenu=$('#shop-menu');
shopMenu.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&shopMenu.open){
    shopMenu.open=false;
    shopMenu.querySelector('summary').focus();
  }
});
document.addEventListener('click',event=>{if(shopMenu.open&&!shopMenu.contains(event.target))shopMenu.open=false;});
$('#mobile-basket').addEventListener('click',basketNav);
for(const logo of document.querySelectorAll?.('a.logo[href="#top"],[data-home],a.skip[href="#catalog"]')||[])logo.addEventListener('click',event=>{event.preventDefault();catalogNav();});
$('#load-more').addEventListener('click',showMoreProducts);
for(const node of document.querySelectorAll('[data-icon]')){node.outerHTML=icon(node.dataset.icon);}
async function fetchJson(path){
  const resp=await fetch(path);
  if(!resp.ok)throw Error(path);
  return resp.json();
}
async function initialize(){
  const [snapshot,produce]=await Promise.allSettled([fetchJson('/data/catalog.json'),fetchJson('/data/produce.json')]);
  if(snapshot.status==='fulfilled'&&Array.isArray(snapshot.value?.products)&&Array.isArray(snapshot.value?.stores)) catalog=snapshot.value;
  else snapshotFailed=true;
  const loose=produce.status==='fulfilled' && Array.isArray(produce.value?.products)?produce.value.products.filter(p=>p.kind==='weighed' && p.unit==='kg'):[];
  catalog.products=[...catalog.products,...loose].filter(p=>!checkoutLine(p)).map(p=>indexItem({...p,id:String(p.id)}));
  lastSearchList=null;
  for(const p of catalog.products){products.set(p.id,p);}
  const stored=readSaved(areaKey,{}),saved=areaForStorage(stored);
  if(JSON.stringify(stored)!==JSON.stringify(saved))save(areaKey,saved);
  area={city:typeof saved?.city==='string'?saved.city:'',mode:Object.hasOwn(modeLabels,saved?.mode)?saved.mode:''};
  if(Object.hasOwn(locationModes,saved?.locationType)&&saved.locationType!=='city'&&validGeoPoint(saved?.position?.lat,saved?.position?.lon)){
    Object.assign(area,{position:{lat:saved.position.lat,lon:saved.position.lon},useRadius:true,locationType:saved.locationType,
      locationLabel:String(saved.locationLabel||locationModes[saved.locationType]).slice(0,160),
      locationAccuracy:Number.isFinite(saved.locationAccuracy)?saved.locationAccuracy:null,placeQuery:String(saved.placeQuery||'').slice(0,100),houseNumber:String(saved.houseNumber||'').slice(0,10),radiusKm:radii.includes(saved.radiusKm)?saved.radiusKm:3});
  }
  if(saved.rememberPrecise===true&&area.position)area.rememberPrecise=true;
  if(['nearest','radius','city'].includes(saved?.physicalScope))area.physicalScope=saved.physicalScope;
  else if(area.position)area.physicalScope='radius';
  if(!area.position && ['nearest','radius'].includes(area.physicalScope)&&validGeoPoint(saved?.settlementAnchor?.lat,saved?.settlementAnchor?.lon)){
    const {lat,lon,source,year}=saved.settlementAnchor;
    area.settlementAnchor={lat,lon,source,year};
    if(saved.physicalPreference==='auto')area.physicalPreference='auto';
    if(area.physicalScope==='radius')area.radiusKm=radii.includes(saved.radiusKm)?saved.radiusKm:5;
  }
  firstSetup=!readyArea();
  const storedLink=readSaved(activeKey,null);
  if(storedLink)await linked.restore(storedLink);
  renderCatalog();renderBasket();
  void restoreRoute(true);
  if(firstSetup&&activeView==='catalog')showArea();
  else if(!firstSetup)void refreshGuide();
  loadPriceRanges().catch(()=>{}).finally(()=>{
    rangeIndexReady=true;renderCatalog();renderBasket();
    if(currentDialog==='product'&&openProductId)showProduct(openProductId,false);
    for(const [id] of shoppingItems())if(!rangeFor(id)){rangeJobs.add(id);}
    runRangeJobs();
  });
  // Load the larger searchable index separately; first-use location and saved baskets work while it downloads.
  try{
    const [expanded,identities]=await Promise.all([
      fetchJson('/data/assortment.json'),
      fetchJson('/data/product-identities.json').catch(()=>null)
    ]);
    if(!Array.isArray(expanded.rows)||!expanded.rows.length)throw Error('Invalid product index');
    const seen=new Set(catalog.products.map(p=>skuIdentity(p.id)));
    extraCatalog=[...catalog.products];
    const pinned=new Map(extraCatalog.map((p,i)=>[skuIdentity(p.id),i]));
    for(const listing of browseProducts(expanded)){
      const {id,name}=listing;
      const key=skuIdentity(id);
      if(!id||!name)continue;
      if(checkoutLine(listing)){
        if(!products.has(id))products.set(id,listing);
        continue;
      }
      const identity=identityFor(listing,identities);
      if(seen.has(key)){
        const i=pinned.get(key);
        if(i!==undefined){
          const item=extraCatalog[i];
          const samePack=item.size===listing.size;
          extraCatalog[i]=indexItem({...item,...(samePack?identity:{}),searchTerms:[...(item.searchTerms||[]),name]});
          products.set(item.id,extraCatalog[i]);
        }
        continue;
      }
      const p=indexItem({...listing,...identity});
      if(p.review==='changed')disputedKeys.add(key);
      seen.add(key);extraCatalog.push(p);products.set(id,p);
    }
    expandedDate=expanded.updated||'';
    lastSearchList=null;renderCatalog();renderBasket();
    if(currentDialog==='product'&&openProductId)showProduct(openProductId,false);
    const warning=$('#pack-warning');
    if(warning)warning.innerHTML=packWarning();
  }catch{expandedFailed=true;renderCatalog();}

}
initialize();
