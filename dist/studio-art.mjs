import {creamTableware} from './departments.mjs';
// In-house product drawings. Keys describe geometry, contents and explicit variants,
// never the barcode, supplier, title, marketing aliases or an unverified retail label.
const shadeNames=[
  ['ivory',/לבן|לבנה|פנינה|white/],['ink',/שחור|black/],['rose',/ורוד|pink/],
  ['blue',/כחול|תכלת|blue/],['jade',/ירוק|מנטה|green/],['ruby',/אדום|אדומ|red/],
  ['plum',/סגול|לילך|purple/],['gold',/זהב|מוזהב/],['silver',/כסף|כסוף/],
  ['lemon',/צהוב/],['orange',/כתום|כתומ/],['earth',/חום|חומה/],['clear',/שקוף|שקופ/]
];
const flavours=[
  ['cocoa',/שוקו|שוק\.|שוקולד|קקאו|chocolate/],['cream',/וניל|vanilla/],
  ['berry',/תות/],['blueberry',/אוכמנ/],['raspberry',/פטל|פירות יער/],
  ['lemon',/לימון/],['mango',/מנגו/],['banana',/בננה/],['orange',/תפוז/],
  ['honey',/דבש/],['coffee',/קפה|אספרסו/],['mint',/מנטה|נענע/],
  ['green',/פיסטוק/],['caramel',/קרמל|ריבת חלב/],['nut',/נוגט|לוז|אגוזים/],
  ['melon',/אבטיח/],['cherry',/דובדב/],['apple',/תפוח/],['peach',/אפרסק/],
  ['grape',/ענבים/],['pineapple',/אננס/],['coconut',/קוקוס/],['almond',/שקדים/]
];
const accents=[
  ['pepper',/חריף|חריפה|צילי|פיקנטי/],['tomato',/עגבני|קטשופ/],
  ['onion',/בצל/],['nut',/נוגט/],['herbs',/עשבי|בזיליקום|פסטו/],['cheddar',/צדר|גבינה/],
  ['barbecue',/ברביקיו|גריל/],['paprika',/פפריקה/],['garlic',/שום/]
];
function tone(t,palette){
  t=t.replace(/(?:ללא|נטול|בלי|ללא תוספת|without)\s+\S+/g,'');
  return palette.filter(([,pattern])=>pattern.test(t)).map(([name])=>name).slice(0,2);
}
function recipe(model,options={}){
  return {model,...options};
}
function food(model,t){
  return recipe(model,{flavours:tone(t,flavours)});
}
function coloured(model,t,options={}){
  return recipe(model,{shades:tone(t,shadeNames).slice(0,['hat','square','round','tray','oval','kettle','microwave','napkin','rug','pillow','glove','jeans','shades','top','binbag','candle','balloon','pencil'].includes(model)?2:1),...options});
}
function eggs(t){
  const count=Number(t.match(/(?:^|[^\d])(6|10|12|18|24|30)\s*(?:ביצ|יח|eggs?)/)?.[1]);
  const grade=t.match(/(?:^|\s)(xl|l|m|s)(?:\s|$)/)?.[1];
  const rows={6:2,10:2,12:2,18:3,24:4,30:5}[count];
  return recipe('eggs',{rows:rows||0,cols:rows?count/rows:0,grade:grade||''});
}
function snacks(t){
  if(/לכלב|לחתול|צעצוע|בובת|בובה|מעמד|מכונת|כלי ל|תחפושת|גרבי|גליד[הת]|גליל וופל|משקה|שלגון|תבנית|תערובת ל|גביעי וופל/.test(t))return;
  if(/(?:ציפס|תפוציפס).*מקלות|^(?:ציפס) .*?(?:לתנור|קפוא|זיג זג)/.test(t))return recipe('fries',{finish:/בטטה/.test(t)?'orange':'cream'});
  if(/^(?:מיני )?בייגלה/.test(t)&&!/שמיניות|מקלות|שוקו/.test(t))return recipe('hoops');
  if(/(?:^| )ציפס|תפוציפס/.test(t)&&!/שוק|במבה|ביסלי|דוריטוס|פרינגלס|עוג|מאפין|טורטי|נאצו/.test(t)){
    if(/תפוגן|פריניר|קפוא|לתנור|זיגזג|אמריקאי|קלאסי.*(?:קג|800 גרם|1[.]5|2[.]5)/.test(t))
      return recipe('fries',{finish:/בטטה/.test(t)?'orange':'cream'});
    if(/בננה/.test(t))return recipe('banana-slices');
    if(/בטטה|ירקות שורש|סלק|ציפס ירקות/.test(t)&&!/500 גרם/.test(t))
      return recipe('rootchips',{finish:/סלק|ירקות/.test(t)?'ruby':'orange',accents:tone(t,accents)});
    if(/סטיק/.test(t))return recipe('thin-sticks',{accents:tone(t,accents)});
    if(/חישוק/.test(t))return recipe('hoops');
    if(/גלי|חלבון|גר.נד פוטטו/.test(t))return recipe('ridged',{accents:tone(t,accents)});
  }
  if(/פופקורן|popcorn/.test(t))return recipe('popcorn');
  if(/במבה|חטיף בוטנים|\bbamba\b|peanut puffs?/.test(t)){
    if(/מתוקה/.test(t))return recipe('sweet-puffs');
    if(/בי?סלי/.test(t))return recipe('mix',{accents:tone(t,accents)});
    if(/מילוי|נוגט/.test(t))return food('filled-puffs',t);
    return recipe('puffs',{accents:tone(t,accents)});
  }
  if(/ביסלי|bisli/.test(t))return recipe('crunch',{accents:tone(t,accents)});
  if(/דוריטוס|נאצו|טורטייה ציפס|טורטיה ציפס|\bnachos\b|tortilla chips/.test(t))return recipe('triangles',{accents:tone(t,accents)});
  if(/פרינגלס|pringles/.test(t))return recipe('stack',{accents:tone(t,accents)});
  if(/^(?:נטיפ|שבבי) .*שוק|^נטיפי.*שוק|^שוקולד ציפס|^chocolate chips$/.test(t))return recipe('drops');
  if(/מאפין|מאפינס|muffin/.test(t))return food('muffin',t);
  if(/עוגת|עוגה|עוגות|רולדה|\bcake\b/.test(t)&&!/תערובת|להכנת|ציפוי ל/.test(t))return food('cake',t);
  if(/עוג\.? ?שוק|עוג\.|עוגיו|קוקיז|cookies?/.test(t)&&!/טעם עוג|מילוי עוג|קרם עוג|חטיף|גלידה|תערובת/.test(t))
    return food(/ציפס|chocolate chip/.test(t)?'cookies':'biscuit',t);
  if(/וופל|וופלים|ופלים|אפיפי[תו]|wafer/.test(t)&&!/טעם|מילוי/.test(t))return food('wafer',t);
  if(/^(?:מיני )?(?:קרקר|קראקר|פריכי)/.test(t))return recipe(/פריכ/.test(t)?'puffed-rice':'cracker');
  if(/(?:^| )מרשמלו/.test(t))return recipe('marshmallow');
  if(/לקקן|סוכריה על מקל/.test(t))return food('lollipop',t);
  if(/חטיף חלבון|חטיף אנרגיה|חטיפי דגנים|חטיף דגנים/.test(t))return food('bar',t);
  if(/^(?:שוקולד|טבלת שוקולד|חפיסת שוקולד)/.test(t)&&!/למריחה|אבקה|מטבעות|ממרח/.test(t))
    return recipe('slab',{finish:/לבן/.test(t)?'cream':/מריר/.test(t)?'dark':'cocoa',flavours:tone(t,flavours).filter(f=>f!=='cocoa')});
}
function kitchen(t){
  const ivoryWare=creamTableware(t);
  const ware=model=>ivoryWare?recipe(model,{shades:['cream']}):coloured(model,t);
  if(ivoryWare){
    if(/^מפה /.test(t))return ware('cloth');
    if(/^כוס /.test(t))return ware('tumbler');
    if(/^מגש /.test(t))return ware('oval');
    if(/לפתני/.test(t))return ware('dessert-bowl');
  }
  if(!/אשפה|איסוף|גלידה|הגשה|טיגון|מסננת|ענקית|גילוח|שיער|רגל|ידיים|תינוק|שף|מטבח|קולפן|לחם|שוקולד|וניל|מדידה|צבע לשיער/.test(t)){
    const utensil=t.replace(/^(?:מיני |ניו יורק )/,'');
    if(/^מזלג(?:ות)? /.test(utensil))return ware('fork');
    if(/^כפ(?:ית|יות) /.test(utensil))return ware('teaspoon');
    if(/^(?:כף|כפות) /.test(utensil))return ware('spoon');
    if(/^(?:סכין|סכינים) /.test(utensil)&&/חדפ|חד פעמי|יחידות|מהודר|פרימיום|קרם/.test(t))return ware('table-knife');
  }
  if(/מעופפת|צעצוע|מראה |מתקן ל|מברשת ל|פלטת שבת|חבקי|מסיר שומנים/.test(t))return;
  if(/^בקבוק (?:שתיה|שתייה|ספורט|מים|אלומיניום|נירוסטה)/.test(t))return coloured('flask',t);
  if(/^תבנית (?:מלבנית|אפיה|אינגליש|מרובעת)/.test(t))return recipe('tin');
  if(/^פח (?:אשפה|פלסטיק|שירותים|אמבטיה)/.test(t))return coloured('bin',t);
  if(/^כיסא |^כסא /.test(t))return coloured('chair',t);
  if(/^חנוכי/.test(t))return recipe('menorah');
  if(/^(?:זוג |סט |סט של |מארז )?(?:מראה|חבקי|מפת |מתלה|מתקן|מעמד|ארון|מכסה|מסיר |סבון|נוזל|מברשת ל)/.test(t))return;
  if(/צלחת|צלחות|מגש|אובלי/.test(t)){
    const shape=/אובלי/.test(t)?'oval':/מלבנ|מגש/.test(t)?'tray':/מרובע|ריבוע/.test(t)?'square':'round';
    return coloured(shape,t,{stack:/צלחות|מגשי|מארז|סט |יחידו| יח(?: |$)/.test(t)});
  }
  if(/(?:^| )מפיות|מפית /.test(t))return coloured('napkin',t);
  if(/(?:^| )בלוני?ם? /.test(t)&&!/גז|קצפת|משאבה|מקל|מעמד/.test(t))return coloured('balloon',t);
  if(/^(?:סט )?(?:נרות|נר )/.test(t)&&!/חנוכ|יומולדת|יום הולדת|ספרה|חג |הבדלה|פירמידה|מטה|דמות/.test(t))return coloured('candle',t);
  if(/כפפות/.test(t))return coloured('glove',t);
  if(/^(?:זוג |סט )?כרית /.test(t)&&!/קרצוף|ניקוי|כלים|פלא|פלדה|דיו/.test(t))return coloured('pillow',t);
  if(/^(?:זוג |סט )?שטיח/.test(t))return coloured('rug',t);
  if(/^(?:שקיות|שקית) (?:אשפה|זבל|ל(?:אשפה|פח))/.test(t))return coloured('binbag',t);
  if(/^(?:אבקת|אב\.) ?(?:ל)?כביסה/.test(t))return recipe('powder');
  if(/(?:קפסולות|טבליות|טב\.).*(?:מדיח|כביסה)/.test(t))return recipe('pods');
  if(/^(?:זרעי|זרעים)/.test(t))return recipe('seeds');
}
function beauty(t){
  if(/רצועו?ת שעוו(?:ה|$)|wax strips?/.test(t))return recipe('wax');
  if(/אייליינר|איליינר/.test(t))return recipe('liner');
  if(/עדשות מגע/.test(t)&&!/תמיסה|נוזל/.test(t))return recipe('contacts');
  if(/פדים להסרת איפור|פדים קוסמטיים/.test(t))return recipe('pads');
  if(/מברשת איפור|מברשת (?:ל)?(?:מייק|סומק|פודרה|צללית)/.test(t))return recipe('brush');
  if(/(?:עפרון|עיפרון|תוחם)/.test(t)&&!/מחדד|מסיר|מברשת/.test(t))return coloured('pencil',t);
  if(/(?:קונסילר|concealer)/.test(t))return /סטיק/.test(t)?recipe('stick'):recipe('wand');
  if(/גלוס|טינט לשפתיים/.test(t))return recipe('gloss');
  if(/מייק ?אפ|פאונדיישן|foundation/.test(t)&&!/מסיר|מברשת|ספוג/.test(t))return recipe('base');
  if(/פלטת|צלליות/.test(t)&&!/שיניים|תותב/.test(t))return recipe('palette');
  if(/סומק|צללית|פודרה/.test(t)&&!/מברשת|סטיק|מסיר|קרם|נוזל/.test(t))return recipe(/סומק/.test(t)?'blush':'compact');
  if(/פלסטר/.test(t))return recipe('plaster');
  if(/טמפונ/.test(t))return recipe('tampon');
  if(/קיסמי אוזניים/.test(t))return recipe('swab');
  if(/מי פה|שטיפת פה/.test(t))return recipe('rinse');
  if(/^(?:זוג |סט )?(?:מברשת|מברשות) (?:לשיער|שיער)/.test(t))return recipe('hairbrush');
}
function pantry(t){
  if(/^טופו /.test(t))return recipe('tofu');
  if(/^שמן (?:זית|קנולה|חמניות|סויה|שומשום|תירס|אבוקדו)/.test(t))return;
  if(/^טחינה (?!גולמית)|^מיונז|^חרדל|^סחוג|^ממרח (?:חציל|פלפל|פסטו|עגבני|זיתי|שום)/.test(t)){
    return recipe('dip',{finish:/חרדל/.test(t)?'honey':/פסטו|זית|ירוק/.test(t)?'herb':/אדום|עגבני|פלפל/.test(t)?'ruby':/מיונז/.test(t)?'ivory':'cream'});
  }
  if(/^סלט (?:ירקות|כרוב|גזר|עלים)/.test(t))return recipe('salad');
  if(/^(?:קונפיטור|ריבת? |ריבו?ת|מעדן פרי)/.test(t)&&!/ריבת חלב/.test(t))return food('jam',t);
  if(/^(?:דבש |סילאן)/.test(t)&&!/אבקה|תבלין/.test(t))return recipe(/סילאן/.test(t)?'date':'honey');
  if(/^(?:אטריות|איטריות|נודלס)/.test(t))return recipe('noodles');
  if(/^(?:מחית עגבנ|רסק עגבנ|עגבניות (?:מרוסקות|חתוכות|קצוצות))/.test(t))return recipe('puree');
  if(/^(?:גרעיני תירס|תירס מתוק)/.test(t))return recipe('corn');
  if(/^(?:מלפפון|מלפפונים) .*(?:מלח|חומץ|כבוש)/.test(t))return recipe('pickles');
  if(/^זיתי?ם? /.test(t))return recipe('olives',{finish:/שחור|קלמטה/.test(t)?'dark':'green'});
  if(/^(?:עדשים|שעועית|אפונה|קינואה|בורגול|שומשום|חומוס גרג|גרגירי חומוס|פולי סויה)/.test(t)){
    const finish=/שחור/.test(t)?'dark':/אדומ|אדום/.test(t)?'ruby':/כתו/.test(t)?'orange':/ירוק|אפונה/.test(t)?'green':'cream';
    return recipe(/שעועית|פולי/.test(t)?'beans':/חומוס|אפונה/.test(t)?'peas':'lentils',{finish});
  }
}
function produce(t){
  if(/שמן|שימור|ציפוי|תיבול|בטעם|ממרח|קפוא|מיץ |משקה|צבע |מיובש|סלט /.test(t))return;
  if(/^(?:שיני שום|שום )/.test(t))return recipe('garlic');
  if(/^פלפל/.test(t)&&!/חריף|שחור|טחון|מתובל/.test(t))return coloured('bellpepper',t);
  if(/^(?:כוסברה|סלרי|פטרוזיליה|שמיר|נענע|בזיליקום|עירית|כוסברא|מנטה)/.test(t))
    return recipe('herbs',{finish:/נענע|בזיליקום/.test(t)?'green':/שמיר|עירית/.test(t)?'jade':'herb'});
  if(/^סלק/.test(t))return recipe('beet');
  if(/^כרוב(?: |$)/.test(t))return recipe('cabbage',{finish:/סגול|אדום/.test(t)?'plum':'green'});
}
function other(t,dept){
  if(dept==='electronics'){
    if(/^מטען (?:קיר|חשמל|מהיר|רשת)/.test(t))return recipe('charger');
    if(/^בלנדר (?!מוט)/.test(t))return coloured('blender',t);
    if(/^מגהץ /.test(t))return coloured('iron',t);
    if(/^מיקסר (?!יד)/.test(t))return coloured('mixer',t);
    if(/^קומקום/.test(t))return coloured('kettle',t);
    if(/^מיקרוגל/.test(t))return coloured('microwave',t);
    if(/^מאוורר/.test(t))return recipe('fan');
    if(/^טלוויזיה|^טלויזיה|^טלווזיה/.test(t))return recipe('tv');
  }
  if(dept==='fashion'){
    if(/^כובע (?:מצח|קסקט)/.test(t))return coloured('hat',t);
    if(/^כובע גרב/.test(t))return coloured('beanie',t);
    if(/^תיק גב/.test(t))return coloured('backpack',t);
    if(/^כפפות/.test(t))return coloured('glove',t);
    if(/^משקפי שמש/.test(t))return coloured('shades',t);
    if(/^גינס /.test(t))return coloured('jeans',t);
  }
  if(dept==='leisure'){
    if(/^סביבון/.test(t))return coloured('top',t);
    if(/^מכונית /.test(t))return coloured('car',t);
    if(/^מחברת|^חוברת/.test(t))return coloured('notebook',t);
    if(/^דבק סטיק/.test(t))return recipe('glue');
  }
  if(dept==='pets'&&/^(?:חול |מצע )/.test(t))return recipe('litter');
  if(dept==='baby'&&/^(?:מחית|רסק|סמוזי)/.test(t))return food('fruitpuree',t);
}
export function studioRecipe(title,dept){
  const t=title.replace(/[\x60׳]/g,'');
  if(!t||dept==='smoking'||/מוצרי עישון/.test(t))return;
  if(/רצועו?ת שעוו(?:ה|$)|wax strips?/.test(t))return recipe('wax');
  if(/^(?:גלידה |גלידת |גלידוניות|גלידו?ת )/.test(t)&&!/מכונת|כפית/.test(t))return food('gelato',t);
  if(/^(?:אבקת קרם|פודינג|אינסטנט פודינג)/.test(t))return food('pudding',t);
  if(/^לורפק |^ממרח לורפק /.test(t))return recipe('buttertub');
  if(dept==='eggs'&&/ביצי|^eggs?/.test(t)&&!/נוזל|אבקה|תחליף|חלבון/.test(t))return eggs(t);
  if(['snacks','pantry','bakery','frozen','other'].includes(dept)){
    const snack=snacks(t);
    if(snack)return snack;
    if(dept==='pantry')return pantry(t);
    if(dept==='bakery'){
      if(/^פיצה /.test(t)&&!/תיבול|רוטב|בסיס|בצק/.test(t))return recipe('pizza');
      if(/^\d* ?(?:פיתה|פיתות|טורטיה|טורטיות)(?: |$)/.test(t))return recipe(/טורט/.test(t)?'tortilla':'pita');
      if(/^בורקס/.test(t))return recipe('borek');
    }
    if(dept==='frozen'&&/^(?:שלגון|ארטיק|קרחון)/.test(t))return food('pop',t);
  }
  if(dept==='drinks'){
    if(/^(?:\d+ ?)?(?:קפסול|קפס\.)/.test(t)&&/קפה|אספרסו|קפוצינו|נספרסו/.test(t))return recipe('coffee-pods');
    if(/^(?:אייס קפה|משקה קפה|קפה קר|קפוצינו קר)/.test(t))return food('drink',t);
    if(/^(?:סירופ|תרכיז)/.test(t))return food('syrup',t);
    if(/^(?:סמוזי|שייק|נקטר|מיץ |משקה )/.test(t)&&tone(t,flavours).length)return food('drink',t);
  }
  if(dept==='dairy'&&/^(?:\d* ?(?:מעדן|יוגורט|יוג |מילקי))/.test(t)&&!/משקה|שתייה|לשתיה/.test(t))return food('yogurt',t);
  if(dept==='cheese'){
    if(/טונה|עוף|כבד|חתול|כלב|סלמון|דגים|בשר|בטעם|כלבים/.test(t))return;
    if(/^(?:גבינה |גבינת |גב\. )?(?:פטה|בולגרית|חלומי)/.test(t))return recipe('feta');
    if(/^(?:גבינה |גבינת |גב\. )?(?:שמנת|לאבנה|לבנה|ריקוטה|מסקרפונה)/.test(t))return recipe('curd');
  }
  if(dept==='vegetables'||dept==='fruit')return produce(t);
  if(dept==='care')return beauty(t);
  if(dept==='cleaning'||dept==='occasion')return kitchen(t);
  if(dept==='meat'&&!/ציפוי|פירור|תבלין|לחמני|מתקן|מכשיר/.test(t)){
    if(/^(?:שניצל|נאגט|שניצלונים|אצבעות שניצל)/.test(t))return recipe('crumbed');
    if(/^(?:נקניקיות|נקנקיות|קבנוס)/.test(t))return recipe('links');
    if(/^(?:המבורגר|בורגר )/.test(t))return recipe('patty');
    if(/^קבב/.test(t))return recipe('kebab');
  }
  return other(t,dept);
}

// A model can contribute to coverage only through the parameters actually drawn.
// Nested accents are finite semantic codes. No catalog text enters the SVG.
export function studioKey(spec){
  return 'studio-'+Object.values(spec).flat().filter(Boolean).join('-');
}

// Original vector miniatures on a 120 x 96 stage. Alpha layers give light and shade
// without shared gradient IDs, CSS URLs, client requests or runtime image services.
const ink='#193b45',white='#fffefa',mist='#dfe9e6',cream='#ffeac0',honey='#f4ac37',clay='#a04b27',cocoa='#602f23',leaf='#427b4c';
const colors={
  ivory:'#f8eedb',ink:'#32414d',rose:'#f897ae',blue:'#4f98ce',jade:'#7ccbb6',ruby:'#c94648',
  plum:'#83508f',gold:'#d5a240',silver:'#b4c8cd',lemon:'#f6dc4e',orange:'#f48334',earth:'#8c5337',clear:'#d8edf2',
  cocoa,cream,berry:'#dc4148',blueberry:'#374394',raspberry:'#c53b79',mango:'#ffb933',banana:'#ffc739',honey,
  coffee:'#70452b',mint:'#339b72',green:'#86ab45',caramel:'#c77430',nut:'#ad6137',melon:'#fa676b',cherry:'#ac2742',
  apple:'#90ba38',peach:'#f59f6a',grape:'#743995',pineapple:'#efbf31',coconut:'#fff5e2',almond:'#d9904a',dark:'#4c2f2b',
  pepper:'#d13226',tomato:'#df4933',onion:'#aa5b9d',herbs:leaf,cheddar:honey,barbecue:'#ad502a',paprika:'#dc5837',garlic:'#f2ddd2',herb:'#539144'
};
const P=(fill,d,a=1)=>`<path fill="${fill}" opacity="${a}" d="${d}"/>`;
const L=(stroke,w,d,a=1)=>`<path fill="none" stroke="${stroke}" opacity="${a}" stroke-width="${w}" d="${d}"/>`;
const E=(fill,x,y,r,s=r,a=1)=>`<ellipse fill="${fill}" opacity="${a}" cx="${x}" cy="${y}" rx="${r}" ry="${s}"/>`;
const R=(fill,x,y,w,h,r=0,a=1)=>`<rect fill="${fill}" opacity="${a}" x="${x}" y="${y}" width="${w}" height="${h}" rx="${r}"/>`;
const G=(x,y,r,body,s=1)=>`<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${body}</g>`;
const repeat=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
const speck=(c,coords,r=2)=>coords.map(([x,y])=>E(c,x,y,r,r*.8)).join('');
const shine=(d,w=3)=>L(white,w,d,.65);
const top=(c,x,y,w,h)=>E(ink,x,y+3,w,h,.27)+E(c,x,y,w,h)+shine(`M${x-w*.7} ${y}q${w*.25} -${h*.7} ${w*.7} -${h*.7}`,1.7);
const pill=(c,x,y,w,h,r=5)=>R(c,x,y,w,h,r)+R(ink,x+w*.69,y,w*.31,h,r,.12)+R(white,x+w*.12,y+2,w*.14,h-4,r,.38);

function morsel(name,x,y){
  const c=colors[name];
  let drawing='';
  if(name==='cocoa'||name==='dark'){
    drawing=G(0,0,-12,R('#471f19',-14,-11,27,23,2)+repeat(4,i=>G(i%2*12-12,Math.floor(i/2)*10-10,0,R('#854932',0,0,11,9,1)+P('#bc8462','M0 0H11L8 2H2V6L0 9Z'))));
  }else if(name==='banana'){
    drawing=P(honey,'M-15-3C-5 5 4 4 11-11L14-10Q11 18-14 5Z')+P(c,'M-15-3Q5 8 12-12Q8 10-14 2Z')+L(cocoa,3,'M12-10l-1-3');
  }else if(name==='coffee'||name==='nut'||name==='almond'||name==='coconut'){
    drawing=G(0,0,-30,E(cocoa,0,1,11,14)+E(c,0,-1,10,12)+shine('M-6-6L-7-1',2)+(name==='coffee'?L('#402015',3,'M1-12C-7 0 8 1 0 11'):P(cocoa,'M-6-10L1-15L5-11Z',.75)));
  }else if(name==='lemon'||name==='orange'){
    drawing=E(c,0,0,14)+E(white,0,0,11)+E(c,0,0,10)+repeat(4,i=>G(0,0,i*45,L(white,1.4,'M0-10V10')));
  }else if(name==='cream'){
    drawing=repeat(5,i=>G(0,0,i*72,E('#f2d9b4',0,-7,6,9)+E(white,0,-7,5,8)))+E(honey,0,0,4);
  }else if(name==='pepper'){
    drawing=P(c,'M-10 10Q-3 9 2-6Q8-12 12-7Q16 8-10 10')+L(leaf,3,'M7-9L10-14');
  }else if(name==='onion'||name==='garlic'){
    drawing=P(c,'M0-15Q4-7 10-4C19 18-18 18-11-3Q-3-9 0-15')+L(white,2,'M0-9Q-8-2-4 7M1-9Q7 0 4 7',.7);
  }else if(name==='cheddar'){
    drawing=P('#bf6a1f','M-13-4L5-11L15-5V8L-13 11Z')+P(honey,'M-13-4L15-5V6L-13 9Z')+P('#ffe782','M-13-4L5-11L15-5Z')+E(clay,-6,2,2)+E(clay,8,-1,2);
  }else if(['honey','caramel','barbecue','paprika'].includes(name)){
    drawing=P(c,'M0-16Q13 0 11 5C10 17-10 17-11 5Q-13 1 0-16Z')+shine('M-5 1Q-9 6-3 9');
  }else if(name==='mint'||name==='herbs'||name==='green'){
    drawing=P(c,'M-10 12Q-21-6 12-12Q20 11-10 12')+L(white,1.6,'M-9 11L8-8M-2 3H6M-3 2L-4-5');
  }else{
    const cluster=/grape|blueberry|cherry|raspberry/.test(name);
    drawing=(cluster?E(c,0,6,8)+E(c,-7,-3,8)+E(c,7,-3,8)+shine('M-10-6l-1 2',2):E(c,0,1,13,12)+shine('M-8-1Q-8-5-4-6'))+
      P(leaf,'M0-9Q-1-18 12-15Q9-7 0-9');
  }
  return G(x,y,0,drawing);
}
function puff(x,y,angle,filled=false,color=honey){
  const d='M-13 1Q-3-5 12-1';
  return G(x,y,angle,L(clay,17,'M-13 3Q-3-3 12 1')+L(color,17,d)+
    L('#ffde85',9,'M-13-1Q-3-7 10-3',.65)+speck('#c77828',[[-11,3],[-6,-4],[2,2],[11,-1]],1.3)+
    (filled?E(cream,13,0,6,8)+E(cocoa,14,0,4.5,6):shine('M-15-2L-11-4',2)));
}
function twist(x,y,angle){
  return G(x,y,angle,L('#8c3f1b',11,'M-12 2H14')+repeat(5,i=>G(i*6-13,0,-31,R('#a64a19',-5,-10,10,20,4)+R('#dc7723',-4,-10,7,18,3)+shine('M-2-6V1',2))));
}
function triangle(x,y,angle){
  const d='M-19 13Q-23 11-19 5L-6-17Q-2-23 3-15L19 7Q22 13 14 14Z';
  return G(x,y,angle,G(0,3,0,P(clay,d))+P('#ee9624',d)+shine('M-16 7L-3-15')+speck('#a3481f',[[-7,4],[3,9],[8,3],[0,0],[-3,-8]],1.4));
}
function tray(board,body){
  return P('#687d79','M16 49H104L94 72Q60 85 26 72Z')+P(board,'M16 47H104L92 69Q60 81 28 69Z')+
    P(ink,'M79 49H104L92 69L70 75Z',.11)+E(mist,60,47,44,13)+E(ink,60,47,37,9,.13)+body;
}
function puffs(model){
  const mix=model==='mix',crunch=model==='crunch',filled=model==='filled-puffs';
  const color=model==='sweet-puffs'?'#f66f69':honey;
  return [[38,35,23],[72,26,-18],[50,20,-31],[82,43,46],[29,56,-54],[58,47,8],[53,68,39],[83,67,-27]]
    .map(([x,y,a],i)=>crunch||mix&&i%2?twist(x,y,a):puff(x,y,a,filled,color)).join('');
}
function wax(){
  const base=R('#abc1bb',-16,-31,32,65,3)+R('#fffced',-16,-33,32,65,3)+R('#f5b264',-11,-26,22,47,3)+L('#df8642',1,'M-8-22V17M8-22V17')+R('#c2d8cb',-10,25,20,2,1);
  return G(42,46,-21,base)+G(76,48,14,base+P('#ef9e48','M-14-1Q20 5 16-32Q-10-30-14-1')+
    P('#e5ede5','M-16-5Q8-2 16-33L-3-37Q-15-29-16-5')+P(white,'M-16-8Q1-12 16-33L-5-37Q-16-28-16-8'));
}
function eggTray({rows,cols,grade}){
  const grain=({xl:1.08,l:1,m:.91,s:.83})[grade]??.96;
  const egg=(x,y,s)=>G(x,y,0,P('#c5a270','M-7 1Q-6-9 0-10Q6-9 7 1Q7 8 0 8Q-7 8-7 1')+E('#fff8e1',-1,-2,5.9,7.6)+E(white,-2,-4,3,4),s*grain);
  if(!rows)return egg(45,52,3.2)+egg(74,58,2.8);
  const left=60-cols*8;
  return G(left,51-rows*6,0,R('#789693',-2,-6,cols*16+4,rows*12+14,5)+R('#bfd0c8',-2,-8,cols*16+4,rows*12+10,5)+
    repeat(rows,r=>repeat(cols,c=>egg(c*16+8,r*12+5,1))+R('#98b5a9',0,r*12+10,cols*16,4,2)));
}
function disc(fill,outer,x,y,r=25){
  return E(outer,x,y+5,r,r*.75)+E(fill,x,y,r,r*.75)+L(white,2,`M${x-r+4} ${y}q3 -${r*.57} ${r-4} -${r*.6}`,.52);
}
const grainDots=[[41,44],[54,40],[65,45],[80,44],[48,52],[59,49],[70,54],[36,55],[60,60],[81,58]];
function bowl(c,contents){
  return P('#185047','M18 44H102Q95 77 60 77Q25 77 18 44')+P('#328375','M18 44H88Q79 81 45 72Q24 65 18 44')+
    E('#faf3df',60,44,43,17)+E(c,60,44,38,13)+contents+shine('M30 61l8 5',3);
}
function drink(c,short){
  const y=short?37:14;
  return P('#a5c2ca',`M30 ${y}H90L82 79Q60 88 38 79Z`)+P('#e8f3ed',`M33 ${y}H87L79 77Q60 83 41 77Z`)+
    P(c,`M35 ${y+7}H85L78 74Q60 82 42 74Z`)+E('#eaf3ef',60,y,30,7)+E(c,60,y+4,25,5)+
    L(white,5,`M42 ${y+12}L47 70`,.55)+L(ink,5,`M80 ${y+12}L75 70`,.15);
}
function cylinder(c,cap){
  return pill(c,39,27,42,55,8)+top(c,60,29,21,5)+pill(cap,43,11,34,17,3)+top(cap,60,11,17,3)+
    P(white,'M39 44Q60 51 81 44V62Q60 68 39 62Z',.8)+E(cap,60,55,6);
}
function saucer(c,edge,model){
  if(model==='square'||model==='tray'){
    const h=model==='square'?52:36,y=48-h/2;
    return R(ink,17,y+3,86,h,9,.28)+R(edge,17,y,86,h,9)+R(c,21,y+3,78,h-6,7)+R(ink,28,y+7,64,h-14,5,.12)+R(c,29,y+10,62,h-18,4);
  }
  const r=model==='oval'?22:30;
  return E(ink,60,50,44,r,.25)+E(edge,60,47,44,r)+E(c,60,47,40,r-3)+E(ink,60,47,31,r-9,.11)+E(c,60,49,30,r-11)+shine('M27 43Q32 34 46 32',2);
}
function sticks(c,isPencil){
  const single=R(ink,-6,-29,12,62,2)+pill(c,-6,-28,12,55,1)+
    (isPencil?P('#e3b684','M-6-28L0-43L6-28Z')+P(c,'M-2-37L0-43L2-37Z'):E('#b59378',0,-30,8,13)+P('#5e3a2e','M-7-23L-6-13H6L7-23Z'));
  return G(45,49,12,single)+G(72,52,30,single,.85);
}
function draw(spec){
  const {model,shades=[],finish,stack,flavours=[]}=spec;
  const c=colors[shades[0]||finish]||'#7cb3b2';
  const edge=colors[shades[1]]||'#375e69';
  const flavor=colors[flavours[0]]||'#e9b563';
  const crumbs=speck(cocoa,grainDots,2.7);
  switch(model){
    case 'eggs':return eggTray(spec);
    case 'thin-sticks':return repeat(14,i=>G(15+7*i,36+(i*13)%32,i*47,pill(honey,-3,-18,6,36,2)+shine('M-1 -16v22',1)));
    case 'rootchips':
    case 'ridged':
    case 'banana-slices':return repeat(7,i=>{
      const shade=model==='banana-slices'?'#efc97c':model==='ridged'?'#f9cf6c':i%2?c:'#ee922d';
      const center=model==='banana-slices'?E('#d89b5c',0,0,9,7)+speck('#965d30',[[2,2],[-4,0],[0,-3]],1.6):
        model==='ridged'?repeat(6,j=>L('#c88c3a',1.5,'M'+(j*4-10)+' -9q-4 10 0 18',.75)):shine('M-13 1Q-12-7-3-9',2);
      return G([30,60,90,43,77,29,60][i],[33,26,38,48,53,63,68][i],i*37-12,E('#a35f2f',0,2,18,14)+E(shade,0,0,18,14)+center);
    });
    case 'fries':return repeat(10,i=>G(24+i*7,52+(i%3)*5,(i-4)*6,pill(c,-4,-36,10,60,2)))+P('#b04728','M20 48Q60 62 100 48L90 81H30Z')+shine('M32 58L37 75');
    case 'hoops':return repeat(8,i=>G(30+i%4*19,30+Math.floor(i/4)*30+(i%2)*10,10*i,L(clay,8,'M0-10a10 11 0 1 0 .1 0')+L('#e19b48',6,'M0-12a10 11 0 1 0 .1 0')+shine('M-9-6Q-7-12 0-12',1.8)));
    case 'flask':return pill(c,41,20,38,64,11)+pill(ink,47,8,26,16,3)+L(white,2,'M48 12H72M45 38H75M45 67H75',.6);
    case 'tin':return P('#98aeb3','M12 23H108L98 75H22Z')+P('#c3d2d3','M12 23L27 39H93L108 23Z')+R('#70888e',25,36,70,20,4)+R(mist,12,21,96,5,2)+shine('M20 57H101');
    case 'bin':return P(c,'M35 25H85L80 80H40Z')+P(ink,'M73 25H85L80 80H70Z',.22)+R(ink,30,17,60,10,3)+R(ink,48,10,24,11,3)+shine('M45 32L48 70');
    case 'chair':return R(c,48,8,48,48,15)+P(c,'M46 46H96L71 62H22Z')+L(ink,5,'M24 60V81M70 60V81M93 47V70M49 47V70')+L(ink,7,'M23 59H70L94 45',.5);
    case 'menorah':return L('#a77631',7,'M60 14V80M42 80H78')+repeat(4,i=>L('#d59b42',4,`M${20+i*10} 25V${51-i*6}Q60 ${82-i*10} ${100-i*10} ${51-i*6}V25`));
    case 'liner':return G(48,49,28,pill(ink,-7,-29,14,62,3)+P(ink,'M-5-28L0-46L5-28Z'))+G(77,63,28,pill('#57707b',-8,-20,16,42,3));
    case 'contacts':return repeat(2,i=>G(33+i*48,40+i*12,-18,P('#81c7db','M-24 0Q0 56 24 0')+top('#c9edea',0,0,24,8)+shine('M-14 11L-7 16')));
    case 'tofu':return G(0,-8,0,P('#d8b890','M22 38L68 20L98 37V69L56 83L22 64Z')+P('#fff2d5','M22 38L68 20L98 37L56 54Z')+P('#efdbb7','M22 38L56 54V83L22 64Z')+L('#c2ad8d',2,'M35 32L67 50V78M60 24L88 40V72M41 47L82 29'));
    case 'dip':return bowl(c,shine('M34 44Q70 29 81 42Q82 54 48 47',3));
    case 'salad':return bowl(leaf,repeat(8,i=>G(31+i%4*18,34+Math.floor(i/4)*10,i*40,R([leaf,'#8bb845','#d04034'][i%3],-9,-8,20,16,4))));
    case 'charger':return G(59,49,-14,R('#95a7ad',-13,-38,7,29,3)+R('#95a7ad',8,-38,7,29,3)+pill('#cfdfdd',-25,-15,50,48,9)+R(ink,-12,16,24,6,3));
    case 'blender':return L(ink,5,'M78 21Q107 15 81 45')+P('#c7e5e7','M33 12H83L73 57H44Z')+R(ink,33,11,51,6,2)+pill(c,37,55,44,29,6)+E(ink,59,70,7)+L(ink,2,'M42 25H50M44 31H50M45 37H50');
    case 'iron':return L(ink,9,'M44 46Q52 13 86 22L98 52')+P(c,'M14 69Q29 28 95 35L105 69Z')+R(ink,13,67,95,8,3)+shine('M32 54Q47 42 69 42');
    case 'mixer':return P(c,'M27 81H99V16H28V33H76V73H27Z')+R(c,20,8,79,29,14)+L(ink,3,'M43 36V60')+P('#859797','M16 46H71Q69 77 44 77Q19 77 16 46')+shine('M26 53Q28 64 38 66');
    case 'beanie':return P(c,'M22 65C22-6 98-6 98 65Z')+R(c,20,58,80,21,6)+R(ink,20,58,80,21,6,.18)+repeat(7,i=>L(white,2,`M${29+i*10} 62v11`,.6));
    case 'backpack':return L(ink,6,'M45 21Q59 0 75 21')+pill(c,30,19,60,65,15)+R(ink,36,48,48,30,7,.32)+shine('M41 56H78');
    case 'car':return P(c,'M14 67L19 46L32 41L44 21H74L93 41L106 48L108 67Z')+P(ink,'M41 40L49 26H71L84 40Z')+E(ink,34,67,11)+E(ink,86,67,11)+E(mist,34,67,5)+E(mist,86,67,5)+R(honey,94,49,11,6,3);
    case 'notebook':return G(60,47,11,R(ink,-29,-37,58,76,4)+R(mist,-28,-37,57,74,3)+R(c,-28,-37,56,69,3)+R(white,-14,-21,32,15,3)+repeat(8,i=>L(ink,3,`M-32 ${i*8-30}h9`)));
    case 'glue':return G(60,48,17,pill('#f3c444',-13,-27,26,58,2)+pill('#8ca4b5',-14,-40,28,20,3)+pill(ink,-13,24,26,14,2)+R(white,-13,-5,26,19,1));
    case 'gelato':return bowl('#d9b189',E(flavor,44,39,19)+E(flavor,75,39,19)+E(flavor,59,26,19)+shine('M47 23Q50 15 59 15'));
    case 'pudding':return bowl(flavor,E(flavor,60,32,27,16)+E(white,60,25,21,6,.36));
    case 'buttertub':return R('#99abb8',22,30,76,41,11)+R('#d4e2e1',26,32,61,38,10)+top('#758e9e',60,31,42,13)+E('#ffed9b',60,31,37,10)+shine('M41 28Q56 22 73 27');
    case 'coffee-pods':return repeat(3,i=>G(34+i*26,i%2?38:62,i%2?-12:14,P(i%2?ink:cocoa,'M-14-10L-10 14H10L14-10Z')+top('#919fa4',0,-10,18,6)+shine('M-7-3L-5 9',2)));
    case 'links':return repeat(4,i=>G(46+i*10,34+i*9,-37,L('#a55033',14,'M-28-6Q0 4 28-6')+L('#e28b5e',10,'M-28-8Q0 2 28-8')+shine('M-22-8L-13-6',2)));
    case 'kebab':return repeat(3,i=>G(42+i*20,44+i*5,25,pill('#935131',-10,-32,20,61,10)+L(cocoa,2,'M-6-19L6-24M-7-4L7-10M-7 13L7 6')));
    case 'patty':return repeat(3,i=>G(0,71-i*19,0,disc('#995335','#663923',60,-6,32)+repeat(4,j=>L(cocoa,3,`M${41+j*11} 3l8-19`))));
    case 'puffs':case 'mix':case 'crunch':case 'sweet-puffs':case 'filled-puffs':return puffs(model);
    case 'triangles':return triangle(37,36,-29)+triangle(70,25,12)+triangle(84,53,30)+triangle(34,66,25)+triangle(60,60,-24);
    case 'stack':return repeat(8,i=>G(0,70-i*7,i%2?2:-2,P('#ce792e','M20 0Q40-15 67-4Q83 1 96-7Q79 19 45 10Q34 3 20 0')+P('#ffcf61','M20 0Q34-21 64-11Q82-2 96-7Q72 9 50-1Q33-6 20 0')+shine('M30-9Q44-16 57-11',2)));
    case 'popcorn':return tray('#ca4940',repeat(13,i=>G(28+i%5*16+(i>9?16:0),45-Math.floor(i/5)*13,0,E(honey,1,3,11)+E(cream,4,-2,9)+E('#fff7cf',-5,-5,7)+E('#b56720',0,1,2))));
    case 'drops':return repeat(11,i=>G(31+i%4*19+(i>7?10:0),67-Math.floor(i/4)*18,i%2?10:-10,P('#542e22','M0-11Q3-4 8 1Q10 8 0 8Q-10 8-8 1Z')+shine('M-5 3L-2-1',1.6)));
    case 'cookies':case 'biscuit':
      return G(-19,-11,-7,disc('#e3aa5e','#a3502c',60,47,30))+
        disc('#ebb565','#994924',60,50,32)+(model==='cookies'?crumbs:speck('#c88137',grainDots,1.4));
    case 'muffin':return P('#9e4f37','M27 42H93L82 78Q59 87 38 78Z')+repeat(6,i=>L('#ec9463',6,`M${34+i*10} 44L${40+i*8} 77`))+
      E('#ae5d2e',60,40,38,19)+E('#eaa353',60,36,38,18)+E('#efb456',56,28,29,17)+G(0,-13,0,crumbs);
    case 'cake':return P('#aa622b','M21 28L89 18L99 33V69L25 80Z')+P('#edba72','M21 28L99 33V67L21 77Z')+
      P('#fff0ce','M21 47L99 41V49L21 55Z')+P(flavor,'M21 28L67 10Q91 10 99 32L99 38L21 42Z')+shine('M45 25L66 17');
    case 'wafer':return repeat(3,i=>G(0,70-i*19,-7,P('#b87036','M13-10H96L106 1L95 9H13Z')+P('#ffd497','M13-10L24-17H105L96-10Z')+L(cream,3,'M15-4H94M15 3H94')+L('#88502f',1.5,'M15 0H94')));
    case 'cracker':case 'puffed-rice':case 'tortilla':case 'pita':{
      const flat=model==='pita'||model==='tortilla',r=flat?38:30;
      const base=model==='cracker'?R('#c78843',33,25,54,47,5)+R(honey,33,21,54,47,5):disc(model==='pita'?'#eeb772':cream,'#bb8149',60,45,r);
      return repeat(model==='tortilla'?5:3,i=>G(i*2-3,14-i*4,0,base))+speck(flat?'#c88a4d':'#b87232',grainDots,model==='puffed-rice'?3:1.8);
    }
    case 'marshmallow':return repeat(5,i=>G(32+(i%3)*28+(i>2?13:0),i>2?59:30,i%2?15:-20,pill(i%2?'#f598a0':'#f5dfc5',-14,-12,28,30,8)+top(i%2?'#ffcccb':'#fff4df',0,-9,14,6)));
    case 'lollipop':return G(60,48,21,L('#aca98d',7,'M0 4V40')+L(white,4,'M-1 4V39')+E(flavor,0,-14,26)+L(white,4,'M0-14C-3-25-17-5 0-4C23-2 20-33-2-34Q-27-33-20-7'));
    case 'bar':return G(57,46,-28,R(cocoa,-45,-12,90,33,6)+R('#9a5935',-45,-17,90,30,7)+repeat(5,i=>L(cream,2,`M${i*17-44} 8l13-21`)));
    case 'slab':return G(60,45,-12,R(cocoa,-39,-31,78,65,3)+repeat(12,i=>G(i%4*19-38,Math.floor(i/4)*21-31,0,R(c,0,0,18,20,2)+P(white,'M0 0H18L14 4H4V16L0 20Z',.28)+P(ink,'M18 0V20H0L4 16H14Z',.24))));
    case 'wax':return wax();
    case 'pencil':return sticks(c,true)+R(edge,86,55,10,26,3);
    case 'brush':return sticks('#675766',false);
    case 'stick':return pill('#efceb4',48,9,24,49,9)+pill('#ba9167',44,33,32,32,3)+pill(ink,43,56,34,27,3);
    case 'wand':case 'gloss':return pill(model==='wand'?'#e9b689':'#d37b89',34,31,26,50,5)+R(ink,38,22,18,12,2)+G(83,42,-14,pill(ink,-11,-31,22,27,3)+L('#aa9479',5,'M0-3V30')+pill(model==='wand'?'#d6a27d':'#c95072',-5,21,10,17,5));
    case 'base':return cylinder('#e9bc96',ink);
    case 'blush':case 'compact':return E(ink,60,34,31,29)+E('#c7dddd',60,34,27,25)+shine('M40 35L56 16M48 42L68 17',5)+disc('#354b53',ink,60,61,34)+E(model==='blush'?'#e19383':'#ebc299',60,60,28,17);
    case 'palette':return G(60,45,-8,R(ink,-44,-29,88,62,6)+R('#435763',-44,-32,88,60,5)+repeat(6,i=>disc(['#cf996e','#965940','#de9c82','#debdb2','#915e61','#694457'][i],ink,i%3*27-27,Math.floor(i/3)*27-16,12)));
    case 'plaster':return G(60,47,-33,R('#e7a674',-45,-14,90,28,12)+R('#ffe6c8',-15,-11,30,22,3)+repeat(3,i=>E(clay,25,i*6-6,1.4)+E(clay,-25,i*6-6,1.4)));
    case 'tampon':return G(61,43,-44,L('#5b9aaf',2,'M0 13Q1 40-22 34')+pill('#acc3cf',-11,-36,22,56,10)+pill('#e9f1f0',-9,-36,17,54,9)+L('#b0cbd1',2,'M-3-29V9M3-29V9'));
    case 'swab':return repeat(3,i=>G(37+i*20,46,22-i*21,L('#7cbabc',4,'M0-28V28')+E('#98bdcd',0,-28,6,10)+E('#98bdcd',0,28,6,10)+E(white,-1,-29,5,8)+E(white,-1,27,5,8)));
    case 'rinse':return cylinder('#40b3ba',ink);
    case 'hairbrush':return G(56,44,32,pill('#875344',-8,-21,16,65,7)+pill('#bf8764',-20,-38,40,52,17)+repeat(20,i=>E(ink,i%4*8-12,Math.floor(i/4)*8-29,2.8)));
    case 'pads':return repeat(5,i=>G(i*2,70-i*12,0,top('#fdf8ef',54,0,32,11)));
    case 'tray':case 'square':case 'round':case 'oval':return (stack?G(0,8,0,saucer(c,edge,model)):'')+saucer(c,edge,model);
    case 'cloth':return G(60,47,6,R(edge,-40,-23,74,55,4)+R(c,-39,-28,76,53,4)+P(ink,'M-39 17H37V21H-39Z',.17)+L(white,3,'M-34-25V12H34M-27-25V10'));
    case 'tumbler':return P(edge,'M32 17H88L80 78Q60 88 40 78Z')+P(c,'M34 16H86L78 75Q60 84 42 75Z')+top(edge,60,17,28,7)+shine('M42 29L47 70');
    case 'dessert-bowl':return E(edge,60,78,24,5)+pill(c,54,49,12,29)+P(c,'M16 27Q24 62 60 64Q96 62 104 27Z')+top(edge,60,28,44,11)+shine('M28 42Q32 51 44 55');
    case 'fork':case 'teaspoon':case 'spoon':case 'table-knife':{
      const head=model==='fork'?P(c,'M-11-39H-7V-20H-2V-39H2V-20H7V-39H11V-17Q10-6 0-4Q-10-6-11-17Z'):
        model==='table-knife'?P(c,'M-5-39Q11-39 10-6L6 1H-5Z'):E(c,0,-22,13,18)+E(ink,1,-22,10,14,.14)+shine('M-6-29L-8-21',2);
      const piece=pill(c,-5,-9,10,49,5)+head;
      return repeat(3,i=>G(35+25*i,47,(i-1)*9,G(1,2,0,'<g opacity=".22">'+piece.replaceAll(c,ink)+'</g>')+piece,model==='teaspoon' ? .69 : .93));
    }
    case 'napkin':return G(60,47,5,R(edge,-32,-32,64,68,2)+R(c,-32,-32,64,63,2)+P(white,'M-32 30L32-32V30Z',.27)+L(white,2,'M-26 18V-26H26',.7));
    case 'balloon':return L(edge,2,'M60 56Q46 68 63 91')+P(c,'M60 65C14 34 36 7 60 7S106 34 60 65L65 71H55Z')+shine('M43 30Q44 22 51 19');
    case 'candle':return pill(c,35,38,50,42,6)+top(edge,60,39,25,6)+E(cream,60,39,20,4)+L(ink,3,'M60 37V28')+P(honey,'M60 31Q43 23 62 4Q78 29 60 31')+E('#fff0ad',60,23,5,7);
    case 'glove':return G(60,46,11,P(c,'M-15 30L-35 4Q-39-6-30-6L-17 6V-23Q-17-34-9-29L-6-10V-33Q-5-42 3-37L5-11V-28Q9-36 14-29L15-9L19-21Q26-28 27-16V7L20 30Z')+R(edge,-18,25,40,13,3)+shine('M-11-23V4'));
    case 'pillow':return P(edge,'M16 19Q60 25 104 19Q95 41 104 76Q66 70 16 76Q24 43 16 19')+R(c,21,20,78,52,15)+P(white,'M27 36Q47 22 85 28Q37 33 25 48Z',.5);
    case 'rug':return G(60,47,-9,R(c,-38,-30,76,60,1)+L(edge,4,'M-32-25H32V25H-32Z')+repeat(10,i=>L(edge,2,`M-38 ${i*6-27}h-6m82 0h6`)));
    case 'binbag':return R(edge,21,25,77,44,12)+pill(c,22,23,76,43,14)+E(edge,94,45,12,21)+E(c,94,45,6,10)+R(white,43,23,17,43,1,.6);
    case 'pods':return repeat(3,i=>G(34+i*25,i%2?34:60,i*27-21,R('#a3c9d2',-16,-18,32,36,8)+R('#edf6fa',-15,-19,30,32,7)+P('#357cb9','M-10-12H11V7Q-11 7-10-12')+E('#ee7558',-3,2,6)));
    case 'powder':return G(46,54,-18,R('#4ea9b1',0,-3,57,10,5)+R('#237c8c',-27,-9,53,28,9)+E('#cbecf8',0,-8,26,12)+speck('#6d93bd',[[-15,-10],[-8,-15],[3,-9],[13,-13],[-2,-4],[19,-6]],1.6));
    case 'seeds':return L(leaf,5,'M60 68V28')+P('#6fab45','M61 46Q25 44 22 16Q58 12 61 46M61 36Q56 5 96 8Q89 38 61 36')+G(59,68,-23,E('#805334',0,0,26,14)+shine('M-15-4Q-5-10 9-6'));
    case 'pizza':return disc('#edb04d',clay,60,44,43)+E('#ca5337',60,44,38,27)+E('#ffdc82',60,44,34,24)+speck('#bd542e',grainDots,4)+L('#f9f8da',2,'M60 12V76M18 44H102M30 23L90 65M30 65L90 23');
    case 'borek':return G(60,48,14,P('#a94f24','M-43 22L2-32L42 22L41 31H-43Z')+P('#f3a643','M-43 22L2-32L42 22Z')+P('#ffd785','M-34 16L2-29L-15 16Z')+speck(cream,[[0,-15],[-10,4],[-18,10],[2,2],[6,-7],[18,4],[9,12]]));
    case 'pop':return pill('#db9c58',54,58,12,31,5)+pill(flavor,38,7,44,63,16)+L(white,4,'M52 27V57M66 27V57',.4);
    case 'fruitpuree':return bowl(flavor,L('#8fc6bc',8,'M56 42L89 18')+E('#b8dedc',55,43,14,7)+E(flavor,55,42,10,4));
    case 'yogurt':case 'curd':case 'jam':case 'honey':case 'date':case 'puree':{
      const filling={yogurt:mist,curd:'#fff5dc',jam:flavours.length?flavor:'#c94158',honey,date:'#8e411d',puree:'#c64226'}[model];
      return bowl(filling,L(filling,8,'M35 42Q80 26 82 43Q70 53 47 43')+shine('M43 41Q55 36 67 39',3));
    }
    case 'drink':case 'syrup':return drink(flavor,model==='syrup');
    case 'feta':return P('#bea989','M15 34L64 17L102 33V63L54 81L15 66Z')+P('#fff8de','M15 34L64 17L102 33L54 50Z')+P('#eddab7','M15 34L54 50V81L15 66Z')+speck('#cfb690',[[33,35],[45,42],[53,27],[76,36],[24,54],[43,64]]);
    case 'crumbed':return repeat(3,i=>G(41+i*20,36+i*12,25,E('#a05024',0,2,29,17)+E('#e49938',0,-3,29,17)+speck('#ac5f23',[[-17,-3],[-14,-10],[0,3],[4,-10],[23,-1],[8,-4]],1.5)+shine('M-19-10L-6-15',2)));
    case 'noodles':return bowl(honey,repeat(6,i=>G(0,i*4,0,L('#ad641c',3,'M30 30Q45 43 60 30T93 30')+L(cream,3,'M30 29Q45 42 60 29T93 29'))));
    case 'pickles':return bowl('#92a14e',repeat(4,i=>G(34+i*16,38,15+i*7,pill('#556a26',-7,-18,15,33,7)+E(leaf,0,11,2))));
    case 'beans':case 'peas':case 'lentils':case 'olives':case 'corn':case 'litter':{
      const fill=model==='corn'?honey:model==='litter'?'#a7a69d':c;
      const [w,h,count]={beans:[7,4,5],peas:[5,5,7],lentils:[4,2,9],olives:[9,6,4],corn:[5,5,6],litter:[3,3,10]}[model];
      const body=repeat(count*3,i=>G(31+(i%count)*57/(count-1)+(i%2?2:0),30+Math.floor(i/count)*9+(i%3)*2,i%3*22-20,
        E(ink,0,1,w,h,.45)+E(fill,0,-1,w,h)+E(white,-w*.25,-h/2,w*.33,h*.25,.65)));
      return model==='litter'?tray('#7196a3',body):bowl(fill,body);
    }
    case 'herbs':return repeat(6,i=>G(60,76,i*11-28,L(leaf,2,'M0 3V-56')+E(c,0,-55,i%2?7:5,13)+G(-6,-39,-34,E(c,0,0,6,11))))+R('#dba947',47,63,26,8,3);
    case 'beet':return P('#8e2649','M59 89Q56 77 44 76C10 62 31 21 58 28C96 19 103 70 68 76Z')+shine('M39 49Q42 39 51 39')+L(leaf,5,'M60 32L42 12M60 32L57 8M60 32L78 11');
    case 'cabbage':return E(leaf,60,46,38,35)+E(c,61,43,34,33)+P(ink,'M23 35Q65 42 70 79Q30 88 23 35',.17)+L(white,2,'M34 37Q57 52 65 76M72 75Q68 52 90 39M45 15Q66 23 75 41',.65);
    case 'bellpepper':return L(leaf,8,'M60 25Q60 7 74 10')+repeat(3,i=>E(shades.length?c:'#c23724',40+i*20,47+i*4,17,29)+shine(`M${34+i*20} ${30+i*4}l-2 10`));
    case 'garlic':return repeat(5,i=>G(60,70,i*14-28,P('#baaea3','M0 3Q-17-9-8-30L0-56L8-31Q16-10 0 3')+E('#fbf1d9',0,-17,9,19)));
    case 'kettle':return L(edge,7,'M79 27Q114 28 83 64')+P(c,'M36 24H82L87 77H30L34 43L15 21L40 31Z')+R(edge,30,74,58,7,3)+top(edge,59,23,25,5)+shine('M42 32L39 62');
    case 'microwave':return R(edge,10,21,100,60,5)+R(c,10,17,100,60,5)+R(ink,16,24,65,45,5)+shine('M26 47L42 31M28 59L55 31')+E(edge,95,35,8)+E(edge,95,57,8);
    case 'tv':return R(ink,9,15,102,60,4)+R('#598ea4',14,19,92,51,1)+shine('M27 49L48 28M26 62L61 28')+L(ink,6,'M33 75L27 82M86 75L92 82');
    case 'fan':return R(ink,32,79,56,7,3)+R(ink,55,44,10,40)+E('#48717c',60,39,35)+E(mist,60,39,32)+repeat(3,i=>G(60,39,120*i,P('#739fa8','M0 0Q-22-25 0-29Q18-27 0 0')))+E(ink,60,39,7);
    case 'hat':return P(c,'M23 61Q20 16 63 16Q89 17 95 59Z')+E(edge,54,62,48,12)+E(c,49,59,43,9)+shine('M57 20Q38 27 36 49');
    case 'shades':return L(edge,6,'M10 31H110')+R(edge,10,31,46,35,14)+R(edge,64,31,46,35,14)+R(c,14,34,38,28,11)+R(c,68,34,38,28,11)+shine('M20 49L31 39M74 49L85 39');
    case 'jeans':return P(shades.length?c:'#4979a9','M36 9H84L91 85H67L60 37L53 85H29Z')+L(edge,3,'M37 16H83M34 80H51M68 80H88')+shine('M47 20Q46 26 37 28M74 20Q74 26 83 28',2);
    case 'top':return G(60,42,20,pill(edge,-6,-35,12,26,3)+P(c,'M-28-16H28V24L0 40L-28 24Z')+P(ink,'M9-16H28V24L0 40L9 24Z',.22)+top(edge,0,-16,28,5));
  }
  throw Error('Missing studio model: '+model);
}
export function renderStudio(spec){
  const notes=spec.flavours||spec.accents||[];
  return '<svg viewBox="0 0 120 96" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">'+
    E(ink,60,84,41,5,.12)+draw(spec)+notes.map((note,i)=>morsel(note,92-i*25,71+i*3)).join('')+'</svg>';
}
