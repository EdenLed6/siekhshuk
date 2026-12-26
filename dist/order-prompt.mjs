import {ui,isEnglish,displayName,displayCity} from './locale.mjs';
import {validItems} from './compare.mjs';
import {originalSku,skuInfo,familyById} from './equivalents.mjs';

export function orderLink(value) {
  try {
    const url=new URL(value);
    return url.protocol==='https:' && !url.username && !url.password ? url.href : '';
  } catch {return '';}
}

const oneLine=value=>String(value??'').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]+/g,' ').trim();
const amount=value=>ui((value/100).toFixed(2)+' ₪','₪'+(value/100).toFixed(2));

function productLines(store,basket,getProduct,brief) {
  return validItems(basket).map(([id,qty])=>{
    const original=originalSku(id);
    const chosen=original||id.startsWith('family:')?store.selectedSkus?.[id]:null;
    const code=chosen||original||id;
    const p=getProduct(code)||getProduct(id)||{};
    const weighed=id.startsWith('produce:')||p.unit==='kg';
    const known=brief&&(skuInfo(code)||familyById(code));
    const name=known&&!known.warning?oneLine(ui(known.he,known.en)):oneLine(displayName(p.alias||p.fullName||p.name))||id;
    const size=oneLine(displayName(p.size));
    const brand=oneLine(displayName(p.brand));
    const description=[name,known?.he?.includes(' · ')||name.includes(brand)?'':brand,
      weighed||(brief&&(/^1 (?:יחידה|יחידות|units?)$/i.test(size)||name.includes(size)))?'':size].filter(Boolean);
    const quantity=weighed?qty+ui(' ק״ג',' kg'):qty===1?ui('אריזה אחת','1 pack'):qty+ui(' אריזות',' packs');
    const product=[...new Set(description)].join(' · ');
    if(brief)return '• '+product+' · '+quantity;
    const identifyingCode=!weighed&&/^\d{8,14}$/.test(code)?ui(' · ברקוד ',' · barcode ')+code:'';
    const unit=store.prices?.[id];
    const quote=Number.isSafeInteger(unit)&&unit>0?ui(' · מחיר שדווח בהשוואה ',' · reported price ')+amount(unit)+(weighed?ui(' לק״ג',' per kg'):ui(' לאריזה',' per pack')):'';
    return '• '+product+identifyingCode+ui(' · כמות ',' · quantity ')+quantity+quote;
  });
}

export function shoppingList(store,basket,getProduct) {
  return productLines(store,basket,getProduct,true).join('\n');
}

export function orderPrompt(store,city,basket,getProduct) {
  const url=orderLink(store?.orderUrl);
  if(!url)return '';
  const lines=productLines(store,basket,getProduct,false);
  if(!lines.length)return '';
  const merchant=oneLine(displayName(store.name||store.chain))||ui('החנות שנבחרה','the selected store');
  const minimum=store.minimumAgorot, fee=store.deliveryFeeAgorot;
  const terms=[];
  if(Number.isSafeInteger(minimum)&&minimum>=0)terms.push(ui('מינימום הזמנה ','minimum order ')+amount(minimum));
  if(Number.isSafeInteger(fee)&&fee>=0)terms.push(ui('דמי משלוח ','delivery fee ')+amount(fee));
  if(isEnglish()){
    return [
      'Use the browser (Computer Use) to prepare a delivery order from '+merchant+'.',
      url,
      city?'Delivery town: '+oneLine(displayCity(city))+'. Confirm that the store delivers to my address.':'Ask me for my delivery town when needed.',
      '',
      'My basket:',...lines,'',
      ...(terms.length?['Reported terms: '+terms.join(' · ')+'. Verify at checkout.']:[]),
      'Match each barcode, brand and pack size. For loose produce, match the variety and weight requested. If an item is missing or the match is uncertain, ask me before substituting. Do not add items to meet the order minimum.',
      'Avoid duplicates if my cart already contains items. Ask me before removing anything. Let me enter my login, full address and payment details directly on the retailer’s website.',
      'At checkout, verify quantities, current prices, delivery fees, other charges, the order minimum and the delivery slot. Show me the basket, any changes and the final total. Wait for my explicit approval of the total and delivery slot before placing the order.'
    ].join('\n');
  }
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
