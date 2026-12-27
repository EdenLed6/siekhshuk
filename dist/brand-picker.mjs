import {foodLabels,foodContexts,foodExtensions} from './brand-food.mjs';
import {nonfoodLabels,nonfoodContexts,nonfoodSeries,mentionsNonfoodSeries} from './brand-nonfood.mjs';
import extraLabels,{aliasExtensions,titleContexts,seriesAliases,mentionsSeries} from './brand-aliases.mjs';
import {archiveBrand} from './brand-archive.mjs';
import {skuInfo} from './equivalents.mjs';

// Explicit consumer labels and spellings only. Never infer a brand from a
// seller, a manufacturer field, an address or the network serving a price.
const labels=[
  ['תנובה','Tnuva','Tnouva'],['יטבתה','Yotvata','יוטבתה','יטבתא','מחלבת יטבתה'],
  ['שופרסל','Shufersal','שופר סל','שופרסל דיל'],['רמי לוי','Rami Levy','Rami Levi','רמילוי'],
  ['נעם','Noam'],['טרה','Tara'],['שטראוס','Strauss'],['מחלבות גד','Gad Dairy','Gad Dairies'],
  ['עמק','Emek','גבינת עמק'],['נפוליאון','Napoleon'],['פיראוס','Piraeus'],['יופלה','Yoplait'],
  ['דנונה','Danone'],['מילקי','Milky'],['אקטיביה','Activia'],['אקטימל','Actimel'],['אלפרו','Alpro'],
  ['יולו','Yolo'],['פרילי','Prili'],['באדי','Buddy'],['תנובה GO','Tnuva GO'],['אלטרנטיב','Alternative'],
  ['אסם','Osem','אוסם'],['במבה','Bamba'],['ביסלי','Bissli'],['תפוצ׳יפס','Tapuchips','תפוציפס'],
  ['דוריטוס','Doritos'],['צ׳יטוס','Cheetos'],['פרינגלס','Pringles'],['אפרופו','Apropo'],
  ['עלית','Elite'],['מילקה','Milka'],['ספלנדיד','Splendid'],['פסק זמן','Pesek Zman'],
  ['טורטית','Tortit'],['קינדר','Kinder'],['פררו רושה','Ferrero Rocher'],['נוטלה','Nutella'],
  ['אוראו','Oreo'],['לואקר','Loacker'],['לוטוס ביסקוף','Lotus Biscoff','ביסקוף'],['טובלרון','Toblerone'],
  ['נסטלה','Nestlé','Nestle'],['נסקפה','Nescafé','Nescafe'],['נסטי','Nestea'],['פיוז טי','Fuze Tea','פיוזטי'],
  ['קוקה קולה','Coca-Cola','קוקהקולה'],['ספרייט','Sprite'],['פאנטה','Fanta'],['פפסי','Pepsi'],
  ['סודהסטרים','SodaStream','סודה סטרים'],['נביעות','Neviot'],['מי עדן','Mei Eden'],['פריגת','Prigat'],
  ['שוופס','Schweppes'],['קריסטל','Crystal'],['ויסוצקי','Wissotzky','ויסוצקי תה'],['ליפטון','Lipton'],
  ['מעדנות','Maadanot'],['סנפרוסט','Sunfrost'],['מאמא עוף','Mama Of','מאמאעוף'],['טבעול','Tivall'],
  ['עוף טוב','Of Tov'],['טירת צבי','Tirat Zvi'],['מעדני יחיעם','Yehiam','יחיעם'],['זוגלובק','Zoglovek'],
  ['סוגת','Sugat'],['מיה','Mia'],['כרמית','Carmit'],['טעמן','Taaman'],['סלטי שמיר','Shamir Salads'],
  ['בית השיטה','Beit Hashita'],['מימונס','Maimon’s','Maimons','מיימונס'],['תבליני מימון','Maimon Spices'],
  ['תבליני טעם וריח','Taam Vareach'],['תבואות','Tevuot'],['פריניר','Prinir'],
  ['פילסברי','Pillsbury'],['ברילה','Barilla'],['היינץ','Heinz'],['הלמנס','Hellmann’s'],['קנור','Knorr'],
  ['סנו','Sano'],['ניקול','Nikol'],['פיירי','Fairy'],['פרסיל','Persil'],
  ['קולגייט','Colgate'],['פלמוליב','Palmolive'],['סנסודיין','Sensodyne'],['אורל בי','Oral-B'],
  ['סבוקלם','SeboCalm'],['ג׳ילט','Gillette'],['ניבאה','Nivea','ניוואה'],['דאב','Dove'],['רקסונה','Rexona'],
  ['פנטן','Pantene'],['הד אנד שולדרס','Head & Shoulders','הד אנד שולדרז','הד שולדרס'],['גרנייה','Garnier','גרנייר','קולור נטורלס','Color Naturals'],
  ['לוריאל','L’Oréal','Loreal','לוריאל פריז'],['לוריאל פרופסיונל','L’Oréal Professionnel'],
  ['לנקום','Lancôme','Lancome'],['רבלון','Revlon'],['אסתי לאודר','Estée Lauder','Estee Lauder'],
  ['קרליין','Careline'],['אינגלוט','Inglot','Inglot פולין'],['ניקס','NYX'],['קליניק','Clinique'],
  ['נטשה דנונה','Natasha Denona'],['מייבלין','Maybelline'],['איב סן לורן','Yves Saint Laurent','YSL'],
  ['רייר ביוטי','Rare Beauty','Beauty Rare'],['פנינה רוזנבלום','Pnina Rosenblum'],
  ['מורז','Moraz'],['אלטמן','Altman'],['לבידו','Lavido'],['שיק לקים','Chic Nails'],
  ['פמפרס','Pampers'],['האגיס','Huggies'],['סימילאק','Similac'],['מטרנה','Materna'],
  ['פרופלאן','Pro Plan','פרו פלאן'],['רויאל קנין','Royal Canin','רויאל קאנין']
];
// Additional names need a product title or a curated catalog entry.
const titleLabels=[
  ["יכין","Yachin"],
  ["צבר","Tzabar"],
  ["זארובי","Zarubi"],
  ["מוטולה","Motola"],
  ["פרפקטו","Perfecto"],
  ["סוכרזית","Sucrazit"],
  ["לורפק","Lurpak"],
  ["דורות","Dorot"],
  ["קבוצת יבנה","Kvutzat Yavne"],
  ["קליית גת","Kliat Gat"],
  ["קיקומן","Kikkoman"],
  ["הרדוף","Harduf"],
  ["יד מרדכי","Yad Mordechai"],
  ["צ׳וקטה","Choketa"],
  ["לוקיטוס","Lokitos"],
  ["יוגטה","Yogeta"],
  ["אורביט","Orbit"],
  ["ריטר ספורט","Ritter Sport","ריטר","Ritter"],
  ["סלים דליס","Slim Delis"],
  ["קיט קט","Kit Kat","קיטקט","KitKat"],
  ["טיק טק","Tic Tac","טיקטק"],
  ["טוויקס","Twix"],
  ["אוזמו","Ozmo"],
  ["כיפלי","Kifli"],
  ["הריבו","Haribo"],
  ["פרוטלה","Fruit-tella"],
  ["סניקרס","Snickers"],
  ["נייטשר ואלי","Nature Valley","נייצ'ר ואלי"],
  ["לינדור","Lindor"],
  ["הובה בובה","Hubba Bubba"],
  ["בארכה","Baraka"],
  ["שוקולית","Shokolit"],
  ["פיטנס","Fitness"],
  ["קורני","Corny"],
  ["נובילוס","Nobilos"],
  ["רפאלו","Raffaello"],
  ["גלידל","Glidel"],
  ["קרמיסימו","Cremissimo"],
  ["תפוגן","Tapugan"],
  ["בן אנד ג'ריס","Ben and Jerry's","בן וג'ריס","Ben & Jerry's"],
  ["סטארבקס","Starbucks"],
  ["גולדסטאר","Goldstar"],
  ["פריניב","Priniv"],
  ["סן בנדטו","San Benedetto"],
  ["יקבי כרמל","Carmel Winery"],
  ["דון חוליו","Don Julio"],
  ["ויטמינצ׳יק","Vitaminchik"],
  ["פומפדור","Pompadour"],
  ["רקנאטי","Recanati"],
  ["ג'ק דניאלס","Jack Daniel's"],
  ["לנדוור","Landwer"],
  ["רד בול","Red Bull"],
  ["לוואצה","Lavazza"],
  ["פאולנר","Paulaner"],
  ["חורטיצה","Khortytsa"],
  ["בקרדי","Bacardi"],
  ["באדוויזר","Budweiser"],
  ["ויינשטפן","Weihenstephan"],
  ["סטלה ארטואה","Stella Artois"],
  ["קרומבאכר","Krombacher"],
  ["ג'ייקובס","Jacobs"],
  ["מירינדה","Mirinda"],
  ["סן פלגרינו","San Pellegrino"],
  ["סמירנוף","Smirnoff"],
  ["אוויאן","Evian"],
  ["קינלי","Kinley"],
  ["בירה מכבי","Maccabi Beer"],
  ["בירה קורונה","Corona"],
  ["בירה מלכה","Malka Beer"],
  ["ג'וני ווקר","Johnnie Walker"],
  ["מונסטר אנרג'י","Monster Energy"],
  ["משק צוריאל","Meshek Zuriel"],
  ["ויולייף","Violife"],
  ["ארלה","Arla"],
  ["משומשו","Mashu Mashu"],
  ["פריגורט","Prigurt"],
  ["מזולה","Mazola"],
  ["סנדלפור","St. Dalfour"],
  ["גמדים","Gamadim"],
  ["סימפוניה","Symphonia"],
  ["דוידוביץ","Davidovich"],
  ["גריןליט","Green Lite"],
  ["דגנית עין בר","Dganit Ein Bar"],
  ["רידיפיין מיט","Redefine Meat"],
  ["ביונד מיט","Beyond Meat"],
  ["טיבון ויל","Tibon Veal"],
  ["פילטונה","Filtuna"],
  ["דלידג","Delidag"],
  ["חוות המרעה","Havat HaMireh"],
  ["ריו מרה","Rio Mare"],
  ["פריסקיז","Friskies"],
  ["פנסי פיסט","Fancy Feast","פנסיפיסט"],
  ["וונפי","Wanpy","ונפי"],
  ["דוגלי","Dogli"],
  ["דנטלייף","DentaLife"],
  ["פורינה","Purina"],
  ["אברקלין","Ever Clean"],
  ["פרינוק","Prinok"],
  ["פריפלצת","Prifletzet"],
  ["אוונט","Avent"],
  ["בייביסיטר","BabySitter","בייבי סיטר"],
  ["גרבר","Gerber"],
  ["טוסו","Tosso"],
  ["השחר העולה","HaShachar Ha'Ole"],
  ["ד\"ר מרק","Dr. Mark"],
  ["תמי","Tami"],
  ["חמסי","Hamsi"],
  ["ששון הקולה","Sasson Hakole"],
  ["סקיני פסטה","Skinny Pasta"],
  ["מרסי","Merci"],
  ["מרבה","Merba"],
  ["קלוגס","Kellogg's"],
  ["סניידרס","Snyder's"],
  ["שמרית","Shimrit"],
  ["קפולסקי","Kapulsky"],
  ["מקס ברנר","Max Brenner"],
  ["דלתון","Dalton"],
  ["פרשר","Fresher"],
  ["גאטו נגרו","Gato Negro"],
  ["לה וואש קירי","La Vache qui rit"],
  ["דלידוג","Delidog"],
  ["פרזידנט","Président","פרסידנט"],
  ["רוטב טבסקו","Tabasco Sauce"],
  ["וודקה אבסולוט","Absolut Vodka"],
  ["מים עין גדי","Ein Gedi Water"],
  ["מסטיק בזוקה","Bazooka Gum"],
  ['ספיד סטיק','Speed Stick'],
  ['ליידי ספיד סטיק','Lady Speed Stick'],
  ['קמיל בלו','Kamil Blue'],
  ['אפקטיב קר','Effective Care'],
  ['אולטרסול','Ultrasol'],
  ['סרקל','Sarakal'],
  ['קוטקס','Kotex'],
  ['אסותא','Assuta'],
  ['טמפקס','Tampax'],
  ['Titania','Titania'],
  ['Fabre','Fabre'],
  ['ליסטרין','Listerine'],
  ['אורביטול','Orbitol'],
  ['ג׳ורדן','Jordan'],
  ['לבלו','Labello'],
  ['פרודונטקס','Parodontax'],
  ['מרידול','Meridol'],
  ['קרפרי','Carefree'],
  ['וולה','Wella'],
  ['ספורה','Sephora'],
  ['ברברי','Burberry'],
  ['ארגניה','Argania'],
  ['XPO','XPO'],
  ['לנור','Lenor'],
  ['TNX','TNX'],
  ['פיניש','Finish'],
  ['ריצפז','Ritzpaz'],
  ['בדין','Badin'],
  ['אירוויק','Air Wick','איירוויק','אייר וויק'],
  ['כביסכל','Kviskal'],
  ['קמפטאון','Camptown'],
  ['טינקו','Tineco'],
  ['JVC','JVC'],
  ['אסיקס','ASICS'],
  ['נייק','Nike'],
  ['קלוין קליין','Calvin Klein','קלווין קליין'],
  ['ליוויס','Levi’s','ליוייס'],
  ['טומי הילפיגר','Tommy Hilfiger'],
  ['לי קופר','Lee Cooper'],
  ['סופטקר','Softcare'],
  ['נטורל פורמולה','Natural Formula'],
  ['אלמקס','Elmex'],
  ['דייסון','Dyson'],
  ['פיליפס','Philips'],
  ['שיאומי','Xiaomi'],
  ['סמסונג','Samsung'],
  ['וישי','Vichy'],
  ['גוצ׳י','Gucci'],
  ['קרולינה הררה','Carolina Herrera'],
  ['טום פורד','Tom Ford'],
  ['ז׳אן פול גוטייה','Jean Paul Gaultier'],
  ['ורסאצ׳ה','Versace'],
  ['טפטפים','Tiptipot'],
  ['נוטרוגינה','Neutrogena','ניוטרוגינה'],
  ['ג׳ונסונס','Johnson’s','ג׳ונסון בייבי'],
  ['בלנאום','Balneum'],
  ['בריטה','Brita'],
  ['טייד','Tide'],
  ['קלינקס','Kleenex'],
  ['שוורצקופף','Schwarzkopf'],
  ['הוגו בוס','Hugo Boss'],
  ['אקווה פרש','Aquafresh','אקווהפרש'],
  ['ואניש','Vanish','וניש'],
  ['הרבל אסנס','Herbal Essences','הרבל אסנסס'],
  ['פנאסוניק','Panasonic'],
  ['פלייטקס','Playtex'],
  ['סוני','Sony'],
  ['JBL','JBL'],
  ['רובורוק','Roborock'],
  ['קנווד','Kenwood'],
  ['מאמי קר','Mommy Care'],
  ['דורקס','Durex'],
  ['אחוה','Achva','אחווה'],['מאסטר שף','Master Chef','מאסטרשף'],['נקה 7','Neca 7','נקה7'],
  ['קולסטון','Koleston'],['רושן','Roshen'],['ברמן','Berman'],['אסטוניש','Astonish'],
  ['סטארקיסט','StarKist','סטאר קיסט'],['לינדט','Lindt'],['פרי מבורך','Pri Mevorach'],
  ['סולגאר','Solgar'],['בונזו','Bonzo'],['גולון','Gullón','Gullon'],['תלמה','Telma'],
  ['ויליגר','Williger'],['סנט מוריץ','St. Moritz'],['תפוזינה','Tapuzina'],
  ['ויליפוד','Willi Food','וילי פוד'],['דורסל','Duracell'],['קרלסברג','Carlsberg'],['טובורג','Tuborg'],
  ['נוטרילון','Nutrilon'],['סקיטלס','Skittles'],['מנטוס','Mentos'],['סקוטש ברייט','Scotch-Brite'],
  ['אולוויז','Always'],['עבאדי','Abadi'],['פמינה','Femina'],['הייניקן','Heineken'],['פרימור','Primor'],
  ['קרמה','Crema'],['מולר','Müller'],['מגנום','Magnum'],['פינוק','Pinuk'],['כיף כף','Kif Kef'],
  ['אדידס','Adidas'],['עץ הזית','Etz Hazayit'],['שטיבל','Stybel'],['שקדיה','Shkedia'],
  ['דאווט','Daawat','דאוואט'],['גליקסמן','Gliksman'],['ביצי הגליל','Galil Eggs'],['תנובת הגליל','Tnuvat HaGalil'],
  ['מ. לסר','M. Leser','מ.לסר','מלסר'],['אברהם ביטון','Avraham Biton']
];
const curatedLabels=[
  ['אנג׳ל','Angel'],['אחלה','Achla'],['הנמל','Hanamal'],['האופה','HaOfe'],
  ['סלקטד','Selected'],['אלומות','Alumot'],['נפלאות','Niflaot']
];
const curatedOnly=new Set(curatedLabels.map(([key])=>key).filter(key=>!['אחלה','אנג׳ל'].includes(key)));
const normalize=s=>String(s??'').normalize('NFKD').toLowerCase()
  .replace(/[\p{M}'’״׳"]/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const byAlias=new Map(),info=new Map();
const extraNames=new Map([...aliasExtensions,...foodExtensions].map(([key,...values])=>[key,values]));
for(const row of [...labels,...titleLabels,...curatedLabels,...extraLabels,...foodLabels,...nonfoodLabels]){
  const [brand,en]=row;
  const aliases=[...row,...(extraNames.get(brand)||[])].map(normalize);
  for(const alias of aliases)byAlias.set(alias,brand);
  info.set(brand,{en,aliases});
}
// Search labels for exact catalog matches only. Do not register as title patterns.
for(const [key,en] of [
  ['לחמית','Lachmit'],['ערגליות','Argaliot'],['מנה חמה','Mana Hama'],['עסיס','Assis'],
  ['עוגת הבית','Ugat Habayit'],['טומי','Thomy'],['דובונים','Dubonim'],['פרוטי בר','Fruity Bar'],
  ['סנו סושי','Sano Sushi'],['סנו סופט','Sano Soft'],['סנו אוקסיג׳ן','Sano Oxygen']
])info.set(key,{en,aliases:[normalize(key),normalize(en)]});
const contexts=new Map([
  ...titleContexts,...foodContexts,...nonfoodContexts,
  ['קורני',/קורני בייס|קורני סנדוויץ|דגנ|חטיפ|חטיף|שוקולד|מוזלי|גרנולה|שיבולת|cereal|bar\b/],
  ['נעם',/גבינ|גבנ[צס]|צהובה|cheese/],
  ['קריסטל',/גזוז|מוגז|לימונדה|אשכוליות|משקה|סודה|ליטר/],
  ['פיניש',/מדיח|קוו?אנטום|הברקה|להבקרה|אולטימ|קפסולות|טבליות|פאוו?ר|פאוואר/],
  ['אחלה',/חומוס|סלט|קולסלאו|קולסלו|סלק|ממרח|חציל|שקשוקה|טחינה/],
  ['אנג׳ל',/לחם|פיתה|פיתות|מאפי|לחמני|פירורי|לחמנ|חלה/],
  ['פיטנס',/חטיף|שוקולד|פריכ|בייגלה|דגני|פתית|קרקר|קורנפלקס|שיבולת|גרנולה|חטיפ|שוק |קראנץ|עוגי|דגנים|פיטנס חלב|חיטה/],
  ['סניקרס',/שוקולד|חטיף|מיני|גליד|בוטנים|גרם/],
  ['צבר',/חומוס|סלט|טחינה|חציל|מטבוחה|טורקי|כרוב|פלפל/],
  ['תמי',/קמח|ללא גלוטן/],
  ['באדי',/מעדן|יוגורט|באדי תות [0-9]/],
  ['קרמה',/שיער|שמפו|רחצה|קרם גוף|קרם ידיים|קרמה מן|גילוח|דאודורנט|דיאודורנט|דאו |תחליב|סבון|מרכך|מסכה/],
  ['פינוק',/שיער|שמפו|רחצה|מרכך|סבון/],
  ['מולר',/יוגורט|יוגרט|יוגור|יוג מולר|מעדן|מולר מוקצף|מולר מיקס|מולר טופ|מולר ח טופ|מולר סימפלי|מולר ויטליה|מולר פרו|מולר אקטיב|מולר חלבון|yogurt/],
  ['מגנום',/שלגון|גליד|מאגדת מיני מגנום/],
  ['אולוויז',/תחבו|תחתו|מגני|פדים|אולוויז/]
]);
const ambiguousTitle=new Set(['עמק','מיה','טרה','ניקס','אפרופו','עלית','ניקול',
  'crystal','alternative','buddy','elite','tara','mia','emek']);
const sublabels=new Map([
  ['אסם',['במבה','ביסלי','אפרופו','קרמוגית','לחמית','ערגליות','מנה חמה','דובונים','עוגת הבית','פרפקטו']],['תנובה',['עמק','פיראוס','יופלה','נפוליאון','מעדנות','מאמא עוף','סנפרוסט','יולו','באדי','פרילי','תנובה GO','אלטרנטיב','קרלו']],
  ['שטראוס',['גמדים','מגנום','יטבתה','מילקי','דנונה','אקטיביה','אקטימל','דוריטוס','צ׳יטוס','תפוצ׳יפס','דניאלה','קרמיסימו','טעם הטבע']],
  ['נסטלה',['נסקפה','פיטנס','קיט קט','לה קרמריה']],['פורינה',['פריסקיז','פנסי פיסט']],['לינדט',['לינדור']],['עלית',['שוקולית','כיף כף','טורטית','פסק זמן','ספלנדיד','טעמי','שוקולד פרה','רבע לשבע','מאסט']],
  ['טרה',['נעם']],['ויסוצקי',['הגן הקסום']],['יקבי כרמל',['סלקטד']],['לוריאל',['אלביב']],['מיה',['גלילנד']],['סנו',['מקסימה','סנובון','ריצפז','סנו סושי','סנו סופט','סנו אוקסיג׳ן']],['ד״ר פישר',['קמיל בלו']],['שוורצקופף',['גליס']]
]);
export function competingLabels(a,b){
  return a!==b&&!sublabels.get(a)?.includes(b)&&!sublabels.get(b)?.includes(a);
}
const titlePattern=new RegExp('(?:^|[^א-תa-z])('+[...byAlias.keys()]
  .filter(word=>contexts.has(byAlias.get(word))||(!ambiguousTitle.has(word)&&!curatedOnly.has(byAlias.get(word)))).sort((a,b)=>b.length-a.length).join('|')+')(?=$|[^א-תa-z])','g');
// Competing consumer titles in the same retailer snapshot. See docs/release.md.
const disputed=new Set(['7290115480757','5410769800097','7290000327242']);
export function disputedBrand(id){return disputed.has(id);}
export function brandEvidence(product){
  return resolveBrand(product,product&&archiveBrand(product));
}
export function resolveBrand(product,archived){
  if(!product||disputedBrand(product.id)||product.review||product.brandConflict||product.kind==='weighed')return null;
  // Color Naturals 5.15 has a truncated range name in the feed. Evidence in docs/release.md.
  if(product.id==='3600542431996'&&product.name==='צבע שיער קולור נטורל5.15'&&product.size==='1 יחידות'&&product.brand==='לוריאל'&&!product.fullName)
    return {brand:'גרנייה',from:'barcode'};
  if(product.id==='7290114310239'&&product.name==='חלב מוע.נטול לקטוז2% 1.5'&&product.size==='1.50 ליטר'&&product.brand===''&&!product.fullName)
    return {brand:'טרה',from:'barcode'};
  const named=new Set();
  const reviewed=skuInfo(product.id);
  if(reviewed?.warning)return null;
  const pack=reviewed?.he.split(' · ')[1];
  const verified=pack&&byAlias.get(normalize(pack.replace(/ (?:מהדרין )?ב(?:קרטון|בקבוק)$/,'')));
  const role=/(?:^| )(?:יצרן|יצרנית|יבואן|היבואן|יבואנית|ייבואן|משווק|מפיץ|ספק|מיוצר על ידי|מיוצר עבור|מיובא|manufactured by|imported by|distributed by|manufacturer|distributor|importer)(?: |$)/;
  const titles=[product.name,product.fullName,product.alias].filter(Boolean).map(text=>normalize(text).split(role,1)[0]);
  const title=titles.join(' ');
  let incidental=false,seriesMatch=false;
  // The nail line Chic and the razor brand Schick have the same Hebrew spelling.
  // https://chichlavin.com/product/לק-chic-11/
  const polish=/^שיק לק (?:עמיד )?[0-9]{2,3}(?: יח| יחידה)?$/;
  for(const field of titles){
    if(/(?:^| )(?:בטעם|בטעמי|בסגנון|בניחוח|בריח|תואם|תואמת|תואמים|מותאם|דמוי|חיקוי|כמו|דופ|compatible|like|dupe|inspired|style)(?: |$)/.test(field))continue;
    if(polish.test(field))named.add('שיק לקים');
    // Use the short label only in a distinctive retail description.
    // https://pickles.co.il/ and https://www.lotusbiscoff.com/
    if(/(?:^| )יבנה(?: |$)/.test(field)&&/מלפפו.*(?:חומץ|במלח)|זית ירוק מגולען|טבעות זיתים|זית חרוזית שחור|שיפקה [0-9]+/.test(field))named.add('קבוצת יבנה');
    if(/^(?:ביסקוו?יט קרמל לוטוס|לוטוס ביסקויט קרמל|לוטוס עוגיות סנדוי|ממרח עוג(?:יות)? לוטוס|עוגיות לוטוס ביסקויט)(?:[0-9 ]|$)/.test(field))named.add('לוטוס ביסקוף');
    if(mentionsNonfoodSeries.test(field))for(const [key,pattern] of nonfoodSeries){
      if(info.has(key)&&pattern.test(field)){
        named.add(key);
        seriesMatch=true;
      }
    }
    if(!mentionsSeries.test(field))continue;
    for(const [key,pattern] of seriesAliases)if(info.has(key)&&pattern.test(field))named.add(key);
  }
  for(const field of titles)for(const match of field.matchAll(titlePattern)){
    if(/(?:^| )(?:ב?טעם|בטעמי|בסגנון|בניחוח|בריח|מותאם ל|תואם ל|flavou?red|like|compatible with)$/.test(field.slice(0,match.index))||
       match[1]==='milky'&&field.includes('milky splas')){
      incidental=true;
      continue;
    }
    if(match[1]==='שיק'&&polish.test(field))continue;
    const key=byAlias.get(match[1]);
    if(contexts.has(key)&&!contexts.get(key).test(field)){
      // A size token such as XL has no bearing on independently reviewed labels.
      if(match[1]!=='xl')incidental=true;
      continue;
    }
    named.add(key);
  }
  if(named.has('נפוליאון')&&!/גבינ|גב נפוליא?ון|גב נפולאון|שמנת|שומן|גביע|cheese/.test(title))return null;
  const raw=normalize(product.brand).replace(/ בעמ$/,'');
  const brand=byAlias.get(raw);
  if(brand==='תנובה'){
    if(/(?:^|[^a-z])go(?:$|[^a-z])|(?:^| )גו(?: |$)/.test(title)&&/יוג|מעדן|משקה|חלבון/.test(title))named.add('תנובה GO');
    if(/(?:^| )עמק(?: |$)/.test(title)&&/מוצרלה|גבינ/.test(title))named.add('עמק');
  }
  if(seriesMatch&&incidental)return null;
  if(named.size===1)return {brand:[...named][0],from:'name'};
  if(named.size>1){
    const specific=[...named].filter(brand=>!sublabels.get(brand)?.some(other=>named.has(other)));
    return specific.length===1?{brand:specific[0],from:'name'}:null;
  }
  if(incidental)return null;
  if(verified)return {brand:verified,from:'reviewed'};
  if(product.featured)return brand?{brand,from:'featured'}:null;
  // Assortment and remote brand fields are manufacturer reports, not brand labels.
  return info.has(archived)?{brand:archived,from:'archive'}:null;
}

// Ask the existing resolver if an archive fallback would be allowed. The
// sentinel is never returned or stored as a brand.
export function acceptsBrandSuggestion(item){
  return !brandEvidence(item)&&resolveBrand(item,info.keys().next().value)?.from==='archive';
}
export function displayBrandKey(key,english){return english?info.get(key)?.en||key:key;}

const cache=new WeakMap();
function brandOf(item){
  if(!cache.has(item))cache.set(item,brandEvidence(item)?.brand||'');
  return cache.get(item);
}
export function brandLabel(item,english=false){
  if(!item.choices){
    const key=brandOf(item);
    return english&&key?info.get(key).en:key;
  }
  const items=item.choices;
  const brands=new Set(items.map(brandOf));
  const unknown=brands.delete('');
  if(brands.size>1)return english?'Multiple brands':'כמה מותגים';
  if(unknown||!brands.size)return '';
  const [key]=brands;
  return english?info.get(key).en:key;
}
export function brandKeywords(item){
  const key=brandOf(item);
  return key?[key,info.get(key).en]:[];
}
export function brandOptions(items){
  const counts=new Map();
  for(const item of items){
    const brand=brandOf(item);
    if(brand)counts.set(brand,(counts.get(brand)||0)+1);
  }
  return counts;
}
export function brandMatches(brand,text){
  const query=normalize(text);
  return info.get(brand)?.aliases.some(alias=>alias.includes(query))||false;
}
export function applyBrands(items,selected){
  return selected.size?items.filter(item=>selected.has(brandOf(item))):items;
}

// Keep selections in this shopping session, including Back from the basket.
// Build the large all-departments list only when the shopper opens the picker.
export function createBrandPicker($,ui,onChange){
  const picker=$('#brand-picker'),summary=$('#brand-picker-title'),search=$('#brand-picker-name');
  const options=$('#brand-picker-options'),status=$('#brand-picker-status'),clear=$('#brand-picker-clear');
  const selected=new Set();
  let suggestion=null;
  const itemBrand=item=>brandOf(item)||suggestion?.(item)||'';
  const label=key=>info.has(key)?ui(key,info.get(key).en):key;
  const matchesText=(key,q)=>info.has(key)?brandMatches(key,q):normalize(key).includes(normalize(q));
  const text=key=>label(key).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const collator=new Intl.Collator(ui('he','en'),{sensitivity:'base'});
  let source=[],indexed,counts,keys=[],lastMarkup='';
  function draw(){
    const names=[...selected].map(label);
    picker.classList.toggle('active',names.length>0);
    summary.textContent=ui('מותגים','Brands')+(names.length?' ('+names.length+')':'');
    if(!picker.open)return;
    if(indexed!==source){
      indexed=source;
      counts=brandOptions(source);
      if(suggestion)for(const item of source){
        if(brandOf(item))continue;
        const key=suggestion(item);
        if(key)counts.set(key,(counts.get(key)||0)+1);
      }
      keys=[...new Set([...counts.keys(),...selected])].sort((a,b)=>collator.compare(label(a),label(b)));
    }
    // Both dictionary labels and optional presentation labels are escaped as text.
    let matches=0,total=0;
    const markup=keys.map((key,i)=>{
      const count=counts.get(key)||0;
      if(selected.has(key))total+=count;
      if(!matchesText(key,search.value)||(!count&&!selected.has(key)))return '';
      matches++;
      return '<label><input type="checkbox" value="'+i+'"'+(selected.has(key)?' checked':'')+'><span>'+text(key)+'</span><small>'+count+'</small></label>';
    }).join('');
    if(markup!==lastMarkup){
      const focus=globalThis.document.activeElement;
      const target=focus&&options.contains(focus)?keys[Number(focus.value)]:null;
      options.innerHTML=lastMarkup=markup;
      if(target)options.querySelector('input[value="'+keys.indexOf(target)+'"]')?.focus({preventScroll:true});
    }
    status.textContent=!matches?ui('לא נמצאו מותגים','No matching brands'):names.length?
      ui('מוצרים מתאימים','Matching products')+' · '+total:ui('מותגים','Brands')+' · '+matches;
    clear.disabled=!names.length&&!search.value;
  }
  function reset(){
    selected.clear();
    search.value='';
  }
  function close(){
    search.value='';
    draw();
    picker.open=false;
    picker.querySelector('summary').focus();
  }
  picker.addEventListener('toggle',()=>{
    if(!picker.open)search.value='';
    draw();
  });
  picker.addEventListener('keydown',event=>{
    if(event.key==='Escape'&&picker.open){event.preventDefault();close();}
  });
  search.addEventListener('input',draw);
  options.addEventListener('change',event=>{
    const key=keys[Number(event.target.value)];
    if(!key)return;
    if(event.target.checked)selected.add(key);else selected.delete(key);
    onChange();
  });
  clear.addEventListener('click',()=>{reset();onChange();search.focus();});
  $('#brand-picker-done').addEventListener('click',close);
  return {
    get active(){return selected.size>0;},
    get chips(){return [...selected].map(key=>({key,name:label(key)}));},
    remove(key){selected.delete(key);},
    useSuggestions(next){
      suggestion=next;indexed=null;
      for(const key of selected)if(!info.has(key))selected.delete(key);
      if(!picker.open){options.textContent=lastMarkup='';keys=[];}
    },
    matches(item){return !selected.size||selected.has(itemBrand(item));},
    reset,
    filter(items){
      source=items;
      picker.hidden=!items.length&&!selected.size;
      draw();
      return suggestion&&selected.size?items.filter(p=>selected.has(itemBrand(p))):applyBrands(items,selected);
    }
  };
}
