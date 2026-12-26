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
  ['בית השיטה','Beit Hashita'],['מימונס','Maimon’s','Maimons'],['תבליני מימון','Maimon Spices'],
  ['תבליני טעם וריח','Taam Vareach'],['תבואות','Tevuot'],['פריניר','Prinir'],
  ['פילסברי','Pillsbury'],['ברילה','Barilla'],['היינץ','Heinz'],['הלמנס','Hellmann’s'],['קנור','Knorr'],
  ['סנו','Sano'],['ניקול','Nikol'],['פיירי','Fairy'],['פרסיל','Persil'],
  ['קולגייט','Colgate'],['פלמוליב','Palmolive'],['סנסודיין','Sensodyne'],['אורל בי','Oral-B'],
  ['סבוקלם','SeboCalm'],['ג׳ילט','Gillette'],['ניבאה','Nivea'],['דאב','Dove'],['רקסונה','Rexona'],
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
const normalize=s=>String(s??'').normalize('NFKD').toLowerCase()
  .replace(/[\p{M}'’״׳"]/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const byAlias=new Map(),info=new Map();
for(const row of labels){
  const [brand,en]=row;
  const aliases=row.map(normalize);
  for(const alias of aliases)byAlias.set(alias,brand);
  info.set(brand,{en,aliases});
}
const manufacturerOnly=new Set(['שטראוס','נסטלה','עלית','אסם']);
const ambiguousTitle=new Set(['עמק','מיה','טרה','קריסטל','ניקס','אפרופו','עלית','ניקול',
  'crystal','alternative','buddy','elite','tara','mia','emek']);
const sublabels=new Map([
  ['אסם',['במבה','ביסלי','אפרופו']],['תנובה',['עמק','פיראוס','יופלה','נפוליאון','מעדנות','מאמא עוף','סנפרוסט','יולו','באדי','פרילי','תנובה GO','אלטרנטיב']],
  ['שטראוס',['יטבתה','מילקי','דנונה','אקטיביה','אקטימל','דוריטוס','צ׳יטוס','תפוצ׳יפס']],
  ['נסטלה',['נסקפה']],['עלית',['טורטית','פסק זמן','ספלנדיד']]
]);
const titlePattern=new RegExp('(?:^|[^א-תa-z])('+[...byAlias.keys()]
  .filter(word=>!ambiguousTitle.has(word)).sort((a,b)=>b.length-a.length).join('|')+')(?=$|[^א-תa-z])','g');
export function brandEvidence(product){
  if(!product||product.review||product.kind==='weighed')return null;
  const named=new Set();
  const title=normalize(product.name+' '+(product.fullName||''));
  for(const match of title.matchAll(titlePattern))named.add(byAlias.get(match[1]));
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
  if(!brand||manufacturerOnly.has(brand))return null;
  if(brand==='תנובה'&&!/^(?:חלב|אשל|קוטג|גבינה לבנה|חמאה|שמנת)(?:$|[ 0-9])/.test(title))return null;
  return {brand,from:'label'};
}

const cache=new WeakMap();
function brandOf(item){
  if(!cache.has(item))cache.set(item,brandEvidence(item)?.brand||'');
  return cache.get(item);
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
