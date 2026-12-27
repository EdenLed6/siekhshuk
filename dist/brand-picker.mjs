import {skuInfo} from './equivalents.mjs';

// Explicit consumer labels and spellings only. Never infer a brand from a
// seller, a manufacturer field, an address or the network serving a price.
const labels=[
  ['תנובה','Tnuva','Tnouva'],['יטבתה','Yotvata','יוטבתה','יטבתא','מחלבת יטבתה'],
  ['שופרסל','Shufersal','שופר סל','שופרסל דיל'],['רמי לוי','Rami Levy','Rami Levi'],
  ['טרה','Tara'],['שטראוס','Strauss'],['מחלבות גד','Gad Dairy','Gad Dairies'],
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
  ['פנטן','Pantene'],['הד אנד שולדרס','Head & Shoulders','הד אנד שולדרז'],['גרנייה','Garnier','גרנייר'],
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
const sourceLabels=new Set(labels.map(([key])=>key));
const curatedOnly=new Set(curatedLabels.map(([key])=>key));
const normalize=s=>String(s??'').normalize('NFKD').toLowerCase()
  .replace(/[\p{M}'’״׳"]/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const byAlias=new Map(),info=new Map();
for(const row of [...labels,...titleLabels,...curatedLabels]){
  const [brand,en]=row;
  const aliases=row.map(normalize);
  for(const alias of aliases)byAlias.set(alias,brand);
  info.set(brand,{en,aliases});
}
const manufacturerOnly=new Set(['שטראוס','נסטלה','עלית','אסם','קוקה קולה','ספרייט']);
const contexts=new Map([
  ['באדי',/מעדן|יוגורט|באדי תות [0-9]/],
  ['קרמה',/שיער|שמפו|רחצה|קרם גוף|דיאודורנט|תחליב|סבון|מרכך|מסכה/],
  ['פינוק',/שיער|שמפו|רחצה|מרכך|סבון/],
  ['מולר',/יוגורט|יוגרט|יוגור|מעדן|מולר פרו|yogurt/],
  ['מגנום',/שלגון|גליד|מאגדת מיני מגנום/],
  ['אולוויז',/תחבו|תחתו|מגני|פדים|אולוויז/]
]);
const ambiguousTitle=new Set(['עמק','מיה','טרה','קריסטל','ניקס','אפרופו','עלית','ניקול',
  'crystal','alternative','buddy','elite','tara','mia','emek']);
const sublabels=new Map([
  ['אסם',['במבה','ביסלי','אפרופו']],['תנובה',['עמק','פיראוס','יופלה','נפוליאון','מעדנות','מאמא עוף','סנפרוסט','יולו','באדי','פרילי','תנובה GO','אלטרנטיב']],
  ['שטראוס',['יטבתה','מילקי','דנונה','אקטיביה','אקטימל','דוריטוס','צ׳יטוס','תפוצ׳יפס']],
  ['נסטלה',['נסקפה']],['עלית',['טורטית','פסק זמן','ספלנדיד']]
]);
const titlePattern=new RegExp('(?:^|[^א-תa-z])('+[...byAlias.keys()]
  .filter(word=>!ambiguousTitle.has(word)&&!curatedOnly.has(byAlias.get(word))).sort((a,b)=>b.length-a.length).join('|')+')(?=$|[^א-תa-z])','g');
export function brandEvidence(product){
  if(!product||product.review||product.kind==='weighed')return null;
  const named=new Set();
  const reviewed=skuInfo(product.id);
  if(reviewed?.warning)return null;
  const pack=reviewed?.he.split(' · ')[1];
  const verified=pack&&byAlias.get(normalize(pack.replace(/ (?:מהדרין )?ב(?:קרטון|בקבוק)$/,'')));
  const titles=[product.name,product.fullName].filter(Boolean).map(normalize);
  const title=titles.join(' ');
  let incidental=false;
  for(const field of titles)for(const match of field.matchAll(titlePattern)){
    if(/(?:^| )(?:ב?טעם|בטעמי|בסגנון|flavou?red|like)$/.test(field.slice(0,match.index))||
       match[1]==='milky'&&field.includes('milky splas')){
      incidental=true;
      continue;
    }
    const key=byAlias.get(match[1]);
    if(contexts.has(key)&&!contexts.get(key).test(title)){
      incidental=true;
      continue;
    }
    named.add(key);
  }
  if(named.has('נפוליאון')&&!/גבינ|שמנת|שומן|גביע|cheese/.test(title))return null;
  const raw=normalize(product.brand).replace(/ בעמ$/,'');
  const brand=byAlias.get(raw);
  if(brand==='תנובה'){
    if(/(?:^|[^a-z])go(?:$|[^a-z])|(?:^| )גו(?: |$)/.test(title)&&/יוג|מעדן|משקה|חלבון/.test(title))named.add('תנובה GO');
    if(/(?:^| )עמק(?: |$)/.test(title)&&/מוצרלה|גבינ/.test(title))named.add('עמק');
  }
  if(named.size===1)return {brand:[...named][0],from:'name'};
  if(named.size>1){
    const specific=[...named].filter(brand=>!sublabels.get(brand)?.some(other=>named.has(other)));
    return specific.length===1?{brand:specific[0],from:'name'}:null;
  }
  if(incidental)return null;
  if(verified)return {brand:verified,from:'reviewed'};
  if(!brand)return null;
  if(product.featured)return {brand,from:'featured'};
  if(!sourceLabels.has(brand)||manufacturerOnly.has(brand))return null;
  if(brand==='תנובה'&&!/^(?:חלב|אשל|קוטג|גבינה לבנה|חמאה|שמנת)(?:$|[ 0-9])/.test(title))return null;
  return {brand,from:'label'};
}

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
  const label=key=>ui(key,info.get(key).en);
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
      keys=[...new Set([...counts.keys(),...selected])].sort((a,b)=>collator.compare(label(a),label(b)));
    }
    // Only the curated dictionary supplies markup text. Source strings never enter HTML.
    let matches=0,total=0;
    const markup=keys.map((key,i)=>{
      const count=counts.get(key)||0;
      if(selected.has(key))total+=count;
      if(!brandMatches(key,search.value)||(!count&&!selected.has(key)))return '';
      matches++;
      return '<label><input type="checkbox" value="'+i+'"'+(selected.has(key)?' checked':'')+'><span>'+label(key)+'</span><small>'+count+'</small></label>';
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
    matches(item){return !selected.size||selected.has(brandOf(item));},
    reset,
    filter(items){
      source=items;
      picker.hidden=!items.length&&!selected.size;
      draw();
      return applyBrands(items,selected);
    }
  };
}
