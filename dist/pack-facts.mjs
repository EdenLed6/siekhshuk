import {catalogText} from './catalog-search.mjs';
import {classifyProduct} from './departments.mjs';
import {checkoutLine} from './shopping-eligibility.mjs';

// Only literal pack evidence. A search alias, neighboring SKU or brand never
// supplies a container. Keep specific retail objects and ingredients separate.
const forms=new Map([
  ['carton','carton'],['קרטון','carton'],
  ['bottle','bottle'],['בקבוק','bottle'],
  ['can','can'],['פחית','can'],
  ['jar','jar'],['צנצנת','jar'],
  ['tub','tub'],['דלי','tub'],
  ['cup','cup'],['גביע','cup'],
  ['box','box'],['קופסא','box'],['קופסה','box'],
  ['pouch','pouch'],['פאוץ','pouch'],
  ['tube','tube'],['שפופרת','tube'],['טיוב','tube'],
  ['pump','pump'],['משאבה','pump'],
  ['spray','spray'],['תרסיס','spray'],['ספריי','spray'],['ספרי','spray'],
  ['bag','bag'],['שקית','bag'],
  ['roll','roll'],['גליל','roll']
]);
const shades={כתום:'#ed821b',כחול:'#2166b1',אדום:'#c73130',ירוק:'#328653',סגול:'#844aa4',
  ורוד:'#db79a7',צהוב:'#f2c02e',לבן:'#f8f8f6',שחור:'#292a2b'};
function shade(text){
  const match=/^(?:בצבע|בגוון) (כתום|כחול|אדום|ירוק|סגול|ורוד|צהוב|לבן|שחור)(?:ה|ים|ות)?(?: |$)/.exec(text);
  return match?shades[match[1]]:'';
}
function applicable(form,t,dept){
  switch(form){
    case 'bottle':return !/^(?:baby|cleaning)$/.test(dept)&&!/מוברק|גומי בקבוק|שישיית |מאם |אוונט |סוכריות בקבוק|בונבוניירה בקבוק|בקבוק (?:תינוק|שתיה|שתייה|מים חמים|תרמי|ספורט|פלסטיק|טריטן|תינוקות)|בקבוקי |(?:מברשת|פתחן|מנקה|פטמה|פקק) ל?בקבוק|baby bottle/.test(t)&&
      (!/^בקבוק /.test(t)||/מיץ|חלב|יין|בירה|מים|קולה|סודה|משקה|שמן|רוטב|לימונדה|שמפו|סבון/.test(t));
    case 'carton':return /חלב|רויון|משקה|מיץ |ספרינג|שוקו|שמנת|milk|juice/.test(t)&&!/כוס|תבני|גירוד|מתנה|אפיה|צלחת/.test(t);
    case 'tub':return /יוגורט|גבינ|חומוס|טחינה|סלט|שמנת|גליד|מטליות|מגבונים|yogurt|cream/.test(t);
    case 'cup':return /יוגורט|מעדן|גבינה|שמנת|קוטג|יוג |yogurt/.test(t)&&!/גליד|וופל|ופל|קרמיקה|אפיה/.test(t);
    case 'box':return /בקופס[הא] |(?:^| )קופס[הא]$|(?:^| )קופס[הא] \d| box$/.test(t)&&!/אחסון|קופס[תאה] אוכל|לשיניים|פח ריק|מעוצבת/.test(t);
    case 'bag':return !/שומרת קור|אשפה|זבל|מתנה|אחסון|קירור|רוכסן|סנדויץ|בלונים|נשיאה|שקית ל/.test(t)&&
      (!/^שקית /.test(t)||/מילוי|נוזל|חלב|סבון|שוקו/.test(t));
    case 'pouch':return !/איפור|תיק|ארנק|אביזר/.test(t);
    case 'pump':return /סבון|תחליב|רחצה|נוזל|קרם|שמפו|מרכך|soap|lotion/.test(t);
    case 'roll':return /מטליות|מגב(?:ת|ות)|נייר|טואלט|אלומיניום|מפה|מפת |ניילון|מפות|אלבד|paper|foil/.test(t);
    case 'jar':return !(dept==='cleaning'&&/^צנצנת /.test(t))&&!/זכוכית עם מכסה|זכוכית מעוצבת|אחסון|זכוכית ל|הרמטי|ריקה|למילוי|לשימור/.test(t);
    case 'can':return !/סקוויז|בובה|צעצוע|נר נשמה|ריח לרכב|מרענן/.test(t);
    case 'spray':return !/אושן ספריי|ocean spray|ספרי (?:ילדים|קריאה|צביעה)|שפריצר ריק|צעצוע/.test(t)&&dept!=='leisure';
    default:return true;
  }
}
const excluded=/סיגרי|צסטרפילד|מרלבורו|ניקוטין|טבק|נרגילה|פילטרים|עישון|נייר גלגול|tobacco|cigarette|פיקדון|פקדון|זיכוי|חוזר ריק|(?:^| )(?:ריק|ריקה|או|סט|(?:ללא|בלי) (?:משאבה|בקבוק|פקק|ספריי|תרסיס|אריזה|קרטון|שקית|מארז))(?: |$)/;
const multi=/(?:^| )(?:מארז|מאגדת|אריזת|אריזה|multipack|multi pack)(?: |$)|(?:^| )(?:[2-9]|[1-9]\d) *(?:יח *)?[x×*] *\d+(?:\.\d+)? *(?:ג|גר|גרם|מל|מיליליטר|ליטר|ל|ml|g|kg|l)(?: |$)/;
const candidate=/קרטון|בקבוק|פחית|צנצנת|דלי|גביע|קופס|פאוץ|שפופרת|טיוב|משאבה|תרסיס|ספרי|שקית|גליל|מארז|מאגדת|אריז|[×*]|\dx|[a-z]{3}/i;

// Normalize fields independently: a name ending in "5X" must not turn a
// separate 85 g size into a fictitious five-pack.
function normalize(value){
  return catalogText(value).replace(/[\x60%():;]|(?<!\d)\.|\.(?!\d)/g,' ')
    .replace(/([א-תa-z])(?=\d)|(\d)(?=[א-תa-z])/g,'$1$2 ').replace(/\s+/g,' ').trim();
}

export function packFacts(product){
  if(typeof product?.name!=='string'||!product.name.trim()||product.review||product.kind==='weighed'||product.department==='smoking')return null;
  const raw=product.name+' '+(product.size||'');
  if(!candidate.test(raw)||/https?:|www\.|[<>]|\+(?!משאבה)/i.test(raw)||checkoutLine(product))return null;
  const title=normalize(product.name),size=normalize(product.size);
  const t=(title+' '+size).trim();
  if(excluded.test(t))return null;
  const words=t.split(' ');
  let form='',color='';
  for(let i=0;i<words.length;i++){
    const word=words[i].replace(/^ו(?=[א-ת])/,'');
    const key=forms.get(word)||(word.startsWith('ב')?forms.get(word.slice(1)):null);
    if(!key)continue;
    if(form)return null;
    form=key;
    color=shade(words.slice(i+1,i+3).join(' '));
  }
  const wrapped=multi.test(title)||multi.test(size);
  if(!form&&!wrapped)return null;
  const dept=classifyProduct(product).id;
  if(dept==='smoking'||/מארז קרטון חלון|מארז (?:ריק|מתנה ריק)|מארז ל(?:בקבוק|מתנה)|חבילה מעורבת/.test(t))return null;
  if(wrapped)return {form:'pack',color:'',cap:''};
  if(!applicable(form,t,dept))return null;
  const cap=/^(?:carton|bottle|tube|jar)$/.test(form)?shade(t.split(' פקק ')[1]||''):'';
  return {form,color,cap};
}
