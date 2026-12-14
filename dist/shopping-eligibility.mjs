// Checkout lines can share a GTIN with goods at another retailer. Match the
// displayed title, never an incidental mention of a deposit or a promotion.
export function checkoutLine(item){
  const title=String(item?.name??'').replace(/[\u200e\u200f"'״׳]/g,'').replace(/\s+/g,' ').trim();
  if(/^(?:ה\.?נ\.?\s*)?קופון(?:\s|$)/.test(title))return 'coupon';
  if(/^(?:דמי משלוח|משלוחים נשר \d+|משלוח ענק אונליין)(?:שח|\s|$)/.test(title))return 'delivery';
  if(/^(?:ארגז פי?קדון|פי?קדון חוזר|בקבוק חוזר \d+\s*מל פקד)(?:[. ]|ון|$)/.test(title))return 'deposit';
  if(/^(?:בקבוק בירה חוזר ריק|בקבוק ריק קרלסברג|פי?קדון 1\.20 שח בקבוק)$/.test(title))return 'deposit';
  if(/^(?:גמר מלאי 10 ?שח|10 ?שח מבצע מאפית|מבצע סוף יום 1)$/.test(title))return 'promotion';
  if(/^זיכוי\s*\/\s*חיוב שיקלי$/.test(title))return 'adjustment';
  if(/^תרומה שמחה לילד$/.test(title))return 'donation';
  return '';
}

// A legacy saved basket can load before its labels. Use these known codes
// only while there is no title. A named product takes precedence.
const legacyCodes=new Set([
  '7290000000091','7290000223124','7290000474922','7290000799810','7290011133450',
  '7290110557676','7290112345981','7290115675894','7290116931975','7290118663768',
  '7290123821399','7296073248750','7296073384298','7290019865896','7290014855397',
  '7290003119509','7290011018849','7290013584328','7290117903933','7290113196308'
]);
export function inactiveBasketLine(p){
  return p.name&&p.name!==p.id?Boolean(checkoutLine(p)):legacyCodes.has(String(p.id).replace(/^0+/, ''));
}
