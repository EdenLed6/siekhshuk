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

export function reportedMaker(p){
  if(p.featured||p.review||p.kind==='weighed'||p.flexible)return '';
  // A raw source field without a declared pack is too weak to show on a card.
  const label=makerName(p.manufacturer)||(p.size?makerName(p.brand):'');
  return /,|רחוב|שדרות|ת\.ד\.|שיווק|הפצות|חנויות|מותגים שונים|ללא שם|לא מזוהה|קמעונאות| בע$|^(?:סין|ישראל|גרמניה|צרפת|איטליה|טורקיה|אנגליה|פולין)$/.test(label)?'':label;
}
