import {validItems} from './compare.mjs';

export function orderLink(value) {
  try {
    const url=new URL(value);
    return url.protocol==='https:' && !url.username && !url.password ? url.href : '';
  } catch {return '';}
}

const oneLine=value=>String(value??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g,' ').trim();
const amount=value=>(value/100).toFixed(2)+' ₪';

export function orderPrompt(store,city,basket,getProduct) {
  const url=orderLink(store?.orderUrl), items=validItems(basket);
  if(!url || !items.length)return '';
  const merchant=oneLine(store.name||store.chain)||'החנות שנבחרה';
  const lines=items.map(([id,qty])=>{
    const p=getProduct(id)||{};
    const weighed=id.startsWith('produce:')||p.unit==='kg';
    const name=oneLine(p.name)||id;
    const description=[name,oneLine(p.brand),weighed?'':oneLine(p.size)].filter(Boolean);
    const identifyingCode=!weighed&&/^\d{8,14}$/.test(id)?' · ברקוד '+id:'';
    const unit=store.prices?.[id];
    const quote=Number.isSafeInteger(unit)&&unit>0?' · מחיר שדווח בהשוואה '+amount(unit)+(weighed?' לק״ג':' לאריזה'):'';
    return '• '+[...new Set(description)].join(' · ')+identifyingCode+' · כמות '+(weighed?qty+' ק״ג':qty===1?'אריזה אחת':qty+' אריזות')+quote;
  });
  const minimum=store.minimumAgorot, fee=store.deliveryFeeAgorot;
  const terms=[];
  if(Number.isSafeInteger(minimum)&&minimum>=0)terms.push('מינימום הזמנה '+amount(minimum));
  if(Number.isSafeInteger(fee)&&fee>=0)terms.push('דמי משלוח '+amount(fee));
  return [
    'השתמש בדפדפן (Computer Use) כדי להכין עבורי הזמנת משלוח בחנות '+merchant+'.',
    url,
    city?'יישוב למשלוח: '+oneLine(city)+'. בדוק באתר שהמשלוח מגיע לכתובת שלי.':'בקש ממני את יישוב המשלוח כשיידרש.',
    '',
    'הסל שלי:',...lines,'',
    ...(terms.length?['תנאים שדווחו בהשוואה: '+terms.join(' · ')+'. יש לאמת בקופה.']:[]),
    'התאם ברקוד, מותג וגודל אריזה. בתוצרת לפי משקל התאם את סוג הפרי או הירק ואת המשקל המבוקש. אם מוצר חסר או שההתאמה אינה ברורה, בקש ממני לבחור לפני החלפה. אל תוסיף פריטים כדי להגיע למינימום.',
    'אם כבר יש מוצרים בעגלה, הימנע מכפילויות ושאל אותי לפני הסרת פריטים קיימים. אם נדרשים התחברות, כתובת מלאה או תשלום, אפשר לי להזין אותם באתר החנות.',
    'בדוק בקופה את הכמויות והמחירים בפועל, דמי המשלוח, חיובי החובה, מינימום ההזמנה וחלון האספקה. הצג לי את הסל, השינויים והסכום הכולל. המתן לאישור מפורש שלי לסכום ולחלון המשלוח, ורק אז בצע את ההזמנה.'
  ].join('\n');
}
