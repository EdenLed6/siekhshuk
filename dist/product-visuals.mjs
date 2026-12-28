import {careRecipe} from './care-art.mjs';
import {pantryRecipe} from './pantry-art.mjs';
import {catalogText} from './catalog-search.mjs';
import {classifyProduct} from './departments.mjs';
import {productShape} from './product-shapes.mjs';
import {packFacts} from './pack-facts.mjs';
import {reviewedPacks} from './pack-library.mjs';
import {visualKind} from './visual-library.mjs';
import {looseProduceCandidate} from './pack-cards.mjs';
import {lettuceKey} from './lettuce-art.mjs';
import {fruitKey} from './fruit-art.mjs';
import {vegetableKey} from './vegetable-art.mjs';
import {studioRecipe,studioKey} from './studio-art.mjs';

const rules=[
  [/^(?:תה(?: |$)(?!קר(?: |$))|tea(?: |$))/,'tea'],
  [/^(?:שוקולד (?:פרה|חלב|מריר|לבן|בלגי|ממולא)|chocolate bar)/,'chocolate'],
  [/^(?:טחינה גולמית|tahini)/,'tahini'],[/^(?:פתיתים (?:אפויים|אורז|קוסקוס)|ptitim)/,'ptitim'],
  [/^(?:קוסקוס|couscous)/,'couscous'],[/^(?:קורנפלקס|דגני בוקר|corn flakes)/,'cereal'],
  [/^(?:בייגלה שמיניות|pretzels)/,'pretzel'],
  [/^(?:גבינ(?:ה|ת) .*(?:פרוסה|פרוסות)|sliced cheese)/,'slices'],
  [/^(?:אוכמניות(?! בציפוי)|blueberr)/,'blueberry'],[/^(?:תות שדה|תותים|strawberr)/,'strawberry'],
  [/^(?:תפוחי? אדמה|תפוא|potato)/,'potato'],[/^(?:תפוח|apple)/,'apple'],
  [/^(?:אגס|pear)/,'pear'],[/^(?:גזר|carrot)/,'carrot'],[/^(?:אבוקדו|avocado)/,'avocado'],
  [/^(?:תפוז(?:ים?)?(?= |$)|orange)/,'orange'],[/^(?:בננ(?:ה|ות)(?= |$)|banana)/,'banana'],[/^(?:לימו(?:ן|נים)|lemon)/,'lemon'],
  [/^(?!.*(?:מרוסק|מיובש|חתוכ|קצוצ|קלופ))(?:עגבני|tomato)/,'tomato'],
  [/^(?!.*(?:מלח|חומץ|כבוש|חמוצ))(?:מלפפו|cucumber)/,'cucumber'],
  [/^(?:בצל סגול|red onion)/,'purpleOnion'],[/^(?:בצל|onion)/,'onion'],
  [/^(?:קוטג|cottage)/,'cottage'],[/^(?:יוגורט|מעדן|yogu)/,'yogurt'],
  [/^(?:גבינה לבנה|גבינת שמנת)/,'whiteCheese'],[/^חומוס(?!.*(?:גרג|יבש|קמח))/,'hummus'],
  [/^(?:מים מינר|מי עדן|נביעות|סודה(?: |$)|water)/,'water'],[/^(?:קוקה קולה|פפסי|cola)/,'cola'],
  [/^(?:שמן (?:זית|קנולה|חמני|סויה)|olive oil)/,'oil'],[/^(?:קפה |נסקפה|coffee)/,'coffee'],
  [/^(?:אורז |rice)/,'rice'],[/^(?:קמח |flour)/,'flour'],[/^(?:ספגטי|מקרוני|פסטה |פנה |pasta)/,'pasta'],
];

// Only an explicit fresh-produce name can select a photograph. Do not use aliases,
// search terms or historical matches to identify a product after a catalog refresh.
function photo(item,category){
  if(!['fruit','vegetables'].includes(category)||!looseProduceCandidate(item))return '';
  const t=catalogText(item.name);
  if((item.fullName&&catalogText(item.fullName)!==t)||(item.alias&&catalogText(item.alias)!==t))return '';
  if(/^(?:אוכמניות(?: כחולות)?(?: טריות| בתפזורת)?|fresh blueberries)$/.test(t))return 'fresh-blueberry';
  if(t==='אבוקדו בתפזורת')return 'fresh-avocado';
  if(t==='תפוחי עץ בתפזורת')return 'fresh-apple';
  if(/^ברוקולי(?: טרי| בתפזורת)?$/.test(t))return 'fresh-broccoli';
  if(/^(?:קישוא )?זוקיני(?: טרי| בתפזורת)?$/.test(t))return 'fresh-zucchini';
  return '';
}

const fresh=new Set('blueberry strawberry orange banana apple avocado cucumber tomato carrot onion purpleOnion potato pear lemon'.split(' '));
const specific=new Set(['whiteCheese','hummus','slices','tahini','pretzel','cottage','ptitim','couscous','strawberry','potato','purpleOnion','onion','pear','lemon']);
const reviewed=new Map(reviewedPacks.map(row=>[row[0],row]));
function packFor(item,category){
  if(!item.id||item.review||item.kind==='weighed'||category==='smoking')return;
  const row=reviewed.get(String(item.id));
  if(row){
    const [,name,size,brand,key,mark]=row;
    if(item.name===name&&item.size===size&&(item.brand??'')===brand){
      return {kind:'render',key,pack:'reviewed',mark};
    }
    return;
  }
  const form=packFacts(item)?.form;
  if(!form)return;
  const name=catalogText(item.name);
  let shape=form;
  if(form==='can'&&category!=='drinks')shape='tin';
  if(form==='bottle'&&name.includes('זכוכית'))shape='glass';
  if(form==='spray'){
    if(/אף|נזלת/.test(name))shape='nasal';
    else if(/שמן|אפייה|בישול/.test(name)&&category==='pantry')shape='cooking';
    else if(/דאו|דיאו|אירוסול|לשיער|אנטי פרספירנט/.test(name))shape='aerosol';
    else if(category!=='cleaning')shape='mist';
  }
  if(form==='pack'&&/פחיות|שישיית בקבוקים/.test(name))shape='wrap';
  const key='form-'+shape;
  if(visualKind(key))return {kind:'render',key,pack:'form'};
}

function single(item,individual=true,allowLoose=individual){
  const title=catalogText(item.name||item.titleKey||'').replace(/^(?:מארז |סלסלת |סלסילת |שקית |אריזת |רשת )/,'');
  const category=classifyProduct(item).id;
  let art=rules.find(([pattern])=>pattern.test(title))?.[1]||'neutral';
  if(fresh.has(art)&&(!['fruit','vegetables'].includes(category)||/מיובש|קפוא|מצופה|בטעם|dried|frozen|yogurt/.test(title)))art='neutral';
  const pack=individual&&packFor(item,category);
  if(pack?.pack==='reviewed')return {...pack,art,category};
  const loose=allowLoose&&photo(item,category);
  if(loose)return {kind:'photo',key:loose,art,category};
  const prepared=/בחומ|כבו(?:ש|$)|במלח|מיונז|ממולא|מיוב|מקורמל|קפוא|בהקפאה|מבוש|מוחמ|חמיצ|וואקום|^עגבני.*(?:קלופ|חתוכ|לתוכ)|^חציל אש|שום שאטה/;
  if(category==='vegetables'&&prepared.test(title)){
    return pack?{...pack,art:'neutral',category}:{kind:'illustration',key:'art-neutral',art:'neutral',category};
  }
  const drawing=lettuceKey(item)||vegetableKey(item,category)||(category==='fruit'&&fruitKey(catalogText(item.name)));
  if(drawing)return {kind:'illustration',key:drawing,art:drawing,category};
  const studio=studioRecipe(title,category)||pantryRecipe(title,category)||careRecipe(title,category);
  if(studio)return {kind:'illustration',key:studioKey(studio),studio,art,category};
  if(pack)return {...pack,art,category};
  if(art==='blueberry')return {kind:'illustration',key:'art-blueberry',art,category};
  const key=!specific.has(art)&&productShape(item);
  const kind=visualKind(key);
  return kind?{kind,key,art,category}:{kind:'illustration',key:'art-'+art,art,category};
}

export function productVisual(product){
  const items=product?.choices;
  if(!items?.length)return single(product||{});
  if(items.length===1)return single(items[0],true,false);
  // A reviewed egg family can include trays with different colors and arrangements.
  if(product.family?.id?.startsWith('family:eggs-')&&items.every(item=>classifyProduct(item).id==='eggs')){
    return {kind:'render',key:'eggs',category:'eggs',art:'eggs'};
  }
  // A family card must not advertise one particular manufacturer's package.
  const first=single(items[0],false);
  if(items.every(item=>single(item,false).key===first.key))return first;
  const category=items.every(item=>classifyProduct(item).id===first.category)?first.category:'other';
  return {kind:'illustration',key:'art-neutral',art:'neutral',category};
}
