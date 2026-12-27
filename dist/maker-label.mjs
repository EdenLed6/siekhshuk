const clean=s=>String(s??'').replace(/\s+/g,' ').trim();
const normalize=s=>clean(s).toLowerCase().replace(/['"׳״\x60]/g,'');
const letters=/[א-תa-z]/i;
const reject=/[<>@{}\\\u0000-\u001f\u202a-\u202e\u2066-\u2069]|https?:|www\.|\d{8}|מבצע|ביטול|למחיקה|לא פעיל|מבוטל|טעות|הנחה|חינם/i;
export function makerName(value){
  const label=clean(value);
  if(!letters.test(label)||label.length<2||label.length>82||reject.test(label)||/[.,\/:+(\-]$/.test(label))return '';
  if(/^(?:קריות זול|מותגים|מותג פרטי|כללי|אחר|שונות|שונים|יצרן|מותג|ללא|אין|לא ידוע|לא רלוונטי|ללא יצרן|unknown|null|none|na)$/i.test(label))return '';
  if(/ייבוא|יבוא|הפצה|מחסן|ספק|מוצרים שונים|רשתות|לא מוגדר|משווק|מיוצר|עבור|היצרן|&#|בעמ.+|[:;]/.test(normalize(label)))return '';
  if(/\d/.test(label)&&!/\b(?:18|19|20)\d{2}\b/.test(label))return '';
  if(label.length>=49||[19,20].includes(label.length)&&!/בעמ$/.test(normalize(label)))return '';
  if(label.includes('(')!==label.includes(')'))return '';
  return label;
}

const eligible=p=>p&&!p.featured&&!p.review&&p.kind!=='weighed'&&!p.flexible&&p.unit!=='kg'&&!!p.size;
const ambiguous=/,|רחוב|שדרות|ת\.ד\.|הפצות|חנויות|מותגים שונים|ללא שם|לא מזוהה|קמעונאות| בע$|^(?:סין|ישראל|גרמניה|צרפת|איטליה|טורקיה|אנגליה|פולין)$|יבואן|ייבואן|יצרן|יצרנית|import|distribu|supplie|wholesale|marketer|retailer|manufactured by/i;
const company=s=>normalize(s).replace(/\s+בעמ$/,'');
function roleName(value){
  const label=typeof value==='string'?makerName(value):'';
  return !label||ambiguous.test(label)?'':label;
}

// Parse only explicit role declarations, never a company that merely imports goods.
export function importerName(value){
  const raw=clean(value);
  const match=/^(?:ה?יי?בואן(?: ומשווק)?|importer|imported by)\s*:\s*(.+)$/i.exec(raw);
  if(!match||([19,20,23,24,25,39,40,49,50].includes(raw.length)&&!/בעמ$/.test(normalize(raw))))return '';
  if(/^[א-תa-z]\.\s*[א-תa-z]{1,3}$/i.test(match[1]))return '';
  return roleName(match[1]);
}

export function reportedImporter(p){
  if(!eligible(p))return '';
  const label=roleName(p.importer),raw=importerName(p.brand);
  return raw&&company(label)!==company(raw)?'':label;
}

export function reportedMaker(p){
  if(!eligible(p))return '';
  const label=roleName(p.manufacturer);
  if(!label||/שי?ווק|סחר|טריידינג|מפיץ|מפיצים|אחזקות|trading|marketing/i.test(label))return '';
  if([p.importer,importerName(p.brand)].some(name=>name&&company(name)===company(label)))return '';
  return label;
}
