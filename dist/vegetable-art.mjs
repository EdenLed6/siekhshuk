import {catalogText} from './catalog-search.mjs';
import {classifyProduct} from './departments.mjs';

// Names select a shape only. Never use a drawing as a product identity or a photograph.
function shape(t){
  if(/^(?:שורש פ[יט]|פטרוזיליה שורש)/.test(t))return 'parsley-root';
  if(/^(?:ראש סלרי|שורש סלרי|סלרי ראש)/.test(t))return 'celeriac';
  if(/^מקלות סלרי/.test(t))return 'celery-sticks';
  if(/^סלרי/.test(t))return 'celery';
  if(/^(?:בצל ירוק|עירית|לוף|כרישה|פרסה|למון גראס)/.test(t)){
    if(/^עירית/.test(t))return 'chives';
    if(/^בצל/.test(t))return 'scallion';
    return /^למון/.test(t)?'lemongrass':'leek';
  }
  if(/^בצל/.test(t)){
    if(/שא?לוט/.test(t))return 'shallot';
    if(/קצוץ/.test(t))return 'onion-diced';
    if(/פנינה/.test(t))return 'pearl';
    if(/אדום|סגול/.test(t))return 'red-onion';
    if(/לבן/.test(t))return 'white-onion';
  }
  if(/^(?:שיני שום|פלחי שום|שום )/.test(t)&&/קלו[ףפ]|שיני|פלחי/.test(t))return 'cloves';
  if(/^שום(?: |$)/.test(t))return /פנינה/.test(t)?'pearl-garlic':'garlic';
  if(/^(?:מנגולד|פזיל מנגולד|סלק עלים|עלי (?:מנגולד|סלק))/.test(t))return 'chard';
  if(/^(?:עלי )?תרד/.test(t))return /בייבי/.test(t)?'baby-spinach':/נ(?:יו|י) ?זילנד/.test(t)?'nz-spinach':'spinach';
  if(/^(?:עלי |כרוב (?:על )?)?קייל/.test(t))return 'kale';
  if(/^עלי גפן/.test(t))return 'vine';
  if(/^ברוקלי וכרובית/.test(t))return 'floret-mix';
  if(/^כרוב סיני/.test(t))return 'napa';
  if(/^כרוב /.test(t)&&/חתוך|קצוץ/.test(t))return /אדום|סגול/.test(t)?'red-shreds':'shreds';
  if(/^כרוב (?:אדום|סגול)/.test(t))return 'red-cabbage';
  if(/^כרוב לבן/.test(t))return 'cabbage';
  if(/^(?:לקט|מיקס|בייבי מיקס|עלי ב[י]?יבי)/.test(t)&&!t.includes('פטרי')&&!t.includes('נבט')){
    if(/קולסלאו/.test(t))return 'slaw';
    if(/מיקס צנונית/.test(t))return 'radish';
    if(/שורש/.test(t))return 'roots';
    return 'mixed-leaves';
  }
  if(/^(?:נבטי|אלפלפא|מיקס נבטים)/.test(t)){
    if(/מיקס/.test(t))return 'mixed-sprouts';
    if(/סינ/.test(t))return 'bean-sprouts';
    if(/חמני/.test(t))return 'sunflower-sprouts';
    if(/אפונה/.test(t))return 'pea-sprouts';
    if(/עדשים|קטניות/.test(t))return 'lentil-sprouts';
    if(/אמרנטוס/.test(t))return 'red-sprouts';
    if(/ברוקולי/.test(t))return 'broccoli-sprouts';
    return 'sprouts';
  }
  if(/^(?:פטריות|שמפ[י]?ניון|פורט[ו]?בל|מלכת היער|מלכת הפטריות)|^(?:שניים סינים צמד|(?:דואט|לקט|צמד|מיקס) פטריות)/.test(t)){
    if(/חתוכ|פרוס/.test(t))return 'mushroom-slices';
    if(/ טריו |דואט|מיקס|צמד חמד|לקט|אקזוטי|שניים סינים/.test(t))return 'mushroom-mix';
    if(/מלך היער|ארינגי/.test(t))return 'king-oyster';
    if(/בייבי בלה/.test(t))return 'baby-bella';
    if(/פורט/.test(t))return /בייב|מיני/.test(t)?'baby-bella':'portobello';
    if(/שמפ/.test(t))return 'button';
    if(/שימ/.test(t))return /חומ/.test(t)?'brown-shimeji':'shimeji';
    if(/שיטא/.test(t))return 'shiitake';
    if(/שינוקי|אנוקי/.test(t))return 'enoki';
    if(/רעמת/.test(t))return 'lions-mane';
    if(/מאי טאקי/.test(t))return 'maitake';
    if(/יער/.test(t))return 'oyster';
  }
  if(/^(?:עגבנ|שרי )/.test(t)){
    if(/שרי|צרי/.test(t)){
      if(/מיקס/.test(t))return 'cherry-mix';
      if(/כתום/.test(t))return 'cherry-orange';
      if(/צהוב/.test(t))return 'cherry-yellow';
      if(/תמר/.test(t))return 'cherry-plum';
      if(/מנומר/.test(t))return 'cherry-striped';
      if(/אשכול/.test(t))return 'cherry-vine';
      return 'cherry';
    }
    if(/אשכול/.test(t))return 'vine-tomato';
    if(/ארוז/.test(t)&&!/חתוכ|קלופ/.test(t))return 'tomato';
  }
  if(/^מלפפון/.test(t)&&/בייבי|קורנישון/.test(t))return 'mini-cucumber';
  if(/^מלפפון ארוז/.test(t))return 'cucumber';
  if(/^(?:קישוא )?זוקיני /.test(t))return 'zucchini';
  if(/^בייבי בטטה/.test(t))return 'sweet-potatoes';
  if(/^(?:פלפל|טינקרבל)/.test(t)){
    if(/רצועות/.test(t))return 'pepper-strips';
    if(/ציל|צלי|חריף|סודני/.test(t))return 'chili';
    if(/חלפ/.test(t))return 'jalapeno';
    if(/שושקה/.test(t))return 'sweet-point';
    if(/טינקרבל|פלפלון|פלפלונים|בייבי|ביס/.test(t))return 'mini-pepper';
    if(/מתוק שלם/.test(t))return 'bell-pepper';
  }
  if(/^(?:שבבי גזר|גזר דק)/.test(t))return 'julienne';
  if(/^חטיפוני גזר|^גזר ננסי/.test(t))return 'baby-carrot';
  if(/^גזר צבעוני/.test(t))return 'rainbow-carrot';
  if(/^צנונית/.test(t))return 'radish';
  if(/^ארטישוק ירושלמי/.test(t))return 'sunchoke';
  if(/^(?:שורש )?(?:גינגר|זנגוויל)/.test(t))return 'ginger';
  if(/^שורש חזרת/.test(t))return 'horseradish';
  if(/^אספרגוס/.test(t))return /לבן/.test(t)?'white-asparagus':'asparagus';
  if(/^(?:ראשי )?(?:באק|בוק|פאק) ?צוי/.test(t))return 'bok-choy';
  if(/^אנדיב/.test(t))return /אדום/.test(t)?'red-endive':'endive';
  if(/^(?:פרחי |בייבי )?(?:כרובית|ברוקולי|כרוביות|ברוכרו|ברוקובית)/.test(t)){
    if(/ברוכרו|ברוקובית/.test(t))return 'floret-mix';
    const plant=t.includes('ברוקולי')?'broccoli':'cauliflower';
    return t.startsWith('פרחי')?plant+'-florets':plant;
  }
  if(/^שעועית ירוקה/.test(t))return 'green-beans';
  if(/^אפונת שלג/.test(t))return 'snow-peas';
  if(/^דלעת/.test(t))return /מקולף/.test(t)?'pumpkin-cut':'pumpkin';
  if(/^חצילון/.test(t))return 'baby-eggplant';
  if(/^במיה/.test(t))return 'okra';
  if(/^רוברב/.test(t))return 'rhubarb';
  const herb=t.replace(/^(?:עלי |וירטיקלית )/,'').split(' ')[0];
  if(herb==='בזיל'&&t.includes('אדום'))return 'purple-basil';
  return Object.hasOwn(herbs,herb)?herbs[herb]:'';
}

const herbs={
  'כוסברה':'cilantro',פטרוזיליה:'parsley',פטרוזליה:'parsley',פיטרוזיליה:'parsley',פטרוזילה:'parsley',
  נענע:'mint',בזיליקום:'basil',בזיל:'basil',שמיר:'dill',מרווה:'sage',שיבה:'wormwood',
  טימין:'thyme',קורנית:'thyme',רוזמרין:'rosemary',אורגנו:'oregano',טרגון:'tarragon',
  רוקט:'rocket',רוקולה:'rocket',חמציץ:'sorrel',
};
export function vegetableKey(item,category=classifyProduct(item).id){
  const text=catalogText(item.name).replace(/[()*]/g,' ').replace(/\s+/g,' ').trim();
  if(category!=='vegetables')return '';
  if(/זרע|חסה|חסות|סלנוב|אייסברג|אבוקדו|קפוא|מוקפא|הקפאה|מיוב|כבוש|כבו$|חומץ|בחומ|מוחמ|מבוש|ממולא|שימור|במלח|מרוסק|מיונז|בטעם|רוטב|משקה|טחון|חמיצ|מקורמל|שאטה/.test(text))return '';
  const base=shape(text.replace(/^(?:מארז *|שקית |צמד (?!פטריות)|זוג )/,''));
  if(!base)return '';
  const form=/שקית/.test(text)?'bag':/מגש|קופס|סלסל/.test(text)?'tray':/מארז|אריז|ארוז/.test(text)?'pack':/^(?:זוג|צמד) /.test(text)?'pair':'single';
  return 'veg-'+base+'-'+form;
}

// Original vector motifs. Shapes use a fixed coordinate space and a closed paint palette.
const path=(fill,d)=>'<path fill="'+fill+'" d="'+d+'"/>';
const stroke=(color,w,d)=>'<path stroke="'+color+'" fill="none" stroke-width="'+w+'" d="'+d+'"/>';
const oval=(fill,x,y,rx,ry=rx)=>'<ellipse fill="'+fill+'" cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'"/>';
const place=(art,x,y,angle=0,scale=1)=>'<g transform="translate('+x+' '+y+') rotate('+angle+') scale('+scale+')">'+art+'</g>';
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const green='#387940',jade='#196442',leaf='#70a735',lime='#a5c647',vein='#c5de8e',cream='#fff6d3',brown='#8b5735';
const foliage={
  oval:'M0 0C-14-3-13-23 0-30C14-24 13-5 0 0',
  arrow:'M0 0Q-22 6-14-8L0-31L14-8Q22 7 0 0',
  curl:'M0 0Q-12 1-9-6Q-21-10-12-16Q-19-24-8-25Q-7-34 0-29Q10-35 10-25Q20-23 13-16Q18-9 10-7Q11 1 0 0',
  cut:'M0 0L-10-3L-7-7L-15-13L-7-14L-11-23L-4-21L0-31L6-21L13-23L9-14L15-13L7-7L10-3Z',
  mint:'M0 0L-7-2L-6-5L-11-8L-9-11L-13-16L-9-16L-9-22L-5-21L0-30L6-21L10-22L10-15L14-15L10-11L12-8L7-5L7-2Z',
  lobed:'M0 0Q-13-6-4-9Q-19-19-5-15Q-14-29 0-31Q12-29 5-16Q19-20 4-9Q14-6 0 0',
  narrow:'M0 0Q-12-12 0-35Q11-14 0 0',
};
function blade(type,color,rib=vein,weight=1){
  return path(color,foliage[type])+stroke(rib,weight,'M0 0Q-2-10 0-24')+
    (type==='narrow'?'':stroke(rib,.8,'M0-8L-6-13M0-9L6-14M0-16L-4-20M0-16L4-20'));
}
function bunch(type,dark,light,rib=vein,weight=1,spread=26){
  return repeat(5,i=>{
    const n=[-2,2,-1,1,0][i],length=Math.abs(n)===2?17:n===0?13:26;
    return place(stroke(rib,Math.max(2,weight),'M0 0V-'+length)+
      place(blade(type,i%2?dark:light,rib,weight),0,-length,0,n===0?1:1.15),50+n*2,61,n*spread);
  });
}
function sprig(type,dark,light,count,tilt=45){
  const branch=stroke(green,1.7,'M0 0V-52')+repeat(count,i=>{
    const at=-14-i*34/count;
    return [-1,1].map(side=>place(blade(type,side>0?dark:light),0,at,side*tilt,(1-i/count*.45)*2/count)).join('');
  })+place(blade(type,light),0,-49,0,1.4/count);
  return place(branch,48,65,-42)+place(branch,55,64,41)+place(branch,51,66,1);
}
function stems(n,width,top,base,length=49){
  return repeat(n,i=>{
    const h=length-(i%3)*4;
    return place(stroke(top,width,'M0 0V-'+h)+stroke(base,width,'M0 0V-'+Math.round(h/3))+
      stroke(cream,1,'M-1 0V-'+Math.round(h*.7)),37+i*26/(n-1),62,(i/(n-1)-.5)*39);
  });
}
function bulb(main,shade,w=1){
  return '<g transform="scale('+w+' 1)">'+path(shade,'M-2-27C-2-14-20-14-20 1C-20 28 20 28 20 1C20-12 4-15 2-27Z')+
    oval(main,-3,2,15,16)+stroke(cream,1.6,'M-9-9Q-19 1-9 12M-4 19L-6 22M0 20V23M4 19L6 22')+'</g>';
}
function cabbage(main,shade,rib){
  return oval(shade,50,39,32,26)+oval(main,50,33,26,23)+
    path(shade,'M18 35Q18 59 45 65C64 63 73 41 82 24Q58 23 42 45Q33 32 18 35')+
    stroke(rib,1.8,'M45 62Q50 41 76 29M46 56L26 41M52 47L49 38M59 41L71 40M30 22Q53 21 56 33');
}
function pile(unit){
  return place(unit,31,33,-19,.86)+place(unit,66,31,25,.95)+place(unit,48,48,-6,.96);
}
function root(dark,light){
  return path(dark,'M-13-14Q-15-23 0-23Q14-23 13-13L2 24Q-3 29-4 18Z')+
    path(light,'M-12-14Q-14-22-2-22Q7-22 6-13L-1 20Z')+
    stroke(dark,1.7,'M-11-10H-5M10-4H4M-7 3H-2M6 9H1')+stroke(green,3,'M0-23L-5-29M0-24V-31M0-23L6-28');
}
function strips(colors){
  return repeat(23,i=>place(path(colors[i%colors.length],'M-16-2Q-4-4 16-1V2Q-2 0-15 3Z'),26+i*37%47,20+i*17%36,63-i*53%126));
}
function sprouts(top,stem,n=11,h=25){
  return repeat(n,i=>{
    const x=17+i*13%66,y=50+i*17%17;
    return place(stroke('#b9bc7c',3,'M1 0Q-10-9 0-'+h)+stroke(stem,2,'M0 0Q-11-9 0-'+h)+
      oval(top,-3,-h,5,3)+oval(top,3,-h-2,4,3),x,y,i%3*18-16,.8+i%4*.12);
  });
}
function stalk(head,body,height=27,w=6){
  return path(body,'M-9 16L-'+w+'-'+height+'H'+w+'L10 16Q0 23-9 16')+
    stroke(cream,1.4,'M-4 13V-'+(height-3))+head;
}
function cap(color,light){
  return oval('#684631',0,0,21,6)+path(color,'M-22 0C-22-25 21-25 22 0Q0 6-22 0')+
    stroke(light,2.5,'M-15-7Q-11-13-5-13');
}
function mushroom(color,light,scale=1,height=12,w=6){
  return stalk(place(cap(color,light),0,3-height,0,scale),'#ddcfad',height,w);
}
function tuft(color,n=9){
  return repeat(n,i=>place(mushroom(color,cream,.64,30),47+i*17%14,54,i*43%88-44,.5+i%3*.09));
}
function tomato(color,shade,ry=15){
  return oval(shade,0,1,16,ry)+oval(color,-2,-1,14,ry-2)+stroke('#fff0aa',2,'M-11-2Q-10-6-7-7')+
    place(path(green,'M0 0L-9-2L-4 2L-6 5L0 3L8 5L4 1L8-2Z'),0,-ry+3);
}
function cluster(fruits){
  return repeat(5,i=>place(fruits[i%fruits.length],...[ [26,30],[51,22],[73,33],[36,48],[62,48] ][i]));
}
const red=tomato('#ec4631','#bf2b22'),yellow=tomato('#ffd142','#e4a321'),orange=tomato('#ff8926','#d86720');
function pepper(color,shade,plump=false){
  return stroke(green,4,'M0-17Q0-23 6-26')+
    path(shade,plump?'M-13-13Q-11-23 0-17Q19-23 11 6Q1 32-10 9Z':'M-9-13C-10-22 10-22 9-12Q8 6-13 24Q-6 8-9-13')+
    stroke(color,5,'M-4-12Q-1-18 2-11L0 0')+stroke(cream,1.6,'M-5-12L-5-7');
}
function floret(dark,light){
  return stroke(leaf,9,'M0 18V0M0 8L10-4M0 8L-12-3')+
    oval(dark,-13,-6,10)+oval(dark,13,-6,10)+oval(dark,0,-13,12)+oval(light,-11,-10,9)+oval(light,6,-12,10)+
    oval(light,-2,-20,7)+oval(dark,1,-3,8)+oval(light,0,-6,5);
}
const broccoli=floret(jade,'#4c913b'),cauliflower=floret('#c7bc8d','#fff4cb');
const chard=bunch('oval',jade,green,'#e88869',2.5);
const drawings={
  cabbage:cabbage('#b1ce6a','#66923c','#deeaab'),'red-cabbage':cabbage('#9d4976','#6c3659','#d590af'),
  parsley:bunch('cut',jade,green),cilantro:bunch('curl',green,leaf),
  mint:sprig('mint',jade,'#49a14b',3,55),basil:bunch('oval',green,'#72af32'),
  'purple-basil':bunch('oval','#4d2542','#843450','#d48ca1'),dill:sprig('narrow',green,leaf,9,34),
  thyme:sprig('oval',green,leaf,9,66),oregano:sprig('oval',jade,green,5,54),
  rosemary:sprig('narrow',jade,green,7,17),sage:bunch('narrow','#659376','#92b597','#dfe6c4',1.8),
  wormwood:sprig('cut','#72997a','#abc29b',6,48),tarragon:sprig('narrow',green,leaf,5,45),
  rocket:bunch('lobed',green,leaf),sorrel:bunch('arrow',jade,leaf),
  chard,kale:bunch('curl',jade,'#397d47',vein,2,18),spinach:bunch('oval',jade,'#387845','#78b654',1,22),
  'baby-spinach':pile(place(blade('oval',jade),0,16,40)) + place(blade('oval',green),42,53,-7),
  'nz-spinach':bunch('arrow',jade,green,vein,1,20),vine:place(blade('cut',green),50,65,0,1.9),
  'mixed-leaves':bunch('curl',jade,leaf)+place(blade('lobed','#8a3250','#c4838a'),51,59,56,1.2),
  celery:stems(5,7,leaf,vein,37)+repeat(5,i=>place(blade('cut',i%2?green:leaf),27+i*11,32,i*21-42,.72)),
  'celery-sticks':stems(7,7,'#a6c652',vein,40),chives:stems(13,2.5,green,leaf),
  scallion:stems(7,5,green,cream)+repeat(7,i=>oval('#e9e1c0',37+i*4.3,62,3.5,5)),
  leek:stems(4,10,jade,cream),lemongrass:stems(6,4,leaf,'#eee5ad',55),rhubarb:stems(5,8,'#bf3940','#ed928a'),
  'white-onion':place(bulb('#eee5c3','#d2b071'),50,39,10,1.1),'red-onion':place(bulb('#a34765','#772844'),50,39,12,1.1),
  shallot:pile(bulb('#c07756','#974b38',.65)),pearl:pile(bulb('#f1e7c1','#cfc896',.9)),
  garlic:place(bulb('#efe1c9','#baab90'),50,40,3,1.15)+
    stroke('#b8997f',1.6,'M48 24Q29 43 44 60M54 25Q70 41 58 60M51 24V61')+
    stroke(cream,3,'M45 33Q36 44 44 53M56 40V50'),
  'pearl-garlic':pile(bulb('#e2d2c1','#ba998a',.84)),
  cloves:repeat(5,i=>place(path('#d2b388','M-7 9Q-14-3 6-17Q0-12 9 5Q7 18-7 9')+
    oval(cream,-1,2,7,9),24+i*13,34+i%2*14,i*40-70)),
  'onion-diced':repeat(22,i=>place(path(i%2?'#d9c5a1':'#f4e7ce','M-6-6H5V5H-6Z'),23+i*31%55,18+i*13%41,i*23)),
  'parsley-root':pile(root('#b19562','#f1d598')),horseradish:place(root('#9a6939','#cb9d68'),50,39,59,1.45),
  roots:pile(root('#e0822e','#f5ab42'))+place(root('#b2955c','#e8daaa'),45,43,38),
  celeriac:place(bulb('#cbb37c','#a98754'),50,40)+stroke('#a7895c',2,'M38 54L33 62M40 57L43 66M51 58L50 67M61 56L68 62')+place(blade('cut',leaf),49,27,37,.8),
  'rainbow-carrot':place(root('#703252','#a1426c'),26,37,-19)+place(root('#bf9d21','#f5cc44'),52,39)+place(root('#df6227','#f89925'),75,38,17),
  julienne:strips(['#e77918','#fa9a21','#ffb630']),'baby-carrot':repeat(5,i=>place(root('#df6227','#f89925'),27+i*12,36+i%2*10,i*13-26,.68)),
  radish:pile(oval('#d43452',0,1,14)+oval('#ed5264',-3,-2,10)+stroke(cream,2,'M0 13L3 20')+place(blade('oval',leaf),0,-10,20,.58)),
  shreds:strips(['#bdd78a','#d5df9c','#9db963']),'red-shreds':strips(['#8f456c','#c26185','#6c375f']),slaw:strips(['#96b449','#de7429','#ece7aa','#9c3b69']),
  sprouts:sprouts(lime,cream,22,22),'sunflower-sprouts':sprouts(green,vein),'pea-sprouts':sprouts(leaf,lime,15,34),
  'red-sprouts':sprouts('#9c3552','#ce6677',17),'lentil-sprouts':sprouts('#8a6136',cream,19,13),
  'bean-sprouts':sprouts('#deb555',cream,15,28),'broccoli-sprouts':sprouts(green,cream,19,18),
  'mixed-sprouts':sprouts(leaf,vein)+sprouts(green,cream,9,15),
  'cherry-mix':cluster([red,yellow,orange]),'cherry-orange':cluster([orange]),'cherry-yellow':cluster([yellow]),
  'cherry-plum':cluster([tomato('#eb4326','#c42419',18)]),cherry:cluster([red]),
  'cherry-striped':cluster([red+stroke('#e88f24',2,'M-5-8Q-10 1-4 10M4-8Q9 0 6 11')]),
  'cherry-vine':cluster([red])+stroke(green,2,'M23 16L49 8L74 20M49 9L36 35M50 11L62 35'),
  tomato:place(red,50,39,0,1.85),
  cucumber:place(stroke(jade,20,'M0-29Q5-5 0 29')+stroke(leaf,4,'M-3-29Q2-5-3 29')+
    repeat(7,i=>oval('#bad46d',3+i%2*2,i*9-26,1.3)),50,38,56),
  zucchini:place(path(jade,'M-8-28Q-6-32 7-29L14 23Q12 40-10 32Q-16 29-13 18Z')+
    stroke(green,6,'M0-29L-1-36')+stroke(leaf,2,'M-5-26L-8 24M2-24L5 28'),50,38,53),
  'sweet-potatoes':pile(path('#a14d37','M-1-23Q-20-15-9 4Q-3 12 1 20Q21 6 8-12Z')+
    stroke('#ec965b',3,'M-5-13Q-10-7-4 1M2 7L4 10')),
  'bell-pepper':place(pepper('#fd995b','#d63820',true),50,43,16,1.52),
  'vine-tomato':pile(place(red,0,0,0,1.3))+stroke(green,3,'M32 19L48 13L69 17M48 14V33'),
  chili:pile(pepper('#ff7852','#d63820')),jalapeno:pile(pepper('#78a735','#216631')),
  'pepper-strips':strips(['#b62920','#e84b31','#e77925']),
  'sweet-point':place(pepper('#f65b36','#c83120'),50,35,56,1.6),
  'mini-pepper':place(pepper('#ff7148','#d23a24',true),26,40,-29)+place(pepper('#fbbd28','#ed8c1c',true),51,34)+place(pepper('#93b947',green,true),73,41,29),
  broccoli:place(broccoli,50,44,7,1.35),cauliflower:place(cauliflower,50,44,-7,1.35),
  'broccoli-florets':pile(place(broccoli,0,0,0,.8)),'cauliflower-florets':pile(place(cauliflower,0,0,0,.8)),
  'floret-mix':place(broccoli,30,39,-26)+place(cauliflower,67,40,21),
  napa:bunch('oval',leaf,lime,cream,5,11),'bok-choy':bunch('oval',jade,green,cream,7,19),
  endive:bunch('narrow',lime,'#d7dc8c',cream,4,10),'red-endive':bunch('narrow','#af3554','#86304b',cream,4,10),
  button:pile(mushroom('#e7d5b3',cream)),'king-oyster':pile(mushroom('#be8b61','#ebc69f',.65,18,10)),
  portobello:place(mushroom('#77472e','#bc8e63'),50,38,-9,1.55),'baby-bella':pile(mushroom('#845638','#c58959')),
  shiitake:pile(mushroom('#995e3a','#ebc59b')+stroke(cream,1.5,'M-7-18L8-15M-1-21L0-12')),
  shimeji:tuft('#eee3c9'),'brown-shimeji':tuft('#a4724d'),enoki:tuft('#eee7cf',16),
  oyster:pile(mushroom('#b9a480','#f3e0bf',1.25,4)),maitake:tuft('#876249',16),
  'lions-mane':repeat(19,i=>oval(i%2?'#e4d5b0':'#f7efce',32+i*11%37,33+i*13%14,9,15)),
  'mushroom-mix':place(mushroom('#906041','#d4ab6a'),33,34,-31)+place(mushroom('#ddc8a3',cream),63,38,19)+place(mushroom('#b79b80',cream),40,53,-15,.7),
  'mushroom-slices':pile(path('#f5e5bf','M-17 0C-17-26 17-26 17 0H5V13H-5V0Z')+stroke(brown,3,'M-13-3H-6M6-3H13')),
};

function spears(tip,shaft){
  return repeat(5,i=>place(stroke(shaft,6,'M0 0V-35')+path(tip,'M-4-35L-5-42L0-54L5-42L4-35Z')+
    stroke(cream,1,'M-3-43L1-40L3-42M-1-3V-30'),38+i*6,62-i%2*3,i*8-16));
}
function pod(dark,light){
  return path(dark,'M-5-23Q15 0-5 24Q0 0-5-23')+stroke(light,2,'M-2-17Q8 0-2 19')+stroke(green,3,'M-6-24L-8-28');
}
function tuber(color,light){
  return place(path(color,'M-32 6Q-38-11-20-11L-20-19Q-12-29-4-19V-11L12-13Q27-30 31-11Q32-1 22 2L15 4Q11 10 12 18Q9 25-6 16L-8 4Q-26 22-32 6')+
    stroke(light,4,'M-28 3L-21-4M-14-18V-10M2 12V2M19-8L23-12'),50,42,-17);
}
Object.assign(drawings,{
  asparagus:spears(jade,leaf),'white-asparagus':spears('#ba9871','#ebd7a2'),
  ginger:tuber('#bf803c','#f8c46a'),sunchoke:tuber('#977358','#cf9f79')+place(tuber('#875d46','#cc9b6e'),25,39,0,.58),
  'mini-cucumber':pile(stroke(jade,15,'M0-18Q4-3 0 17')+stroke(leaf,4,'M-2-18Q1-3-2 17')+
    repeat(5,i=>oval('#bad46d',2+i%2*2,i*7-15,.9))),
  'green-beans':repeat(5,i=>place(pod(green,leaf),33+i*8,39,18-i*10)),
  'snow-peas':pile(pod(green,lime)+repeat(5,i=>oval(leaf,0,i*7-15,5))),
  okra:pile(path(leaf,'M-9-16L0 25L9-16L4-21H-4Z')+stroke(green,2,'M-2-16L0 19L5-14M-6-18H6')),
  pumpkin:place(oval('#d57223',0,0,32,23)+oval('#ed8a21',0,0,24,25)+oval('#ffac32',0,0,12,25)+stroke(green,6,'M0-23L4-29'),50,39),
  'pumpkin-cut':pile(path('#cc6a1e','M-15-11L5-17L17-8V12L-3 16L-15 10Z')+
    path('#ffba35','M-15-11L5-17L17-8L-2-1Z')+path('#f99521','M-15-11L-2-1L-3 16L-15 10Z')),
  'baby-eggplant':pile(path('#633761','M-5-17Q-8-4-13 4Q-20 23 0 23Q17 21 10 4L5-17Z')+
    path(green,'M0-25L3-20L10-14L6-9L1-13L-8-9L-6-18L-2-20Z')+stroke('#be98c9',2,'M-9 12Q-11 6-6 1')),
});
function present(art,form){
  if(form==='single')return art;
  const small=place(art,14,10,0,.72);
  if(form==='pair')return place(art,-3,12,0,.59)+place(art,44,19,0,.59);
  if(form==='bag')return path('#d9e8eb','M17 5H83L79 16L85 55L81 69H19L15 55L21 16Z')+
    stroke('#78a6ae',2,'M19 10H81M18 63H82')+small+stroke('#fff',2,'M24 20L21 47');
  if(form==='tray')return path('#7c9b91','M12 8H88L84 66H16Z')+path('#edf2e8','M16 12H84L80 59H20Z')+
    small+stroke('#bcd5cf',3,'M14 58H86');
  if(form==='pack')return path('#d6e8e4','M18 6H82L86 66H14Z')+
    stroke('#92b2ad',1.5,'M18 6H82L86 66H14Z')+small+stroke('#fff',2,'M24 12H38M21 18L19 40');
  return '';
}
export function vegetableArt(key){
  const match=/^veg-(.+)-(single|pair|bag|pack|tray)$/.exec(key);
  if(!match||!Object.hasOwn(drawings,match[1]))return '';
  return '<svg viewBox="0 0 100 76" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">'+
    '<ellipse cx="50" cy="66" rx="35" ry="4" fill="#194d39" opacity=".12"/>'+present(drawings[match[1]],match[2])+'</svg>';
}
