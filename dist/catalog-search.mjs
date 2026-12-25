import {displayName,sourceQuery,eggGradeWords} from './english-data.mjs';
import {skuInfo} from './equivalents.mjs';
import {sourceName} from './source-names.mjs';

export function catalogText(text) {
  return String(text || '').toLowerCase()
    .replace(/·/g,' ')
    .replace(/[\u0591-\u05c7]/g,'')
    .replace(/["'״׳]/g,'')
    .replace(/(^|[^א-ת])אפייה(?=$|[^א-ת])/g,'$1אפיה')
    .replace(/[־‑–\-\/+,]/g,' ')
    .replace(/\s+/g,' ').trim();
}
export function skuIdentity(value) {
  return String(value ?? '').replace(/^0+(?=\d)/,'');
}
export function* browseProducts({rows,preserved=[]}) {
  const previous=new Map(preserved.map(entry=>[skuIdentity(entry[0][0]),entry]));
  function listing([id,name,brand,size,category],previousDate,review) {
    return {id,name,brand,size,category,previousDate,review};
  }
  for(const row of rows){
    const key=skuIdentity(row[0]);
    yield previous.has(key)?listing(...previous.get(key)):listing(row);
    previous.delete(key);
  }
  for(const entry of previous.values())yield listing(...entry);
}
export function cleanBrand(value) {
  const brand=String(value ?? '').replace(/\\(["'])/g,'$1').replace(/\s+/g,' ').trim();
  return /[\p{L}\p{N}]/u.test(brand) && !['0','לא ידוע','ללא','לא רלוונטי','ללא יצרן'].includes(brand) ? brand : '';
}
// Only explicit ingredient words are equivalent. E.g. the brand תפוזינה sells grape drinks too.
const ingredients=[
  ['potato',['תפוחי אדמה','תפוח אדמה','תפוא']],
  ['orange',['תפוז','תפוזים','תפוזי']],
  ['apple',['תפוח','תפוחים','תפוחי','תפוחי עץ','תפוח עץ']],
  ['lemon',['לימון','לימונים','לימוני','לימונדה']],
  ['banana',['בננה','בננות']],['avocado',['אבוקדו']],
  ['tomato',['עגבניה','עגבנייה','עגבניות']],['cucumber',['מלפפון','מלפפונים']],
  ['carrot',['גזר','גזרים']],['onion',['בצל','בצלים']],['pear',['אגס','אגסים']]
].map(([id,words])=>({id,words,word:new RegExp('(?:^|[^א-תa-z])(?:ו|ב|ה|וב)?(?:'+words.slice().sort((a,b)=>b.length-a.length).join('|')+')(?=$|[^א-תa-z])')}));
function intentOf(query) {
  const q=catalogText(sourceQuery(query));
  for(const family of ingredients){
    const match=family.word.exec(q);
    if(!match)continue;
    const rest=(q.slice(0,match.index)+' '+q.slice(match.index+match[0].length)).trim().split(/\s+/).filter(Boolean);
    return {family,rest};
  }
  return null;
}
const freshNames=/^(?:(?:מארז|שקית|סלסלת|סלסילת|רשת) )?(?:תפוז(?:ים)?|תפוח(?:י|ים)?|עגבני(?:ה|יה|ות)|בננ(?:ה|ות)|אבוקדו|מלפפו(?:ן|נים)|גזר|בצל|אגס(?:ים)?|לימו(?:ן|נים))(?= |[0-9]|$)/;
const freshDescriptors=new Set(('מארז ארוז ארוזה ארוזים ארוזות טרי טריה טרייה טריות טריים בתפזורת במשקל אורגני אורגניות אורגנית אורגניים רשת ברשת שקית קופסה אריזה סלסלת סלסילת מובחר מובחרת מובחרים יח יחידות גרם גר קג קילוגרם כ ג '+
  'תפוז תפוזים דם טבורי תבורי ולנסיה סיני תפוח תפוחי תפוחים עץ אדמה פינק ליידי גרני סמית סמיט גאלה זהוב חרמון אדום אדומה אדומים אדומות ירוק ירוקים ירוקה ירוקות לבן לבנה לבנים לבנות סגול סגולה צהוב צהובה קטן קטנים גדול גדולים '+
  'עגבניה עגבנייה עגבניות שרי תמר אשכול אשכולות לובלו בודד מגי מלפפון מלפפונים בייבי בננה בננות אבוקדו האס אטינגר לימון לימונים אגס אגסים גזר בצל ישראל ישראלי ישראלית משק חקלאי מהדרין').split(' '));
function freshPackagedTitle(title) {
  if(!freshNames.test(title))return false;
  const words=title.replace(/[0-9][0-9./]*/g,' ').split(/\s+/).filter(Boolean);
  return words.every(w=>freshDescriptors.has(w));
}
export function productFacet(product) {
  if(product.kind==='weighed')return 'fresh';
  const title=product.titleKey || catalogText(product.name);
  if(product.category==='משקאות' || /מיץ|משקה|נקטר|גאמפ|מירינדה|תפוזינה|פריגת|ספרינג|פרוט.?ווג|סחוט|סיידר|מוגז/.test(title))return 'drinks';
  if(product.category==='פירות וירקות' && freshPackagedTitle(title))return 'fresh';
  return 'other';
}
function department(product,title) {
  if(product.kind==='weighed')return 'פירות וירקות';
  if(/פריגת|מירינדה|גאמפ|תפוזינה|פרוט.?ווג|באבל תה|סיידר|מוגז|^מיץ|^משקה|^סירופ|^תרכיז|^ספרינג/.test(title) && !/סוכר|חטיף|שוקולד|עוגה|מרמלד|מסטיק/.test(title))return 'משקאות';
  if(/מרמלד|^סוכריות|^ממתק/.test(title))return 'חטיפים ומתוקים';
  if(/^(?:קונפיטור|ריבה|חומץ|קטשופ|רוטב|מחית|רסק)/.test(title))return 'מזווה';
  return product.category || 'מוצרים נוספים';
}
function nameWords(text) {
  return catalogText(text).replace(/([א-ת])(?=[a-z0-9])|([a-z])(?=[א-ת0-9])|([0-9])(?=[א-תa-z])/g,'$& ')
    .replace(/(^| )מ[. ]*לסר(?= |$)/g,'$1מלסר')
    .replace(/(^| )ביצי(?= |$)/g,'$1ביצים')
    .replace(/(^| )נטו\.\s*לקטוז(?= |$)/g,'$1נטול לקטוז')
    .replace(/(^| )(נטול|דל|ללא|מופחת) לקטז(?= |$)/g,'$1$2 לקטוז');
}
// Some feeds label packaged goods as 1 kg even when the title gives grams.
// Leave the raw field intact for identity checks and avoid inferring a replacement.
export function packSizeConflict(p){
  return p.size==='1 קילוגרם'&&p.unit!=='kg'&&p.kind!=='weighed'&&
    /(?:^|\s)[1-9]\d{0,2}\s*גרם(?:\s|$)/.test(p.name)&&
    !/(?:[*×xX]|מארז|יחידות|יח['״])/.test(p.name);
}
const searchSize=p=>packSizeConflict(p)?'':p.size;
export function indexItem(product) {
  const brand=cleanBrand(product.brand),titleKey=catalogText(product.name);
  const category=department(product,titleKey);
  const alias=sourceName(product);
  const searchTerms=alias||product.fullName?[...new Set([...(product.searchTerms||[]),alias,product.fullName].filter(Boolean))]:product.searchTerms;
  const fields=[product.name,brand,product.manufacturer,searchSize(product),...(searchTerms || []),...(skuInfo(product.id)?.terms||[])].filter(Boolean);
  const raw=fields.join(' ');
  const nameKey=nameWords(raw);
  const searchKey=catalogText(raw+' '+category);
  return {...product,brand,category,titleKey,searchKey,nameKey,searchTerms,alias};
}
export function isIngredientSearch(query){return Boolean(intentOf(query));}
function familyMatch(product,intent) {
  const title=product.titleKey || catalogText(product.name);
  if(intent.family.id==='apple' && /תפוחי? אדמה/.test(title) && !/תפוחי? עץ/.test(title))return false;
  if(!intent.family.word.test(title) && !intent.family.word.test(catalogText((product.searchTerms || []).join(' '))))return false;
  const key=product.searchKey || catalogText([title,product.brand,searchSize(product),product.category].join(' '));
  return intent.rest.every(word=>key.includes(word));
}
// Cache lazily: a Hebrew query or a known English term never needs the Latin version of a source title.
const latinSearchKeys=new WeakMap();
function latinSearchKey(product) {
  if(!latinSearchKeys.has(product)) {
    const fields=[product.name,product.fullName,product.alias,product.brand,product.manufacturer,searchSize(product),product.category].filter(Boolean);
    latinSearchKeys.set(product,catalogText(fields.map(displayName).join(' ')));
  }
  return latinSearchKeys.get(product);
}
const suggestionWords=new WeakMap();
function catalogWords(local,english){
  if(!suggestionWords.has(local))suggestionWords.set(local,{});
  const cache=suggestionWords.get(local),key=english?'en':'he';
  if(cache[key])return cache[key];
  const words=new Map();
  for(const item of local){
    const title=english?displayName(item.name):item.name;
    for(const word of new Set(catalogText(title).split(' '))){
      if(!(english?/^[a-z]{3,24}$/:/^[א-ת]{3,24}$/).test(word))continue;
      words.set(word,(words.get(word)||0)+1);
    }
  }
  return cache[key]=words;
}
function singleTypo(a,b){
  if(Math.abs(a.length-b.length)>1)return false;
  if(a.length>b.length)return singleTypo(b,a);
  let i=0;
  while(i<a.length&&a[i]===b[i])i++;
  if(a.length!==b.length)return a.slice(i)===b.slice(i+1);
  return a.slice(i+1)===b.slice(i+1)||
    a[i]===b[i+1]&&a[i+1]===b[i]&&a.slice(i+2)===b.slice(i+2);
}
// Offer an alternate spelling only when the full query still matches a catalog item.
export function searchSuggestion(query,local) {
  if(/\d{7}/.test(query))return '';
  if(/\beggs?\b|ביצים/i.test(query)){
    const suggestion=query.replace(/(^|\s)m[ae]lsar(?=\s|$)/i,'$1Leser');
    if(suggestion!==query)return searchIndexed(local,[],suggestion).length?suggestion:'';
  }
  const term=query.trim().toLowerCase();
  if(!/^(?:[a-z]{4,24}|[א-ת]{4,24})$/.test(term))return '';
  const words=catalogWords(local,/^[a-z]/.test(term));
  if(words.has(term))return '';
  let candidate='',best=0;
  for(const [word,count] of words){
    if(count>best&&term[0]===word[0]&&singleTypo(term,word)){
      candidate=word;best=count;
    }
  }
  return candidate&&searchIndexed(local,[],candidate).length?candidate:'';
}

export function sortCatalogCards(cards,order,nameOf,priceOf,collator){
  if(!['ascending','descending','name'].includes(order))return cards;
  const keyed=cards.map(card=>{
    if(order==='name')return {card,key:nameOf(card)};
    const amount=priceOf(card);
    return {card,key:Number.isSafeInteger(amount)&&amount>0?amount:null};
  });
  keyed.sort((a,b)=>{
    if(order==='name')return collator.compare(a.key,b.key);
    if(a.key===null||b.key===null)return Number(a.key===null)-Number(b.key===null);
    return order==='ascending'?a.key-b.key:b.key-a.key;
  });
  return keyed.map(entry=>entry.card);
}
export function searchIndexed(local,remote,query) {
  // In an egg query L denotes a grade. The general translator converts it to litres.
  const raw=nameWords(query);
  const catalogTextRaw=catalogText(query);
  const eggs=/(?:^| )(?:ביצים|eggs?|מלסר|לסר|leser)(?: |$)/.test(raw);
  const q=eggs?eggGradeWords(raw).replace(/\beggs?\b/g,'ביצים').replace(/\bleser\b/g,'מלסר'):catalogText(sourceQuery(query));
  if(!q)return local;
  const numeric=/^\d{7,14}$/.test(q);
  const words=q.split(' '),intent=numeric||eggs?null:intentOf(q);
  const englishPhrase=/[a-z]/.test(catalogTextRaw)&&catalogTextRaw.includes(' ');
  const names=nameWords(q).split(' ');
  const milkFat=words.includes('חלב')&&words.includes('לקטוז')&&words.find(w=>/^\d+(?:\.\d+)?%$/.test(w));
  const seen=new Set(),results=[];
  function add(product) {
    const id=skuIdentity(product.id);
    if(seen.has(id))return;
    const p=product.searchKey?product:indexItem(product);
    if(milkFat&&!p.nameKey?.split(' ').includes(milkFat))return;
    if(numeric){
      if(id!==skuIdentity(q))return;
    }else if(englishPhrase&&p.review==='missing'&&p.alias&&catalogText(displayName(p.alias)).includes(catalogTextRaw)){
      // Match the displayed phrase before translation splits it into unrelated words.
    }else if(p.titleKey===catalogTextRaw||p.searchKey.includes(catalogTextRaw)&&[p.fullName,p.alias,p.manufacturer,p.brand].some(v=>v&&catalogText(v)===catalogTextRaw)){
      // Exact source labels take precedence over translation and ingredient expansion.
    }else if(intent){
      if(!familyMatch(p,intent))return;
    }else if(eggs){
      if(!names.every(w=>/^(?:xl|l|m|s|\d+|ביצים)$/.test(w)?(' '+p.nameKey+' ').includes(' '+w+' '):p.nameKey.includes(w)))return;
    }else if(!words.every(w=>p.searchKey.includes(w)||(/[a-z]/i.test(w)&&latinSearchKey(p).includes(w)))&&
      !names.every(w=>p.nameKey.includes(w)))return;
    const title=p.titleKey;
    let score=numeric || title===q?50:title.startsWith(q)?40:title.includes(q)?30:words.every(w=>title.includes(w))?20:10;
    // A reviewed family is relevant only when the match goes beyond the department name.
    if(skuInfo(p.id)&&(eggs||intent||names.every(w=>p.nameKey.includes(w)))){
      score+=60;
      if(!/אומגה|חופש|אורגני|קפוא/.test(skuInfo(p.id).he))score+=10;
      if(/(?:^|\D)12(?:\D|$)/.test(title))score+=5;
    }
    if(title===q)score+=100;
    if(intent && !intent.rest.length){
      const facet=productFacet(p);
      if(p.id==='produce:'+intent.family.id)score+=1200;
      else if(facet==='fresh')score+=600;
      else if(facet==='drinks')score+=/^מיץ/.test(title)?360:300;
    }
    seen.add(id);results.push({p,score});
  }
  for(const p of local)add(p);
  for(const p of remote)add(p);
  return results.sort((a,b)=>b.score-a.score).map(r=>r.p);
}
export function facetCounts(list) {
  const result={fresh:0,drinks:0,other:0};
  for(const p of list)result[productFacet(p)]++;
  return result;
}
