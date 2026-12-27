import {streetLayer} from './streets.mjs';
import {regulatedPrice,controlSource,verifiedOn,validThrough} from './regulated-shop.mjs';
import {ui,isEnglish,displayName,displayCity,storeHeading,productLabel} from './locale.mjs';
import {loadPriceRanges,getSavedRange,validRange} from './price-ranges.mjs';
import {basketEstimate} from './estimates.mjs';
import {progressivePrices} from './progressive-prices.mjs';
import {guideMarkup,merchantOptions,deliveryText} from './area-guide.mjs';
import {nearestCount,radii} from './physical-scope.mjs';
import {areaRange,currentOffer} from './area-range.mjs';
import {onlineAreaPrices,onlineRows,updateOnlinePrices} from './area-online.mjs';
import {areaPrices,localRows,updatePrices,reportUrl,pendingEstimate} from './local-search.mjs';
import {loadOfferDirectory,loadAreaIndex} from './region-loader.mjs';
import {compareBasket,validItems,distanceKm,cityKey} from './compare.mjs';
import {icon} from './icons.mjs';
import {renderDepartments} from './department-browser.mjs';
import {reportedMaker,reportedImporter} from './maker-label.mjs';
import {brandLabel,brandKeywords,createBrandPicker,displayBrandKey} from './brand-picker.mjs';
import {departmentLabel,departments} from './departments.mjs';
import {checkoutLine,inactiveBasketLine} from './shopping-eligibility.mjs';
import {identityFor} from './product-identities.mjs';
import {productImage as originalImage,loadVisuals as loadOriginalVisuals} from './catalog-images.mjs';
import {familyById,swapFamilyForSku,familyForSku,skuInfo,swapKey,originalSku,packSwaps,unpackSwaps,swapSummary} from './equivalents.mjs';
import {combinedRange,comparablePack,groupCards,priceMatches,splitChoices} from './catalog-groups.mjs';
import {browseProducts,facetCounts,indexItem as indexRawItem,catalogText,isIngredientSearch,packSizeConflict,productFacet,searchIndexed,searchSuggestion,skuIdentity,sortCatalogCards} from './catalog-search.mjs';
import {onlineCosts,additionalDeliveryOptions,recentDeliveryReview} from './online.mjs';
import {orderLink,orderPrompt,shoppingList} from './order-prompt.mjs';
import {canonicalCity,canonicalStreet,cityNames,geoFailureMessage,locateDevice,localityAnchor,localityCenter,parseFullAddress,searchPlaces,suggestLocality,validGeoPoint} from './location.mjs';
import {bestTwoStoresAsync} from './split.mjs';
import {nearbyStoreMap,mapCoverage,storeMapId,labelStoreMarker,reservePriceLabel,storeSearchText,groupStorePins,offerPinLayout,branchOffers} from './store-map.mjs';
import {googleMapsDestination} from './directions.mjs';
import {rankCompleteBaskets,basketChoices} from './comparison-ranking.mjs';
import {areaForStorage,tabDrafts,shoppingStorage,basketKey,productKey,areaKey,activeKey} from './privacy.mjs';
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
const simplePrices=new Map();
function simpleLocation(form){
  const editor=$('#location-editor'),field=$('#place-type'),modes=form.querySelector('.mode-choice');
  editor.insertAdjacentHTML('afterbegin','<div id="quick-kind" role="group" aria-label="'+ui('סוג מיקום','Location type')+'">'+
    '<button type="button" data-kind="city">'+ui('יישוב','Town')+'</button><button type="button" data-kind="address">'+ui('כתובת','Address')+'</button>'+
    '<label><span id="other-kind"></span>'+icon('chevron-down')+'<select id="more-kind" aria-label="'+ui('סוג מיקום נוסף','More locations')+'">'+
    '<option value="" disabled>'+ui('עוד','More')+'</option>'+['street','neighborhood','pin'].map(k=>'<option value="'+k+'">'+locationModes[k]+'</option>').join('')+'</select></label></div>');
  const locate=form.querySelector('[data-action=gps]');
  locate.className='geo-start';locate.innerHTML=icon('locate')+ui('המיקום שלי','Use my location');
  $('#city-field').after(locate);

  const choose=k=>{
    if(!k)return;
    if(k!==selectedPlaceType()){addressBeforeEditing=null;field.value=k;field.dispatchEvent(new Event('change',{bubbles:true}));}
    if(k!=='pin'&&!hasSelectedAddress())$(k==='address'?'#full-address':'#city').focus({preventScroll:true});
  };
  for(const button of editor.querySelectorAll('[data-kind]'))button.onclick=()=>choose(button.dataset.kind);
  $('#more-kind').onchange=e=>choose(e.target.value);
  $('#chosen-address-card').insertAdjacentElement('beforebegin',editor);
  $('#city').placeholder=ui('חיפוש עיר או יישוב','Find a city or town');
  $('#full-address').placeholder=ui('רחוב ומספר, יישוב','Street, number, town');
  $('#city').setAttribute('aria-label',ui('עיר או יישוב','City or town'));
  $('#full-address').setAttribute('aria-label',ui('כתובת מלאה','Full street address'));
  $('#area-options').before(modes);
  $('#area-options summary').textContent=ui('מרחק וסניפים','Distance and stores');
  $('#location-privacy').lastChild.textContent=ui(' לזכור מיקום מדויק במכשיר',' Remember exact location on this device');
  $('#pin-fields .hint').textContent=ui('סמנו נקודה במפה או הזינו קואורדינטות.','Tap a point or enter coordinates.');
  $('#full-address-field button').textContent=ui('איתור הכתובת','Find address');
  $('#city').insertAdjacentHTML('afterend','<div id="town-picks"></div>');
  const list=$('#town-picks');
  const quick=()=>{
    const query=$('#city').value.trim().toLowerCase();
    if(!query||selectedPlaceType()!=='city'){list.hidden=true;return;}
    const choices=[...$('#cities').options].map(x=>x.value).filter(name=>name.toLowerCase().startsWith(query));
    const values=[...new Set(choices)].sort((a,b)=>a.length-b.length).slice(0,3);
    list.hidden=selectedPlaceType()!=='city'||!query||!values.length||values.includes($('#city').value.trim());
    list.replaceChildren();
    if(list.hidden)return;
    for(const value of values){
      const b=document.createElement('button');b.type='button';b.textContent=value;
      b.onclick=()=>{$('#city').value=value;$('#city').dispatchEvent(new Event('input'));list.hidden=true;$('#city').blur()};
      list.append(b);
    }
  };
  $('#city').removeAttribute('list');$('#city').addEventListener('input',quick);
  new MutationObserver(quick).observe($('#cities'),{childList:true});
  $('#city').addEventListener('focus',quick);
  $('#city').addEventListener('keydown',e=>{if(e.key==='Escape'&&!list.hidden){list.hidden=true;e.preventDefault()}});
}
function refreshSimpleLocation(kind){
  if(!$('#quick-kind'))return;
  for(const b of document.querySelectorAll('#quick-kind [data-kind]'))b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
  const other=!['city','address','gps'].includes(kind);
  $('.geo-start').classList.toggle('picked',kind==='gps');
  $('#more-kind').value=other?kind:'';
  $('#other-kind').textContent=other?({neighborhood:ui('שכונה','District'),street:ui('רחוב','Street'),pin:ui('מפה','Map')})[kind]:ui('עוד','More');
  $('#other-kind').parentElement.classList.toggle('on',other);
  if(kind!=='city')$('#town-picks').hidden=true;
  $('#city').setAttribute('placeholder',kind==='city'?ui('חיפוש עיר או יישוב','Find a city or town'):ui('עיר או יישוב','City or town'));
  $('#city-form button[type=submit]').textContent=kind==='address'&&!draftPlace?ui('איתור הכתובת','Find address'):comparisonOpen?ui('השוואת מחירים','Compare prices'):ui('אישור','Done');
}

let splitLimit=1;
function km(d){
 if(!Number.isFinite(d))return ui('מרחק לא ידוע','Distance unknown');
 return d<1?Math.round(d*1000)+ui(' מ׳',' m'):Number(d.toFixed(2))+ui(' ק״מ',' km');
}
function splitTools(){
 return '<label class="near-limit">'+icon('map-pin')+ui('מרחק מרבי בין הסניפים','Max distance between stores')+'<select id="split-limit">'+[.25,.5,1,1.5,2,3,5].map(v=>'<option value="'+v+'" '+(v===splitLimit?'selected':'')+'>'+km(v)+'</option>').join('')+'</select></label>';
}
document.addEventListener('change',e=>{
 if(e.target.id!=='split-limit')return;
 splitLimit=Number(e.target.value);
 const details=$('#split-choice [data-split]');
 if(details){splitController?.abort();details.querySelector('.split-body').removeAttribute('data-ready');if(details.open)void showSplit(details);else details.open=true}
});

function attachRoads(map){
 if(!map||map.streetLayer)return;
 const node=map.getContainer(),layer=streetLayer();
 map.streetLayer=layer;
 const status=document.createElement('div');status.className='road-status';status.setAttribute('role','status');
 node.after(status);
 map.once('unload',()=>status.remove());
 const loading=()=>{status.hidden=false;status.textContent=ui('טוענים רחובות…','Loading streets…')};
 layer.on('loading',loading);
 layer.on('load',()=>{
  if(!node.isConnected)return;
  if(node.querySelector('canvas[data-failed]')||!node.querySelector('canvas[data-ready]')){
   status.hidden=false;status.textContent=ui('חלק מנתוני המפה לא נטענו. ','Map data unavailable. ');
   const retry=document.createElement('button');retry.type='button';retry.textContent=ui('ניסיון נוסף','Retry');retry.onclick=()=>layer.redraw();status.append(retry);
  }else status.hidden=true;
 });
 layer.addTo(map);
}
function briefPrice(r){
 const channel=r.channel==='mixed'?ui('סניפים ואונליין','Stores + online'):r.channel==='online'?ui('אונליין','Online'):ui('סניפים','In store');
 return channel+(r.unit==='kg'?ui(' · לק״ג',' · per kg'):'');
}
function pricePair(low,high){
 const a=Math.min(low,high),b=Math.max(low,high);
 return '<span class="pair-price extremes" dir="'+(isEnglish()?'ltr':'rtl')+'"><bdi dir="ltr" data-low="'+a+'">'+money(a)+'</bdi>'+
 (a===b?'':'<small>'+ui('עד','to')+'</small><bdi dir="ltr" data-high="'+b+'">'+money(b)+'</bdi>')+'</span>';
}
function eligibleSwap(id){
 const p=cachedProduct(id);
 return !p.review&&!!swapKey(id)&&swapFamilyForSku(id).ids.every(x=>!cachedProduct(x).review);
}
function switchLine(item){
 const id=item.id;
 if(item.flexible)return '<small class="already-flex">'+ui('כל המותגים בקבוצה מתאימים','Any brand in this group')+'</small>';
 if(!eligibleSwap(id))return '<label class="swap-line no-swap"><span>'+ui('אין חלופה מאומתת','No verified alternative')+'</span><input type="checkbox" role="switch" disabled></label>';
 const milk=swapFamilyForSku(id)?.id.includes('milk-regular');
 const label=milk?ui('אפשר להחליף מותג חלב','Allow a different milk brand'):ui('אפשר להחליף מותג','Allow another brand');
 const note=milk?(swapFamilyForSku(id).ids.includes('7290000042411')?ui('יטבתה בבקבוק או תנובה מהדרין בקרטון · 1 ליטר','Yotvata bottle or Tnuva Mehadrin carton · 1 L'):ui('תנובה או טרה · 2 ליטר','Tnuva or Tara · 2 L')):'';
 return '<label class="swap-line"><span>'+label+(note?'<small>'+note+'</small>':'')+'</span><input type="checkbox" role="switch" data-action="allow-swap" data-id="'+escapeHtml(id)+'" aria-label="'+escapeHtml(label+' · '+productTitle(item))+'" '+(allowedSwaps.has(id)?'checked':'')+'></label>';
}
function bulkSwitch(items){
 const ids=items.map(([id])=>id).filter(eligibleSwap);
 if(!ids.length)return '';
 const n=ids.filter(x=>allowedSwaps.has(x)).length;
 return '<label class="swap-line swap-all"><span>'+ui('החלפת מותג בכל הסל','Allow brand swaps')+'<small>'+ui('רק למוצרים מתאימים','Eligible products only')+' · '+n+ui(' מתוך ',' of ')+ids.length+'</small></span><input data-action="swap-all" type="checkbox" aria-label="'+ui('אישור החלפות לכל המוצרים המתאימים','Allow swaps for all eligible items')+'" '+(n===ids.length?'checked':'')+'></label>';
}
function refreshSwitches(){
 const all=$('#basket [data-action=swap-all]');
 if(!all)return;
 const controls=[...document.querySelectorAll('#basket [data-action=allow-swap]')];
 const n=controls.filter(x=>x.checked).length;
 all.indeterminate=n>0&&n<controls.length;
 all.checked=n===controls.length;
}
function bulkChange(yes){
 for(const [id] of shoppingItems())if(eligibleSwap(id)){if(yes)allowedSwaps.add(id);else allowedSwaps.delete(id)}
 rememberBasket();linked.edit(basketPayload());renderBasket();refreshSwitches();$('#basket [data-action=swap-all]')?.focus({preventScroll:true});
 if(comparisonOpen&&!savedComparison)scheduleRecompare();
}
function showBestPrice(scope,channels){
 const best=$('#simple-best');
 if(!best)return;
 const all=channels.flatMap(c=>simplePrices.get(c)||[]).filter(r=>r.matched>0);
 const eligible=all.flatMap(r=>{
  if(!r.complete)return [];
  if(r.store.channel!=='online')return [{r,total:r.totalAgorot,d:distanceKm(comparisonOrigin,r.store)}];
  const {fee,belowMinimum,deliveredTotal}=onlineCosts(r);
  if(belowMinimum||!Number.isSafeInteger(deliveredTotal)||r.store.coverageMatch!=='published-area')return [];
  return [{r,total:deliveredTotal,fee,d:Infinity}];
 }).sort((a,b)=>a.total-b.total||a.d-b.d);
 const cheap=eligible[0],near=eligible.filter(o=>Number.isFinite(o.d)).sort((a,b)=>a.d-b.d||a.total-b.total)[0];
 const info=o=>o.fee!==undefined?ui('כולל משלוח ','Incl. delivery ')+money(o.fee):km(o.d);
 const tag=(o,kind,title)=>'<button type="button" class="near-card '+kind+'" data-offer="'+eligible.indexOf(o)+'"><span>'+icon(kind==='budget'?'scale':'map-pin')+title+'</span><bdi>'+money(o.total)+'</bdi><strong>'+escapeHtml(storeHeading(o.r.store))+'</strong><small>'+info(o)+'</small></button>';
 const direction=area.position?(area.locationType==='gps'?ui('מהמיקום שלי','from my location'):ui('מהנקודה שנבחרה','from the selected point')):ui('ממרכז היישוב המשוער','from the approximate town center');
 const quick=cheap?'<div class="near-highlights">'+tag(cheap,'budget',near===cheap?ui('הכי זול וקרוב','Cheapest and closest'):ui('הכי זול','Cheapest'))+(near&&near!==cheap?tag(near,'closest',ui('הכי קרוב','Closest')):'')+'</div>':'<p role="status">'+ui('לא נמצא סל מלא עם מחיר סופי.','No complete basket with a confirmed total.')+'</p>';
 const intro=near?'<p class="near-note">'+ui('מרחקים בקו אווירי ','Straight-line distance ')+direction+'</p>':channels.includes('physical')?'<p class="near-note">'+ui('אין סניף עם סל מלא ומרחק ידוע.','No complete in-store basket with a known distance.')+'</p>':'';
 const rows=eligible.map((o,i)=>{
  const {r,total,fee}=o;
  const swaps=swapSummary(r,scope);
  const meta=swaps?(swaps.count===1?ui(' · החלפה אחת',' · 1 swap'):' · '+swaps.count+ui(' החלפות',' swaps')):'';
  const address=fee===undefined&&r.store.address?escapeHtml(displayName(r.store.address))+' · ':'';
  const summary=icon(fee===undefined?'store':'truck')+'<span><strong>'+escapeHtml(storeHeading(r.store))+'</strong><small>'+address+info(o)+meta+'</small></span><bdi>'+money(total)+'</bdi>'+icon('chevron-down');
  if(fee===undefined)return '<div class="offer"><button type="button" aria-haspopup="dialog" data-offer="'+i+'">'+summary+'</button></div>';
  const index=resultDetails.size;resultDetails.set(index,{row:r,scope});
  const cost='<p class="breakdown">'+ui('מוצרים ','Items ')+money(r.totalAgorot)+ui(' · משלוח ',' · Delivery ')+money(fee)+'</p>';
  return '<details class="offer" data-result="'+index+'" id="offer-'+i+'"><summary>'+summary+'</summary>'+cost+'<div class="result-body"></div></details>';
 }).join('');
 best.innerHTML=quick+intro+(rows?'<h3 class="near-title">'+ui('סלים מלאים','Complete baskets')+' <span>'+eligible.length+'</span><small>'+ui('לפי מחיר כולל','By total price')+'</small></h3><div class="near-list">'+rows+'</div>':'')+
 (channels.some(c=>!simplePrices.has(c))?'<p role="alert">'+ui('חלק מהבדיקה נכשל','Some checks failed')+'</p>':'');
 for(const button of best.querySelectorAll('[data-offer]'))button.onclick=()=>{
  const {r,d,fee}=eligible[button.dataset.offer];
  if(fee===undefined){
   const store={...r.store,id:storeMapId(r.store.id),distanceKm:d,priceStatus:'full',offerRow:r};
   return openBranch([store],button,()=>{});
  }
  const card=$('#offer-'+button.dataset.offer);card.open=true;card.querySelector('summary').focus({preventScroll:true});card.scrollIntoView({block:'center',behavior:'instant'});
 };
 presentAtlas(scope,channels,best);
 if(!cheap||channels.some(c=>!simplePrices.has(c))||$('#comparison [data-retry-channel]'))return;
 const panels=$('#comparison .comparison-channels');
 if(panels.closest('#near-tools'))return;
 const advanced=document.createElement('details');advanced.id='near-tools';
 advanced.innerHTML='<summary>'+icon('map-pin')+ui('הגדרות ופירוט נוסף','Settings and more details')+icon('chevron-down')+'</summary>';
 const split=$('#split-choice');if(split)best.after(split);
 const focused=panels.contains(document.activeElement)?document.activeElement:null;
 panels.before(advanced);advanced.append(panels);
 if(swapChange?.focused||panels.querySelector('.swap-change')||panels.querySelector('.compare-empty button')||focused)advanced.open=true;
 focused?.focus({preventScroll:true});
}
let atlasLast=null,atlasRadius=null;
const atlasRanges=[1,2,3,5,10,15,25,50];
function atlasKey(){
 return JSON.stringify([area,linked.id||'',basketPayload()]);
}
function validAtlas(){
 if(!atlasLast)return null;
 if(atlasLast.key!==atlasKey())invalidateAtlas();
 return atlasLast;
}
function invalidateAtlas(){
 atlasLast=null;
 dismissBranch();
}
function emptyAtlas(historyMode){
 atlasLast=null;
 showView('comparison',{historyMode});
 comparisonOpen=false;
 $('#comparison').innerHTML='<div class="empty-atlas">'+icon('basket')+'<h2>'+ui('מה נרצה להשוות?','What would you like to compare?')+'</h2><button type="button" data-action="catalog-nav" class="primary wide">'+ui('הוספת מוצרים','Add products')+'</button><button type="button" data-action="saved-baskets" class="secondary wide">'+ui('בחירת סל שמור','Choose a saved basket')+'</button></div>';
}
function presentAtlas(scope,channels,best){
 const rows=(simplePrices.get('physical')||[]).filter(r=>r.matched>0);
 atlasLast={key:atlasKey(),scope:{...scope},rows,name:savedComparison?.name||linked.name||ui('סל זמני','Temporary basket'),selection:savedComparison?{...savedComparison}:null,onlineOnly:!channels.includes('physical')};
 const host=document.createElement('section');host.className='atlas-host compact';
 const el=best.querySelector('.near-highlights + .near-note')||best.querySelector('.near-highlights')||best.querySelector('[role=status]');
 if(el)el.after(host);else best.prepend(host);
 mountAtlas(host,atlasLast);
}
function atlasPrice(s){
 const r=s.offerRow;
 return storeHeading(s)+' · '+(r.complete?money(r.totalAgorot):ui('סל חלקי','Partial basket')+' · '+r.matched+'/'+(r.matched+r.missing.length));
}
function branchAddress(s){
 const parts=[displayName(s.address),displayCity(s.city)];
 if(Number.isFinite(s.distanceKm))parts.push(km(s.distanceKm));
 if(s.locationPrecision==='approximate')parts.push(approximateStoreLabel());
 return escapeHtml([...new Set(parts.filter(Boolean))].join(' · '));
}
function branchLabel(s){
 const r=s.offerRow;
 if(!r)return atlasLast?ui('ללא השוואה','Not compared'):'';
 return r.complete?'<bdi>'+money(r.totalAgorot)+'</bdi>':ui('חלקי','Partial')+' <bdi dir="ltr">'+r.matched+'/'+(r.matched+r.missing.length)+'</bdi>';
}
function branchButton(s,pick=false){
 return '<button type="button" class="branch-open" '+(pick?'data-branch-pick':'data-branch-open')+'="'+escapeHtml(s.id)+'" aria-haspopup="dialog">'+
   '<span><strong>'+escapeHtml(storeMapName(s))+'</strong><small>'+branchAddress(s)+'</small></span>'+
   '<span class="branch-badge '+(s.offerRow?s.priceStatus:'')+'">'+branchLabel(s)+'</span>'+icon('chevron-down')+'</button>';
}
function branchProducts(row,scope){
 const {store}=row,matches=[],missing=[];
 for(const [id,qty] of validItems(scope)){
  const unit=store.prices[id],known=Number.isSafeInteger(unit)&&unit>0;
  const actual=known&&store.selectedSkus?.[id],original=originalSku(id);
  const chosen=cachedProduct(actual||id);
  const replacement=original&&actual&&actual!==original;
  const amount=qty+(weighedItem(id)?ui(' ק״ג',' kg'):'');
  const label=known?amount+' × '+money(unit)+(weighedItem(id)?ui(' לק״ג',' per kg'):''):ui('כמות ','Qty ')+amount;
  const date=store.priceDates?.[id]||store.asOf;
  const url=known&&priceRecordUrl(store,id);
  const details=known?[actual?'<bdi>'+escapeHtml(actual)+'</bdi>':'',date?escapeHtml(dateFmt(date)):'',sourceLink(url||store.sourceUrl,ui('מקור','Source'))].filter(Boolean).join(' · '):'';
  const line='<li data-item="'+escapeHtml(original||id)+'" data-priced="'+known+'">'+
    '<div class="sl-thumb variant-art" aria-hidden="true">'+productImage(chosen)+'</div><div><strong>'+escapeHtml(productTitle(chosen))+'</strong>'+
    (replacement?'<small class="branch-sub">'+ui('במקום ','Instead of ')+escapeHtml(productTitle(cachedProduct(original)))+'</small>':'')+
    (details?'<details><summary>'+label+'</summary>'+details+'</details>':'<small>'+label+'</small>')+'</div>'+
    (known?'<bdi>'+money(unit*qty)+'</bdi>':'')+'</li>';
  (known?matches:missing).push(line);
 }
 const section=(lines,label,kind)=>lines.length?'<section class="branch-lines '+kind+'"><h3>'+label+' <span>'+lines.length+'</span></h3><ul>'+lines.join('')+'</ul></section>':'';
 return section(missing,ui('ללא מחיר מאומת','No verified price'),'missing')+section(matches,ui('עם מחיר','Priced items'),'priced');
}
function branchContent(s,atlas){
 const r=s.offerRow;
 const links=[s.locationSourceUrl&&!/[?&]loginOrRegister=/i.test(s.locationSourceUrl)&&sourceLink(s.locationSourceUrl,ui('מקור המיקום','Location source')),
  s.orderUrl&&sourceLink(s.orderUrl,ui('לאתר ההזמנות','Online'))].filter(Boolean);
 const total=r&&(r.complete?ui('כל הסל','Full basket'):ui('סכום חלקי','Subtotal'));
 const header=r?'<div class="branch-amount '+s.priceStatus+'"><span><strong>'+escapeHtml(atlas.name)+'</strong><small>'+total+' · <bdi dir="ltr">'+r.matched+'/'+(r.matched+r.missing.length)+'</bdi></small></span><bdi data-branch-total>'+money(r.totalAgorot)+'</bdi></div>':'';
 const hasBasket=atlas?.selection||shoppingItems().length;
 const empty='<div class="branch-empty">'+(atlas?'<p>'+ui('אין מחיר מאומת לסל בסניף זה','No verified basket price at this branch')+'</p>':'')+
   '<button type="button" class="secondary" data-branch-go="'+(hasBasket?'comparison':'catalog')+'">'+
   (hasBasket?ui('השוואת הסל באזור','Compare basket nearby'):ui('למוצרים','Browse products'))+'</button></div>';
 return '<p class="branch-address">'+branchAddress(s)+'</p>'+header+'<div class="branch-scroll">'+
    (r?branchProducts(r,atlas.scope):empty)+(links.length?'<div class="branch-links">'+links.join(' · ')+'</div>':'')+'</div>'+
    '<div class="branch-directions">'+directionsMarkup(s)+'</div>';
}
let branchPanel=null;
function dismissBranch(fromHistory=false,after){
 const panel=branchPanel;
 if(!panel)return;
 branchPanel=null;
 panel.dialog.close();
 panel.dialog.remove();
 if(panel.trigger.isConnected)panel.trigger.focus({preventScroll:true});
 if(!fromHistory&&history.state?.branchSheet){
  if(after)window.addEventListener('popstate',after,{once:true});
  history.back();
 }else after?.();
}
function openBranch(group,trigger,select){
 const atlas=validAtlas();
 if(group.some(s=>s.offerRow&&!atlas?.rows.includes(s.offerRow)))return;
 const dialog=document.createElement('dialog');
 dialog.id='branch-sheet';
 dialog.setAttribute('aria-labelledby','branch-title');
 const show=s=>{
  if(s){select(s);dialog.dataset.storeId=s.id;}
  else delete dialog.dataset.storeId;
  const title=s?storeMapName(s):ui('בחירת סניף','Choose a store');
  dialog.innerHTML='<div class="branch-header">'+(s&&group.length>1?'<button type="button" data-branch-back aria-label="'+ui('חזרה לסניפים','Back to stores')+'">'+icon('chevron-down')+'</button>':'')+
    '<h2 id="branch-title">'+escapeHtml(title)+'</h2><button type="button" data-close-branch aria-label="'+ui('סגירה','Close')+'">×</button></div>'+
    (s?branchContent(s,atlas):'<div class="branch-scroll">'+group.map(member=>branchButton(member,true)).join('')+'</div>');
  loadVisuals(dialog);
  if(dialog.open)dialog.querySelector('[data-close-branch]').focus({preventScroll:true});
 };
 show(group.length===1?group[0]:null);
 document.body.append(dialog);
 branchPanel={dialog,trigger};
 history.pushState({branchSheet:true},'');
 dialog.oncancel=e=>{e.preventDefault();dismissBranch()};
 dialog.onclick=e=>{
  if(e.target===dialog||e.target.closest('[data-close-branch]'))return dismissBranch();
  if(e.target.closest('[data-branch-back]'))return show(null);
  const pick=e.target.closest('[data-branch-pick]');
  if(pick)return show(group.find(s=>s.id===pick.dataset.branchPick));
  const go=e.target.closest('[data-branch-go]');
  if(go)dismissBranch(false,()=>navigate(go.dataset.branchGo));
 };
 dialog.showModal();
}
function atlasBasket(atlas,compact){
 const items=validItems(atlas.scope),count=items.length;
 const lines=items.map(([key,n])=>{
  const p=cachedProduct(originalSku(key)||key);
  return '<li><span>'+escapeHtml(productTitle(p))+(originalSku(key)?'<small>'+ui('החלפה מותרת','Swaps allowed')+'</small>':'')+'</span><bdi dir="ltr">× '+n+(weighedItem(key)?ui(' ק״ג',' kg'):'')+'</bdi></li>';
 }).join('');
 return '<section class="atlas-basket"><div class="atlas-basket-head">'+icon('basket')+'<strong>'+escapeHtml(atlas.name)+'</strong><small>'+escapeHtml(basketSummary(items))+'</small></div><ul>'+lines+'</ul>'+
 (count>3?'<button class="atlas-more" type="button" aria-expanded="false">'+ui('כל המוצרים','All items')+' ('+count+')</button>':'')+
 (compact?'':'<button type="button" class="atlas-compare">'+ui('לתוצאות ההשוואה','View comparison')+icon('arrow-left')+'</button>')+'</section>';
}
function rangeMarkup(radius){
 const text=ui('רדיוס','Radius');
 return '<div class="atlas-range"><span>'+text+'</span><button type="button" data-range-step="-1" aria-label="'+ui('הקטנת טווח','Decrease radius')+'" '+(radius<=1?'disabled':'')+'>'+icon('minus')+'</button><select id="atlas-radius" aria-label="'+text+'">'+atlasRanges.map(n=>'<option value="'+n+'" '+(radius===n?'selected':'')+'>'+km(n)+'</option>').join('')+'</select><button type="button" data-range-step="1" aria-label="'+ui('הגדלת טווח','Increase radius')+'" '+(radius>=50?'disabled':'')+'>'+icon('plus')+'</button></div>';
}
function mountAtlas(host,atlas){
 removeStoreMap();
 const revision=storeMapRevision,view=activeView;
 const stillOpen=()=>host.isConnected&&activeView===view&&storeMapRevision===revision;
 host.setAttribute('aria-label',ui('מפת סניפים','Store map'));
 host.innerHTML='<div class="atlas-loading" role="status">'+ui('טוענים חנויות…','Loading stores…')+'</div>';
 const originPromise=physicalPoint()||localityAnchor(area.city);
 localDirectoryPromise??=fetch('/data/local-kiosks.json',{signal:AbortSignal.timeout(10000)})
   .then(r=>{if(!r.ok)throw Error('Store directory unavailable');return r.json()})
   .catch(error=>{localDirectoryPromise=null;throw error});
 Promise.allSettled([originPromise,physicalDirectory(),localDirectoryPromise]).then(([point,branches,kiosks])=>{
  if(branches.status==='rejected'&&kiosks.status==='rejected')throw Error('No store directory');
  const origin=point.value??null,partial=!branches.value||!kiosks.value;
  if(!stillOpen())return;
  const compact=view==='comparison';

  const hasPoint=origin&&validGeoPoint(origin.lat,origin.lon);
  const located=(atlas?.rows||[]).filter(r=>validGeoPoint(r.store.lat,r.store.lon));
  const directory=branches.value?.stores||[];
  const offers=branchOffers(atlas?.rows||[],directory);
  const range=hasPoint&&located.length?Math.min(50,Math.max(3,area.radiusKm||5,...located.map(r=>Math.ceil(distanceKm(origin,r.store))))):atlasRadius??(atlasRanges.includes(area.radiusKm)?area.radiusKm:5);
  const data=nearbyStoreMap(directory,kiosks.value?.stores||[],{origin,city:area.city,radiusKm:range,reviewedLocations:true});
  const matches=[];
  for(const branch of data.mapped){
   const row=offers.get(branch.id);
   if(!row||branch.independent)continue;
   branch.offerRow=row;
   branch.priceStatus=row.complete?'full':'partial';
   matches.push(branch);
  }
  host.innerHTML=storeMapContent(false);
  const heading=host.querySelector('.nearby-area');
  const place=[localizedPlaceLabel(area.locationType,area.locationLabel),displayCity(area.city)].filter(Boolean).join(', ');
  heading.innerHTML=icon('map-pin')+'<bdi>'+escapeHtml(place||ui('שינוי אזור','Change area'))+'</bdi>'+icon('chevron-down');
  const pane=host.querySelector('#nearby-map-pane'),toolbar=host.querySelector('.nearby-toolbar'),list=host.querySelector('#nearby-map-list'),target=host.querySelector('#nearby-map-canvas'),status=host.querySelector('#nearby-map-status');
  const head=document.createElement('div');head.className='atlas-head';heading.before(head);head.append(heading);
  if(hasPoint&&!matches.length){
   host.querySelector('.nearby-filter').insertAdjacentHTML('afterend',rangeMarkup(range));
   const change=(n,focus)=>{
    if(!atlasRanges.includes(n))return;
    atlasRadius=n;
    mountAtlas(host,atlas);
    host.dataset.focus=focus;
   };
   host.querySelector('#atlas-radius').onchange=e=>change(+e.target.value,'#atlas-radius');
   for(const button of host.querySelectorAll('[data-range-step]'))button.onclick=()=>change(atlasRanges[atlasRanges.indexOf(range)+Number(button.dataset.rangeStep)],'[data-range-step="'+button.dataset.rangeStep+'"]:not(:disabled)');
  }
  if(matches.length){
   const key='<div class="atlas-key"><span>'+ui('סל מלא','Full')+'</span><span>'+ui('חלקי','Partial')+'</span><span>'+ui('ללא השוואה','Not compared')+'</span></div>';
   pane.insertAdjacentHTML('afterbegin',key);
   pane.insertAdjacentHTML('beforeend','<div class="atlas-info"><span>'+ui('מחיר אינו אישור למלאי','Prices do not confirm stock')+'</span><button type="button" class="atlas-focus">'+ui('מרכוז','Recenter')+'</button></div>');
  }else if(atlas)pane.insertAdjacentHTML('beforeend','<p class="atlas-info">'+(atlas.onlineOnly?ui('השוואת אונליין בלבד. אין מחיר סניף בסל זה.','Online only. No in-store price for this basket.'):ui('לא נמצאו מחירים בסניפים ממופים.','No prices at mapped stores.'))+'</p>');
  if(atlas){
   pane.insertAdjacentHTML('afterend',atlasBasket(atlas,compact));
   const more=host.querySelector('.atlas-more');
   if(more)more.onclick=()=>{const open=more.closest('.atlas-basket').classList.toggle('expanded');more.setAttribute('aria-expanded',String(open));more.textContent=open?ui('פחות','Less'):ui('כל המוצרים','All items')+' ('+validItems(atlas.scope).length+')'};
   const go=host.querySelector('.atlas-compare');if(go)go.onclick=()=>navigate('comparison');
  }
  if(compact){
   head.remove();toolbar.hidden=true;host.querySelector('.nearby-filter').hidden=true;status.hidden=true;
   const skip=host.querySelector('#skip-nearby');skip.textContent=ui('דילוג לסל','Skip to basket');skip.addEventListener('click',e=>{e.stopImmediatePropagation();const basket=host.querySelector('.atlas-basket');basket.tabIndex=-1;basket.focus()});
  }
  const line=s=>'<li data-store-id="'+escapeHtml(s.id)+'" tabindex="-1">'+branchButton(s)+(Number.isFinite(s.distanceKm)?'<button type="button" class="find-pin" aria-label="'+escapeHtml(ui('הצגה במפה','Show on map')+' · '+storeMapName(s))+'">'+icon('map-pin')+'</button>':'')+'</li>';
  if(!compact)list.innerHTML='<ul class="store-map-list">'+data.mapped.map(line).join('')+'</ul>'+(data.unmapped.length?'<details><summary>'+ui('ללא מיקום מאומת','Unverified location')+' ('+data.unmapped.length+')</summary><ul>'+data.unmapped.map(line).join('')+'</ul></details>':'');
  bindNearby({origin,data,target,status,list,stillOpen,partial,atlas:!!atlas,range});
  if(host.dataset.focus){(host.querySelector(host.dataset.focus)||host.querySelector('#atlas-radius'))?.focus({preventScroll:true});delete host.dataset.focus}
  if(partial&&compact){status.hidden=false;status.textContent=ui('רשימת החנויות חלקית','Store directory is incomplete')}
  if(!hasPoint){status.hidden=false;status.textContent=ui('אין מרכז יישוב זמין. בחרו כתובת כדי להציג מפה.','Town center unavailable. Choose an address to show the map.');}
 }).catch(e=>{
  if(!stillOpen())return;
  console.error(e);host.textContent=ui('לא ניתן לטעון מפה באזור הזה.','Unable to load this map.');
  if(atlas)host.insertAdjacentHTML('beforeend',atlasBasket(atlas,true));
 });
}
const device=shoppingStorage();
const drafts=tabDrafts();
let saveIntent=null, pickerReturn=null, retryTimer, linkVerified=true, basketVerified=true;
function save(key,value) {
  if(isolatedDemo)return false;
  try {return device.write(key, JSON.stringify(key===areaKey?areaForStorage(value):value));}
  catch {return false;}
}
function hasLocalCopy(){
  if(!basketVerified||!linkVerified||isolatedDemo)return false;
  const local=readSaved(basketKey,null),link=readSaved(activeKey,null);
  return JSON.stringify(local)===JSON.stringify(basketPayload())&&
    (linked.id?link?.id===linked.id&&JSON.stringify(link.items)===JSON.stringify(local):!link);
}
function reloadIfCleared(){
  if(!isolatedDemo && device.expired()){
    drafts.clear();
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
  persist(value,previous){
    if(value===null){
      if(previous?.dirty&&previous.items)loadItems(previous.items);
      basketVerified=save(basketKey,basketPayload());
      if(!basketVerified&&previous?.dirty){linkVerified=false;return;}
    }
    linkVerified=save(activeKey,value);
  },
  changed(status){
    if(status==='signed-out')drafts.clear();
    if(status==='saved' && JSON.stringify(basketPayload())!==JSON.stringify(linked.items)){
      removedItem=null;
      loadItems(linked.items);
      rememberBasket();
      storePriceCoverage=new Map();
      renderCatalog();
      renderBasket();
    }else if(!linked.id||removedItem&&!canUndoRemoval()){
      removedItem=null;
      renderBasket();
    }else renderSync();
  }
});
const savedProducts=readSaved(productKey,[]);
const products=new Map((Array.isArray(savedProducts)?savedProducts:[]).filter(p=>p&&typeof p.id==='string').map(p=>[p.id,p]));
const disputedKeys=new Set();
let catalog={products:[],stores:[]}, area={city:'',mode:''}, category='', query='', limit=18;
let off=null;
function displayBrand(p){return brandLabel(p,isEnglish())||(off?displayBrandKey(off.brand(p),isEnglish()):'');}
function productImage(p){
  const art=originalImage(p);
  const photo=off?.photo(p);
  if(!photo)return art;
  // Keep the existing artwork visible until the exact SKU's responsive image decodes.
  const width=bound=>Math.max(1,Math.round(photo.width*Math.min(1,bound/Math.max(photo.width,photo.height))));
  const image='<img class="off-photo" data-off-code="'+escapeHtml(p.id)+'" width="'+photo.width+'" height="'+photo.height+'" alt="" loading="lazy" decoding="async" srcset="'+photo.small+' '+width(144)+'w, '+photo.path+' '+width(400)+'w" sizes="(max-width: 600px) 140px, 210px" src="'+photo.path+'">';
  return art.replace('</span>',image+'</span>');
}
function loadVisuals(container){
  loadOriginalVisuals(container);
  if(!off)return;
  const version=off;
  for(const image of container.querySelectorAll('img.off-photo')){
    const show=()=>{
      if(!image.isConnected||off!==version||!image.naturalWidth)return;
      const current=version.photo(cachedProduct(image.dataset.offCode));
      if(current&&current.path===image.getAttribute('src'))image.classList.add('off-ready');
    };
    image.addEventListener('load',show);
    image.addEventListener('error',()=>image.classList.remove('off-ready'));
    if(image.complete)show();
  }
}
let selectedIntent='',selectedSize='';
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
  if(!readyArea())return ui('בחירת אזור','Choose area');
  const place=[localizedPlaceLabel(area.locationType,area.locationLabel),displayCity(area.city)].filter(Boolean).join(' · ');
  return place+' · '+(modeLabels[area.mode]||ui('בחירת אופן קנייה','Choose a shopping mode'));
}
function choiceTitle(info){
  const he=info.he.replace(/^ביצים (XL|L|M|S), (\d+) יחידות/,'מארז $2 ביצים · $1').replace(/^(ביצי.+?), (\d+) יחידות/,'מארז $2 $1');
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
  const brand=info.he.includes(' · ')?'':brandLabel(p,isEnglish());
  return [choiceTitle(info),brand].filter(Boolean).join(' · ');
}
function localizedDepartment(label){
  const d=departments.find(d=>d.he===label);
  return d?ui(d.he,d.en):displayName(label);
}
function selectedPack(store,id,lineSavings=null){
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
  const saved=lineSavings===null?'':'<strong class="line-saving">'+ui('חיסכון בשורה ','Line savings ')+money(lineSavings)+'</strong>';
  const undo=original&&!savedComparison&&allowedSwaps.has(original)?'<button type="button" class="chip" data-action="reject-swap" data-id="'+escapeHtml(original)+'">'+ui('השתמשו במקורי בכל הסל','Use original across basket')+'</button>':'';
  return note+'<small class="chosen-pack">'+label+(p.name===code&&!skuInfo(code)?'':escapeHtml(productTitle(p))+' · ')+ui('ברקוד ','Barcode ')+'<bdi>'+escapeHtml(code)+'</bdi></small>'+saved+undo;
}
function packLabel(product){
  const eggs=skuInfo(product.id)?.he.match(/^ביצי[^,]*, (\d+) יחידות/);
  if(eggs&&!packSizeConflict(product))return ui('מארז של '+eggs[1]+' ביצים',eggs[1]+' eggs per pack');
  return packSizeConflict(product)?ui('דיווחי משקל סותרים. בדקו את האריזה','Conflicting weights. Check the pack'):displayName(product.size);
}
function indexItem(product){
  const item=indexRawItem(product);
  const terms=brandKeywords(item);
  if(terms.length)item.searchKey+=' '+catalogText(terms.join(' '));
  return item;
}
function cardMeta(product){
  if(skuInfo(product.id)||product.previousDate)return detailsLine(product);
  return packLabel(product);
}
function brandMarkup(product){
  const text=displayBrand(product);
  if(text)return '<bdi class="catalog-brand">'+escapeHtml(text)+'</bdi>';
  const choices=product.choices||[product];
  const maker=reportedMaker(choices[0]);
  if(!maker||!choices.every(p=>reportedMaker(p)===maker&&!brandLabel(p)))return '';
  return '<small class="catalog-maker">'+ui('יצרן מדווח ','Reported maker ')+'<bdi>'+escapeHtml(maker)+'</bdi></small>';
}
function detailsLine(product,basketRow=false){
  if(product.flexible&&!familyById(product.id)?.ids.length)return ui('אין כרגע מוצר תואם מאומת','No verified matches right now');
  if(product.flexible)return ui('המחיר הנמוך בכל סניף, ללא העדפת מותג','Lowest price per store, any brand');
  const info=skuInfo(product.id);
  if(info?.warning)return ui('יש הבדל בין הדיווחים. בדקו את האריזה','Listings differ. Check the pack');
  if(info)return ui('ברקוד ','Barcode ')+product.id;
  const maker=reportedMaker(product);
  const label=(basketRow?displayBrand(product):brandLabel(product,isEnglish()))||(maker?ui('יצרן מדווח ','Reported maker ')+maker:'');
  const parts=[label,packLabel(product)].filter(Boolean);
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
function rememberBasket(){if(atlasLast&&atlasLast.key!==atlasKey())invalidateAtlas();
  basketVerified=save(basketKey,basketPayload());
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
let onlineState,onlineLoad,onlineFailure=false;
const areaIdentity=()=>JSON.stringify([area.city,area.mode,area.physicalScope,area.radiusKm,area.position,area.settlementAnchor]);
function refreshPriceViews(){
  renderCatalog();renderBasket(true);
  if(currentDialog==='product'&&openProductId)showProduct(openProductId,false);
  if(currentDialog==='variants'&&activeChoices)showChoices(activeChoices,false);
}
function syncLocal(){
  const key=areaIdentity();
  if(localArea!==key){
    localState?.request?.abort();
    localController?.abort();
    localArea=key;localState=null;localData=null;localLoad=null;localFailure=false;
    onlineState=null;onlineLoad=null;onlineFailure=false;
    $('#local-only').checked=false;
    if(readyArea()){
      const selection={...area};
      const controller=localController=new AbortController();
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(12000)]);
      if(area.mode!=='online'){
        localLoad=localPrices(selection,signal).then(data=>{
          if(controller.signal.aborted)return;
          localState=areaPrices(selection,data.branches,data.index,new Date(),localSession);
          localData=data;
        }).catch(()=>{if(!controller.signal.aborted)localFailure=true;}).finally(()=>{
          if(controller.signal.aborted)return;
          localLoad=null;refreshPriceViews();
        });
      }
      if(area.mode!=='physical'){
        onlineLoad=fetch('/data/online-stores.json',{signal}).then(async response=>{
          if(!response.ok)throw Error('Delivery price directory unavailable');
          const books=await response.json();
          if(!Array.isArray(books?.stores))throw Error('Invalid delivery price directory');
          if(!controller.signal.aborted)onlineState=onlineAreaPrices(selection,books,new Date(),localSession);
        }).catch(()=>{if(!controller.signal.aborted)onlineFailure=true;}).finally(()=>{
          if(controller.signal.aborted)return;
          onlineLoad=null;refreshPriceViews();
        });
      }
    }
  }
  $('#local-filter').hidden=!readyArea();
  $('#local-only').disabled=!localState&&!onlineState;
  $('#local-info').textContent=localFailure||onlineFailure?ui('חלק מהמחירים לא נטענו','Some prices could not load'):
    localLoad||onlineLoad?ui('טוענים מחירים באזור','Loading area prices'):'';
}
function nearbyQuotes(p){
  const branches=localRows(localState,p);
  const delivery=onlineRows(onlineState,p);
  return delivery.length?(branches.length?branches.concat(delivery):delivery):branches;
}
function areaEmpty(){
  if(localLoad||onlineLoad)return ui('טוענים מחירים','Loading prices');
  if((localFailure||onlineFailure)&&!localState&&!onlineState)return ui('המחירים לא נטענו','Prices unavailable');
  return ui('אין מחיר באזור','No price in this area');
}
function areaLabel(range){
  if(!range)return areaEmpty();
  const scope=range.channel==='physical'?briefPrice(range):
    briefPrice(range)+ui(' · לפני משלוח',' · before delivery');
  return priceExtremes(range)+'<small class="price-brief">'+scope+'</small>';
}
function offerProof({store,date,url,id},label){
  const place=[storeHeading(store),displayCity(store.city),displayName(store.address)].filter(Boolean).join(' · ');
  return '<div class="area-proof">'+escapeHtml(place)+' · <time datetime="'+escapeHtml(date)+'">'+escapeHtml(dateFmt(date))+'</time> · '+
    sourceLink(reportUrl(url,date,date),label)+(id?' · <bdi>'+escapeHtml(id)+'</bdi>':'')+'</div>';
}
function areaProof(range){
  if(!range)return '';
  if(range.minAgorot===range.maxAgorot)return offerProof(range.low,ui('מקור המחיר','Price source'));
  return offerProof(range.low,ui('מקור המחיר הנמוך','Lowest price source'))+
    offerProof(range.high,ui('מקור המחיר הגבוה','Highest price source'));
}
function quoteDetails(p){
  if(!readyArea()||p.review==='changed'||!/^(?:\d+|produce:[a-z-]+)$/.test(p.id))return '';
  const now=new Date();
  const quotes=nearbyQuotes(p).filter(row=>currentOffer(row,now)).sort((a,b)=>a.amount-b.amount);
  const items=quotes.map(row=>'<li><bdi>'+money(row.amount)+'</bdi>'+
    (p.unit==='kg'?ui(' לק״ג',' per kg'):'')+(row.store.channel==='online'?ui(' · אונליין לפני משלוח',' · online before delivery'):'')+
    offerProof(row,ui('מקור המחיר','Price source'))+'</li>').join('');
  const list=items?'<details><summary>'+ui('מחירים ומקורות באזור','Area prices and sources')+' ('+quotes.length+')</summary><ul>'+items+'</ul></details>':'';
  if(!localState)return list;
  return '<section class="local-sources"><p role="status"></p>'+
    '<button class="secondary" data-action="check-local" data-id="'+escapeHtml(p.id)+'"'+(localState.pending===p.id?' disabled':'')+'>'+ui('בדיקת מחיר בסניפים','Check in-store prices')+'</button>'+list+'</section>';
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
    refreshPriceViews();
    if(data.truncated||data.dataMode==='snapshot')status(ui('הבדיקה חלקית. מוצגים רק מחירים שאומתו.','Partial check. Only verified prices are shown.'));
    else if(!localRows(state,cachedProduct(id)).length)status(ui('לא התקבל מחיר מהסניפים באזור. אין מידע על המלאי.','No local price returned. Stock is unknown.'));
  }catch{
    if(state!==localState||state.request!==request)return;
    updatePrices(state,[id],{results:[],truncated:true},priceRecordUrl);
    state.pending=false;
    refreshPriceViews();
    status(ui('הבדיקה לא הושלמה. אפשר לנסות שוב.','Could not complete the check. Try again.'));
  }
}
let rangeIndexReady=false, rangeObserver, rangeWorkers=0, openProductId='';
const weighedItem=id=>id.startsWith('produce:');
const exactRange=id=>products.get(id)?.review==='changed'?undefined:fetchedRanges.get(id)||getSavedRange(id);
function rangeFor(id){
  const family=familyById(id);
  if(readyArea())return areaRange(family?family.ids.map(cachedProduct):[cachedProduct(id)],nearbyQuotes);
  return family?combinedRange(family.ids.map(cachedProduct),exactRange):exactRange(id);
}
function priceExtremes(r){return pricePair(r.minAgorot,r.maxAgorot)}
function channelName(channel){
  if(channel==='mixed')return ui('אומדן ארצי · סניפים ואונליין לפני משלוח','National estimate · In store and online before delivery');
  return channel==='online'?ui('אונליין לפני משלוח','Online before delivery'):ui('אומדן ארצי מסניפים','National estimate, stores');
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
  if(readyArea()){
    const range=areaRange(choices,nearbyQuotes);
    if(!range)return areaEmpty();
    const label=areaLabel(range);
    if(!details)return label;
    const family=displayedFamily(choices);
    const auto=family&&family.ids.length<choices.length&&areaRange(choices.filter(p=>family.ids.includes(p.id)),nearbyQuotes);
    return label+areaProof(range)+(auto?'<div>'+ui('לבחירה אוטומטית בלבד','Eligible for automatic selection')+areaLabel(auto)+'</div>':'');
  }
  const r=combinedRange(choices,exactRange);
  if(!r)return (rangeIndexReady?ui('אין כרגע מחיר מאומת','No verified price available'):ui('טוענים מחירים','Loading prices'));
  const family=displayedFamily(choices);
  const extendsFamily=family&&family.ids.length<choices.length;
  const scope=briefPrice(r);
  const sizes=family?'':'<small>'+ui('מגוון אריזות','Pack options')+'</small>';
  const cover=r.count===r.total?'':ui('מחירים ל־','Prices for ')+r.count+ui(' מתוך ',' of ')+r.total;
  const summary='<small>'+scope+'</small>'+priceExtremes(r)+(cover?'<small class="sample-count">'+cover+'</small>':'')+sizes;
  if(!details)return summary;
  const auto=extendsFamily&&combinedRange(choices.filter(p=>family.ids.includes(p.id)),exactRange);
  return summary+rangeProof(r.high,true)+rangeProof(r.low,false)+
    (auto?'<div>'+ui('בטווח הבחירה האוטומטית בלבד','Eligible for automatic selection')+priceExtremes(auto)+'</div>':'');
}
function groupPrice(choices,index){
  return '<span class="price-from estimated-range grouped-price" data-range-group="'+index+'">'+groupEstimate(choices)+'</span>';
}
function amountRange(low,high){return pricePair(low,high)}
function rangeLabel(id) {
  if(products.get(id)?.review==='changed')return ui('יש לבדוק את המוצר והאריזה','Verify product and pack');
  const r=rangeFor(id);
  if(readyArea())return areaLabel(r);
  if(!r)return rangeIndexReady?(fetchedRanges.has(id)?ui('טרם פורסם אומדן','No estimate available'):ui('בודקים מחירים…','Checking prices…')):ui('טוענים אומדן…','Loading estimate…');
  return priceExtremes(r)+'<small class="price-brief">'+briefPrice(r)+'</small>';
}
function estimateDetails(id) {
  const r=rangeFor(id);
  if(readyArea())return areaProof(r);
  if(!r)return '<p class="product-estimate" data-range-id="'+escapeHtml(id)+'">'+rangeLabel(id)+'</p>';
  if(r.combined)return '<section class="product-estimate"><h3>'+rangeLabel(id)+'</h3>'+rangeProof(r,true)+rangeProof(r,false)+'</section>';
  const dates=r.asOf===r.latestAsOf?dateFmt(r.asOf):dateFmt(r.asOf)+'–'+dateFmt(r.latestAsOf);
  const proofs=r.maxSourceUrl&&r.sourceUrl!==r.maxSourceUrl?sourceLink(r.sourceUrl,ui('מקור המחיר הנמוך','Lowest price source'))+' · '+sourceLink(r.maxSourceUrl,ui('מקור המחיר הגבוה','Highest price source')):sourceLink(r.sourceUrl,ui('מקור המחיר','Price source'));
  return '<section class="product-estimate"><h3>'+rangeLabel(id)+'</h3><p>'+escapeHtml(r.channel==='online'?ui(r.scope,r.scope?.includes('שופרסל')?'Shufersal online prices before delivery':'Online prices before delivery'):ui(r.scope,r.retail?'Saved physical store prices':'Reported prices at physical stores nationwide'))+' · '+(r.branchCount===1?ui('מקור אחד','One source'):r.branchCount+ui(' סניפים',' stores'))+' · '+dates+'</p>'+(r.channel==='physical'?rangeProof(r,false)+(r.maxStoreId!==r.minStoreId?rangeProof(r,true):''):proofs)+'</section>';
}
function requestRange(id) {
  if(readyArea())return;
  if(familyById(id)||products.get(id)?.review==='changed')return;
  if(rangeFor(id)||fetchedRanges.has(id)||pendingRanges.has(id))return pendingRanges.get(id);
  const job=(async()=>{
    try {
      const response=await fetch('/api/product-range?'+new URLSearchParams({id}),{signal:AbortSignal.timeout(15000)});
      const r=response.ok?await response.json():null;
      if(r?.id===id&&validRange(r))fetchedRanges.set(id,r);
      else if(response.ok)fetchedRanges.set(id,null);
      if(readyArea())return;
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
    }catch{if(readyArea())return;for(const el of document.querySelectorAll('[data-range-id]'))if(el.dataset.rangeId===id)el.textContent=ui('אומדן אינו זמין כרגע','Price estimate currently unavailable');}
    finally {pendingRanges.delete(id);}
  })();
  pendingRanges.set(id,job);
  return job;
}
function observePriceCards(){
  if(!rangeIndexReady||typeof IntersectionObserver==='undefined')return;
  rangeObserver?.disconnect();
  rangeJobs.clear();
  if(readyArea())return;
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
  if(readyArea()){rangeJobs.clear();return;}
  while(rangeJobs.size&&rangeWorkers<3){
    const id=rangeJobs.values().next().value;rangeJobs.delete(id);rangeWorkers++;
    Promise.resolve(requestRange(id)).finally(()=>{rangeWorkers--;runRangeJobs();});
  }
}
function estimateBasket(items){
  if(!items.length)return '';
  const summary='<p class="rail-count">'+escapeHtml(basketSummary(items))+'</p>';
  const result=basketEstimate(items,rangeFor);
  if(readyArea()){
    if(!result.count)return summary+'<p class="basket-estimate muted">'+areaEmpty()+'</p>';
    const title=result.complete?ui('אומדן הסל באזור','Area basket estimate'):
      ui('אומדן חלקי באזור','Partial area estimate')+' ('+result.count+'/'+items.length+')';
    const online=items.some(([id])=>['online','mixed'].includes(rangeFor(id)?.channel));
    return summary+'<div class="basket-estimate"><span>'+title+'</span><strong>'+amountRange(result.low,result.high)+'</strong>'+
      (online?'<small>'+ui('לפני משלוח','Before delivery')+'</small>':'')+'</div>';
  }
  if(!result.count)return summary+'<p class="basket-estimate muted">'+ui('עדיין אין אומדן לסל.','No basket estimate yet.')+'</p>';
  const title=result.complete?ui('אומדן הסל','Basket estimate'):ui('אומדן ארצי ל־','National estimate for ')+result.count+ui(' מתוך ',' of ')+items.length+ui(' מוצרים',' products');
  const online=items.some(([id])=>['online','mixed'].includes(rangeFor(id)?.channel));
  const origin=online?ui('סניפים ואונליין, לפני משלוח','In store and online, before delivery'):ui('לפי טווחי המחיר בארץ','National price range');
  const national='<div class="basket-estimate"><span>'+title+'</span><strong>'+amountRange(result.low,result.high)+'</strong><small>'+origin+'</small></div>';
  return summary+national;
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
function priceCeiling(product,full=false){
  const rate=regulatedPrice(product);
  if(!rate)return '';
  const date=dateFmt(rate.effective);
  const eilat=area?.city==='אילת';
  const cap=ui('תקרת מחיר','Price cap')+(eilat?ui(' באילת',' in Eilat'):'')+' <bdi>'+money(eilat?rate.eilat:rate.agorot)+'</bdi>';
  if(!full)return '<button class="ceiling" data-action="product" data-id="'+escapeHtml(product.id)+'" aria-haspopup="dialog">'+
    (regulatedOnly?cap:ui('בפיקוח','Price controlled'))+'</button>';
  return '<details class="cap-rates"><summary>'+cap+ui(' · אינה הצעה בחנות',' · not a store offer')+'</summary>'+
    (eilat?ui('בשאר הארץ','Elsewhere in Israel'):ui('באילת','Eilat'))+' <bdi>'+money(eilat?rate.agorot:rate.eilat)+'</bdi>'+
    '<a class="ceiling" href="'+controlSource+'" target="_blank" rel="noopener noreferrer">'+ui('מקור ממשלתי · בתוקף מ־','Official source · effective ')+date+' ↗</a></details>';
}
function buildCard(product,index){
  if(product.choices){
    const choices=product.choices,added=choices.reduce((n,p)=>n+(basket[p.id]||0),0);
    const name=escapeHtml(displayName(product.name));
    const art=productImage(product);
    if(product.family){
      const {id}=product.family,title=choiceTitle(product.family);
      const control=basket[id]?stepper(id,basket[id],title):
        '<button class="add" data-action="add" data-id="'+escapeHtml(id)+'" aria-label="'+escapeHtml(ui('הוספת ','Add ')+title+ui(' ללא העדפת מותג',' with any brand'))+'">'+icon('plus')+'</button>';
      return '<article class="product flexible"><span class="variant-art">'+art+'</span><div class="product-info">'+
        brandMarkup(product)+'<strong class="product-name">'+escapeHtml(title)+'</strong><p class="product-meta">'+ui('הזול בקבוצה בכל סניף · ','Cheapest per store · ')+product.family.ids.length+ui(' מוצרים תואמים',' matching items')+'</p>'+
        groupPrice(choices,index)+
        '<div class="product-actions"><button class="pick-brand" data-action="variants" data-group="'+index+'" aria-haspopup="dialog">'+ui('בחירת מותג מסוים','Choose a specific brand')+icon('chevron-down')+'</button>'+control+'</div></div></article>';
    }
    return '<article class="product"><button type="button" class="variant-card" data-action="variants" data-group="'+index+
      '" aria-haspopup="dialog"><span class="variant-art">'+art+'</span><span class="product-info">'+brandMarkup(product)+'<span class="product-name">'+name+
      '</span><span class="product-meta">'+choices.length+ui(' אפשרויות',' options')+(added?' · '+added+ui(' בסל',' in basket'):'')+
      '</span>'+groupPrice(choices,index)+'<span class="variant-cta">'+ui('בחירת מוצר','Choose product')+icon('chevron-down')+'</span></span></button></article>';
  }
  const id=String(product.id), name=escapeHtml(productTitle(product)), escaped=escapeHtml(id);
  const [art,,bg]=artFor(product);
  const image=productImage(product);
  const price='<span class="price-from estimated-range" data-range-id="'+escaped+'">'+rangeLabel(id)+'</span>';
  return '<article class="product"><button class="product-art" style="--art-bg:'+bg+'" data-action="product" data-id="'+escaped+'" aria-label="'+ui('פרטים על ','Details for ')+name+'">'+image+'</button><div class="product-info">'+brandMarkup(product)+'<button class="product-name" data-action="product" data-id="'+escaped+'">'+name+'</button><p class="product-meta">'+escapeHtml(cardMeta(product))+'</p>'+priceCeiling(product)+'<div class="product-actions">'+price+(basket[id]?stepper(id,basket[id],product.name):'<button class="add" data-action="add" data-id="'+escaped+'" aria-label="'+ui('הוספת ','Add ')+name+ui(' לסל',' to basket')+'">'+icon('plus')+'</button>')+'</div></div></article>';
}
function showChoices(choices,open=true){
  activeChoices=choices;
  const {inBasket,current,review}=splitChoices(choices,basket);
  const family=displayedFamily(choices);
  const manual=family?current.filter(p=>!family.ids.includes(p.id)):[];
  const automatic=family?current.filter(p=>family.ids.includes(p.id)):current;
  const rows=list=>list.map(p=>{
    const id=escapeHtml(p.id);
    const price='<span data-range-id="'+id+'">'+rangeLabel(p.id)+'</span>';
    const control=basket[p.id]?stepper(p.id,basket[p.id],p.name):
      '<button class="add" data-action="add" data-id="'+id+'" aria-label="'+ui('הוספת ברקוד ','Add barcode ')+id+'">'+icon('plus')+'</button>';
    return '<div class="variant-row"><span class="variant-art">'+productImage(p)+'</span><button type="button" class="variant-info" data-action="product" data-id="'+id+'">'+
      brandMarkup(p)+'<strong>'+escapeHtml(productTitle(p))+'</strong><span>'+escapeHtml(cardMeta(p))+'</span>'+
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
  departmentId=id;subId=sub||'';selectedSize='';ceiling='';limit=18;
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
function filterOptions(node,items,selected,all) {
  const values=[...new Set(items.map(p=>packSizeConflict(p)?'':p.size).filter(Boolean))]
    .map(value=>({value,label:displayName(value)})).sort((a,b)=>labelCollator.compare(a.label,b.label));
  if(!values.some(v=>v.value===selected))selected='';
  node.innerHTML='<option value="">'+all+'</option>'+values.map(({value,label})=>'<option value="'+escapeHtml(value)+'"'+(value===selected?' selected':'')+'>'+escapeHtml(label)+'</option>').join('');
  node.value=selected;node.disabled=!values.length;
  return selected;
}
function sortedCatalogName(card){
  return card.family?choiceTitle(card.family):card.choices?displayName(card.name):productTitle(card);
}
function lowestCatalogPrice(card){
  if(readyArea())return areaRange(card.choices||[card],nearbyQuotes)?.minAgorot;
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
  const supplemental=query&&off?off.extra(query,section.list):[];
  const base=supplemental.length?section.list.concat(supplemental):section.list;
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
  $('#product-filters').hidden=!(query||departmentId) || !byCategory.length;
  if(query||departmentId){
    selectedSize=filterOptions($('#size-filter'),byCategory,selectedSize,ui('כל הגדלים','All sizes'));
    filteredSearchList=selectedSize?department.filter(p=>!packSizeConflict(p)&&p.size===selectedSize):department;
  }else filteredSearchList=department;
  $('#price-filter').value=ceiling;
  const scoped=readyArea();
  $('#price-filter').disabled=scoped?(!localState&&!onlineState):!rangeIndexReady;
  $('#price-filter-note').hidden=!ceiling;
  const onlyLocal=scoped&&$('#local-only').checked;
  const priced=p=>{
    if(!onlyLocal&&!ceiling)return true;
    if(!scoped)return p.review!=='changed'&&priceMatches(ceiling,getSavedRange(p.id));
    const min=lowestCatalogPrice(p);
    return min!=null&&(!ceiling||min<=Number(ceiling));
  };
  if(onlyLocal||ceiling)filteredSearchList=filteredSearchList.filter(priced);
  filteredSearchList=brandPicker.filter(filteredSearchList);
  // Keep native grouping and ordering independent, including when sorting by price.
  const appended=supplemental.length?new Set(supplemental):null;
  const extras=appended?filteredSearchList.filter(p=>appended.has(p)):[];
  if(appended)filteredSearchList=filteredSearchList.filter(p=>!appended.has(p));
  if(foldedSource!==filteredSearchList){
    foldedSource=filteredSearchList;
    foldedCards=regulatedOnly?filteredSearchList.slice():groupCards(filteredSearchList,!brandPicker.active&&!selectedSize&&!ceiling&&!onlyLocal,query);
    if(departmentId&&!query)foldedCards.sort((a,b)=>Number(!!b.family)-Number(!!a.family));
  }
  const sort=$('#catalog-sort');
  if(!query&&!departmentId)sort.value='relevance';
  const priceSort=['ascending','descending'].includes(sort.value);
  $('#sort-scope').hidden=!priceSort;
  $('#sort-scope').textContent=scoped?ui('לפי המחיר הנמוך באזור שנבחר.','Sorted by lowest price in your selected area.'):
    ui('לפי המחיר הנמוך באומדן הארצי, לפני משלוח. מוצרים ללא אומדן בסוף.','Sorted by lowest national estimate before delivery. Items without estimates appear last.');
  filteredSearchList=sortCatalogCards(foldedCards,sort.value,sortedCatalogName,lowestCatalogPrice,labelCollator);
  if(extras.length){
    const cards=regulatedOnly?extras:groupCards(extras,false,query);
    filteredSearchList=filteredSearchList.concat(sortCatalogCards(cards,sort.value,sortedCatalogName,lowestCatalogPrice,labelCollator));
  }
  const filters=brandPicker.chips.map(({key,name})=>['brand',name,key]);
  if(selectedSize)filters.push(['size',displayName(selectedSize)]);
  if(ceiling)filters.push(['price',ui('עד ','Up to ')+money(Number(ceiling))]);
  if(onlyLocal)filters.push(['local',ui('מחירים באזור','Local prices')]);
  if(regulatedOnly)filters.push(['regulated',ui('בפיקוח','Price controlled')]);
  if(category)filters.push(['category',localizedDepartment(category)]);
  if(selectedIntent)filters.push(['intent',intentLabels[selectedIntent]]);
  $('#active-filters').hidden=!filters.length;
  $('#active-filters').innerHTML=filters.map(([key,name,value=''])=>'<button type="button" data-action="remove-filter" data-filter="'+key+'" data-value="'+escapeHtml(value)+'" aria-label="'+escapeHtml(ui('הסרת המסנן ','Remove filter ')+name)+'">'+escapeHtml(name)+icon('x')+'</button>').join('');
  $('#reset-product-filters').hidden=!filters.length;
  const size=filteredSearchList.length;
  $('#result-count').textContent=loading?ui('טוענים…','Loading…'):size===1?ui('תוצאה אחת','1 result'):size.toLocaleString(locale)+ui(' תוצאות',' results');
  $('#catalog-title').textContent=regulatedOnly?ui('מוצרים בפיקוח','Price-controlled products'):query?ui('תוצאות החיפוש','Search results'):section.title||ui('מוצרים לפי מחלקה','Products by department');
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
  const withoutCap=!size&&!loading&&regulatedOnly&&byCategory.some(p=>
    (!selectedSize||!packSizeConflict(p)&&p.size===selectedSize)&&priced(p)&&brandPicker.matches(p));
  const emptyAction=withoutCap?'<button data-action="remove-filter" data-filter="regulated">'+ui('הסרת פיקוח','Remove price control filter')+'</button>':
    filters.length&&base.length?'<button data-action="reset-filters">'+ui('ניקוי הסינון','Clear filters')+'</button>':searchState==='error'?'<button data-action="retry-search">'+ui('ניסיון חוזר','Try again')+'</button>':query?'<button data-action="clear-search">'+ui('חזרה למחלקות','Browse departments')+'</button>':'';
  const hint=withoutCap?ui('יש התאמות מחוץ למוצרים בפיקוח.','There are matches outside the price controls.'):
    filters.length&&base.length?ui('נסו להסיר מסנן. החיפוש יישמר.','Remove a filter to keep your search.'):
    ui('אפשר לנסות שם מותג, מילים אחרות או ברקוד מדויק.','Try a brand name, another search term or the full barcode.');
  $('#cards').innerHTML=size?filteredSearchList.slice(0,limit).map(buildCard).join('') : '<div class="empty-search">'+icon('search')+'<h3>'+emptyTitle+'</h3>'+(loading?'':'<p>'+hint+'</p>'+emptyAction)+'</div>';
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
  more.hidden=size<=limit&&(category!==''||selectedSize||ceiling||selectedIntent||nextSearchCursor===null);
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
  query=$('#search').value.trim();category='';selectedIntent='';selectedSize='';limit=18;networkProducts=[];lastSearchList=null;nextSearchCursor=null;searchState='idle';
  clearTimeout(searchTimer);searchController?.abort();
  const epoch=++searchEpoch;
  if(query.length>=2){searchState='loading';searchTimer=setTimeout(()=>loadSearchPage(epoch,null),280);}
  renderCatalog();
  if(query&&$('#search')===document.activeElement&&$('#search').getBoundingClientRect().top<0)
    $('#catalog').scrollIntoView({block:'start',behavior:'instant'});
}
function showMoreProducts(){
  limit+=18;
  if(!category && !selectedSize && !ceiling && !selectedIntent && nextSearchCursor!==null && filteredSearchList.length<limit && searchState!=='loading'){
    searchState='loading';loadSearchPage(searchEpoch,nextSearchCursor);
  }
  renderCatalog();
}
function clearSearch(){
  $('#search').value='';runSearch();$('#search').focus({preventScroll:true});
}
function swapControl(item){return switchLine(item)}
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
    const range=rangeFor(id);
    const estimate=range?'<details class="simple-line-detail" data-price-id="'+escapeHtml(id)+'"><summary>'+ui('אומדן','Est.')+' '+priceExtremes(range)+icon('chevron-down')+'</summary><div>'+estimateDetails(id)+'</div></details>':
      readyArea()?'<small>'+areaEmpty()+'</small>':'';
    const remove='<button type="button" class="chip" data-action="remove-item" data-id="'+escapeHtml(id)+'" aria-label="'+escapeHtml(ui('הסרה מהסל של ','Remove ')+productTitle(p))+'">'+ui('הסרה','Remove')+'</button>';

    const detail=detailsLine(p,true)||'';
    return '<div class="basket-line"><div class="sl-main"><div class="sl-thumb variant-art" aria-hidden="true">'+productImage(p)+'</div><div class="sl-name"><strong>'+escapeHtml(productTitle(p))+'</strong><span class="unit">'+escapeHtml(/^(?:ברקוד|Barcode)\s*\d+$/i.test(detail)?'':detail)+'</span></div>'+stepper(id,qty,p.name)+'</div><div class="sl-sub">'+estimate+remove+'</div>'+swapControl(p)+'</div>';
  }).join('')+'</div>' : '<div class="empty-basket"><div class="basket-art">'+icon('basket')+'</div><h3>'+ui('הסל עדיין ריק','Your basket is empty')+'</h3><p>'+ui('לחיצה על הפלוס ליד מוצר תוסיף אותו לסל שלך.','Use the plus button next to a product to add it to your basket.')+'</p></div>';
  const browse='<button type="button" class="'+(items.length?'secondary':'primary')+' wide" data-action="catalog-nav">'+
    (items.length?ui('+ הוספת מוצרים','+ Add items'):ui('הוספת מוצרים','Add products'))+'</button>';
  const saved=!isolatedDemo?'<button type="button" class="secondary wide" data-action="saved-baskets">'+ui('פתיחת סל שמור','Open saved basket')+'</button>':'';
  if(!items.length)return notice+body+'<div class="basket-bottom">'+browse+saved+'</div>';
  return '<div class="basket-lines">'+bulkSwitch(items)+notice+body+'</div><div class="basket-rail">'+estimateBasket(items)+
    '<div class="basket-bottom">'+browse+'<button class="location-link" data-action="area">'+icon('map-pin')+escapeHtml(areaName())+'</button>'+
    '<button class="primary wide basket-action" data-action="compare">'+icon('scale')+ui(' השוואת מחירים',' Compare prices')+'</button></div></div>';
}
function syncLabel(){
  const status=linked.status,local=hasLocalCopy();
  const unsaved=ui('השינויים לא נשמרו. השאירו את הדף פתוח.','Changes not saved. Keep this page open.');
  const copy=local?ui('נשמר במכשיר בלבד','Saved on this device only'):unsaved;
  switch(status){
    case 'loading':return ui('בודקים את הסל השמור','Checking saved basket');
    case 'saving':return ui('שומרים שינויים','Saving changes');
    case 'saved':return ui('נשמר בחשבון','Saved to account');
    case 'conflict':return ui('יש שתי גרסאות לסל. ','Two versions of this basket. ')+copy;
    case 'signed-out':return ui('החיבור לחשבון הסתיים. ','Signed out. ')+copy;
    case 'missing':return ui('הסל כבר לא קיים בחשבון. ','Basket no longer in account. ')+copy;
    case 'limited':{
      const wait=Math.ceil((linked.retryAt-Date.now())/1000);
      return copy+(wait>0?' · '+ui('ניסיון נוסף בעוד ','Retry in ')+wait+ui(' שניות',' seconds'):'');
    }
    case 'offline':return copy;
    default:return local?ui('במכשיר הזה','On this device'):basketVerified&&!quantities()?ui('סל ריק','Empty basket'):unsaved;
  }
}
function unsafeEdits(){
  return !isolatedDemo&&linked.status!=='saved'&&!hasLocalCopy()&&(!!quantities()||!basketVerified||!!linked.id);
}
window.addEventListener?.('beforeunload',event=>{
  if(unsafeEdits()){event.preventDefault();event.returnValue=true;}
});
function manualCopy(list){
  showDialog('copy',ui('העתקת רשימה','Copy list'),'<textarea readonly rows="8" dir="auto">'+escapeHtml(list)+'</textarea>');
  $('#dialog-content textarea').select();
}
function renderSync(){
  clearTimeout(retryTimer);
  const status=linked.status, name=linked.name||(linked.id?ui('סל שמור','Saved basket'):ui('סל זמני','Temporary basket'));
  const title=$('#basket-title');
  title.textContent=name;
  title.setAttribute('aria-label',name+' · '+ui('החלפת סל','Switch basket'));
  title.disabled=isolatedDemo;
  $('#mobile-count').textContent=name+' · '+basketQuantityLabel();
  const picker=$('#catalog-switch');
  picker.hidden=isolatedDemo||activeView!=='catalog';
  $('#switch-name').innerHTML='<bdi>'+escapeHtml(name)+'</bdi>';
  $('#switch-name').setAttribute('aria-label',title.getAttribute?.('aria-label')||name);
  const problem=['limited','offline','conflict','missing','signed-out'].includes(status)||unsafeEdits()&&status==='temporary';
  const wait=status==='limited'&&linked.retryAt>Date.now();
  if(wait)retryTimer=setTimeout(renderSync,Math.min(1000,linked.retryAt-Date.now()));
  const action=(key,label,disabled=false)=>'<button type="button" data-action="'+key+'"'+(disabled?' disabled':'')+'>'+label+'</button>';
  const label=status==='saved'?ui('נשמר','Saved'):syncLabel();
  for(const selector of ['#active-sync','#catalog-sync']){
    const sync=$(selector);
    sync.hidden=isolatedDemo;
    sync.dataset.problem=String(problem);
    sync.dataset.state=status;
    let tools='';
    if(selector==='#active-sync'){
      if(!linked.id&&quantities())tools+=action('save-active',ui('שמירה','Save'));
      if(status==='saved')tools+=action('new-temporary',ui('+ סל זמני','+ Temporary basket'));
      if(status==='offline'||status==='limited'||!linked.id&&unsafeEdits())tools+=action('sync-retry',ui('ניסיון נוסף','Retry'),wait);
      if(['offline','limited','conflict'].includes(status))tools+=action('keep-local',ui('המשך כעותק זמני','Keep a temporary copy'));
      if(problem)tools+=action('copy-basket',ui('העתקת רשימה','Copy list'));
    }else if(problem)tools+=action('basket-nav',ui('טיפול בסל','Review basket'));
    const markup='<span>'+escapeHtml(label)+'</span>'+tools;
    if(sync.innerHTML!==markup)sync.innerHTML=markup;
  }
  const indicator=$('.picker-status');
  if(indicator)indicator.textContent=name+' · '+label;
}
let previousBasketMarkup;
function renderBasket(pricesOnly=false){
  const qty=quantities();
  $('#basket-count').textContent=qty;
  $('#basket-total').textContent=qty?basketSummary(shoppingItems()):'';$('#nav-count').textContent=qty;
  $('#dock-count').textContent=qty;$('#dock-count').hidden=!qty;
  $('#nav-basket').setAttribute('aria-label',ui('פתיחת סל הקניות, ','Open shopping basket, ')+basketQuantityLabel());
  const content=basketContent();
  if(content!==previousBasketMarkup){
    previousBasketMarkup=content;
    updateBasketBody(content,pricesOnly);refreshSwitches();loadVisuals($('#basket-body'));
  }
  renderSync();
  $('#mobile-basket').hidden=!qty||activeView!=='catalog';
  renderAreaButton();
}
// Keep rows and quantity controls attached while the other price channel finishes.
function patchBasketPrices(body,content){
  const selector='.sl-sub > :is(small,details), .basket-rail > .rail-count, .basket-rail > .basket-estimate';
  const old=body.querySelectorAll(selector);
  if(!old.length)return false;
  const template=document.createElement('template');
  template.innerHTML=content;
  const next=template.content.querySelectorAll(selector);
  const itemId=el=>el.nextElementSibling?.dataset.id;
  if(old.length!==next.length||[...old].some((el,i)=>itemId(el)!==itemId(next[i])))return false;
  old.forEach((el,i)=>{if(!el.isEqualNode(next[i]))el.replaceWith(next[i]);});
  return true;
}
function updateBasketBody(content,pricesOnly){
  const body=$('#basket-body'),focused=document.activeElement;
  const previous=body.contains?.(focused)?focused:null;
  const controls=()=>[...body.querySelectorAll('button,input,summary,a')];
  const sameControl=el=>el.dataset.action===previous.dataset.action&&el.dataset.id===previous.dataset.id&&el.tagName===previous.tagName;
  const index=previous?controls().filter(sameControl).indexOf(previous):-1;
  const open=[...body.querySelectorAll('details[open]')].map(d=>d.dataset.priceId).filter(Boolean);
  if(!pricesOnly||!patchBasketPrices(body,content))body.innerHTML=content;
  for(const detail of body.querySelectorAll('details[data-price-id]'))if(open.includes(detail.dataset.priceId))detail.open=true;
  if(index>=0)controls().filter(sameControl)[index]?.focus({preventScroll:true});
}
function renderAreaButton(){
  $('#area-label').innerHTML=readyArea()?'<span class="selected-city">'+escapeHtml(localizedPlaceLabel(area.locationType,area.locationLabel) || displayCity(area.city))+'</span><span class="selected-mode"> · '+escapeHtml(area.mode==='both'?ui('גם וגם','Both'):modeLabels[area.mode]||ui('בחירה','Choose'))+'</span>':ui('בחירת אזור','Set area');
  const preferenceButton=$('.area-button');
  preferenceButton.setAttribute('aria-label',ui('בחירת מיקום וסוג ההשוואה, ','Choose a location and shopping mode, ')+areaName());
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
  const intent=saveIntent,previous=pickerReturn;
  saveIntent=null;pickerReturn=null;
  connectSavedBaskets(content,{ui,escapeHtml,isEnglish,getBasket:basketPayload,loginFailed,
    view:view==='account'?'account':'saved',
    getActiveId:()=>linked.id,
    currentPage:()=>activeView===view,requests:drafts,
    initialIntent:intent!==null?'active':'',initialName:intent||'',returnFocus:previous,
    summary:items=>basketSummary(Object.entries(unpackSwaps(items).items)),
    preview:items=>Object.keys(items).slice(0,3).map(id=>productTitle(cachedProduct(id))),
    getDraft:drafts.get,preserveDraft:drafts.preserve,
    prepareLogin:name=>hasLocalCopy()&&drafts.login(name,basketPayload()),
    activeLabel:()=>[linked.name,syncLabel()].filter(Boolean).join(' · '),
    restoreDraft(items){
      if(activeView!=='saved-baskets'||!content.isConnected)return;
      linked.detach();loadItems(items);rememberBasket();
      if(hasLocalCopy())drafts.remove();
      storePriceCoverage=new Map();clearComparison();renderCatalog();renderBasket();basketNav();
    },
    beforeAction:linked.flush,
    returnToBasket:basketNav,
    onList(items){const selection=atlasLast?.selection;if(selection&&!items.some(b=>b.id===selection.id&&b.version===selection.version))invalidateAtlas();linked.reconcile(items);},
    onSignOut(){invalidateAtlas();drafts.clear();if(linked.id)linked.detach('signed-out');},
    clearDevice(){
      const cleared=drafts.clear();
      device.clear();
      if(!cleared)throw Error('Draft cleanup not confirmed');
      reloadIfCleared();
    },
    onSavedChange(item){if(atlasLast?.selection?.id===item.id)invalidateAtlas();if(item.id===linked.id)linked.reconcile([item]);},
    onSavedRemove(id){if(atlasLast?.selection?.id===id)invalidateAtlas();if(id===linked.id)linked.detach();},
    compareBasket(item,filter){pickerReturn={id:item.id,filter,top:globalThis.scrollY};void startComparison(true,item);},
    loadBasket(item){
      if(activeView!=='saved-baskets'||!content.isConnected)return;
      loadItems(item.items);
      linked.open(item);
      rememberBasket();
      clearComparison();
      storePriceCoverage=new Map();
      renderCatalog();renderBasket();
      basketNav();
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
let orderPreview;
function showOrderPrompt(key) {
  const store=orderStores.get(key);
  if(!store||area.mode==='physical')return;
  const items=comparisonItems(savedComparison);
  if(!validItems(items).length)return;
  orderPreview={store,items};
  showDialog('order-prompt',ui('רשימת קניות','Shopping list'),
    '<p class="source-p">'+ui('אפשר לערוך לפני העתקה. שום דבר לא נשלח לחנות.','Edit before copying. Nothing is sent to the store.')+'</p>'+
    '<button type="button" class="chip" data-action="assistant-prompt" id="assistant-mode" aria-pressed="false">'+ui('הוספת הנחיות לעוזר','Add assistant instructions')+' (Computer Use)</button>'+
    '<div id="assistant-options" hidden><p>'+ui('התצוגה כוללת אתר חנות, מוצרים, ברקודים ומחירים מדווחים.','Preview includes store website, items, barcodes and reported prices.')+'</p>'+
    '<label><input type="checkbox" id="include-town"> '+ui('לכלול את שם היישוב בלבד','Include town name only')+'</label></div>'+
    '<label for="order-prompt-text" id="preview-label">'+ui('מוצרים וכמויות','Items and quantities')+'</label>'+
    '<textarea id="order-prompt-text" class="order-prompt-text" rows="8" dir="'+ui('rtl','ltr')+'"></textarea>'+
    '<button type="button" id="copy-preview" class="primary" data-action="copy-order-prompt">'+ui('העתקת רשימה','Copy list')+'</button><p id="order-copy-status" role="status"></p>');
  $('#assistant-options').hidden=true;
  $('#order-prompt-text').value=shoppingList(store,items,cachedProduct);
  $('#include-town').addEventListener('change',()=>updatePreview(true));
}
function updatePreview(assistant){
  const {store,items}=orderPreview;
  $('#assistant-mode').setAttribute('aria-pressed',String(assistant));
  $('#assistant-options').hidden=!assistant;
  $('#order-copy-status').textContent='';
  $('#preview-label').textContent=assistant?ui('תצוגה מקדימה לעוזר','Assistant preview'):ui('מוצרים וכמויות','Items and quantities');
  $('#copy-preview').textContent=assistant?ui('העתקת הנחיות','Copy instructions'):ui('העתקת רשימה','Copy list');
  $('#order-prompt-text').value=assistant?orderPrompt(store,$('#include-town').checked?area.city:'',items,cachedProduct):shoppingList(store,items,cachedProduct);
}
async function copyOrderPrompt() {
  const field=$('#order-prompt-text'), status=$('#order-copy-status');
  if(!field||!status)return;
  try{
    await navigator.clipboard.writeText(field.value);
    status.textContent=ui('הטקסט הועתק','Copied to clipboard');
  }catch{
    field.focus();field.select();
    status.textContent=ui('הטקסט סומן. בחרו ״העתקה״ בתפריט או לחצו Ctrl+C או ⌘C.','Text selected. Choose Copy from the menu or press Ctrl+C or ⌘C.');
  }
}
function showBasketDialog(open=true){showDialog('basket',ui('הסל שלי · ','My basket · ')+basketQuantityLabel(),basketContent(),open);}
let variantReturn,productOrigin;
function restoreVariants(){
  const state=variantReturn;
  if(!state||currentDialog!=='product'||!activeChoices)return false;
  variantReturn=null;
  showChoices(activeChoices,false);
  const dialog=$('#dialog');
  dialog.querySelectorAll('.variant-more').forEach((el,i)=>{el.open=state.expanded[i]||false;});
  const row=[...dialog.querySelectorAll('.variant-info')].find(el=>el.dataset.id===state.id);
  if(row){
    const section=row.closest('details');
    if(section)section.open=true;
    row.focus({preventScroll:true});
    dialog.scrollTop=state.top;
    row.scrollIntoView({block:'nearest'});
  }
  return true;
}
function showProduct(id,open=true){
  const dialog=$('#dialog');
  if(open){
    variantReturn=currentDialog==='variants'?{id,top:dialog.scrollTop,expanded:[...dialog.querySelectorAll('.variant-more')].map(el=>el.open)}:null;
    productOrigin=variantReturn?null:document.activeElement;
  }
  const scroll=open?0:$('#dialog .product-body')?.scrollTop;
  const expanded=open?[]:[...dialog.querySelectorAll('.product-body details')].map(el=>el.open);
  const focus=open?-1:[...dialog.querySelectorAll('button,summary,a')].indexOf(document.activeElement);
  openProductId=id;
  if(!readyArea()&&rangeIndexReady&&!rangeFor(id))void requestRange(id);
  const p=cachedProduct(id), button=basket[id]?stepper(id,basket[id],p.name):'<button class="primary" data-action="add" data-id="'+escapeHtml(id)+'">'+icon('plus')+ui(' הוספה לסל',' Add to basket')+'</button>';
  let details=p.unit==='kg'?'<dt>'+ui('אופן השוואה','How prices are compared')+'</dt><dd>'+ui('מחיר לק״ג לפי סוג הפרי או הירק וקוד המוצר שפרסמה הרשת.','Price per kg for the same produce variety, using each retailer’s product code.')+'</dd>':'<dt>'+ui('ברקוד','Barcode')+'</dt><dd><bdi>'+escapeHtml(id)+'</bdi></dd>';
  if(p.previousDate)details+='<dt>'+ui('פרטים קודמים מיום','Previous listing from')+'</dt><dd>'+escapeHtml(dateFmt(p.previousDate))+'</dd>';
  const fields=[
    [ui('מותג','Brand'),displayBrand(p)],
    [ui('יצרן מדווח','Reported manufacturer'),p.unit==='kg'?'':reportedMaker(p)||ui('לא אומת','Unverified')],
    [ui('יבואן מדווח','Reported importer'),reportedImporter(p)],
    [p.unit==='kg'?ui('יחידת תמחור','Pricing unit'):ui('גודל אריזה','Pack size'),packLabel(p)],
    [ui('קטגוריה','Department'),localizedDepartment(departmentLabel(p))],
    [ui('שם נוסף במחירון','Additional listing'),p.fullName&&p.fullName!==p.alias&&(p.alias||skuInfo(id))?displayName(p.fullName):''],
    [ui('שם בקטלוג','Catalog label'),p.alias||(p.fullName&&p.fullName!==p.name)||skuInfo(id)?displayName(p.name):'']
  ];
  for(const [label,value] of fields)if(value)details+='<dt>'+label+'</dt><dd>'+escapeHtml(value)+'</dd>';
  if(skuInfo(id)?.warning)details+='<dt>'+ui('שימו לב','Please check')+'</dt><dd>'+detailsLine(p)+'</dd>';
  const back=variantReturn?'<button class="back-choices" data-action="back-choices">'+ui('חזרה לאפשרויות','Back to options')+'</button>':'';
  const size=skuInfo(id)?.he.startsWith('ביצי')?'':packLabel(p);
  const overview='<div class="product-overview"><span class="variant-art">'+productImage(p)+'</span><div>'+
    brandMarkup(p)+(size?'<strong>'+escapeHtml(size)+'</strong>':'')+'<div class="estimated-range">'+rangeLabel(id)+'</div></div></div>';
  const illustrations='<a class="illustration-link" target="_blank" rel="noopener noreferrer" href="'+ui('/','/en/')+'photo-credits/?from=product'+(off?.credit(p)||'')+'">'+ui('תמונות ואיורי מוצרים (לשונית חדשה)','Product images and illustrations (new tab)')+'</a>';
  const technical='<details><summary>'+ui('פרטי מוצר וברקוד','Product details and barcode')+'</summary><dl class="detail-grid">'+details+'</dl>'+illustrations+'</details>';
  const proof=readyArea()?'':'<details><summary>'+ui('מקורות המחיר הארצי','National price sources')+'</summary>'+estimateDetails(id)+reportPriceLink()+'</details>';
  const warning=skuInfo(id)?.warning?'<p>'+escapeHtml(detailsLine(p))+'</p>':'';
  showDialog('product',productTitle(p),'<div class="product-body">'+back+overview+warning+priceCeiling(p,true)+quoteDetails(p)+technical+proof+
    '</div><div class="product-footer"><div class="dialog-action">'+button+'</div></div>',open);
  loadVisuals($('#dialog-content'));
  dialog.querySelectorAll('.product-body details').forEach((el,i)=>{el.open=expanded[i]||false;});
  const body=$('#dialog .product-body');
  if(body)body.scrollTop=scroll||0;
  if(open){
    dialog.scrollTop=0;
    if(variantReturn)$('#dialog .back-choices').focus({preventScroll:true});
  }else if(focus>=0)dialog.querySelectorAll('button,summary,a')[focus]?.focus({preventScroll:true});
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
  $('#use-town').hidden=true;
}
function locationProblem(message,field){
  showLocationNote(message);
  $('#use-town').hidden=selectedPlaceType()==='city';
  field.setAttribute('aria-describedby','area-error');
  field.focus();
}
function selectedPlaceType(){return $('#place-type').value || 'city';}
function selectedChannel(){return $('input[name="shop-mode"]:checked')?.value;}
function hasSelectedAddress(){
  return draftPlace?.kind==='address' && validGeoPoint(draftPlace.lat,draftPlace.lon);
}
function updatePlaceInputs(){
  const kind=selectedPlaceType();refreshSimpleLocation(kind);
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
  $('#remember-note').hidden=kind==='city'||$('#remember-precise').checked;
  $('#area-options').hidden=selectedChannel()==='online';
  if(selectedChannel())$('#mode-error').hidden=true;
  if($('#city').value.trim()||$('#city-field').hidden)$('#city-error').hidden=true;
  $('#city-label').textContent=cityOptional?ui('עיר או יישוב (רשות)','City or town (optional)'):ui('עיר או יישוב','City or town');
  $('#detail-fields').hidden=!textual||selectedAddress;
  $('#house-field').hidden=kind!=='address';
  $('#full-address-field').hidden=!oneLine||selectedAddress;$('#separate-address').hidden=kind!=='address'||selectedAddress;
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

let storePriceCoverage=new Map(), storeMap=null, storeMapRevision=0, localDirectoryPromise, mapPriceRows=new Map(), currentPhysical=null, rankWeight=100, comparisonOrigin=null;
function removeStoreMap(){
  dismissBranch();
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
function comparisonMapMarkup(){return ''}
function renderNearbyStores(){
 const panel=$('#nearby-store-map');
 if(!area.city&&!physicalPoint()){
  panel.innerHTML='<button class="primary" type="button" data-action="area">'+icon('map-pin')+ui('בחירת אזור או שימוש במיקום שלי','Choose area or use my location')+'</button>';
  return;
 }
 panel.replaceChildren();
 const host=document.createElement('div');host.className='atlas-host';panel.append(host);
 mountAtlas(host,validAtlas());
}
function storeMapContent(withPrices){
  const tiles='<small class="map-privacy">'+ui('מפת רחובות · אזור המפה וכתובת ה-IP נשלחים ל-OpenFreeMap','Street map · OpenFreeMap receives the map area and your IP')+'</small>';
  const radius=area.physicalScope==='radius'?(area.radiusKm||5):5;
  const place=[localizedPlaceLabel(area.locationType,area.locationLabel),displayCity(area.city)].filter(Boolean).join(', ');
  const label=ui('חיפוש חנות, רשת או רחוב','Search by store, chain or street');
  return '<button class="nearby-area" type="button" data-action="area">'+icon('map-pin')+'<bdi>'+escapeHtml(place)+'</bdi> · '+radius+ui(' ק״מ',' km')+icon('chevron-down')+'</button>'+
    '<label class="nearby-filter">'+icon('search')+'<input id="nearby-map-search" type="search" dir="auto" aria-label="'+label+'" placeholder="'+label+'" aria-controls="nearby-map-list nearby-map-canvas"></label>'+
    '<div class="nearby-toolbar"><span id="nearby-map-count" role="status"></span><div class="nearby-switch">'+
    '<button type="button" id="show-nearby-list" aria-pressed="true" aria-controls="nearby-map-list">'+ui('רשימה','List')+'</button>'+
    '<button type="button" id="show-nearby-map" aria-pressed="false" aria-controls="nearby-map-pane" disabled>'+ui('מפה','Map')+'</button></div></div>'+
    '<div id="nearby-map-status" role="status"></div><button class="secondary" type="button" id="reset-nearby" hidden>'+ui('איפוס החיפוש','Clear search')+'</button>'+
    '<div id="nearby-map-list" tabindex="-1"></div><div id="nearby-map-pane" hidden>'+
    '<button type="button" id="skip-nearby">'+ui('דילוג לרשימה','Skip to list')+'</button>'+tiles+
    '<div id="nearby-map-canvas" hidden aria-label="'+ui('מפת חנויות','Store map')+'"></div></div>';
}
function addStoreTiles(){attachRoads(storeMap)}
function bindNearby({origin,data,target,status,list,stillOpen,partial,atlas,range}){
  const input=$('#nearby-map-search'),count=$('#nearby-map-count'),clear=$('#reset-nearby');
  const pane=$('#nearby-map-pane'),toMap=$('#show-nearby-map'),toList=$('#show-nearby-list');
  const missing=list.querySelector('details');
  const rows=[...list.querySelectorAll('li')];
  const stores=[...data.mapped,...data.unmapped];
  const index=rows.length?stores.map(storeSearchText):[];
  let filtered=[],selected=null,loading=false,markers=[],layer,total=0;
  function updateCount(){
    count.textContent=pane.hidden?total+ui(' תוצאות',' results'):
      filtered.length+ui(' במפה מתוך ',' mapped of ')+total;
  }
  function select(store){
    selected=store;
    for(const row of rows)row.classList.toggle('selected-store',row.dataset.storeId===store?.id);
  }
  function listView(focus){
    pane.hidden=true;list.hidden=false;
    updateCount();
    toList.setAttribute('aria-pressed','true');toMap.setAttribute('aria-pressed','false');
    if(selected)list.querySelector('.selected-store')?.focus();
    else if(focus)list.focus({preventScroll:true});
    if(!selected&&activeView==='nearby'&&input.getBoundingClientRect().top<78)input.scrollIntoView({block:'center',behavior:'instant'});
  }
  function focusMarker(i){
    for(const [j,marker] of markers.entries())marker.getElement().tabIndex=i===j?0:-1;
    markers[i]?.getElement().focus();
  }
  function draw(){
    const L=window.L,map=storeMap;
    const refocus=target.contains(document.activeElement)&&document.activeElement.classList.contains('store-price-marker');
    layer.clearLayers();markers=[];
    const offers=filtered.filter(s=>s.offerRow);
    const groups=groupStorePins(filtered.filter(s=>!s.offerRow),s=>map.project([s.lat,s.lon]))
      .map(group=>({group,dx:0,dy:0,width:atlas?26:34})).concat(offerPinLayout(map,origin,offers));
    target.classList.toggle('has-atlas-prices',!!atlas);

    for(const {group,width,...offset} of groups){
      const s=group[0],cluster=group.length>1;
      const approximate=s.locationPrecision==='approximate';
      const grade=s.offerRow?s.priceStatus:atlas?'other':'nearby';
      const label=group.length+(grade==='full'?ui(' סלים מלאים',' full baskets'):grade==='partial'?ui(' סלים חלקיים',' partial baskets'):ui(' חנויות',' stores'));
      const pin=cluster?group.length:s.offerRow?(s.offerRow.complete?money(s.offerRow.totalAgorot):(s.offerRow.matched+'/'+(s.offerRow.matched+s.offerRow.missing.length))):approximate?'≈':'•';
      const title=cluster?label:s.offerRow?atlasPrice(s):[storeMapName(s),approximate?approximateStoreLabel():''].filter(Boolean).join(' · ');
      if(s.offerRow){
        const color=s.offerRow.complete?'#086744':'#a44707';
        const start=L.latLng(s.lat,s.lon),end=map.containerPointToLatLng(map.latLngToContainerPoint(start).add([offset.dx,offset.dy]));
        L.polyline([start,end],{interactive:false,color,weight:2,opacity:1}).addTo(layer);
        L.circleMarker(start,{interactive:false,color:'white',fillColor:color,fillOpacity:1,weight:1.5,radius:5}).addTo(layer);
      }
      const icon=L.divIcon({className:'store-price-marker marker-'+grade+(cluster?' pin-group':''),html:'<span>'+escapeHtml(String(pin))+'</span>',iconSize:[width,32],iconAnchor:[width/2-offset.dx,16-offset.dy],popupAnchor:[offset.dx,offset.dy-14]});
      const marker=L.marker([s.lat,s.lon],{icon,title,zIndexOffset:s.offerRow?2000:0}).addTo(layer);
      const node=marker.getElement();node.dataset.grade=grade;
      node.dataset.stores=JSON.stringify(group.map(s=>s.id));
      labelStoreMarker(node,title,...(cluster?[ui('בחירת סניף','Choose a store')]:[displayName(s.address),displayCity(s.city)]));
      node.tabIndex=markers.length?-1:0;
      const position=markers.length;
      markers.push(marker);
      const canSplit=cluster&&!s.offerRow&&map.getZoom()<map.getMaxZoom()&&group.some(member=>member.lat!==s.lat||member.lon!==s.lon);
      if(canSplit)marker.on('click',()=>map.setView(marker.getLatLng(),map.getZoom()+2,{animate:false}));
      else marker.on('click',()=>openBranch(group,node,select));
      node.addEventListener('focus',()=>{
        for(const other of markers)other.getElement().tabIndex=other===marker?0:-1;
      });
      node.addEventListener('keydown',event=>{
        const key=event.key;
        if(!['ArrowUp','ArrowLeft','ArrowDown','ArrowRight','Enter',' ','+','=','-','Escape'].includes(key))return;
        event.preventDefault();event.stopPropagation();
        if(key==='Escape')map.closePopup();
        else if(key==='Enter'||key===' ')marker.fire('click',{latlng:marker.getLatLng()});
        else if(['+','=','-'].includes(key))map.setView(marker.getLatLng(),map.getZoom()+(key==='-'?-1:1),{animate:false});
        else focusMarker((position+markers.length+(['ArrowUp','ArrowLeft'].includes(key)?-1:1))%markers.length);
      });
    }
    if(refocus&&markers.length)focusMarker(0);
  }
  async function mapView(reveal=false){
    if(!origin)return;
    pane.hidden=false;list.hidden=true;
    updateCount();
    toList.setAttribute('aria-pressed','false');toMap.setAttribute('aria-pressed','true');
    target.hidden=false;
    // Reframe only when opening Nearby. Filtering and switching comparison
    // results must not move the user's scroll position while tiles arrive.
    if(reveal&&activeView==='nearby'&&$('#dock-nearby').getClientRects().length){
      target.scrollIntoView({block:'nearest',behavior:'instant'});
    }
    if(loading)return;
    if(!storeMap){
      loading=true;
      try{
        await loadLeaflet();
        if(!stillOpen()||pane.hidden)return;
        const L=window.L;
        storeMap=L.map(target,{minZoom:5,maxZoom:19,scrollWheelZoom:false,keyboard:false,zoomSnap:.25,zoomAnimation:false,fadeAnimation:false}).setView([origin.lat,origin.lon],13);
        addStoreTiles(L);
        layer=L.layerGroup().addTo(storeMap);
        const dotPane=storeMap.createPane('origin-dot');
        dotPane.style.zIndex=620;dotPane.style.pointerEvents='none';
        L.circleMarker([origin.lat,origin.lon],{pane:'origin-dot',interactive:false,radius:8,color:'white',weight:3,fillColor:'#1868d8',fillOpacity:1}).addTo(storeMap);
        L.circleMarker([origin.lat,origin.lon],{radius:7,color:'#2563eb',fillOpacity:1}).bindPopup(ui('נקודת החיפוש','Search location')).addTo(storeMap);
        target.querySelectorAll('.leaflet-control-zoom a').forEach(a=>a.tabIndex=-1);
      }catch{
        if(stillOpen()){
          listView(true);
          status.hidden=false;
          status.textContent=rows.length?ui('המפה אינה זמינה כרגע. הרשימה זמינה.','Map unavailable. You can still use the list.'):ui('המפה אינה זמינה כרגע','Map unavailable.');
        }
        return;
      }finally{loading=false;}
    }
    storeMap.off('moveend',draw);
    storeMap.invalidateSize({pan:false});
    if(selected)storeMap.setView([selected.lat,selected.lon],18,{animate:false});
    else if(!input.value.trim()&&atlas&&filtered.some(s=>s.offerRow)){
      const coords=filtered.filter(s=>s.offerRow).map(s=>[s.lat,s.lon]);
      storeMap.fitBounds(window.L.latLngBounds([...coords,[origin.lat,origin.lon]]),{padding:[45,30],maxZoom:16,animate:false});
    }
    else if(!filtered.length||!input.value.trim())storeMap.fitBounds(window.L.latLng(origin.lat,origin.lon).toBounds(range*2000),{padding:[5,5],maxZoom:16,animate:false});

    else storeMap.fitBounds(window.L.latLngBounds(filtered.map(s=>[s.lat,s.lon])),{padding:[28,28],maxZoom:16,animate:false});
    storeMap.on('moveend',draw);
    draw();
    if(selected&&!input.matches(':focus')){
      const i=markers.findIndex(m=>JSON.parse(m.getElement().dataset.stores).includes(selected.id));
      if(i>=0)focusMarker(i);
    }
  }
  function filter(){
    storeMap?.closePopup();
    const query=input.value.trim().toLowerCase().replace(/\s+/g,' ');
    rows.forEach((row,i)=>row.hidden=!index[i].includes(query));
    filtered=rows.length?data.mapped.filter((_,i)=>!rows[i].hidden):data.mapped;
    const unlocated=rows.slice(data.mapped.length).filter(row=>!row.hidden).length;
    if(missing){
      missing.hidden=!unlocated;
      missing.open=!!query&&!!unlocated;
      missing.querySelector('summary').textContent=ui('בלי נקודה מאומתת','Without verified coordinates')+' ('+unlocated+')';
    }
    if(selected&&!filtered.includes(selected))select(null);
    total=filtered.length+unlocated;
    toMap.disabled=!origin||(!filtered.length&&!!query);
    clear.hidden=!query||!!total;
    updateCount();
    const distance=area.position?ui('מרחק אווירי מהנקודה שנבחרה','Straight-line distance from your point'):ui('מרחק אווירי מנקודת ייחוס משוערת ביישוב','Straight-line distance from the approximate town center');
    status.textContent=[!total?ui('לא נמצאו חנויות. נסו שם אחר או שנו אזור.','No stores found. Try a different name or area.'):
      !filtered.length?ui('לחנויות אלו אין נקודה מאומתת במפה.','These stores have no verified map point.'):distance,
      partial?ui('כיסוי חלקי','Partial coverage'):''].filter(Boolean).join(' · ');
    if(!origin||!filtered.length&&query)listView(false);
    else if(!pane.hidden)void mapView();
  }
  const byId=new Map(stores.map(s=>[s.id,s]));
  list.addEventListener('click',event=>{
    const row=event.target.closest('li[data-store-id]'),store=byId.get(row?.dataset.storeId);
    if(!store)return;
    if(event.target.closest('.find-pin')){select(store);void mapView(true);return;}
    openBranch([store],row.querySelector('[data-branch-open]'),select);
  });
  input.addEventListener('input',filter);
  clear.addEventListener('click',()=>{input.value='';filter();input.focus();});
  toList.addEventListener('click',()=>listView(false));
  toMap.addEventListener('click',()=>void mapView(true));
  $('#skip-nearby').addEventListener('click',()=>listView(true));
  target.closest('.atlas-host').querySelector('.atlas-focus')?.addEventListener('click',()=>{input.value='';select(null);filter();if(pane.hidden)void mapView()});
  filter();if(origin)void mapView(true);
}
async function showStoresMap(){if(activeView==='nearby')renderNearbyStores()}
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
    attachRoads(locationMap);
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
    locationProblem(ui('אינדקס היישובים אינו זמין. אפשר להזין עיר, רחוב ומספר בית בנפרד.','The town index is unavailable. Enter the town, street and house number separately.'),input);return;
  }
  const parsed=parseFullAddress(typed,names);
  if(!parsed){
    locationProblem(ui('הזינו רחוב, מספר בית ויישוב או השתמשו בשדות הנפרדים.','Enter a street, house number and town or use separate fields.'),input);return;
  }
  $('#city').value=displayCity(parsed.city);
  $('#place-query').value=parsed.street;
  $('#house-number').value=parsed.number;
  await lookupPlace();
}
async function lookupPlace(useRegister=false){
  const kind=selectedPlaceType(),typedCity=$('#city').value.trim(),query=$('#place-query').value.trim(),number=$('#house-number').value.trim();
  if(!typedCity||!query||(kind==='address'&&!number)){
    locationProblem(ui('יש להזין יישוב, ','Enter a town and ')+(kind==='neighborhood'?ui('שם שכונה או אזור.','the neighborhood or area name.'):kind==='address'?ui('רחוב ומספר בית.','the street and house number.'):ui('ושם רחוב.','the street name.')),$(!typedCity?'#city':!query?'#place-query':'#house-number'));return;
  }
  const oneLine=kind==='address'&&!separateAddress;
  const input=$(oneLine?'#full-address':'#place-query');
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
    if(oneLine&&!useRegister&&matches.length===1&&matches[0].rank===4){
      chooseMatch(0);return;
    }
    const hints=kind==='address'?addressPointHints(placeCandidates):[];
    $('#place-results').innerHTML=placeCandidates.map((p,i)=>'<button type="button" class="place-match" data-action="pick-place" data-index="'+i+'">'+icon('map-pin')+'<span>'+escapeHtml(displayName(p.label))+' · '+escapeHtml(displayCity(p.city))+(hints[i]?'<br><small>'+escapeHtml(hints[i])+'</small>':'')+'</span>'+icon('arrow-left')+'</button>').join('');
    if(matches.length)showLocationNote(ui('בחרו את ההתאמה הרצויה.','Choose a matching location.'));
    else locationProblem(ui('לא נמצאה התאמה. בדקו את האיות או בחרו יישוב בלבד.','No match. Check the spelling or use a town only.'),input);
    if(matches.length)$('#place-results').scrollIntoView({block:'nearest'});
  }catch{if(liveLocationForm(status,rev))locationProblem(ui('מקור החיפוש אינו זמין. נסו שוב או בחרו יישוב בלבד.','The location source is unavailable. Try again or use a town only.'),input);}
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
  const welcome=firstSetup?'<p class="hint">'+ui('שיקשוק שומרת את הסל וההעדפות בדפדפן הזה.','ChicShuk stores your basket and preferences in this browser.')+' <a href="'+ui('/privacy/','/en/privacy/')+'" target="_blank" rel="noopener noreferrer">'+ui('פרטיות ואחסון','Privacy and storage')+'</a></p>':'';
  const content='<form id="city-form" novalidate><fieldset class="mode-choice" aria-describedby="mode-error"><legend>'+ui('מה להשוות?','Compare prices at')+'</legend><div class="mode-options">'+choices+'</div><p id="mode-error" class="field-error" role="alert" hidden>'+ui('בחרו סניפים, אונליין או גם וגם.','Choose stores, online or both.')+'</p></fieldset>'+
    '<div class="location-section"><div class="chosen-address" id="chosen-address-card" hidden>'+icon('map-pin')+'<bdi id="chosen-address-label"></bdi><button type="button" id="change-address" class="secondary" data-action="edit-address">'+ui('שינוי כתובת','Change address')+'</button></div>'+
    '<div id="location-editor"><label class="field-title" for="place-type">'+ui('איפה להשוות?','Where to compare')+'</label><div class="loc-method"><div class="loc-select">'+icon('map-pin')+'<select id="place-type" aria-label="'+ui('דרך בחירת האזור','Location selection method')+'">'+options+'</select></div><button type="button" class="gps-choice" data-action="gps" aria-label="'+ui('שימוש במיקום הנוכחי','Use current location')+'">'+icon('locate')+' GPS</button></div>'+
    '<div id="full-address-field" class="dialog-field" hidden><label for="full-address">'+ui('רחוב, מספר בית ויישוב','Street, house number and town')+'</label><input id="full-address" dir="auto" maxlength="180" autocomplete="off" enterkeyhint="search" placeholder="'+ui('למשל, מרמורק 10, תל אביב','e.g. 10 Marmorek, Tel Aviv')+'"><button class="secondary wide" type="button" data-action="search-full-address">'+icon('search')+ui(' חיפוש כתובת',' Find address')+'</button></div>'+
    '<button type="button" id="separate-address" aria-controls="city-field address-parts" hidden></button>'+
    '<div id="city-field" class="dialog-field"><label id="city-label" for="city">'+ui('עיר או יישוב','City or town')+'</label><input id="city" dir="auto" required aria-describedby="city-error" list="cities" autocomplete="off" maxlength="80" value="'+escapeHtml(displayCity(area.city))+'" placeholder="'+ui('למשל, רמת גן','e.g. Ramat Gan')+'"><datalist id="cities">'+cityOptions(cities)+'</datalist><p id="city-error" class="field-error" role="alert" hidden>'+ui('הזינו שם עיר או יישוב.','Enter a city or town.')+'</p></div>'+
    '<div id="detail-fields" hidden><div id="address-parts"><div class="place-search-fields"><div class="dialog-field"><label id="place-query-label" for="place-query">'+ui('שם הרחוב','Street name')+'</label><input id="place-query" dir="auto" maxlength="100" autocomplete="off" value="'+escapeHtml(displayName(draftPlace?.query))+'"></div>'+
    '<div class="dialog-field" id="house-field"><label for="house-number">'+ui('מספר בית','House number')+'</label><input id="house-number" maxlength="10" autocomplete="off" value="'+escapeHtml(draftPlace?.number)+'" placeholder="'+ui('למשל 12א','e.g. 12')+'"></div></div>'+
    '<button class="secondary wide" type="button" data-action="search-place">'+icon('search')+ui(' איתור במפה',' Find location')+'</button></div><div id="place-results" aria-live="polite"></div><div id="official-search" hidden><p class="hint">'+ui('לחיצה תשלח את היישוב, הרחוב ומספר הבית למרשם הכתובות דרך גרסאות לעם.','This sends the town, street and house number to the address registry through Girsot La’am.')+'</p><button type="button" class="secondary wide" data-action="search-register">'+ui('חיפוש נוסף במרשם הכתובות','Search the address registry')+'</button></div>'+
    '<p class="hint" id="street-accuracy" hidden>'+ui('המיקום ברחוב או בשכונה משוער.','Street and neighborhood locations are approximate.')+'</p><p class="hint place-credit">'+ui('נתוני ','Map data ')+'<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> · <a href="/data/places/NOTICE.txt" target="_blank" rel="noopener noreferrer">'+ui('מקורות ורישיון','Sources and license')+'</a></p></div>'+
    '<div id="pin-fields" hidden><p class="hint">'+ui('לחצו במפה לסימון נקודה. טעינת רקע הרחובות של OpenFreeMap עשויה לחשוף את אזור המפה ואת כתובת ה-IP לספק. אפשר להזין קואורדינטות במקום.','Tap the map to select a point. Loading OpenFreeMap street tiles may disclose the map area and IP address to the provider. You can enter coordinates instead.')+'</p><div id="point-map" aria-label="'+ui('מפה לבחירת נקודה','Map for selecting a point')+'" tabindex="0"></div><details class="pin-entry" id="pin-entry"><summary>'+ui('הזנת קואורדינטות','Enter coordinates')+'</summary><label for="pin-coordinates">'+ui('קו רוחב, קו אורך','Latitude, longitude')+'</label><input id="pin-coordinates" dir="ltr" placeholder="32.07090, 34.78330"><button type="button" class="secondary" data-action="pin-coordinates">'+ui('בחירת הנקודה','Select this point')+'</button></details></div>'+
    '<button class="secondary" id="cancel-address-edit" type="button" data-action="cancel-address-edit" hidden>'+ui('ביטול שינוי הכתובת','Cancel address change')+'</button></div>'+
    '<div id="pick-confirm" class="picked-place" hidden>'+icon('map-pin')+'<span id="selection-info"></span></div>'+
    '<p id="area-error" class="dialog-status" role="status" aria-live="polite"></p><a id="geo-new-tab" href="'+sameSite+'" target="_blank" rel="noopener noreferrer" hidden>'+ui('פתיחת האתר בלשונית דפדפן נפרדת ↗','Open the site in a separate browser tab ↗')+'</a>'+
    '<button id="use-town" class="secondary" type="button" hidden>'+ui('בחירת יישוב בלבד','Use town only')+'</button>'+
    '<details id="area-options"><summary>'+ui('אפשרויות נוספות','More options')+'</summary><div class="scope-row">'+
    '<div class="physical-scope" id="physical-scope-field"><label for="physical-scope">'+ui('אילו סניפים לבדוק?','Which stores should we check?')+'</label><select id="physical-scope" aria-describedby="physical-scope-note">'+scopeOptions+'</select></div>'+
    '<div id="radius-settings" class="radius-controls" hidden><label for="radius">'+ui('רדיוס אווירי','Radius')+'</label><select id="radius">'+radiusOptions+'</select></div></div><p class="hint" id="physical-scope-note"></p>'+
    '</details><p class="hint" id="delivery-scope" hidden></p>'+
    '<label id="location-privacy" class="hint"><input id="remember-precise" type="checkbox" '+(area.rememberPrecise?'checked':'')+'> '+ui('לזכור מיקום מדויק במכשיר זה לביקור הבא','Remember exact location on this device for future visits')+'</label>'+
    '<small id="remember-note">'+ui('בביקור הבא נזכור רק את היישוב ואת סוג ההשוואה.','Next visit, we’ll only remember your town and how you shop.')+'</small>'+
    '<div class="location-disclosure"><span>'+ui('מיקום מדויק הוא רשות. שיקשוק מקבלת את האזור והסל דרך Cloudflare. לספקי המחירים נשלחים מזהי מוצרים וסניפים או יישוב. פתיחת מפה משתפת אזור וכתובת IP עם OpenFreeMap.','Exact location is optional. ChicShuk receives your area and basket via Cloudflare. Price providers receive product and store IDs or a town. Opening a map shares its area and your IP with OpenFreeMap.')+'</span> <a href="'+ui('/privacy/','/en/privacy/')+'" target="_blank" rel="noopener noreferrer">'+ui('פרטיות','Privacy')+'</a> · <a href="'+ui('/accessibility/','/en/accessibility/')+'" target="_blank" rel="noopener noreferrer">'+ui('נגישות','Accessibility')+'</a></div></div>'+
    '<button type="submit" class="primary wide">'+(comparisonOpen?ui('השוואת הסל','Compare basket'):ui('שמירת העדפות','Save preferences'))+' '+icon('arrow-left')+'</button></form>'+welcome;
  showDialog('area',ui('איפה להשוות?','Where to compare?'),content);
  if(firstSetup){
    $('#dialog-content .dialog-header').insertAdjacentHTML?.('beforeend',languageLink);
  }
  const form=$('#city-form');simpleLocation(form);
  $('#use-town').addEventListener('click',()=>{
    setPlaceType('city');void refreshSettlement();$('#city').focus();
  });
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
    if(!modeLabels[mode]){
      $('#mode-error').hidden=false;
      $('input[name="shop-mode"]').focus();return;
    }
    if(kind==='address'&&!draftPlace&&$('#full-address').value.trim()){
      await lookupFullAddress();return;
    }
    if(kind==='address'&&!draftPlace&&!separateAddress){
      locationProblem(ui('הזינו כתובת מלאה או בחרו הזנה בשדות נפרדים.','Enter a full address or choose separate fields.'),$('#full-address'));return;
    }
    const revision=placeRevision;
    const city=canonicalCity(typedCity);
    if(!liveLocationForm(form,revision)||typedCity!==$('#city').value.trim()||kind!==selectedPlaceType()||mode!==selectedChannel())return;
    if(!city&&!['gps','pin'].includes(kind)){$('#city-error').hidden=false;$('#city').focus();return;}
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
function changeArea(next){atlasLast=null;atlasRadius=null;
  area=next;localFailure=false;storePriceCoverage=new Map();firstSetup=false;void refreshGuide();
  save(areaKey,area);
  $('#dialog').close();removeMap();renderCatalog();renderBasket();
  if(comparisonOpen)startComparison(false,savedComparison);
  if(activeView==='nearby')renderNearbyStores();
}
function requestPosition(){
  addressBeforeEditing=null;setPlaceType('gps');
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
    '<dl class="storage-summary"><dt>'+ui('סל במכשיר','Basket on device')+'</dt><dd>'+escapeHtml(syncLabel()||ui('ריק','Empty'))+'</dd>'+
    '<dt>'+ui('מיקום מדויק','Precise location')+'</dt><dd>'+(readSaved(areaKey,{})?.position?ui('שמור במכשיר','On this device'):
      area.position?ui('לביקור הזה בלבד','This visit only'):ui('לא נשמר','Not stored'))+'</dd></dl>'+
    (area.position||readSaved(areaKey,{})?.position?'<button type="button" class="secondary wide" data-action="forget-location">'+ui('מחיקת מיקום מדויק ושימוש ביישוב בלבד','Forget precise location and use town only')+'</button>':'')+
    '<p>'+ui('ניקוי המכשיר מסיר את הסל המקומי, הטיוטה והעדפות המיקום. הסלים בחשבון נשארים. מחיקת החשבון היא פעולה נפרדת.','Clearing shopping data removes the local basket, draft and location settings. Account baskets remain. Deleting the account is separate.')+'</p>'+
    '<a href="'+ui('/privacy/','/en/privacy/')+'">'+ui('מדיניות פרטיות','Privacy policy')+'</a>');
}
function forgetLocation(){
  const next={city:area.city,mode:area.mode,physicalScope:'city'};
  atlasLast=null;atlasRadius=null;removeStoreMap();removeMap();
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
    const hasCity=(list=[])=>Boolean(selected)&&list.some(city=>cityKey(city)===selected);
    const row=s=>{
      const matches=hasCity(s.cities), priced=hasCity(s.pricebookCities);
      const localFee=Object.entries(s.cityFees||{}).find(([city])=>cityKey(city)===selected)?.[1];
      const recent=recentDeliveryReview(s.deliveryTermsCheckedAt);
      const fee=recent?(Number.isSafeInteger(localFee)?localFee:s.publishedDeliveryFeeAgorot):null;
      const minimum=recent?s.publishedMinimumAgorot:null;
      const feeTitle=Number.isSafeInteger(localFee)?ui('משלוח ליישוב','Town delivery'):ui('משלוח כללי','Standard delivery');
      const costs=[
        Number.isSafeInteger(fee)?feeTitle+' '+money(fee):'',
        minimum===0?ui('ללא מינימום','No minimum'):Number.isSafeInteger(minimum)?ui('מינימום ','Minimum ')+money(minimum):''
      ].filter(Boolean);
      const coverage=!selected?ui('בדקו כתובת','Check address'):matches?ui('כיסוי קודם ביישוב','Previously served town'):ui('כיסוי לא אומת','Coverage unverified');
      const book=priced?ui('מחירון ליישוב ייבדק שוב בהשוואה','Town pricebook checked again during comparison'):ui('אין מחירון מאומת ליישוב','No verified pricebook for this town');
      const facts=[
        selected?book:'',
        s.coverageCheckedAt?ui('בדיקת כיסוי ','Coverage review ')+escapeHtml(s.coverageCheckedAt):'',
        s.deliveryTermsCheckedAt?ui('בדיקת תנאים ','Terms review ')+escapeHtml(s.deliveryTermsCheckedAt):''
      ].filter(Boolean);
      const links=[
        s.coverageUrl&&s.coverageUrl!==s.orderUrl?sourceLink(s.coverageUrl,ui('אזורי משלוח','Delivery areas')):'',
        s.deliveryTermsUrl&&![s.coverageUrl,s.orderUrl].includes(s.deliveryTermsUrl)?sourceLink(s.deliveryTermsUrl,ui('מקור התנאים','Terms source')):''
      ].filter(Boolean);
      return '<li class="directory-entry"><div class="directory-link"><h3>'+escapeHtml(displayName(s.name))+'</h3>'+sourceLink(s.orderUrl,ui('לאתר החנות','Store site'))+'</div>'+
        '<p>'+[coverage,...costs].join(' · ')+'</p>'+
        (facts.length||links.length?'<details><summary>'+ui('פרטים ומקורות','Details and sources')+'</summary><p class="hint">'+facts.join(' · ')+'</p>'+links.join(' · ')+'</details>':'')+'</li>';
    };
    const nearby=data.stores.filter(s=>hasCity(s.cities)),other=data.stores.filter(s=>!hasCity(s.cities));
    target.innerHTML=(nearby.length?'<h3>'+ui('כיסוי שתועד בעבר','Previously listed for your town')+'</h3><ul class="online-directory">'+nearby.map(row).join('')+'</ul>':'')+
      (other.length?'<h3>'+ui('אתרים לבדיקת כתובת','Check your address')+'</h3><ul class="online-directory">'+other.map(row).join('')+'</ul>':'')||
      ui('לא נמצאו אתרים להצגה','No store sites found');
  }catch{if(currentDialog==='online-directory'&&target.isConnected)target.textContent=ui('לא ניתן לטעון את הרשימה כרגע','The directory is unavailable right now');}
}
function about(){
  showDialog('about',ui('איך זה עובד?','How it works'),'<ol class="about-steps">'+
    '<li>'+ui('בוחרים יישוב וסניפים, באונליין או בשניהם.','Choose your town and shop in store, online or both.')+'</li>'+
    '<li>'+ui('מוסיפים מוצרים לסל. בוחרים מספר אריזות או משקל בקילוגרמים.','Add items to your basket by pack or kilogram.')+'</li>'+
    '<li>'+ui('משווים את הסל ופותחים תוצאה למחירים ולפריטים חסרים. בסניפים אפשר לבדוק גם פיצול בין שתי חנויות.','Compare your basket and open a result for prices and missing items. For in-store shopping you can also check a two-store split.')+'</li></ol>');
}
function dataSources(){
  const date=snapshotDates();
  const creditsLink='<a href="'+ui('/','/en/')+'photo-credits/#off">'+ui('תמונות ואיורי מוצרים','Product images and illustrations')+'</a>';
  const dataNotice=off&&!off.fixture?ui('נתוני המוצרים המסומנים מ־','Identified product data from ')+
    sourceLink('https://world.openfoodfacts.org/','Open Food Facts')+ui(' כפופים לרישיונות ',' are available under ')+
    sourceLink('https://opendatacommons.org/licenses/odbl/1-0/','ODbL 1.0')+' · '+
    sourceLink('https://opendatacommons.org/licenses/dbcl/1-0/','DbCL 1.0')+'. ':'';
  showDialog('sources',ui('מקורות הנתונים','Data sources'),
    '<p class="source-p">'+dataNotice+creditsLink+'</p>'+
    (date?'<p class="source-p">'+ui('תאריכי הקטלוג השמור ','Saved catalog dates ')+escapeHtml(date)+'</p>':'')+
    '<p>'+ui('המחירים מבוססים על פרסומי הרשתות, מאגר OVER וקטלוגי משלוחים. בפירוט כל תוצאה מוצגים מועדי המחירים והקישורים הזמינים.','Prices come from retailer publications, OVER and delivery catalogs. Open a result to see its price dates and available source links.')+'</p>'+
    '<p>'+ui('מחיר מדווח אינו מבטיח מלאי או מחיר בקופה. יש לאמת כתובת, מינימום ודמי משלוח מול החנות.','Reported prices do not guarantee stock or the checkout price. Confirm delivery address, minimum and fees with the store.')+'</p>'+
    '<p class="source-p">'+sourceLink('https://www.over.org.il/api',ui('תיעוד מאגר המחירים','Price database documentation'))+'</p>'+reportPriceLink());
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
  const title=savedComparison?(savedComparison.name||ui('סל שמור','Saved basket')):linked.name||ui('סל זמני','Temporary basket');
  const editAction=savedComparison?'saved-baskets':'basket-nav';
  return '<header class="comparison-head"><button aria-label="'+escapeHtml(title+' · '+items)+'" data-action="'+editAction+'">'+icon('basket')+'<bdi>'+escapeHtml(title)+'</bdi>'+icon('chevron-down')+'</button><button data-action="area">'+icon('map-pin')+'<bdi>'+escapeHtml(place||ui('אזור','Area'))+'</bdi>'+icon('chevron-down')+'</button></header>'+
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
  const comparable=showSavings(row)&&swapSummary(row,scope)?.saved>0;
  const store=row.store;
  const localSnapshot=store.dataMode==='snapshot';
  const lines=validItems(scope).map(([id,qty])=>{
    const p=cachedProduct(id), unit=store.prices?.[id], known=Number.isSafeInteger(unit)&&unit>0;
    const record = known && priceRecordUrl(store,id);
    const unitCell = record ? '<a class="unit-record" href="'+escapeHtml(record)+'" aria-label="'+escapeHtml(ui('פתיחת מקור המחיר של ','Open the price record for ')+displayName(p.name)+ui(' בסניף הזה',' at this branch'))+'" target="_blank" rel="noopener noreferrer">'+money(unit)+'</a>' : known ? '<bdi>'+money(unit)+'</bdi>' : ui('חסר מחיר','No price');
    const savedUnit=known&&(localSnapshot||store.priceModes?.[id]==='snapshot');
    const sourceDate=store.priceDates?.[id]||store.asOf;
    const origin=known&&(savedUnit||sourceDate)?'<small class="price-date">'+(savedUnit?ui('עותק שמור','Saved price'):ui('מחיר מדווח','Reported price'))+(sourceDate?' · '+dateFmt(sourceDate):'')+'</small>':'';
    const savings=comparable&&originalSku(id)&&store.selectedSkus?.[id]&&store.selectedSkus[id]!==originalSku(id)?(store.originalQuotes[id].amount-unit)*qty:null;
    return '<tr data-item="'+escapeHtml(originalSku(id)||id)+'" tabindex="-1"><td>'+escapeHtml(productTitle(p))+selectedPack(store,id,savings)+origin+'</td><td>'+qty+(weighedItem(id)?ui(' ק״ג',' kg'):'')+'</td><td>'+unitCell+(weighedItem(id)?ui(' לק״ג',' per kg'):'')+'</td><td>'+(known?money(qty*unit):'-')+'</td></tr>';
  }).join('');
  const source=sourceLink(store.sourceUrl || catalog.sourceUrl);
  const online=store.channel==='online';
  const recordMode=localSnapshot?ui(' · עותק שמור',' · saved prices'):store.dataMode==='mixed'?ui(' · חלק מהשורות מעותק שמור',' · some prices are from saved records'):'';
  const links=online?[sourceLink(store.coverageUrl,ui('אזורי משלוח','Delivery areas')),sourceLink(store.orderUrl,ui('לאתר ההזמנות','Online'))].filter(Boolean).join(' · '):'';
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
function showSavings(row){
  return row.complete&&(row.store.channel!=='online'||(row.store.coverageMatch==='published-area'&&onlineCosts(row).deliveredTotal!==null));
}
function missingLabels(row,scope){
  const missing=validItems(scope).filter(([id])=>!(row.store.prices?.[id]>0)).map(([id])=>productTitle(cachedProduct(id)));
  return missing.length+ui(' חסרים: ',' missing: ')+missing.join(', ');
}
function partialOffers(key,rows,scope){
  const first=rows[0];
  const preview=storeHeading(first.store)+' · '+money(first.totalAgorot)+ui(' עבור ',' for ')+first.matched+ui(' מתוך ',' of ')+validItems(scope).length+
    (first.store.channel==='online'?ui(' לפני משלוח',' before delivery'):'')+' · '+missingLabels(first,scope);
  return comparisonDisclosure(ui('סלים חלקיים שאינם בדירוג','Unranked partial baskets')+' ('+rows.length+') · '+preview,
    resultGroup(key,ui('מחיר לחלק מהמוצרים','Prices for some items'),rows,scope,()=> ''),'partial-offers');
}
function swapsMarkup(row,scope){
  const summary=swapSummary(row,scope);
  if(!summary)return '';
  const changed=ui('החלפות: ','Swaps: ')+summary.count;
  const savings=!showSavings(row)||summary.saved===null?'':ui(' · לפני החלפות ',' · Original subtotal ')+money(summary.before)+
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
  const count=validItems(scope).length;
  const tally=complete?(count===1?ui('מחיר למוצר אחד','1 item priced'):ui('מחיר לכל ','Prices for all ')+count+ui(' המוצרים',' items')):
    ui('מחיר ל־','Prices for ')+matched+ui(' מתוך ',' of ')+count+ui(' מוצרים',' items')+' · '+escapeHtml(missingLabels(row,scope));
  const subtitle=(complete?'':tally)+(store.asOf?(complete?'':' · ')+escapeHtml(dateFmt(store.asOf)):'')+swapsMarkup(row,scope);
  const badge=bestLabel?'<span class="result-badge">'+escapeHtml(bestLabel)+'</span>':'';
  const index=resultDetails.size;
  resultDetails.set(index,{row,scope});
  const card='<details class="result '+(bestLabel?'best':'')+'" data-result="'+index+'"><summary><div class="result-store">'+badge+'<h4>'+escapeHtml(heading)+'</h4><div class="branch-info">'+escapeHtml(online?deliveryScopeText(store):address+extra)+'</div><div class="result-subtitle">'+subtitle+'</div>'+(online?onlineFacts(row):'')+'</div><div class="result-total"><div><bdi>'+money(totalAgorot)+'</bdi>'+(online?'<small>'+ui('לפני משלוח','Before delivery')+'</small>':'')+'</div>'+icon('chevron-down')+'</div></summary><div class="result-body"></div></details>';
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
  panel.innerHTML = splitTools()+'<details class="split-option" data-split><summary>'+
    '<span>'+ui('האם כדאי לפצל?','Is splitting cheaper?')+'</span>'+icon('chevron-down')+
    '</summary><div class="split-body" aria-live="polite"></div></details>';
}

function splitMarkup(plan,bestSingle) {
  if (!plan) return '<p>'+ui('לא נמצא צמד סניפים באזור עם מחיר לכל המוצרים והכמויות שבסל.','No pair of stores in this area has prices for all the items and quantities in your basket.')+'</p>';
  const delta = bestSingle ? bestSingle.totalAgorot-plan.totalAgorot : null;
  let comparison = ui('כל הכמויות שבסל מחולקות בין שתי הקניות.','The two purchases cover every item and quantity in your basket.');
  if (delta > 0) comparison = ui('חיסכון של ','Save ')+money(delta)+ui(' לפני נסיעות, במחיר המוצרים לעומת הסניף הזול ביותר לקנייה אחת.',' before travel, on items compared with the lowest-priced single store.');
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
  return '<div class="split-heading"><h3>'+ui('סה״כ בשני סניפים','Two-store total')+'</h3><strong>'+money(plan.totalAgorot)+'</strong></div>'+
    '<div class="stop-summary">'+plan.stops.map(stop=>'<span>'+escapeHtml(storeHeading(stop.store))+' <bdi>'+money(stop.subtotalAgorot)+'</bdi></span>').join('<span aria-hidden="true">+</span>')+'</div>'+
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
  const limit=splitLimit;const plan=await bestTwoStoresAsync(stores,scope,controller.signal,limit);
  if (controller.signal.aborted || !body.isConnected) return;
  body.innerHTML=plan?'<p class="pair-gap">'+ui('בין הסניפים ','Between stores ')+km(distanceKm(plan.stops[0].store,plan.stops[1].store))+ui(' בקו אווירי',' straight-line')+'</p>'+splitMarkup(plan,bestSingle):'<p>'+ui('אין צמד שמכסה את הסל במרחק שבחרת.','No pair covers this basket within your distance limit.')+'</p>';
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
  const settings=full.length>1?ui('הגדרות השוואה','Comparison settings'):ui('טווח החיפוש','Search area');
  html+='<details class="comparison-settings"><summary>'+settings+(full.length>1?' · <span id="active-sort">'+rankingLabel(rankWeight)+'</span>':'')+icon('chevron-down')+'</summary>'+
    '<div class="comparison-controls"><div'+(!full.length?' hidden':'')+'><label for="comparison-weight">'+ui('סדר התוצאות','Sort order')+' · <span id="rank-mode">'+rankingLabel(rankWeight)+'</span></label><input id="comparison-weight" type="range" min="0" max="100" step="5" value="'+rankWeight+'" '+(!comparisonOrigin?'disabled':'')+'><div class="rank-labels"><span>'+ui('הכי קרוב','Closest')+'</span><span>'+ui('הכי זול','Cheapest')+'</span></div></div><label for="comparison-radius">'+ui('טווח החיפוש','Search area')+'<select id="comparison-radius">'+radiusChoices+'</select></label></div></details>';
  if(full.length){
    html+='<p class="pricing-terms">'+ui('מחיר מדווח אינו מבטיח מלאי.','Reported prices do not guarantee stock.')+'</p>';
    html+='<div id="ranked-physical">'+resultGroup('full',ui('סלים מלאים','Complete baskets'),rankCompleteBaskets(full,comparisonOrigin,rankWeight),scope,()=> '')+'</div>';
  }else{
    html+='<div class="compare-empty"><h3>'+ui('לא נמצא מחיר לכל הסל בטווח שנבחר','No complete basket price in the selected area')+'</h3><p>'+ui('אפשר להרחיב את הטווח או לשנות את הסל.','Expand your search area or edit your basket.')+'</p></div>';
  }
  const partial=partialCoverage(valid);
  if(!full.length&&!nearest)html+='<button class="secondary" data-action="compare-nearest">'+ui('בדיקת 12 הסניפים הקרובים','Check the 12 closest stores')+'</button>';
  if(partial.length)html+=partialOffers('physical-partial',partial,scope);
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
    if(full.length>1)$('#active-sort').textContent=rankingLabel(weight);
    $('#announcer').textContent=ui('מיון הסניפים השתנה. ','Stores sorted. ')+rankingLabel(weight);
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
function minimumGap(row){
  return ui('חסרים ','Short by ')+money(onlineCosts(row).minimum-row.totalAgorot)+ui(' למינימום, לפני משלוח',' to meet the minimum, before delivery');
}
function onlineFacts(row){
  const {minimum,fee,belowMinimum,deliveredTotal}=onlineCosts(row);
  return '<div class="delivery-facts"><span>'+ui('דמי משלוח: ','Delivery fee: ')+(fee===null?ui('לא ידועים','unknown'):money(fee))+'</span><span>'+ui('מינימום הזמנה: ','Minimum order: ')+(minimum===null?ui('לא ידוע','unknown'):money(minimum))+'</span>'+
  (belowMinimum?'<strong>'+minimumGap(row)+'</strong>':'')+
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
    if(!data.pendingCheck)html+='<button class="secondary" data-retry-channel>'+ui('ניסיון נוסף','Try again')+'</button>';
  }else if(!valid.length&&savedMode){
    html+='<div class="compare-empty">'+icon('truck')+'<h3>'+ui('לא נמצאו מחירים למוצרי הסל בעותק השמור','No prices for these items in the saved records')+'</h3><p>'+ui('מקור המחירים החי אינו זמין לחלק מהספקים. אפשר לנסות שוב או לשנות יישוב.','Some retailers’ live prices are unavailable. Try again or change your town.')+'</p><button class="secondary" data-retry-channel>'+ui('ניסיון נוסף','Try again')+'</button></div>';
  }else if(!valid.length&&additional.length){
    html+='<p class="source-p">'+ui('נמצאו אפשרויות הזמנה ליישוב. אין עדיין מחיר מאומת לכל הסל אצל הספקים האלה.','These stores offer delivery to your town. A complete basket price has not yet been verified.')+'</p>';
  }else if(!valid.length){
    html+='<div class="compare-empty">'+icon('truck')+'<h3>'+ui('אין תוצאת אונליין מאומתת לסל באזור הזה','No verified online offers for your basket in this area')+'</h3><p>'+ui('אין כרגע נתוני מחיר וכיסוי מספיקים להשוואת הסל באונליין ליישוב שבחרת.','There is too little price and delivery data to compare this basket in your town.')+'</p><button class="secondary" data-action="area">'+ui('שינוי העדפות','Change preferences')+'</button></div>';
  }else{
    if(!incomplete&&!full.length&&!below.length&&!needsAddress.length)html+='<div class="compare-empty"><h3>'+ui('לא נמצא מחיר לכל הסל בהצעות שנבדקו','No complete basket price in the offers checked')+'</h3><button class="secondary" data-action="area">'+ui('שינוי אזור החיפוש','Change search area')+'</button></div>';
    if(full.length)html+=resultGroup('online-full',ui('מחיר לכל המוצרים','All items priced'),full,scope,()=> '');
    if(needsAddress.length)html+=resultGroup('online-address',ui('סלים שמחכים לאימות הכתובת','Baskets pending address verification'),needsAddress,scope,()=> '');
    if(below.length)html+=comparisonDisclosure(ui('סלים מתחת למינימום ההזמנה','Baskets below the minimum order')+' ('+below.length+') · '+minimumGap(below[0]),
      resultGroup('online-below',ui('סכום המוצרים מתחת למינימום','Item subtotal below the minimum'),below,scope,()=> ''));
    if(partial.length)html+=partialOffers('online-partial',partial,scope);
  }
  if(Array.isArray(data.unavailableStores)&&data.unavailableStores.length)html+='<p class="fine-print">'+ui('מחירון חי לא היה זמין אצל חלק מהחנויות.','Live price lists were unavailable for some stores.')+'</p>';
  if(additional.length)html+=comparisonDisclosure(ui('חנויות משלוח ללא מחיר סל מאומת','Delivery stores without a verified basket price')+' ('+additional.length+')',
    '<ul>'+additional.map(s=>'<li><strong>'+escapeHtml(displayName(s.name||s.chain))+'</strong>'+publishedTermsMarkup(s)+'<div>'+[sourceLink(s.orderUrl,ui('לאתר ההזמנות','Online')),s.coverageUrl!==s.orderUrl?sourceLink(s.coverageUrl,ui('אזורי משלוח','Delivery areas')):''].filter(Boolean).join(' · ')+'</div>'+orderButton(s)+'</li>').join('')+'</ul>','online-reference');
  html+='<button class="secondary wide" data-action="online-directory">'+ui('כל אתרי הקניות באונליין','All online grocery websites')+'</button>';
  if(data.sourceUrl||date)html+=comparisonDisclosure(ui('כיסוי ומקורות המחירים','Price coverage and sources'),
    (date?'<p class="source-p">'+escapeHtml(date)+'</p>':'')+
    (data.sourceUrl?'<p class="source-p">'+sourceLink(data.sourceUrl,ui('מקור מחירי האונליין','Online price source'))+'</p>':''));
  container.innerHTML=html;
}
function channelHeading(channel){
  return '<h3 class="channel-heading" id="'+channel+'-heading">'+icon(modeIcons[channel])+(channel==='online'?ui('אונליין','Online'):ui('סניפים','In store'))+'</h3>';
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
  const retry=async extended=>{
    if(epoch!==compareEpoch)return;
    removeStoreMap();atlasLast=null;simplePrices.delete(channel);
    $('#simple-best')?.replaceChildren();
    await fetchChannel(channel,epoch,scope,city,extended);
    if(epoch===compareEpoch)showBestPrice(scope,area.mode==='both'?['physical','online']:[area.mode]);
  };
  function applyLocal(data){
    const checkedArea=areaIdentity();
    const physical=channel==='physical';
    const apply=()=>{
      if(checkedArea!==localArea)return;
      const state=physical?localState:onlineState;
      if(!state)return;
      const update=physical?updatePrices:updateOnlinePrices;
      update(state,Object.keys(scope),data,priceRecordUrl);
      refreshPriceViews();
    };
    const loading=physical?localLoad:onlineLoad;
    if(loading)loading.then(apply);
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
    if(!preview)applyLocal(data.dataMode==='snapshot'&&data.truncated?{results:[],truncated:true}:data);
    if(preview&&!rows.some(row=>row.matched>0)){
      panel.innerHTML=channelHeading(channel)+'<p class="comparison-note" role="status">'+ui('לא נמצא מחיר שמור מתאים. ממשיכים לבדוק מול הרשתות…','No matching saved prices. Still checking retailers…')+'</p>';
      return false;
    }
    if(channel==='online')renderOnline(rows,scope,{...data,pendingCheck:preview||offerRetry});
    else{
      if(showingSaved)removeStoreMap();
      renderComparison(rows,scope,{...data,mode:nearby?'nearby':'live'});
    }
    if(!preview)simplePrices.set(channel,rows);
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
      applyLocal({results:[],truncated:true});
      offerRetry=true;
      panel.querySelector('.price-refreshing')?.remove();
      return;
    }
    if(channel==='physical'&&['snapshot','mixed'].includes(result.data.dataMode))throw Error('Unverified physical prices');
    display(result.data);
  }catch{
    if(epoch!==compareEpoch)return;
    applyLocal({results:[],truncated:true});
    if(channel==='online'){
      if(currentGuide?.deliveryOptions?.length){
        renderOnline([],scope,{deliveryOptions:currentGuide.deliveryOptions,coverageNote:ui('מקור מחירי האונליין אינו זמין כרגע. אפשר לבדוק משלוח ישירות אצל הספקים באזור.','Online prices are unavailable. Check delivery directly with the retailers in your area.')});
        $('#online-results').insertAdjacentHTML('beforeend','<button class="secondary" data-retry-channel>'+ui('ניסיון נוסף','Try again')+'</button>');
      }else{
      $('#online-results').innerHTML=channelHeading('online')+'<div class="compare-empty"><h3>'+ui('מקור מחירי האונליין אינו זמין כרגע','Online prices are currently unavailable')+'</h3><p>'+ui('אפשר לנסות שוב עם אותו סל ויישוב.','Try again with the same basket and town.')+'</p><button class="secondary" data-retry-channel>'+ui('ניסיון נוסף','Try again')+'</button></div>';
      }
    }else{
      removeStoreMap();
      panel.innerHTML=channelHeading(channel)+'<div class="compare-empty" role="status"><h3>'+
        ui('לא הצלחנו לאמת מחירים בסניפים','Could not verify branch prices')+'</h3><p>'+
        ui('תוכן הסל לא השתנה.','Your basket is unchanged.')+'</p>'+
        '<button class="secondary" data-retry-channel>'+ui('בדיקה חוזרת בסניפים','Retry in-store prices')+'</button></div>';
    }
  }finally{
    pending=false;
    clearTimeout(timer);
    if(current())restoreSwapRow(panel,channel);
    if(offerRetry&&epoch===compareEpoch){
      panel.querySelector('[data-retry-channel]')?.remove();
      const note=document.createElement('div');
      note.className='comparison-note';
      note.innerHTML='<p>'+ui('חלק מהמחירונים לא ענו בזמן. התוצאות עשויות להיות חלקיות.','Some price feeds timed out. Results may be incomplete.')+'</p>'+
        '<button type="button" class="secondary" data-retry-channel>'+ui('חיפוש נוסף עם המתנה ארוכה יותר','Retry with a longer wait')+'</button>';
      note.querySelector('button').addEventListener('click',()=>{
        if(epoch!==compareEpoch)return;
        note.textContent=ui('ממתינים שוב למחירונים…','Checking the price feeds again…');
        void retry(true);
      },{once:true});
      panel.querySelector('h2,h3')?.after(note);
    }else if(current()){
      panel.querySelector?.('[data-retry-channel]')?.addEventListener('click',()=>{
        if(!current())return;
        panel.innerHTML=channelHeading(channel)+'<p role="status">'+ui('בודקים שוב…','Checking again…')+'</p>';
        void retry(false);
      },{once:true});
    }
  }
}
let swapChange=null;
function changeOriginal(id,button,undo=false){
  if(savedComparison||!basket[id]||!swapKey(id)||(!undo&&!allowedSwaps.has(id))||(undo&&swapChange?.id!==id))return;
  const card=button.closest('details.result,details.sl-winner,details.offer');
  const store=resultDetails.get(Number(card?.dataset.result))?.row.store;
  swapChange={id,undo,channel:undo?swapChange.channel:store?.channel==='online'?'online':'physical',store:undo?swapChange.store:store?.id};
  setSwap(id,undo);
}
function restoreSwapRow(panel,channel){
  if(!swapChange||channel!==swapChange.channel||swapChange.focused||activeView!=='comparison')return;
  const {id,store,undo}=swapChange;
  const cards=[...panel.querySelectorAll('details.result')];
  const card=cards.find(el=>resultDetails.get(Number(el.dataset.result))?.row.store.id===store);
  const record=card&&resultDetails.get(Number(card.dataset.result));
  const preference=(undo?ui('אפשר להחליף מותג','Brand swaps allowed'):ui('רק המקורי בכל הסל','Original across basket'));
  const message=productTitle(cachedProduct(id))+' · '+preference;
  const banner=document.createElement('div');
  banner.className='swap-change';
  banner.tabIndex=-1;
  banner.textContent=message;
  if(!undo)banner.insertAdjacentHTML('beforeend','<button class="chip" type="button" data-action="undo-original" data-id="'+escapeHtml(id)+'">'+ui('ביטול','Undo')+'</button>');
  let target;
  if(card){
    card.parentElement.closest('details')?.setAttribute('open','');
    card.open=true;
    const body=card.querySelector('.result-body');
    body.innerHTML=detailMarkup(record.row,record.scope)+reportPriceLink();
    target=body.querySelector('tr[data-item="'+CSS.escape(id)+'"]');
  }
  if(target){
    banner.firstChild.textContent=preference;
    target.cells[0].append(banner);
  }
  else panel.querySelector('.channel-heading').after(banner);
  const total=record?.row.complete?' · '+storeHeading(record.row.store)+' · '+money(record.row.totalAgorot)+(channel==='online'?ui(' לפני משלוח',' before delivery'):''):'';
  $('#announcer').textContent=message+total;
  (target||banner).focus();
  swapChange.focused=true;
}
function clearComparison(){
  atlasLast=null;simplePrices.clear();
  swapChange=null;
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
  if(scroll){++savedComparisonRequest;swapChange=null;}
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
  simplePrices.clear();const epoch=++compareEpoch,city=area.city;atlasLast=null;
  const container=$('#comparison');comparisonOpen=true;container.classList.toggle('loading-panel',scroll);
  resultDetails=new Map();pendingGroups=new Map();orderStores.clear();resetSplit();
  const channels=area.mode==='both'?['physical','online']:[area.mode];
  const jump='<div id="simple-best" aria-live="polite"></div>';
  container.innerHTML=renderComparisonHeading(scope)+jump+'<div class="comparison-channels'+(channels.length>1?' comparison-both':'')+'">'+
    channels.map(channelSlot).join('')+'</div>'+(channels.includes('physical')?'<div id="split-choice"></div>':'');
  await Promise.all(channels.map(channel=>fetchChannel(channel,epoch,scope,city)));
  if(epoch===compareEpoch){container.classList.remove('loading-panel');showBestPrice(scope,channels);}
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
  if(view==='basket'&&atlasLast?.selection&&atlasLast.selection.id!==linked.id)invalidateAtlas();
  const returning=view==='catalog'&&activeView!=='catalog';
  if(activeView==='catalog'&&view!=='catalog')catalogScroll=globalThis.scrollY||0;
  removeStoreMap();
  document.querySelectorAll('.atlas-host').forEach(n=>n.remove());
  if(view!=='comparison'){
    savedComparison=null;
    ++savedComparisonRequest;
    currentPhysical=null;
    ++compareEpoch;clearTimeout(comparisonTimer);comparisonOpen=false;
  }
  activeView=view;
  $('#catalog-switch').hidden=isolatedDemo||view!=='catalog';
  $('#notice').hidden=true;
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
    else globalThis.scrollTo?.({top:0,behavior:'instant'});
  }
}
function navigate(view){
  $('#shop-menu').open=false;
  if($('#dialog').open)$('#dialog').close();
  if(view==='comparison'){
    const previous=validAtlas();
    if(!previous?.selection&&!shoppingItems().length)return emptyAtlas('push');
    return startComparison(true,previous?.selection||null);
  }
  showView(view);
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
    if(returnView==='saved-baskets')saveIntent=drafts.resume(basketPayload());
    showView(returnView,{historyMode:'replace',focus:!initial,loginFailed:login==='error'});
    return;
  }
  if(!initial&&view===activeView&&(view!=='comparison'||(savedComparison?.id??null)===savedId))return;
  if(view!=='comparison'){
    showView(view,{historyMode:'none',focus:!initial});
    return;
  }
  if(!savedId){
      if(!shoppingItems().length){emptyAtlas('replace');return;}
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
window.addEventListener?.('popstate',()=>{if(branchPanel)dismissBranch(true);else void restoreRoute()});
window.addEventListener?.('online',()=>{if(linked.status==='offline')void retrySync();});
async function retrySync(){
  if(!linked.id){linkVerified=save(activeKey,null);rememberBasket();renderSync();return;}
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
    case 'save-active':if(!linked.id&&quantities()){saveIntent='';navigate('saved-baskets');}break;
    case 'copy-basket':{
      const list=validItems(basket).map(([id,n])=>productTitle(cachedProduct(id))+' × '+n+(weighedItem(id)?ui(' ק״ג',' kg'):'')).join('\n');
      try{
        if(!navigator.clipboard?.writeText)throw Error('Unavailable');
        navigator.clipboard.writeText(list).then(()=>showNotice(ui('הרשימה הועתקה','List copied')),()=>manualCopy(list));
      }catch{manualCopy(list);}
      break;
    }
    case 'keep-local':
      rememberBasket();
      if(basketVerified&&save(activeKey,null)){linked.detach();renderBasket();}
      else {renderSync();showNotice(ui('לא ניתן לשמור עותק. העתיקו את הרשימה.','Cannot save a copy. Copy the list.'));}
      break;
    case 'new-temporary':
      if(linked.status==='saved'){
        linked.detach();loadItems({});rememberBasket();storePriceCoverage=new Map();
        clearComparison();renderCatalog();renderBasket();
      }
      break;
    case 'order-prompt':showOrderPrompt(btn.dataset.store);break;
    case 'assistant-prompt':updatePreview($('#assistant-options').hidden);break;
    case 'copy-order-prompt':void copyOrderPrompt();break;
    case 'compare-nearest':void compareNearest();break;
    case 'filter-intent':{
      ceiling='';
      selectedIntent=btn.dataset.intent||'';category='';selectedSize='';limit=18;
      renderCatalog();[...$('#product-intents').querySelectorAll('button')].find(b=>b.dataset.intent===selectedIntent)?.focus({preventScroll:true});break;
    }
    case 'regulated':regulatedOnly=!regulatedOnly;limit=18;renderCatalog();$('#regulated').focus({preventScroll:true});$('#catalog').scrollIntoView({block:'start'});break;
    case 'remove-filter':{
      const key=btn.dataset.filter;
      if(key==='brand')brandPicker.remove(btn.dataset.value);
      if(key==='size')selectedSize='';
      if(key==='price')ceiling='';
      if(key==='local')$('#local-only').checked=false;
      if(key==='regulated')regulatedOnly=false;
      if(key==='category')category='';
      if(key==='intent')selectedIntent='';
      limit=18;renderCatalog();
      const target=key==='regulated'?$('#regulated'):$('#active-filters button')||$('#brand-picker summary');
      target?.focus({preventScroll:true});
      break;
    }
    case 'reset-filters':category='';selectedIntent='';regulatedOnly=false;brandPicker.reset();selectedSize='';ceiling='';$('#local-only').checked=false;limit=18;renderCatalog();break;
    case 'department':browseDepartment(btn.dataset.dept);break;
    case 'all-departments':browseDepartment('');break;
    case 'subdepartment':browseDepartment(departmentId,btn.dataset.sub);break;
    case 'variants':showChoices(filteredSearchList[Number(btn.dataset.group)].choices);break;
    case 'category':{
      ceiling='';
      category=btn.dataset.category||'';selectedSize='';limit=18;renderCatalog();
      [...$('#categories').querySelectorAll('button')].find(b=>b.dataset.category===category)?.focus({preventScroll:true});break;
    }
    case 'allow-swap':setSwap(id,btn.checked);renderBasket();refreshSwitches();break;
    case 'swap-all':bulkChange(btn.checked);break;
    case 'reject-swap':changeOriginal(id,btn);break;
    case 'undo-original':changeOriginal(id,btn,true);break;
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
    case 'sources':dataSources();break;
    case 'online-directory':void showOnlineDirectory();break;
    case 'privacy-info':privacyInfo();break;
    case 'forget-location':forgetLocation();break;

    case 'area':showArea();break;
    case 'back-choices':restoreVariants();break;
    case 'close':if(!restoreVariants())$('#dialog').close();break;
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
$('#dialog').addEventListener('cancel',event=>{if(restoreVariants())event.preventDefault();});
$('#dialog').addEventListener('close',()=>{
  if($('#dialog').open)return;
  if(currentDialog==='area')removeMap();
  if(currentDialog==='variants'&&activeChoices){
    const index=filteredSearchList.findIndex(c=>c.choices?.some(p=>p.id===activeChoices[0].id));
    if(index>=0)$('#cards [data-group="'+index+'"]')?.focus({preventScroll:true});
  }
  if(currentDialog==='product'&&productOrigin&&!productOrigin.isConnected){
    const match=[...$('#cards').querySelectorAll('[data-action="product"]')].find(el=>el.dataset.id===openProductId&&el.className===productOrigin.className);
    match?.focus({preventScroll:true});
  }
  activeChoices=null;variantReturn=null;productOrigin=null;
  currentDialog='';
});
$('#dialog').addEventListener('click',event=>{if(event.target===$('#dialog')&&!restoreVariants())$('#dialog').close();});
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
  ['dock-compare','comparison'],['dock-basket','basket'],['dock-catalog','catalog'],['dock-nearby','nearby'],['dock-saved-baskets','saved-baskets'],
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
document.addEventListener('click',event=>{if(shopMenu.open&&!shopMenu.contains(event.target)&&!$('#dialog').contains(event.target))shopMenu.open=false;});
$('#mobile-basket').addEventListener('click',basketNav);
for(const link of document.querySelectorAll?.('a.logo[href="#top"],[data-home],a.skip[href="#catalog"]')||[])link.addEventListener('click',event=>{
  event.preventDefault();
  catalogScroll=0;
  catalogNav();
  if(link.classList.contains('skip'))$('#catalog').scrollIntoView({block:'start'});
});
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
  catalog.products=[...catalog.products.map(p=>({...p,featured:true})),...loose].filter(p=>!checkoutLine(p)).map(p=>indexItem({...p,id:String(p.id)}));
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
  if(storedLink){
    await linked.restore(storedLink);
    if(linked.id&&JSON.stringify(linked.items)!==JSON.stringify(basketPayload())){
      loadItems(linked.items);rememberBasket();
    }
  }
  renderCatalog();renderBasket();
  void restoreRoute(true);
  if(!firstSetup)void refreshGuide();
  if(!readyArea())loadPriceRanges().catch(()=>{}).finally(()=>{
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
    if(identities&&document.documentElement?.hasAttribute?.('data-off-preview')&&
       ['localhost','127.0.0.1','[::1]'].includes(location.hostname))void startOffPreview();
    expandedDate=expanded.updated||'';
    lastSearchList=null;renderCatalog();renderBasket();
    if(currentDialog==='product'&&openProductId)showProduct(openProductId,false);
    const warning=$('#pack-warning');
    if(warning)warning.innerHTML=packWarning();
  }catch{expandedFailed=true;renderCatalog();}

}
async function startOffPreview(){
  let module;
  try{module=await import('./off-provider.mjs');}catch{return;}
  const provider=module.watchOff(extraCatalog,next=>{
    for(const image of document.querySelectorAll('img.off-photo'))image.remove();
    off=next;
    brandPicker.useSuggestions(off?.brand);
    foldedSource=null;
    previousBasketMarkup=null;
    renderCatalog();renderBasket();
    if(currentDialog==='product'&&openProductId)showProduct(openProductId,false);
    if(currentDialog==='variants'&&activeChoices)showChoices(activeChoices,false);
  });
  const refresh=()=>{if(!document.hidden&&navigator.onLine!==false)void provider.refresh();};
  window.addEventListener('offline',provider.clear);
  window.addEventListener('pagehide',provider.clear);
  window.addEventListener('online',refresh);
  window.addEventListener('pageshow',refresh);
  document.addEventListener('visibilitychange',refresh);
  setInterval(refresh,60000);
  refresh();
}
initialize();
