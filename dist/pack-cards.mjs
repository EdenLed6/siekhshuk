import rows from './pack-card-data.mjs';
import {ui} from './locale.mjs';
import {packSizeConflict} from './catalog-search.mjs';

// Use whole names only. A kilogram alone does not rule out a bag or a prepared pack.
const freshNames=new Map(Object.entries({
  orange:['תפוזים בתפזורת','תפוזים אורגניים בתפזורת','תפוזים','תפוז'],
  'orange-juice':['תפוזים לסחיטה'],'orange-blood':['תפוזי דם'],'orange-navel':['תפוז טבורי'],
  kumquat:['תפוז סיני'],lemon:['לימונים בתפזורת','לימונים','לימון'],
  banana:['בננות בתפזורת','בננות','בננה'],avocado:['אבוקדו בתפזורת','אבוקדו'],
  apple:['תפוחי עץ בתפזורת','תפוחי עץ'],'apple-pink':['תפוח פינק ליידי בתפזורת','תפוח פינק ליידי'],
  tomato:['עגבניות בתפזורת','עגבניות','עגבניה'],cucumber:['מלפפונים בתפזורת','מלפפונים','מלפפון'],
  carrot:['גזר בתפזורת','גזר'],potato:['תפוחי אדמה בתפזורת','תפוחי אדמה','תפוח אדמה'],
  onion:['בצל בתפזורת','בצל'],'onion-red':['בצל סגול בתפזורת','בצל סגול'],
  pear:['אגסים בתפזורת','אגס','אגסים'],scallion:['בצל ירוק'],cauliflower:['כרובית','כרובית ישראל'],
  napa:['כרוב סיני'],romaine:['חסה ערבית','חסה רומית'],pineapple:['אננס טרי יחידה','אננס טרי','אננס'],
  cilantro:['כוסברה','כוסברה אורגנית','כוסברה בדץ'],dill:['שמיר','שמיר אורגני יחידה','שמיר בדץ','שמיר מהדרין'],
  thyme:['טימין','קורנית','טימין יחידה','טימין מהדרין'],celery:['סלרי','סלרי עלים','סלרי מהדרין','סלרי בדץ'],
  mint:['נענע','נענע מהדרין'],rosemary:['רוזמרין','רוזמרין מהדרין'],
  chard:['מנגולד','סלק עלים מהדרין','סלק עלים מנגולד מהדרין','עלי סלק בדץ'],
  parsley:['פטרוזיליה','פטרוזיליה אורגנית יחידה','פטרוזיליה בדץ','פטרוזיליה מהדרין'],
  'king-oyster':['פטריות מלך היער'],'snow-peas':['אפונת שלג'],celeriac:['סלרי ראש'],
  'yellow-cherry-tomato':['עגבניות שרי צהוב','עגבניות שרי צהובות'],
  'granny-smith':['תפוח גרניסמיט','תפוח גרני סמית'],'bok-choy':['בוקצוי אורגני - יחידה','בוק צוי'],
  lettuce:['חסה אייסברג','חסת אייסברג'],'rainbow-carrot':['גזר צבעוני','גזר צבעוני מובחר'],
  chili:['פלפל צלי','פלפל צילי'],citron:['אתרוג'],sage:['מרווה'],
  'parsley-root':['שורש פטרוזיליה','שורש פטרוזליה'],'horseradish-root':['שורש חזרת'],
  champignon:['פטריות שמפיניון'],'white-potato':['תפוח אדמה לבן','תפוח אדמה לבן אורגני'],
  'baby-potato':['תפוח אדמה בייבי','תפוח אדמה בייבי אורגני'],'plum-cherry-tomato':['עגבניות שרי תמר'],
  'salanova-lettuce':['חסה סלנובה','חסה סלנובה מהדרין יח'],
  'new-zealand-spinach':['תרד ניו זילנדי','תרד ניוזילנדי'],chives:['עירית','עירית מהדרין'],
}).flatMap(([key,names])=>names.map(name=>[name,'produce:'+key])));
const freshKey=name=>freshNames.get(String(name).trim().replace(/["'״׳]/g,'').replace(/\*\*$/,'').replace(/\s+/g,' '));
function singleIdentity(p){
  return p&&!p.choices&&!p.review&&!p.previousDate&&!p.family&&!p.flexible&&
    !p.identityConflict&&!p.brandBlocked&&!p.brandConflict&&!packSizeConflict(p);
}
export function looseProduceCandidate(p){
  return ['פירות וירקות','מוצרים נוספים'].includes(p.category)&&
    ['לפי ק״ג','1 קילוגרם','1 יחידות'].includes(p.size)&&
    (!p.brand||p.brand==='כללי')&&!p.manufacturer&&!p.maker&&!p.importer&&!p.packaged&&
    (!p.unit||p.unit==='kg')&&(!p.kind||p.kind==='weighed')&&singleIdentity(p);
}
function freshPhoto(p,index){
  if(!looseProduceCandidate(p))return null;
  const id=freshKey(p.name);
  if(id==='produce:baby-potato'&&p.size!=='1 יחידות')return null;
  if(!id||(p.fullName&&freshKey(p.fullName)!==id)||(p.alias&&freshKey(p.alias)!==id))return null;
  const r=index[id];
  return r?.commons&&r.id===id&&freshKey(r.name)===id?r:null;
}
const providers={beauty:'openbeautyfacts.org',petfood:'openpetfoodfacts.org',products:'openproductsfacts.org'};
const sourceCredit=r=>r.provider==='keetly'?'Keetly':r.provider==='products'?'© Open Products Facts':'© Open Food Facts';

export function packMatch(p,index=rows){
  if(!p)return null;
  const r=Object.hasOwn(index,p.id)?index[p.id]:null;
  if(!r||String(p.id).startsWith('produce:'))return freshPhoto(p,index);
  if(!singleIdentity(p)||r.id!==String(p.id)||r.name!==p.name||r.size!==(p.size||'')||r.brand!==(p.brand||''))return null;
  return r;
}

const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const link=(url,text)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(text)+'</a>';
export function creditHtml(r){
  if(!r)return '';
  const edit=ui('חיתוך והמרה','Cropped and converted');
  const collective=r.uploader==='openfoodfacts-contributors';
  const domain=providers[r.provider]||'openfoodfacts.org';
  const collection=r.provider==='beauty'?'Open Beauty Facts':r.provider==='petfood'?'Open Pet Food Facts':'';
  const credit=sourceCredit(r)+(collective?' contributors':'');
  const registry=link('/assets/pack-cards/credits.json',ui('מקורות ונתונים','Sources and data'));
  const refs=r.provider==='keetly'?
    [link(r.product,sourceCredit(r)),link(r.license,r.label),registry]:
    r.commons?
    [link(r.commons,'Wikimedia Commons'),'<bdi>'+esc(r.uploader)+'</bdi>',link(r.license,r.label)]:
    [link('https://world.'+domain+'/product/'+r.code,collection||credit)+(collection?' ('+esc(credit)+')':''),
     ...(collective?[]:['<bdi>'+esc(r.uploader)+'</bdi>']),
     link('https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 3.0'),
     link('https://opendatacommons.org/licenses/odbl/1-0/','ODbL'),
     registry];
  return '<div class="pack-credit">'+refs.concat(edit).join(' · ')+'</div>';
}

// Keep the existing illustration until the exact local image decodes.
export function loadPackCards(container){
  for(const slot of container.querySelectorAll('.sku-art[data-exact]')){
    const r=rows[slot.dataset.exact];
    if(!r||slot.dataset.loading)continue;
    slot.dataset.loading='1';
    const img=new Image();
    img.alt='';img.className='pack-photo';img.decoding='async';
    img.src='/assets/pack-cards/'+r.hash+'.webp';
    img.decode().then(()=>{
      const parent=slot.parentElement;
      if(!slot.isConnected||!parent||slot.dataset.exact!==r.id)return;
      const caption=parent.querySelector('.sku-caption');
      if(!caption)return;
      const note=document.createElement('small');
      note.className='sku-caption';
      note.dir='ltr';
      note.textContent=r.commons?'Wikimedia Commons':sourceCredit(r);
      parent.replaceChildren(img,note);
    },()=>{delete slot.dataset.loading;});
  }
}
