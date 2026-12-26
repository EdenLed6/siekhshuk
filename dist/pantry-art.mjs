// Depict the named food itself. Serving vessels are original illustrations, not retail packaging.
const tones=[
  ['umber',/שוקו|קקאו|חרובים|צימוק|תמרים|רוטב סויה|טריאקי|בלסמי|ברביקיו|קינמון/],
  ['tomato',/עגבני|קטשופ|פפריקה|מטבוחה|צילי|אריסה|טבסקו|אדום|אדומ/],
  ['plum',/סלק(?: |$)|כרוב אדום|אוכמניות|פירות יער|פטל|סגול|שזיף/],
  ['rose',/תות|דובדב|חמוציות|ורוד|חזרת/],
  ['green',/פסטו|בזיליקום|אורגנו|תרד|ברוקולי|פטרוזיליה|כוסברה|שמיר|חסה|זעתר|עשבי|ירוק|פיסטוק|אפונה|אדממה|אבוקדו/],
  ['lemon',/לימון|חרדל|כורכום|תירס|קארי|צהוב|אננס|עמבה/],
  ['carrot',/מנגו|דלעת|גזר|בטטה|כתום|כתומ|משמש|תפוז/],
  ['ink',/שחור|זיתי קלמטה|ונרה|בר שחור/],
  ['ivory',/קוקוס|שום|שמנת|וניל|מיונז|לבן|לבנ|איולי|יוגורט/],
  ['grain',/מלאה|מלא(?: |$)|שיפון|חום|חומה|כוסמין|חיטה מלאה|דגנים|סובין/],
  ['nut',/בוטנים|לוז|קראמל|קרמל|שקדים|אגוזים|דבש/]
];
function dish(type,colour){
  return {model:'pantry-'+type,colour};
}
function bake(t){
  if(/^(?:פירורי|פרורי|ציפוי |תערובת|תבנית|שקיות|קמח|רוטב |מגש ל|חותכן|סכין|כלי |אבקה|חטיף )/.test(t))return;
  const tone=/שוקו|קקאו/.test(t)?'umber':/מלא|שיפון|דגנים|סובין/.test(t)?'grain':'crust';
  if(/^(חלה|חלת |חלות)/.test(t))return dish('braid',tone);
  if(/^(?:חצי |שליש |רבע )?בא?גט/.test(t))return dish('baton',tone);
  if(/^(?:לחם |לחם\d|כיכר לחם|לחמי |צנימים)/.test(t))
    return dish(/פרוס|טוסט|צנימים/.test(t)?'slice':'loaf',tone);
  if(/^(?:לחמני|לחמנ\.|לחמנו|לחמניית|גבטה|בריוש)/.test(t))
    return dish(/נקניק|ארוכ/.test(t)?'baton':'roll',tone);
  if(/^בייגל(?: |$)/.test(t))return dish('ring',tone);
  if(/^(?:סופגני|דונאטס)/.test(t))return dish(/^דונאטס/.test(t)?'ring':'bun',tone);
  if(/^(?:בצק |עלי (?:פסטה|פילו|בצק|סיגר)|דפי (?:פילו|בצק))/.test(t))return dish('dough','flour');
}
function protein(t){
  if(/^(?:ציפוי |תיבול |תערובת |תבלין|רוטב |ממרח |סלט |שימורים ל|מעדן|מרק |תבשיל |תוספת |מגש ל|מכשיר|אבקת |פירורי )/.test(t))return;
  if(/לכלב|לחתול|ללא בשר|תחליף|טבעוני|צמחוני|מן הצומח|טבעול|מהצומח|צמחי|רידיפיין|ביונד|ללא חלבון מן החי/.test(t))return;
  if(/^(?:נקני?קי(?:ו|י)|נקנקי|מרגז|צוריס|קבנוס)/.test(t))return dish('links',/עוף|הודו/.test(t)?'peach':'rust');
  if(/^(?:פסטרמ|פרוסות פסטרמ|רוסטביף|פרושוטו|כתף בקר פרוס)/.test(t))return dish('deli',/בקר|רוסטביף/.test(t)?'rust':'pink');
  if(/^(?:סלמי|סרוולד|סרוולט|נקניק )/.test(t))return dish('salami','rust');
  if(/^(?:המבורגר|בורגר|מבורגר|סטייקבורגר)/.test(t))return dish('burger','toast');
  if(/^קבב/.test(t))return dish('kebab','toast');
  if(/^(?:קציצות|כדורי (?:בשר|עוף|הודו))/.test(t))return dish('balls',/עוף|הודו|דג/.test(t)?'crust':'toast');
  if(/^(?:סטייק|אנטריקוט)/.test(t)&&!/דג|טונה|סלמון|פרגית|עוף|הודו/.test(t))return dish('steak','rust');
  if(/^(?:(?:בשר |הודו |עוף |בקר |חזה עוף )?טחון|בשר בקר טחון)/.test(t))return dish('mince',/עוף|הודו/.test(t)?'pink':'rust');
  if(/^(?:פילה|נתחי |פרוסות |סטייק |סלמון|טונה |דג )/.test(t)&&/סלמון|סלומון/.test(t))return dish('fillet','peach');
  if(/^(?:פילה|נתחי )/.test(t)&&/אמנון|בקלה|מושט|דג |דניס|מרלוזה|בורי|לברק/.test(t))return dish('fillet','ivory');
  if(/^(?:טונה |נתחי טונה|חתיכות טונה|טונה5)/.test(t)&&!/סטייק|קציצות|סלט|ממרח|פילה/.test(t))return dish('flakes','pink');
  if(/^(?:סרדין|סרדינים|אנשובי|מקרל |הרינג )/.test(t))return dish('fish','slate');
}
export function pantryRecipe(t,dept){
  if(!['pantry','bakery','meat','frozen'].includes(dept)||!t||/לכלב|לחתול|צעצוע|סבון|שמפו|מרכך שיער|מסכה|מארז כלים|מכשיר|מכונת|סכין|שקיות ל|תבנית|חד פעמי/.test(t))return;
  t=t.replace(/^(?:(?:מארז|זוג|צמד|רביעיית|שלישיית|מיני|\d+ יחידות|\d+ יח) )+/,'');
  if(dept==='meat'||dept==='frozen'){
    const cut=protein(t);
    if(cut||dept==='meat')return cut;
  }
  if(dept==='bakery'||dept==='frozen'){
    const bread=bake(t);
    if(bread)return bread;
  }
  const tone=base=>tones.find(([,pattern])=>pattern.test(t))?.[0]||base;
  if(dept==='frozen'){
    if(/^(?:טילון|גלידת גביע)/.test(t))return dish('cone',tone('ivory'));
    if(/^(?:גלידה|גלידת|גלידות|גלידל|סורבה|גלטו|פיינט )/.test(t))return dish('scoops',tone('ivory'));
    if(/^(?:שעועית|אפונה|אפונת |פולי |אדממה|פול |במיה|פרחי |כרובית|ברוקולי|גזר|גרגירי |גרעיני תירס|קוביות |שיני שום)/.test(t))
      return dish(/שעועית|במיה/.test(t)?'pods':/שיני שום|קוביות|גזר/.test(t)?'cubes':'pearls',tone(/כרובית|חומוס/.test(t)?'flour':'green'));
    if(/^(?:תות |תותים|אננס|אוכמניות|מנגו|פטל )/.test(t))return dish(/אננס|מנגו/.test(t)?'cubes':'berries',tone('rose'));
    if(/^טבעות בצל/.test(t))return dish('rings','crust');
    if(/^(?:ציפס|מקלוני תפוח)/.test(t)&&!/שוקו/.test(t))return dish('fries',tone('gold'));
    if(/^פלאפל/.test(t))return dish('balls','crust');
    return;
  }
  if(/^(?:פרורי |פירורי |פנקו|ציפוי לשניצל)/.test(t))return dish('crumbs',tone('crust'));
  if(dept!=='pantry')return;
  if(/^(?:שמן |חומץ )/.test(t)&&!/קיק|תינוק|אתרי|לגוף|שיער|עיסוי|קוקוס|תרסיס/.test(t))
    return dish('cruet',/^חומץ/.test(t)?tone('mist'):/זית/.test(t)?'olive':'gold');
  if(/^(?:רוטב|קטשופ|טבסקו|חרדל|איולי|מיונז|סחוג|אריסה|חריסה|פסטו|עמבה|חזרת|מטבוחה)/.test(t)&&!/אבק|תערובת/.test(t))
    return dish('sauce',tone(/פטריות|בלסמ|סויה/.test(t)?'umber':'ochre'));
  if(/^חומוס/.test(t)&&/גרגיר|שלם|מבושל|יבש/.test(t))return dish('pearls','sand');
  if(/^(?:ממרח|חמאת |טחינה|חומוס|מחית |קרם קוקוס|ריבת חלב)/.test(t)&&!/גרגיר|אבקה|קמח|תערובת|פולים/.test(t))
    return dish(/^חומוס/.test(t)?'hummus':'spread',tone(/ריבת חלב/.test(t)?'nut':'sand'));
  if(/^(?:סלט |חציל|כרוב )/.test(t))return dish('salad',/כרוב אדום/.test(t)?'plum':tone(/חציל/.test(t)?'grain':'green'));
  if(/^(?:מרק |מרקיה |נמס בכוס)/.test(t))return dish('soup',tone('ochre'));
  if(/^(?:תבלין|כמון|זעתר|כורכום|פלפל|פפריקה|קינמון|אורגנו|בזיליקום|קארי|תערובת תבלינ|מלח |תיבול)/.test(t)&&!/ממולא|כבוש|קלוי|שימורי|רצועות|כתוש קפוא|מטחנה ריקה|מקלות|שלם|פלפלים|חומץ/.test(t))
    return dish('seasoning',tone(/^מלח /.test(t)?'ivory':/^פלפל/.test(t)?'ink':'nut'));
  if(/^(?:קמח |קמחי |אבקת |אבקה |סוכר |קורנפלור|שמרים |סודה לשת|קקאו |ממתיק |תערובת (?:לעוג|עוג|לאפי|להכנת|לחם))/.test(t))
    return dish('powder',tone('flour'));
  if(/^(?:ספגטי|ספגטיני|פסטה |רביולי|ניוקי|לזניה|פטוציני|פנה |פוזילי|פסטת )/.test(t)){
    const model=/ספגט|פטוציני|לינגוויני/.test(t)?'strands':/רביולי|לזניה/.test(t)?'squares':
      /בורג|מסולסל|פוזילי|ספירל/.test(t)?'spirals':/פנה|צינור/.test(t)?'penne':/ניוקי/.test(t)?'pearls':'pasta';
    return dish(model,/טריקולור|צבעונ/.test(t)?'mixed':tone('gold'));
  }
  if(/^(?:קוסקוס|פתיתים|אורז|כוסמת|גריסי |חיטה |שיבולת |סולת |קוואקר)/.test(t)&&!/פריכ|דפי|ממרח/.test(t))
    return dish(/קוסקוס|פתיתים/.test(t)?'pearls':'rice',tone(/קוסקוס|פתיתים/.test(t)?'gold':'flour'));
  if(/^(?:גרנולה|מוזלי|דגני |קורנפלקס|ברנפלקס|פיטנס דגני)/.test(t))return dish('cereal',tone('crust'));
  if(/^טופו/.test(t))return dish('cubes','flour');
  if(/^(?:גרעיני |זרעי |גרעין )/.test(t))return dish('seeds',tone(/דלעת/.test(t)?'olive':'grain'));
  if(/^(?:אגוז|שקד |שקדים|קשיו|פקאן|בוטנים|פיסטוק|ערמונים|תערובת אגוז)/.test(t))
    return dish(/טחונ|טחון|גרוס/.test(t)?'crumbs':'nuts',tone(/פיסטוק/.test(t)?'olive':'nut'));
  if(/^(?:חמוציות|צימוק|תמר |תמרים )/.test(t))return dish('berries',tone('umber'));
}

const palette={
  umber:'#67382b',tomato:'#d5462a',plum:'#783c6b',rose:'#d44663',green:'#76a33e',
  lemon:'#f9ce39',carrot:'#f98d31',ink:'#554746',ivory:'#f7edd5',grain:'#aa7145',
  nut:'#bf7a3c',crust:'#e8a146',flour:'#f6dfb2',peach:'#ff9473',rust:'#bc4e39',
  pink:'#ed9b87',toast:'#97542d',slate:'#658398',gold:'#efbd4b',olive:'#aab23a',
  mist:'#deeae3',ochre:'#cd632c',sand:'#e3c38a',mixed:'#efbb55'
};
const dark='#4c3027',light='#fff9e7',teal='#438586';
const oval=(x,y,w,h,c,a=1)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="'+c+'" opacity="'+a+'"/>';
const path=(d,c,a=1)=>'<path d="'+d+'" fill="'+c+'" opacity="'+a+'"/>';
const line=(d,c,w,a=1)=>'<path d="'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" opacity="'+a+'"/>';
const at=(x,y,r,s)=>'<g transform="translate('+x+' '+y+') rotate('+r+')">'+s+'</g>';
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const shadow=oval(60,81,42,6,'#1c4653',.11);
function orb(x,y,w,h,c){
  return oval(x,y,w,h,c)+oval(x,y+h*.37,w*.87,h*.6,dark,.12)+oval(x-w*.3,y-h*.4,w*.38,h*.26,light,.43);
}
function vessel(c,body){
  return path('M17 43 Q22 77 51 80 Q65 83 77 78 Q98 72 103 43Z',teal)+
    path('M21 45 Q28 79 64 79 Q85 78 92 54Z','#83bfb6')+
    line('M28 58 Q40 72 58 73',light,3,.55)+oval(60,44,44,17,'#215356')+oval(60,43,44,17,'#e8f1e7')+
    oval(60,43,40,14,'#bcd2c7')+oval(60,44,39,13,c)+body+
    line('M18 45 C20 64 100 64 102 45','#fbfff2',3);
}
function morsel(type,c){
  switch(type){
    case 'squares':return path('M-8-7 H8 V7 H-8Z',c)+orb(0,0,6,5,c)+line('M-7-6 H7',light,1.5,.68);
    case 'cubes':
      return path('M-8-5 L1-9 L9-5 V6 L0 10 L-8 6Z',c)+path('M-8-5 L1-9 L9-5 L0-1Z',light,.46)+path('M9-5 L0-1 V10 L9 6Z',dark,.19);
    case 'spirals':
      return repeat(4,i=>at(i*5-7,0,28,orb(0,0,4,8,c)));
    case 'pods':return line('M-10-3 Q-1 4 10 0',c,6)+line('M-10-4 Q-1 2 10-1',light,1,.5);
    case 'penne':
      return line('M-10 0 H10',c,10)+line('M-9-2 H9',light,2,.55)+oval(10,0,3,5,c)+oval(10,0,2,3,dark,.55);
    case 'pasta':
      return line('M-9 5 Q-2-11 9 0',c,8)+line('M-9 3 Q-2-12 9-2',light,2,.6)+oval(9,0,2,3,dark,.5);
    case 'seeds':return path('M-7 0 Q5-7 6 0 Q5 7-7 0',c)+line('M-4 0 H3',light,1,.6);
    case 'rice':return oval(0,0,6,2,c)+line('M-3-1 H3',light,1,.5);
    case 'crumbs':return oval(-2,-2,3,2,c)+oval(2,2,2,3,c)+oval(1,1,1,2,light,.5);
    case 'salad':return path('M-6 1 L-3-4 L5-3 L4 1 L1 4Z',c)+path('M-4-1 L-1-4 L3-3Z',light,.44);
    case 'cereal':case 'flakes':
      return path('M-8-3 Q0-8 7-3 Q10 8-4 5Z',c)+line('M-5-2 Q-2 3 6 0',light,2,.6);
    case 'nuts':return path('M-9 0 Q-4-9 8-4 Q11 6 0 5Z',c)+line('M-6 0 Q0-4 6-2',light,2,.6);
    case 'berries':return orb(0,0,7,6,c)+oval(1,1,1.6,1.5,dark,.5);
    default:return orb(0,0,6,5,c);
  }
}
function dishful(type,c,mixed){
  if(['hummus','sauce','spread','soup'].includes(type)){
    const swirl=line('M29 46 C29 31 90 33 88 44 S40 55 41 45 S73 39 72 44 Q70 48 55 46',light,3,.47);
    const dip=type==='hummus'?oval(60,43,14,6,'#daa02e')+orb(54,42,5,4,'#ffe4a2')+orb(63,39,5,4,'#ffe4a2')+orb(66,45,5,4,'#ffe4a2'):'';
    const steam=type==='soup'?repeat(3,i=>at(43+i*17,26,0,line('M0 0 Q7-5 0-10 T0-21',teal,3,.36))):'';
    const spoon=type==='soup'||type==='spread'?line('M80 40 L104 13','#8baca9',7)+line('M80 38 L103 12',light,2,.8):'';
    return steam+vessel(c,swirl+dip+spoon);
  }
  if(type==='powder'||type==='seasoning'){
    const flecks=type==='seasoning'?repeat(18,i=>oval(39+i*19%43,29+i*7%21,2,1.2,i%3?dark:light,.4)):'';
    return vessel(c,path('M21 43 Q33 37 52 20 Q60 13 72 24 Q89 38 99 43Z',c)+
      path('M25 43 Q40 33 56 20 Q68 17 76 31 L58 25 L52 30 L48 29Z',light,.52)+path('M66 26 Q86 35 98 43 Q82 52 69 47 L76 42Z',dark,.14)+flecks);
  }
  const tiny=['rice','seeds','crumbs','salad'].includes(type),rows=tiny?5:3;
  return vessel(c,repeat(rows,row=>{
    const count=(tiny?6:3)+row;
    return repeat(count,i=>{
      const pigment=mixed?[palette.tomato,c,palette.green][(row+i)%3]:c;
      const x=60+(i-(count-1)/2)*(tiny?7:14);
      return at(x,23+row*(tiny?5.8:11)+(i%2)*2,(i*43+row*37)%132-66,morsel(type,pigment));
    });
  }));
}
function draw(type,c,mixed){
  const bread=path('M-40 6 Q-42-20-14-23 Q22-31 36-11 Q49 7 27 18 Q-27 36-40 6Z',c)+
    path('M-40 6 Q-5 26 40-1 Q42 20-7 24 Q-35 23-40 6',dark,.17)+line('M-33-6 Q-23-21 6-20',light,4,.44);
  const cut=line('M-5-18 Q-14-6-2 5',dark,6,.35)+line('M-2-18 Q-12-4 0 4',light,4,.65);
  switch(type){
    case 'loaf':return at(60,50,-13,bread+repeat(3,i=>at(17*i-16,0,-15,cut)));
    case 'baton':return at(60,48,-38,'<g transform="scale(1.35 .59)">'+bread+repeat(4,i=>at(i*15-22,0,-18,cut))+'</g>');
    case 'dough':
      return at(60,49,-18,
        path('M-40-16 L11-23 L39 21 L-12 29Z',c)+path('M-40-18 L11-25 L39 18 L-12 26Z',light,.72)+
        path('M-42-3 Q-47-20-32-23 L20-28 Q35-30 35-14 Q35-1 23 0 L-29 6Z',c)+
        line('M-36-18 L17-23',light,5,.67)+oval(23,-14,13,15,'#c39059')+oval(23,-14,12,14,c)+
        line('M32-9 C38-25 15-33 14-15 S32-4 28-16 Q23-24 20-16','#b6874b',2,.82));
    case 'slice':
      return repeat(3,i=>at(47+15*i,43+6*i,i*8-13,
        path('M-24 22 V-6 Q-36-27-1-28 Q35-28 24-6 V22 Q0 27-24 22Z',c)+
        path('M-20 18 V-7 Q-31-23-1-24 Q31-24 20-6 V18 Q0 22-20 18Z',light,.66)+
        repeat(5,j=>oval(j*9-16,j*11%25-12,1.8,1.4,dark,.15))));
    case 'braid':return at(60,47,-14,repeat(7,i=>at(10*i-30,i%2?8:-8,i%2?38:-38,orb(0,0,16,13,c))));
    case 'bun':return orb(60,48,36,27,c)+line('M27 48 Q60 62 93 48',light,5,.72)+oval(60,27,24,7,light,.66);
    case 'roll':case 'ring':
      return orb(41,38,28,21,c)+orb(76,58,31,22,c)+(type==='ring'?oval(41,37,10,6,dark)+oval(76,57,11,7,dark):
        repeat(9,i=>oval(52+i*13%47,47+i*7%13,2.1,1,light,.74)));
    case 'links':case 'kebab':
      return repeat(3,i=>at(51+i*9,28+i*17,-15,
        line('M-28-2 Q-1 7 28-2',c,17)+line('M-29 3 Q1 12 29 3',dark,5,.22)+
        line('M-23-5 Q0 1 23-5',light,2.7,.54)+(type==='kebab'?repeat(5,j=>at(10*j-20,2,16,line('M0 -7 V7',dark,3,.5))):'')));
    case 'burger':case 'deli':case 'salami':
      return repeat(4,i=>at(39+i*14,31+i*10,-8,oval(0,type==='burger'?7:3,24,17,dark,.72)+oval(0,0,24,17,c)+
        (type==='burger'?repeat(4,j=>at(10*j-15,0,-14,line('M0-10 V9',dark,3,.68))):
          type==='salami'?repeat(10,j=>oval(j*19%35-18,j*7%19-8,2.7,2,light,.66)):oval(0,0,21,14,light,.33))));
    case 'steak':case 'fillet':
      return at(60,48,-18,path('M-40 9 Q-39-24-19-28 Q-5-31 38-4 Q49 23 25 28 L-27 27 Q-42 24-40 9Z',c)+
        path('M-40 9 Q-16 22 39 9 Q42 30 24 28 L-27 27 Q-42 24-40 9Z',dark,.17)+
        repeat(5,i=>at(i*12-26,0,-17,line('M0 13 Q-7 5 0 '+(-13+Math.abs(i-1)*3),light,2.7,.68)))+
        (type==='steak'?oval(-17,-8,9,6,light,.6):''));
    case 'fish':return repeat(3,i=>at(50+i*10,25+i*21,-12,path('M-27 0 L-40-9 L-40 9Z',c)+
      oval(1,0,32,11,c)+path('M-27 0 Q0 14 30 2 Q0-2-27 0',light,.7)+oval(20,-2,3,3,dark)));
    case 'mince':return repeat(12,i=>at(35+i*5,40+i%2*8,22,line('M0-24 Q-9-8 0 1 T0 26',c,7)+line('M1-21 Q-8-8 1 1 T1 24',light,2,.38)));
    case 'balls':return repeat(5,i=>orb([41,68,84,35,59][i],[34,29,52,58,64][i],15,14,c));
    case 'scoops':case 'cone':return (type==='cone'?path('M37 40 L60 86 L83 40Z','#dd9942')+line('M51 62 L72 48 M58 74 L65 65 M47 50 L67 63',dark,2,.35):
      path('M19 46 Q25 78 60 78 Q94 78 101 46Z',teal))+orb(60,26,20,18,c)+orb(42,43,20,18,c)+orb(77,43,20,18,c);
    case 'rings':return repeat(4,i=>at(38+i*14,28+i*11,-12,'<ellipse rx="20" ry="14" stroke="'+c+'" fill="none" stroke-width="10"/>'+line('M-18-6 Q-6-18 11-12',light,3,.63)));
    case 'strands':
      return at(60,47,32,repeat(11,i=>at(i*2.4-12,0,(i-5)*1.5,
        line('M0-40 V40',c,3)+line('M1-39 V39',light,1,.55)))+
        path('M-15-9 Q0-4 15-9 V10 Q0 15-15 10Z',teal)+line('M-14 6 Q0 10 14 6',light,2,.74));
    case 'fries':
      return repeat(10,i=>at(60,75,i*6-27,line('M0 0 V-'+(50+i*7%17),c,7)+line('M1-8 V-48',light,1.6,.65)))+
        path('M36 52 Q60 61 84 52 L78 80 Q59 84 42 80Z',teal)+line('M40 59 Q60 65 80 59',light,2,.6);
    case 'cruet':
      return path('M51 8 H69 L67 26 Q100 39 88 75 Q60 87 32 75 Q19 39 53 26Z','#b9d4ce')+
        path('M35 42 Q60 50 85 42 Q91 54 85 73 Q60 82 35 73 Q29 57 35 42',c)+oval(60,42,25,5,c)+
        line('M41 36 Q30 51 38 68',light,5,.8)+line('M52 10 H68',teal,7)+oval(60,8,10,3,light,.55);
    default:return dishful(type,c,mixed);
  }
}
export function renderPantry({model,colour}){
  const c=Object.hasOwn(palette,colour)?palette[colour]:palette.sand;
  return '<svg viewBox="0 0 120 96" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">'+
    shadow+draw(model.slice(7),c,colour==='mixed')+'</svg>';
}
