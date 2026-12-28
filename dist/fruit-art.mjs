// Unbranded fallback illustrations. Only features present in the listing select a variant.
export function fruitKey(title){
  if(/מוקפ|קפוא|שוקולד|סירופ|בטעם|מצופ|מיובש|משקה|ריבה|לנעלי|משחת|עוג|ציפוי|קרמיקה|סבון|זרעי|מחזק/.test(title))return '';
  const name=title.replace(/^(מארז|מיני) /,'');
  if(/^ענב(?:ים)? /.test(name)){
    if(/שחור לבן/.test(name))return 'fruit-grape-mixed';
    if(/אדומ|אדום/.test(name))return 'fruit-grape-red';
    if(/ירוק|לבן/.test(name))return 'fruit-grape-green';
    if(/שחור/.test(name))return 'fruit-grape-black';
  }
  if(/^קיווי(?: |$)/.test(name)){
    if(/גולד|צהוב/.test(name))return 'fruit-kiwi-gold';
    return /גרין|ירוק/.test(name)?'fruit-kiwi-green':'fruit-kiwi';
  }
  if(/^אבוקדו /.test(name)&&/בשל|מוכן לאכילה/.test(name))return /^מיני /.test(title)?'fruit-avocado-mini':'fruit-avocado-ready';
  if(/^תפוזים .*ברשת/.test(name))return /לסחיטה/.test(name)?'fruit-orange-juice-net':'fruit-orange-net';
  if(/^תפוזי דם/.test(name))return 'fruit-blood';
  if(/^תפוז סיני/.test(name))return 'fruit-kumquat';
  if(/^תפוח (?:פינק|גרני)/.test(name))return /גרני/.test(name)?'fruit-granny':'fruit-pink';
  if(/^גרגירי רימונ/.test(name))return 'fruit-arils';
  if(/^דומדמניות שחורות/.test(name))return 'fruit-currant';
  if(/^פומלה קלופה/.test(name))return 'fruit-pomelo';
  if(/^פסיפלורה /.test(name))return 'fruit-passion';
  if(/^פיגויה /.test(name))return 'fruit-feijoa';
  if(/^ליים /.test(name))return 'fruit-lime';
  if(/^ליצי /.test(name))return 'fruit-lychee';
  if(/^אפרסמון /.test(name))return 'fruit-persimmon';
  if(/^אננס טרי/.test(name))return 'fruit-pineapple';
  if(/^אתרוג$/.test(name))return 'fruit-citron';
  if(/^תאנים טריות/.test(name))return 'fruit-fig';
  if(/^תות שדה(?: |$)/.test(name))return 'fruit-strawberries';
  return '';
}

const path=(color,d)=>'<path fill="'+color+'" d="'+d+'"/>';
const oval=(x,y,a,b,c)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+a+'" ry="'+b+'" fill="'+c+'"/>';
const line=(color,d,w=2)=>'<path fill="none" stroke="'+color+'" stroke-width="'+w+'" d="'+d+'"/>';
const shift=(x,y,scale,body)=>'<g transform="translate('+x+' '+y+') scale('+scale+')">'+body+'</g>';
const leaf=path('#397643','M46 20Q49 2 78 7Q62 26 46 20')+line('#8bb551','M47 19L66 11',1.5);
const ball=(x,y,r,c,h)=>oval(x,y,r,r,c)+oval(x-r*.17,y-r*.22,r*.78,r*.72,h)+oval(x-r*.4,y-r*.45,r*.21,r*.12,'#fff9');
const colors={
  red:['#85274c','#c24a60'],black:['#2d2248','#554372'],green:['#81a02f','#bcd660'],
};
function bunch(color){
  return line('#796537','M41 7L51 25L34 23M51 25L65 20',3)+leaf+
    [[28,30],[43,28],[57,28],[71,30],[37,42],[52,42],[66,42],[43,53],[56,54],[50,64]].map(([x,y],i)=>
      ball(x,y,8.6,...colors[color==='mixed'?(i%2?'green':'black'):color])).join('');
}
function cut(skin,fruit,core){
  return oval(36,37,21,27,skin)+oval(31,33,16,21,'#fff2')+
    oval(60,45,25,24,skin)+oval(60,44,23,22,fruit)+oval(60,44,8,11,core)+
    Array.from({length:16},(_,i)=>'<g transform="rotate('+i*22.5+' 60 44)">'+oval(60,30,1,2,'#4a3b26')+'</g>').join('');
}
const calyx=path('#34703a','M50 21L28 14L40 12L39 4L52 11L67 4L64 13L76 19L56 18L47 26Z');
const strawberry=path('#d32543','M26 26Q28 11 50 17Q79 9 74 37Q67 59 49 68Q26 49 26 26')+
  path('#ff5054','M31 26Q38 17 49 23L45 56Q30 43 31 26')+
  line('#ffe6a2','M36 28v2M49 29v2M62 27v2M41 39v2M56 38v2M64 41v2M50 50v2',2.5)+calyx;
const avo=path('#284f31','M42 9C61 2 59 26 72 40C95 78 18 83 27 44Q30 35 42 9')+
  path('#aabb47','M44 12C57 9 57 29 68 43C83 73 23 77 31 44Z')+oval(50,47,16,17,'#eee28d')+ball(50,49,12,'#854225','#b56931');
const apple=c=>oval(40,41,21,25,c)+oval(60,41,21,25,c)+line('#784b29','M50 26L46 7',4)+leaf+line('#fff8','M26 36Q28 28 34 27',4);
function citrus(c,h){
  return ball(49,42,26,c,h)+leaf+line('#fff6','M37 51l2 1m8 6h1m9-6h1m4-7h1');
}
const net=Array.from({length:5},(_,i)=>line('#fff9','M'+(18+i*12)+' 29l12 31m-12 0l12-31',1)).join('');
const oranges=ball(50,28,17,'#de661c','#ffae32')+ball(32,47,18,'#cf601a','#ff9421')+ball(65,47,18,'#db7217','#ffab1e')+net+line('#bc5420','M47 11h7',4);
const pieces=(a,b)=>Array.from({length:18},(_,i)=>ball(28+(i%6)*9+(i%2)*2,33+Math.floor(i/6)*10+(i%3)*2,6,a,b)).join('');
const art={
  'grape-red':bunch('red'),'grape-green':bunch('green'),'grape-black':bunch('black'),'grape-mixed':bunch('mixed'),
  'kiwi-green':cut('#88603b','#98c74b','#ebf2ab'),'kiwi-gold':cut('#93692f','#f6cf49','#fff2ae'),
  kiwi:oval(49,40,24,29,'#90683c')+oval(44,37,18,25,'#ae804d')+oval(49,15,8,4,'#714927'),
  'avocado-mini':shift(1,12,.72,avo)+shift(36,22,.65,avo),'avocado-ready':oval(36,39,20,28,'#243e27')+shift(13,0,1,avo),
  'orange-net':oranges,'orange-juice-net':oranges+oval(68,48,19,19,'#fff1c0')+oval(68,48,16,16,'#ffb423')+line('#fff5c8','M52 48h32M68 32v32M56 37l24 22M56 59l24-22'),
  'blood':citrus('#d45221','#ff9436')+oval(64,48,21,21,'#ffdf96')+oval(64,48,18,18,'#ad1c32')+line('#ffd191','M46 48h36M64 30v36M52 35l24 26M52 61l24-26'),
  kumquat:oval(36,37,16,24,'#ef8325')+oval(62,44,16,23,'#ffa218')+leaf,
  granny:apple('#9dc438'),pink:apple('#e65867'),lime:citrus('#619122','#92bc30'),
  citron:oval(50,39,21,29,'#e4bd1a')+oval(47,40,17,25,'#fce355')+line('#827436','M50 12V7',4)+line('#dfb126','M36 28l-1 4m8-9l-2 5m9 16l-1 3m7 7l-3 4'),
  arils:oval(50,48,32,16,'#9c2341')+pieces('#9c1430','#e83650'),
  currant:pieces('#311b45','#483056')+leaf,
  pomelo:[0,1,2].map(i=>shift(0,i*12,.96,path('#ebc265','M15 17Q50 66 88 17Q66 75 15 17')+line('#fff4d1','M22 26Q49 61 81 26',3))).join(''),
  passion:cut('#662b4d','#edaf23','#ffcf33'),feijoa:cut('#497032','#b4cc76','#eee8b8'),
  lychee:ball(37,37,21,'#b93450','#e06670')+ball(61,46,19,'#c24758','#fff8e9')+leaf,
  persimmon:oval(50,40,31,25,'#db6220')+oval(48,37,28,22,'#fb922b')+calyx,
  pineapple:oval(50,45,21,25,'#ce8c2a')+line('#ffe099','M33 35l27 28M41 27l27 27M30 48l16 16M67 35L40 63M59 27L32 54M69 48L54 65')+path('#438445','M50 27L27 8L45 14L50 1L55 14L73 8Z'),
  fig:path('#603165','M50 5Q51 19 67 29C94 80 6 80 33 29Q46 18 50 5')+oval(50,45,18,19,'#f2cd9a')+oval(50,45,15,16,'#ba3d52'),
  strawberries:shift(-5,1,.84,strawberry)+shift(28,14,.83,strawberry),
};
export function fruitArt(key){
  const id=key.slice(6);
  if(!Object.hasOwn(art,id))return '';
  return '<svg viewBox="0 0 100 76" aria-hidden="true" stroke-linecap="round"><ellipse cx="50" cy="67" rx="32" ry="4" fill="#194d391f"/>'+art[id]+'</svg>';
}
