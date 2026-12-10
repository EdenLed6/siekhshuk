import {ui,isEnglish,displayName,displayCity,storeHeading} from './locale.mjs';

const deliveryNotes=new Map([
  ["פורסם שירות בחלק משכונות פתח תקווה. מינימום הזמנה למשלוח 400 ₪; דמי משלוח 32 ₪ בהדר גנים, עמישב, בלינסון וכפר סירקין, ו-34 ₪ בשאר אזורי השירות. יש לאשר כתובת ומחיר בקופה.", 'Published service covers some Petah Tikva neighborhoods. Minimum delivery order ₪400; delivery ₪32 in Hadar Ganim, Amishav, Beilinson and Kfar Sirkin, and ₪34 in other serviced areas. Confirm your address and price at checkout.'],
  ['בחירת אזור המשלוח באתר הרשת כוללת את היישוב. זמינות לכתובת ודמי משלוח נקבעים בקופה.', 'The retailer lists this town. Confirm your address and delivery fee at checkout.'],
  ['בחירת היישוב בטופס המשלוחים של שופרסל החזירה אישור הגעה. את הכתובת, הזמינות והמחיר מאשרים בקופה.', 'Shufersal confirmed delivery to this town. Check your address, availability and price at checkout.'],
  ['החנות מציעה מגשי פירות. האספקה כפופה לאישור כתובת אצל החנות.', 'This store sells fruit platters. Contact the store to confirm delivery to your address.'],
  ['היישוב מופיע במחירון המשלוחים. המינימום ודמי המשלוח נבדקים בקופה. תיאום חריג עשוי לשנות את דמי המשלוח.', 'The town appears in the delivery fee list. Confirm the minimum and fee at checkout. Special delivery arrangements may change the fee.'],
  ['טופס המשלוחים של רמי לוי הציג מועדי אספקה ליישוב. המחיר הסופי, חלון המשלוח והכתובת מאושרים אצל הרשת.', 'Rami Levy offered delivery slots for this town. Confirm the final price, slot and address at checkout.'],
  ['החנות מפרסמת אזור משלוח שחופף לחלק מהיישוב. זמינות לכתובת, מינימום ודמי שירות ומשלוח נקבעים בוולט.', 'This store serves part of the town. Wolt confirms address availability, order minimum, service charges and delivery fees.'],
  ['היישוב משויך למוקד הליקוט בבחירת המשלוח באתר הרשת. חלון משלוח, כתובת ועלויות נקבעים בקופה.', 'The retailer assigns this town to this fulfilment centre. Confirm your delivery slot, address and charges at checkout.'],
  ['העיר כלולה באזור המשלוחים. מינימום הזמנה 500 ₪. דמי טיפול רגילים 35.90 ₪ ועשויים להשתנות לפי הרכב הסל. שקיות מחויבות בנפרד. יש לאשר כתובת באתר הרשת.', 'This town is in the delivery area. The minimum order is ₪500. The usual handling fee is ₪35.90 and can vary by basket. Bags cost extra. Confirm your address with the retailer.'],
  ['מחירון מקוון לדוגמה. הרשת מפיצה הזמנות ממספר סניפים ומרלו״גים. שיוך המחירון לכתובת לא אומת. בתל אביב ובירושלים הרשת מפרטת אזורים מוגבלים. דמי המשלוח המפורסמים הם 35.90 ₪.', 'Example online price list. Orders ship from several stores and fulfilment centres. The list has not been matched to your address. The retailer lists restricted areas in Tel Aviv and Jerusalem. The published delivery fee is ₪35.90.'],
  ['מחירי המוצרים תועדו בחנות רמי לוי למוקד המשלוח ששויך ליישוב. חלון אספקה ותשלום סופי מאושרים בקופה.', 'Prices were recorded at the Rami Levy online store serving this town. Confirm the delivery slot and final total at checkout.'],
  ['הנקודה בתוך מפת השירות שפורסמה.', 'Your location is inside the published delivery area.'],
  ['פורסם שירות ביישוב. יש לאשר כתובת בהזמנה.', 'The retailer serves this town. Confirm your address when ordering.'],
  ['באפשרויות עם מפת משלוחים נבדקה הנקודה שנבחרה. בשאר הרשתות נבדק כיסוי היישוב. הרשת מאשרת כתובת, עלויות וחלון אספקה.', 'We checked your location against delivery maps where available. Other retailers list service by town. Confirm your address, fees and delivery slot at checkout.'],
  ['מוצגים מחירוני חנויות שמפרסמות שירות לפחות בחלק מן היישוב. את הכיסוי לכתובת, העלויות וחלון האספקה מאשרים אצל הרשת.', 'These stores publish delivery coverage for at least part of your town. Confirm your address, fees and delivery slot with the retailer.']
]);

export function deliveryText(note){
  if(!note||!isEnglish())return note||'';
  const fee=note.match(/ מחיר המשלוח המרבי ליישוב הוא ([\d.]+) ₪, לפי הכתובת\.$/);
  const base=fee?note.slice(0,fee.index):note;
  const translation=deliveryNotes.get(base)||displayName(base);
  return fee?translation+' The maximum delivery fee is ₪'+fee[1]+', depending on the address.':translation;
}

export function merchantOptions(offers,esc,link,action=()=> '') {
  return offers.map(s=>{
    const fee=Number.isSafeInteger(s.deliveryFeeAgorot)?ui('משלוח '+s.deliveryFeeAgorot/100+' ₪','Delivery ₪'+s.deliveryFeeAgorot/100):'';
    const minimum=Number.isSafeInteger(s.minimumAgorot)?ui('הזמנה מ־'+s.minimumAgorot/100+' ₪','Minimum order ₪'+s.minimumAgorot/100):'';
    const details=[displayName(s.category),deliveryText(s.coverageNote||s.deliveryNote),fee,minimum].filter(Boolean).join(' · ');
    const verification=s.coverageUrl&&s.coverageUrl!==s.orderUrl?' · '+link(s.coverageUrl,ui('אזורי משלוח','Delivery areas')):'';
    return '<li><strong>'+esc(displayName(s.name))+'</strong>'+(details?'<span>'+esc(details)+'</span>':'')+'<div>'+link(s.orderUrl||s.coverageUrl,ui('לאתר ההזמנות','Shop online'))+verification+'</div>'+action(s)+'</li>';
  }).join('');
}

export function guideMarkup(data,mode,esc,link,money) {
  const groups=[];
  const distance=s=>Number.isFinite(s.distanceKm)?' · '+s.distanceKm.toFixed(1)+ui(' ק״מ',' km'):'';
  if(mode!=='online'&&data.stores?.length){
    const stores=data.stores.map(s=>'<li><strong>'+esc(storeHeading(s))+'</strong><span>'+esc([displayName(s.address),displayCity(s.city)].filter(Boolean).join(' · ')+distance(s))+'</span></li>').join('');
    const origin=data.approximate?ui('מרחק אווירי מנקודת הייחוס ביישוב.','Straight-line distance from the town’s reference point.'):ui('מרחק אווירי מהנקודה שבחרת.','Straight-line distance from your selected location.');
    groups.push('<section><h3>'+ui('סניפים קרובים','Nearby stores')+'</h3><p>'+origin+'</p><ul>'+stores+'</ul></section>');
  }
  if(mode!=='physical'&&data.deliveryOptions?.length){
    groups.push('<section><h3>'+ui('משלוחים ליישוב','Delivery to your town')+'</h3><ul>'+merchantOptions(data.deliveryOptions,esc,link)+'</ul></section>');
  }
  if(data.kiosks?.length) {
    const stores=data.kiosks.map(s=>{
      const channel=s.status==='catalog-unmatched'?ui('אתר הזמנות זמין · אין עדיין מחירים בני השוואה','Online catalog available · no matched prices yet'):s.channel==='delivery-platform'?ui('מחירי תפריט משלוחים','Delivery menu prices'):s.items?.length?ui('מחירים שפורסמו בעסק','Prices published by the shop'):ui('פרטי עסק · לא אותר מחירון פומבי','Business listing · no public price list found');
      const norm=value=>String(value||'').toLowerCase().replace(/[^א-תa-z0-9]/g,'');
      const items=(s.items||[]).slice(0,4).map(item=>'<li>'+esc([item.name,item.size&&!norm(item.name).includes(norm(item.size))?item.size:''].filter(Boolean).map(displayName).join(' · '))+' <bdi>'+money(item.priceAgorot)+'</bdi></li>').join('');
      const checkedAt=isEnglish()?data.checkedAt:data.checkedAt?.split('-').reverse().join('.');
      const menu=items?'<details><summary>'+ui('דוגמאות מחירים','Sample prices')+'</summary><ul>'+items+'</ul><small>'+ui('נבדק ב־','Checked on ')+esc(checkedAt||'')+'</small></details>':'';
      const phone=s.phone && /^[0-9+() -]+$/.test(s.phone)?' · <a href="tel:'+esc(s.phone.replace(/[^+0-9]/g,''))+'"><bdi>'+esc(s.phone)+'</bdi></a>':'';
      return '<li><strong>'+esc(displayName(s.name))+'</strong><span>'+esc([s.address?displayName(s.address):'',displayCity(s.city)].filter(Boolean).join(' · ')+distance(s)+' · '+channel)+'</span>'+menu+'<div>'+link(s.sourceUrl,items?ui('למחירון המלא','Full price list'):ui('לפרטי העסק','Business listing'))+(s.orderUrl?' · '+link(s.orderUrl,ui('לאתר ההזמנות','Shop online')):'')+phone+'</div></li>';
    }).join('');
    groups.push('<section><h3>'+ui('קיוסקים ומכולות','Kiosks and grocers')+'</h3><ul>'+stores+'</ul></section>');
  }
  if(!groups.length)return '';
  const firstStore=data.stores?.[0], local=data.kiosks?.find(s=>s.local);
  const summary=data.rural?[
    mode!=='online'&&local?displayName(local.name):'',
    mode!=='online'&&firstStore?ui('סניף רשת קרוב: ','Nearby supermarket: ')+displayCity(firstStore.city)+distance(firstStore):'',
    mode!=='physical'&&data.deliveryOptions?.length?ui('משלוחים: ','Delivery: ')+data.deliveryOptions.slice(0,2).map(s=>displayName(s.name)).join(', '):''
  ]:[
    mode!=='online'&&firstStore?ui('סניפים קרובים','Nearby stores'):'',
    mode!=='physical'&&data.deliveryOptions?.length?ui('משלוחים','Delivery'):'',
    data.kiosks?.length?ui('קיוסקים ומכולות','Kiosks and grocers'):''
  ];
  const title=ui('אפשרויות קנייה באזור '+(data.city||'שבחרת'),'Shopping near '+(displayCity(data.city)||'your location'));
  return '<details><summary><strong>'+esc(title)+'</strong><span>'+esc(summary.filter(Boolean).join(' · '))+'</span></summary><div class="guide-columns">'+groups.join('')+'</div></details>';
}
