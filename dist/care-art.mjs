// Original miniatures for named objects, not replicas of commercial packaging.
// Colours are design accents. A scent has its own small botanical emblem.
const swatches=[
  ['blush',/ורוד|pink/,'#df7e9d'],['coral',/אדום|אדומ|\bred\b/,'#c6414e'],
  ['navy',/כחול|בלו(?: |$)|\bblue\b/,'#3379bd'],['sky',/תכלת/,'#76bee3'],
  ['mint',/ירוק|green/,'#52a680'],['purple',/סגול|purple/,'#9068bf'],
  ['sun',/צהוב|yellow/,'#f1be46'],['peach',/כתומ|כתום|orange/,'#f58a45'],
  ['coal',/שחור|בלאק|black/,'#363b49'],['pearl',/לבן|לבנה|white/,'#e1e6df'],
  ['bronze',/ברונזה|bronze/,'#ab653c'],['sand',/בז(?: |$)|ניוד|nude/,'#dba480'],
  ['gold',/זהב|גולד|gold/,'#c5973e'],['chrome',/כסוף|כסף|silver/,'#a5b4c5']
];
const notes=[
  ['lavender',/לבנדר|לוונדר|lavender/,'#9171af'],['rose',/ורדים|שושנ|rose /,'#db7297'],
  ['citrus',/לימון|הדרים|lemon|citrus/,'#e8a735'],['flower',/פרח|קמומיל|יסמין|סחלב|פריחת/,'#d97768'],
  ['leaf',/אלוורה|אלו ורה|מנטה|נענע|צמח|תה ירוק|mint|aloe/,'#549c62'],
  ['coconut',/קוקוס|coconut/,'#aa7951'],['olive',/זית|olive/,'#788f3d'],
  ['ocean',/אוקיינוס|אקו?וה|ים המלח|ocean/,'#289fb7'],['almond',/שקד|ארגן|argan/,'#b37742'],
  ['berries',/תות|פטל|רימונ|רימון|פירות יער/,'#bf4863'],['honey',/דבש|honey/,'#d7932b']
];
const care=[
  ['toothbrush',/מברש(?:ת|ות) (?:ל)?שי?ני|מב\.שי?ני|toothbrush/],
  ['toothpaste',/(?:משח[תה]|מש\.) ?(?:ל)?שי?ני|toothpaste/],
  ['floss',/חוט דנט|חוט לשי?ני|dental floss/],['picks',/קיסמי שי?ני|קסמי שיניים/],
  ['swabs',/צימרוני|צמרוני|מקלוני אוזנ/],['lens',/עדשות מגע|עדשות יומי|contact lenses/],
  ['gauze',/אגד גזה|אגד אלסטי|תחבושת אלסטית/],['patch',/תחבושות|מגני תחתו|תחתוניות/],
  ['eyeliner',/איי?לי?י?נר|eyeliner/],['mascara',/מסקא?רה|mascara/],
  ['polish',/(?:^| )לק(?: |$)|לקה לציפורנ|nail polish/],
  ['lipstick',/ליפסטיק|אודם|שפתון|lipstick/],
  ['shave',/(?:גל|קצף|מוס) (?:ל)?גילוח|shaving (?:gel|foam)/],
  ['spray',/(?:דאו|דיאו|הזעה).*(?:ספריי?|תרסיס|אירוסול)|(?:ספריי?|תרסיס).*(?:דאו|דיאו)/],
  ['roller',/רול ?או?ן|דאו.*רול|roll on/],['stick',/(?:דאו|דיאו|הזעה).*סטיק|סטיק דאו/],
  ['perfume',/(?:^| )(?:בושם|פרפיום|פרפום|או דה טואלט)(?: |$|[0-9])|(?:^|[ .])(?:אדפ|אדט|א\.ד\.פ|א\.ד\.ט|edt|edp|parfum|perfume)(?=$|[ .0-9])/],
  ['shampoo',/שמפו|shampoo/],['conditioner',/מרכך.*(?:שיער|שער|תלתל|קשרים)|hair conditioner/],
  ['serum',/סרום|serum/],['sunblock',/קרם הגנה|תחליב הגנה|הגנה מהשמש|sunscreen/],
  ['hands',/קרם (?:ל)?ידי|ק\.ידיים|hand cream/],['babycream',/משחת החתל|קרם החתל/],
  ['jar',/קרם (?:ל)?(?:פנים|לילה|עיניים|יום)|מסכת שיער|מסכה לשיער/],
  ['bar',/סבון (?:רחצה )?(?:מוצק|קשה)|bar soap/],
  ['pump',/סבון נוזלי|סבון (?:ל)?ידי|נוזל (?:ל)?רחיצת ידי|hand wash|liquid soap/],
  ['wash',/סבון רחצה|גל (?:ל)?רחצה|תחליב רחצה|אל סבון|גל (?:ל)?מקלחת|body wash/],
  ['lotion',/קרם גוף|תחליב (?:ל)?גוף|body lotion/],
  ['dryer',/מייבש שיער|מיבש שיער|hair dryer/],['comb',/^מסרק(?: |$)/]
];
const home=[
  ['peg',/אטבי? (?:ל)?כביס/],['basket',/סל (?:ל)?כביס/],
  ['softener',/מרכך (?:ל)?כביס|fabric softener/],['detergent',/(?:נוזל|גל|תרכיז).*כביס|laundry gel/],
  ['dish',/(?:נוזל|סבון|גל) (?:לשטיפת |לניקוי )?ל?כלים|dishwash(?:ing)? liquid/],
  ['toilet',/(?:נוזל|גל|מנקה).*(?:אסלות|אסלה|שירותים)/],
  ['cleaner',/(?:ספריי?|תרסיס|מרסס).*(?:שומנ|ניקוי|חלונות|זכוכית|אמבט|כתמי|רב שימוש|מנקה|אקונומיקה)/],
  ['bleach',/אקונומיקה|bleach/],['sponge',/ספוג(?:ים)? (?:לניקוי|כלים|קרצוף)|כריות? (?:ל)?קרצוף/],
  ['box',/ממחטות|טישו/],['roll',/נייר טואלט|נ\.טואלט|נייר סופג|מגבות נייר/],
  ['foil',/רדיד אלומ[יי]?ניום|נייר כסף/],['paper',/נייר אפי?ה|נייר לאפיה/],
  ['foilpan',/^(?:תבנית|תבניות|תב\.)(?: |$)/],['jug',/^(?:קנקן|קראף) /],
  ['water',/^בקבוק (?:שתיה|שתייה|מים|ספורט|תרמי|אלומיניום|נירוסטה|טריטן|[1-9]\d{2,3}\s*(?:pp )?מל)/],
  ['bucket',/^דלי(?: |$)/],['dustpan',/^יעה(?: |$)/],
  ['skewer',/שיפודי (?:במבוק|עץ)/],['linen',/^(?:סט )?(?:סדין|סדיני|ציפה|שמיכת|שמיכה|כרבולית|מצעים)/],
  ['umbrella',/^מטרי?י?ה(?: |$)/],['planter',/^עציץ(?: |$)/],['bouquet',/^זר (?:פרח|ורד|שוש|צבעונ)/]
];
const baby=[
  ['pacifier',/^מוצץ(?: |$)|^מוצצים|pacifier/],['bottle',/בקבוק (?:ל)?תינוק|בקבוק האכלה|בקבוק אנטי קוליק|baby bottle/],
  ['linen',/חיתול(?:י|ים)? טטרה/],['nappy',/חיתולי?ם?|טיטול|diapers?/],['talc',/טלק(?: |$)/],
  ['babycream',/משח[הת] (?:ל)?(?:החתל|תינוק)|קרם (?:ל)?(?:החתל|תינוק)/]
];
const colours=new Map([...swatches,...notes].map(([id,,color])=>[id,color]));
const packModels=new Set(['toothpaste','polish','shave','spray','roller','stick','perfume','shampoo',
  'conditioner','serum','sunblock','hands','babycream','jar','pump','wash','lotion','softener',
  'detergent','dish','toilet','cleaner','bleach','water','talc','bottle']);
const aromatic=new Set(['shampoo','conditioner','wash','bar','pump','lotion','softener','detergent',
  'cleaner','dish','perfume','hands','jar','serum','spray','roller','stick','bleach','toilet','toothpaste','wipes']);
export function careRecipe(t,dept){
  if(!t||!['care','cleaning','baby'].includes(dept))return;
  if(/מחזיק|מעמד|מתקן|נרתיק|מילוי|ערכה|מארז מתנ|מתנה|מארז טיפוח|סט טיפוח|לכלב|לחתול|כיסוי|מתאם|חלקי|ראשי מברש|ראש למברש|מכסה|שקי(?:ת|ות) ל|תיק ל|ניקוי בקבוק|מנקה מברש|מסיר לק|מסיר איפור|מסיר מסקרה|מברשת ל|מחדד|מכשיר ל/.test(t))return;
  if(/(?:לאזור |משחת |קרם )חיתול|תבנית (?:קרח|לקרח|שקעים)|בד גזה/.test(t))return;
  t=t.replace(/(?:ללא|נטול|בלי) בושם/g,'');
  let model;
  if(/מגבוני|מגבונים|מטליות לחות|דלי מטליות/.test(t))model='wipes';
  else if(dept==='cleaning')model=home.find(([,pattern])=>pattern.test(t))?.[0];
  else if(!/כביס|למדיח|לכלים|מפיץ ריח|מבשם אוויר/.test(t)){
    if(dept==='baby')model=baby.find(([,pattern])=>pattern.test(t))?.[0];
    model??=care.find(([,pattern])=>pattern.test(t))?.[0];
  }
  if(!model)return;
  const spec={model:'care-'+model};
  const shade=swatches.find(([,pattern])=>pattern.test(t));
  if(shade)spec.tone=shade[0];
  if(aromatic.has(model)){
    const note=notes.find(([,pattern])=>pattern.test(t));
    if(note)spec.note=note[0];
  }
  if(packModels.has(model)){
    const ml=Number(t.match(/(?:^|[^\d.,])(\d{1,4})\s*(?:מל|מיליליטר|ml)(?![א-תa-z])/)?.[1]);
    if(ml>0&&(ml<=150||ml>=700))spec.size=ml<=50?'mini':ml<=150?'small':'large';
  }
  if(model==='perfume'&&/(?:א\.?ד\.?[פט]|ed[pt])/.test(t))spec.finish=/א\.?ד\.?פ|edp/.test(t)?'parfum':'toilette';
  if(model==='cleaner'&&/שומנ|כתמים/.test(t))spec.finish='degrease';
  return spec;
}

const ink='#213b49',snow='#fffefa',milk='#e2edef',fog='#a1b7c4',amber='#d79241',aqua='#369d99',pink='#d86783';
const E=(c,x,y,w,h,a=1)=>'<ellipse fill="'+c+'" cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" opacity="'+a+'"/>';
const R=(c,x,y,w,h,r=2,a=1)=>'<rect fill="'+c+'" x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" opacity="'+a+'"/>';
const P=(c,d,a=1)=>'<path d="'+d+'" fill="'+c+'" opacity="'+a+'"/>';
const L=(c,d,w=2)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'"/>';
const G=(transform,body)=>'<g transform="'+transform+'">'+body+'</g>';
const repeat=(count,fn)=>Array.from({length:count},(_,i)=>fn(i)).join('');
const gleam=(x,y,h)=>R(snow,x,y,3,h,1.5,.55)+R(ink,118-x,y+2,3,h,1.5,.15);
function seal(c,symbol){
  const drop=P(c,'M60 43Q48 57 60 58Q72 57 60 43');
  const marks={
    sun:L(c,'M60 41V59M51 50H69M54 44L66 56M66 44L54 56')+E(c,60,50,5,5),
    hair:L(c,'M53 45Q63 44 56 56M59 44Q69 45 62 56M65 45Q73 47 68 54'),
    waves:L(c,'M52 47Q55 44 60 47T68 47M52 53Q55 50 60 53T68 53'),
    shirt:P(c,'M52 46L57 43Q60 48 63 43L68 46L66 50L64 49V57H56V49L54 50Z'),
    petals:repeat(5,i=>G('rotate('+72*i+' 60 50)',E(c,60,46,2.3,4))),
    shine:P(c,'M60 41Q61 49 69 50Q61 51 60 59Q58 51 51 50Q58 49 60 41'),
    cloud:E(c,57,51,5,4)+E(c,61,49,5,6)+E(c,65,52,4,3)
  };
  return E(snow,60,50,10,10,.95)+(marks[symbol]||drop);
}
function tube(c,symbol){
  return P(ink,'M40 12H80L73 75H47Z')+P(milk,'M41 12H79L71 72H48Z')+
    P(c,'M43 33Q63 46 76 29L72 69H48Z')+R(c,40,11,40,5)+L(snow,'M46 19L49 40')+
    P(ink,'M73 16H79L72 69H68Z',.14)+seal(c,symbol)+R(ink,47,71,26,12,4)+R(snow,50,73,4,7,2,.35);
}
function bottle(c,kind){
  const pump=kind==='pump'||kind==='lotion';
  const cap=pump?R(ink,57,13,6,12)+P(c,'M35 18Q35 9 53 9H69V15H49Q41 15 35 18')+R(ink,50,20,20,7):
    kind==='dish'?R(ink,55,8,10,9)+R(c,50,15,20,12,4):R(ink,48,10,24,15,5)+R(c,48,19,24,6);
  const symbol=kind==='shampoo'?'hair':kind==='wash'?'waves':kind==='pump'?'cloud':kind==='dish'?'shine':'drop';
  return cap+P(c,'M49 24H71Q81 27 81 39L78 77Q77 84 68 84H52Q43 84 42 77L39 39Q39 27 49 24')+
    P(snow,'M40 41Q50 61 79 66L78 77Q76 83 68 83H52Q44 83 43 76Z',.28)+gleam(44,30,37)+seal(c,symbol)+R(snow,53,65,14,2,1,.8);
}
function drawing({model,finish},c){
  const silver=R(fog,49,22,22,9)+R(snow,52,23,4,6)+R(ink,63,23,5,6,1,.4);
  switch(model){
    case 'care-perfume':{
      const base=finish==='toilette'?13:5;
      return R(ink,42,9,36,14,4)+R('#617484',45,11,7,10)+R(amber,51,23,18,8)+R(fog,30,30,60,51,base)+
        R(snow,31,30,57,48,base)+R(c,35,35,50,39,base,.38)+R(c,35,42,50,32,base,.83)+
        P(snow,'M33 34L46 32L36 73Z',.58)+P(ink,'M84 32L76 73L85 75Z',.13)+
        R('#fff6dd',45,44,30,22,1)+P(amber,'M60 46L66 52L60 58L54 52Z')+
        (finish?R(ink,53,60,14,1,0)+(finish==='parfum'?R(ink,53,63,14,1,0):''):'');
    }
    case 'care-serum':return R(ink,53,7,14,24,7)+silver+R(c,40,30,40,53,11)+gleam(44,35,40)+R(milk,40,46,40,24)+seal(c,'drop');
    case 'care-jar':return R(ink,26,30,68,17,5)+R(fog,32,32,13,13)+R(amber,28,46,64,4)+R(c,27,50,66,31,12)+gleam(34,54,17)+E(snow,60,63,12,6);
    case 'care-pump':case 'care-lotion':case 'care-shampoo':case 'care-wash':case 'care-dish':return bottle(c,model.slice(5));
    case 'care-conditioner':return tube(c,'hair');
    case 'care-hands':return tube(c,'petals');
    case 'care-babycream':return tube(c,'cloud');
    case 'care-sunblock':return tube(c,'sun');
    case 'care-toothpaste':return G('rotate(37 60 49) translate(22 0) scale(.63 1)',tube(c,'waves'));
    case 'care-bar':return G('rotate(-15 60 53)',R(c,24,34,72,42,18)+R(snow,24,29,72,39,18,.35)+L(snow,'M34 46Q36 35 49 35')+E(c,60,48,16,8,.66))+E(aqua,82,21,6,6,.46)+E(aqua,70,14,4,4,.38);
    case 'care-shave':case 'care-spray':case 'care-talc':{
      const talc=model==='care-talc';
      return R(c,43,24,34,59,6)+R(talc?fog:ink,44,10,32,19,6)+gleam(47,31,42)+
        (talc?repeat(5,i=>E(ink,50+i*5,17,1,1)):R(fog,43,26,34,4))+
        seal(c,model==='care-shave'?'cloud':talc?'petals':'waves');
    }
    case 'care-roller':return E(c,60,35,21,23)+R(milk,39,32,42,50,12)+R(ink,39,34,42,4)+gleam(43,39,26)+G('translate(0 7)',seal(c,'drop'));
    case 'care-stick':return R(c,36,18,48,64,12)+R(ink,36,15,48,25,10)+gleam(41,26,43)+R(milk,42,71,36,7)+G('translate(0 5)',seal(c,'waves'));
    case 'care-polish':return R(ink,49,8,22,40,4)+R('#75858c',53,11,4,34)+R(fog,37,44,46,38,9)+R(c,39,45,42,33,7)+gleam(44,49,23);
    case 'care-lipstick':return G('rotate(12 60 47)',R(ink,45,44,30,38,4)+R(amber,48,32,24,17)+P(c,'M51 33V13Q52 5 69 19V33Z')+R(snow,50,51,4,26,2,.38)+L(snow,'M54 14V28'));
    case 'care-mascara':case 'care-eyeliner':return R(c,34,25,24,58,5)+R(ink,38,17,16,10)+R(amber,34,34,24,3)+R(snow,38,40,3,35,2,.5)+
      G('rotate(12 77 43)',R(ink,68,9,18,29,4)+R(ink,75,36,4,43)+(model==='care-mascara'?repeat(9,i=>R(ink,71,54+i*3,12,2,1)):P(ink,'M73 56H81L77 84Z')));
    case 'care-softener':case 'care-detergent':case 'care-bleach':{
      const soften=model==='care-softener';
      return L(c,'M65 27Q94 24 87 50L80 66',10)+R(ink,37,11,29,17,4)+R(snow,42,13,5,13,2,.48)+
        P(c,'M37 25H65Q80 35 81 70Q83 83 72 83H34Q24 83 28 69Q36 48 30 39Q29 30 37 25')+
        P(snow,'M32 46Q44 67 80 63L81 74Q81 81 71 82H33Q28 80 29 74Z',.28)+L(snow,'M37 31Q33 39 37 45',3)+
        G('translate(-6 2)',seal(c,soften?'petals':model==='care-bleach'?'shine':'shirt'));
    }
    case 'care-cleaner':return P(ink,'M31 14L58 9Q79 9 76 26H53L51 18H31Z')+R(c,29,12,10,10)+L(ink,'M50 16L42 32',4)+
      P(c,'M54 25H75Q68 39 80 57L84 76Q84 83 74 83H39Q28 83 33 72L39 54Q63 37 54 25')+L(snow,'M45 56Q64 42 61 31',3)+G('translate(-2 13)',seal(c,finish?'shine':'waves'));
    case 'care-toilet':return G('rotate(-33 48 32)',R(ink,38,9,20,19,4))+
      P(c,'M33 24L51 13Q78 36 79 74Q79 83 70 83H42Q35 82 38 67Q51 37 33 24')+G('translate(-3 11)',seal(c,'shine'));
    case 'care-dryer':return G('rotate(10 60 48)',R(c,55,37,17,46,7)+P(ink,'M12 24H54V48L12 44Z')+R(c,39,13,62,46,21)+E(ink,78,36,17,17)+repeat(5,i=>R(fog,68,27+i*4,20,2)));
    case 'care-comb':return G('rotate(-27 60 45)',R(c,15,31,90,9,5)+repeat(19,i=>R(c,16+i*4.7,32,3,31,2))+R(snow,19,33,82,2,1,.4));
    case 'care-toothbrush':return G('rotate(23 60 45)',R(c,52,39,16,46,8)+R(milk,57,12,7,37,3)+R(c,55,5,9,25,4)+repeat(6,i=>R(i%3?aqua:fog,62,7+i*4,12,3,1))+R(snow,55,43,4,27));
    case 'care-floss':return R(c,34,30,52,52,16)+R(milk,34,23,52,21,8)+L(ink,'M54 29Q87 8 95 18T87 52')+E(snow,60,61,15,9);
    case 'care-picks':return repeat(5,i=>G('rotate('+(i-2)*16+' 60 73)',P(c,'M58 21L60 8L62 21V80H58Z')));
    case 'care-swabs':return repeat(3,i=>G('rotate('+(i-1)*25+' 60 46)',R(c,58,15,4,62)+R(milk,55,6,10,21,5)+R(milk,55,65,10,21,5)));
    case 'care-gauze':case 'care-roll':return R(c,33,27,54,47)+E(c,60,74,27,9)+R(snow,35,29,49,45,2,.71)+E(milk,60,27,27,11)+E(ink,60,27,11,5)+P(milk,'M80 33Q90 42 98 71L75 81V36Z')+
      (model==='care-gauze'?repeat(7,i=>L(c,'M40 '+(35+i*6)+'h36',.7)):'');
    case 'care-lens':return repeat(2,i=>G('translate('+(i?24:-24)+' 0)',P(milk,'M36 36Q60 89 84 36Z')+E(c,60,36,24,10,.5)+E(snow,60,35,18,6,.6)+L(c,'M36 36Q60 89 84 36')));
    case 'care-patch':return G('rotate(25 60 46)',R(c,34,32,52,28,13)+R(milk,43,8,34,76,17)+R(snow,47,12,26,68,13)+R(c,52,20,16,51,8,.23));
    case 'care-nappy':return P(milk,'M19 22H101L97 57Q79 52 75 81H45Q41 52 23 57Z')+R(c,20,23,80,15,4)+R(snow,26,27,18,6)+R(snow,76,27,18,6)+E(c,60,54,8,8,.57);
    case 'care-wipes':case 'care-box':return P(c,'M14 35L99 31L108 73L20 80Z')+P(ink,'M14 35L27 22L104 23L99 31Z',.2)+R(snow,38,43,44,23,9,.88)+
      P(milk,model==='care-box'?'M40 27L28 6L56 16L78 5L71 28Z':'M45 54L32 29L60 25L67 55Z')+P(snow,'M48 26L88 16L72 29Z');
    case 'care-pacifier':return G('rotate(-21 60 46)',R(amber,49,8,22,39,11)+E(c,60,42,35,15)+E(snow,37,41,4,4)+E(snow,83,41,4,4)+L(c,'M47 51C21 93 99 93 73 51',7)+E(milk,60,47,14,9));
    case 'care-water':case 'care-bottle':return (model==='care-bottle'?P(amber,'M47 24Q55 18 56 8Q60 1 64 9Q64 20 73 24Z'):R(ink,51,8,18,17,5))+
      R(c,44,22,32,9,4)+R(fog,39,30,42,53,11)+R(milk,41,31,38,50,10)+R(c,43,47,34,32,8,.52)+repeat(5,i=>R(ink,47,39+i*8,i%2?6:10,2,1));
    case 'care-peg':return repeat(2,i=>G('rotate('+(i?-16:14)+' 60 45) translate('+(i?15:-15)+' 0)',R(c,50,13,9,68)+R(c,61,13,9,68)+E(ink,60,52,8,8)+E(fog,60,52,4,4)));
    case 'care-bucket':case 'care-basket':return L(ink,'M28 45Q60 -26 92 45',3)+P(c,'M21 33H99L89 81H31Z')+E(ink,60,33,39,8)+E(c,60,33,36,6,.6)+
      (model==='care-basket'?repeat(7,i=>R(snow,36+i*7,47,4,26,2)):L(snow,'M32 44L38 71',3));
    case 'care-dustpan':return R(c,56,7,8,43,4)+P(c,'M40 38H80L105 76H15Z')+P(ink,'M42 42H78L95 71H24Z',.22)+R(ink,15,73,90,4);
    case 'care-foil':case 'care-paper':return G('rotate(-13 60 47)',P(c,'M23 29H94L101 75H32Z')+R(model==='care-foil'?fog:'#e0be92',17,21,80,23,8)+E(ink,95,32,8,11)+E(snow,95,32,4,7)+R(snow,26,25,58,4,2,.61)+P(snow,'M28 44L90 44L50 74H32Z',.36));
    case 'care-foilpan':return P(c,'M10 28H110L94 72H26Z')+P(ink,'M16 31H104L93 65H28Z',.33)+P(snow,'M38 40H83L91 61H30Z',.5)+R(ink,26,72,68,5);
    case 'care-sponge':return G('rotate(-17 60 45)',R(ink,21,32,78,37,7)+R(c,21,21,78,39,8)+repeat(9,i=>E(ink,32+i*7,32+i%3*8,2,2,.21)));
    case 'care-skewer':return repeat(8,i=>G('rotate('+(i*6-22)+' 60 60)',P(c,'M58 12L60 5L62 12V84H58Z')));
    case 'care-jug':return L(ink,'M76 29Q119 33 77 65',6)+P(c,'M24 17H84L81 81H38L35 30Z',.76)+L(snow,'M42 25L46 69',4)+L(ink,'M24 17H84',3);
    case 'care-linen':return repeat(3,i=>R(i===1?milk:c,19+i*2,62-i*18,80,20,9)+R(ink,29+i*2,69-i*18,63,7,4,.14));
    case 'care-umbrella':return L(ink,'M60 14V72Q60 92 42 77',4)+P(c,'M13 47Q20 14 60 10Q100 14 107 47Q93 39 78 47Q60 39 42 47Q29 39 13 47')+P(ink,'M60 10Q76 18 78 47Q60 39 42 47Q44 18 60 10',.16);
    case 'care-planter':case 'care-bouquet':return repeat(5,i=>G('rotate('+(i*23-46)+' 60 61)',L('#438c66','M60 63V25')+E('#538d54',60,29,8,19)+(model==='care-bouquet'?E(c,60,21,11,10)+E(amber,60,21,5,5):'')))+
      (model==='care-planter'?P(c,'M36 49H84L77 83H43Z')+R(ink,33,47,54,7,2,.45):P('#dab180','M31 41L89 41L65 83H55Z'));
    default:return '';
  }
}
function emblem(note){
  const c=colours.get(note);
  if(!c)return '';
  switch(note){
    case 'flower':case 'rose':case 'lavender':return repeat(6,i=>G('rotate('+i*60+' 88 70)',E(c,88,62,5,8)))+E(amber,88,70,5,5);
    case 'citrus':return E(c,88,70,15,15)+E(snow,88,70,12,12)+E(c,88,70,11,11)+repeat(4,i=>G('rotate('+i*45+' 88 70)',L(snow,'M77 70H99',1.4)));
    case 'coconut':return E(c,88,71,16,12)+E(snow,88,68,14,9)+E('#dbc9b2',88,67,11,6);
    case 'berries':return repeat(3,i=>E(c,81+i*8,74-i%2*11,7,7))+E('#477a41',97,58,7,3);
    case 'honey':return P(c,'M88 53Q65 83 88 83Q111 83 88 53')+E(snow,80,73,2,4);
    case 'ocean':return L(c,'M72 69Q79 61 87 69T103 69M72 76Q79 68 87 76T103 76',4);
    default:return G('rotate(38 88 68)',E(c,88,68,9,18)+L(snow,'M88 59V85'));
  }
}
const accents={perfume:'#e1a567',polish:pink,lipstick:'#cc425b',roller:'#739ac4',hands:'#d78485',
  serum:amber,sunblock:'#ee9a34',softener:'#9982c3',detergent:'#3471be',bleach:'#2c90a4',
  nappy:'#78b6da',shampoo:'#307d97',conditioner:'#9475a8',sponge:'#dea931',foil:fog,
  paper:'#dbb682',foilpan:fog,skewer:'#c48d53',picks:'#c99866',peg:'#d7953a',planter:'#ce7753',bouquet:pink};
export function renderCare(spec){
  const color=colours.get(spec.tone)||colours.get(spec.note)||accents[spec.model.slice(5)]||aqua;
  const body=drawing(spec,color);
  if(!body)return '';
  const scale=spec.size==='mini'?.76:spec.size==='small'?.88:spec.size==='large'?1.05:1;
  return '<svg viewBox="0 0 120 96" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">'+
    E(ink,60,85,36,4,.1)+G('translate(60 84) scale('+scale+') translate(-60 -84)',body)+emblem(spec.note)+'</svg>';
}
