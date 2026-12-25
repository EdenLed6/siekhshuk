import {catalogText} from './catalog-search.mjs';
import {classifyProduct} from './departments.mjs';
import {productShape} from './product-shapes.mjs';
import {visualKind} from './visual-library.mjs';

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
function photo(t,category){
  if(!['fruit','vegetables'].includes(category))return '';
  if(/^(?:אוכמניות(?: כחולות)?(?: טריות)?|fresh blueberries)(?: 125(?: ג| גר| גרם|g)?)?$/.test(t))return 'fresh-blueberry';
  if(/^אבוקדו(?: בתפזורת| מוכן לאכילה)?$/.test(t))return 'fresh-avocado';
  if(/^תפוח(?:י עץ בתפזורת| עץ אדום| האניקריספ)$/.test(t))return 'fresh-apple';
  if(/^ברוקולי(?: ארוז(?: א אדמה| א\.אדמה)?| טרי)$/.test(t))return 'fresh-broccoli';
  if(/^(?:קישוא )?זוקיני(?: ארוז| טרי)?$/.test(t))return 'fresh-zucchini';
  return '';
}

const fresh=new Set('blueberry strawberry orange banana apple avocado cucumber tomato carrot onion purpleOnion potato pear lemon'.split(' '));
const specific=new Set(['whiteCheese','hummus','slices','tahini','pretzel','cottage','ptitim','couscous','strawberry','potato','purpleOnion','onion','pear','lemon']);
function single(item){
  const title=catalogText(item.name||item.titleKey||'').replace(/^(?:מארז |סלסלת |סלסילת |שקית |אריזת |רשת )/,'');
  const category=classifyProduct(item).id;
  let art=rules.find(([pattern])=>pattern.test(title))?.[1]||category;
  if(fresh.has(art)&&(!['fruit','vegetables'].includes(category)||/מיובש|קפוא|מצופה|בטעם|dried|frozen|yogurt/.test(title)))art=category;
  const key=photo(title,category)||(!specific.has(art)&&productShape(item));
  const kind=visualKind(key);
  return kind?{kind,key,art,category}:{kind:'illustration',key:'art-'+art,art,category};
}

export function productVisual(product){
  const items=product?.choices;
  if(!items?.length)return single(product||{});
  const first=single(items[0]);
  if(items.every(item=>single(item).key===first.key))return first;
  const category=items.every(item=>classifyProduct(item).id===first.category)?first.category:'other';
  return {kind:'illustration',key:'art-'+category,art:category,category};
}
