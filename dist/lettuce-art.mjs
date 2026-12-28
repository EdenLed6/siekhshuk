import {catalogText} from './catalog-search.mjs';

// Use the catalog name alone. Organic, kosher, grower and size never identify a cultivar.
export function lettuceKey(item){
  const t=catalogText(item?.name).replaceAll('`','').replace(/[()]/g,' ').replace(/\s+/g,' ').trim();
  const title=t.replace(/^(?:(?:זוג|צמד|מארז|שקית|מגשית|לבבות|עלי|עליי|עלה|בייבי|מיקס|לקט) )+/,'');
  const caesar=/^(?:(?:זוג|צמד) )?לבבות קיסר(?: |$)/.test(t);
  if((!caesar&&!/^(?:חסה|חסות|סלנובה|לאליק|לליק|אייסברג)(?: |$)/.test(title))||
    /זרע|שתיל|מיובש|מוקפא|קפוא|בטעם|וודקה|אלכוהול|קרם|סבון|שמפו|תוסף|תמצית|רוטב|תיבול לסלט|קרוטונ/.test(t))return '';
  const type=/פקצוי|פאק צוי|בוק צוי/.test(title)?'pakchoi':
    /אייסברג|אייס ברג|איסברג|עגולה/.test(title)?'round':
    /ערבית|רומית/.test(title)?'romaine':
    /סלנובה/.test(title)?'salanova':
    /לאליק|לליק/.test(title)?'lalique':
    /ליטל גאם/.test(title)?'gem':'plain';
  const form=/קצו[ץצ]|חיתוך|חתוכ/.test(t)?'chopped':
    /לבבות/.test(t)?'hearts':
    /בייבי/.test(t)?'baby':
    /^(?:עלי|עליי|עלה|מיקס|לקט) /.test(t)?'leaves':'head';
  const wrap=/שקית/.test(t)?'bag':/מגשית|נספק/.test(t)?'tray':/קופס/.test(t)?'box':/ארוז|מארז/.test(t)?'wrapped':'loose';
  const quantity=/^(זוג|צמד) /.test(t)?'pair':'single';
  return ['lettuce',type,form,wrap,quantity,/צבעוני/.test(t)?'mix':'green'].join('-')+(/שטופ/.test(t)?'-washed':'');
}

const path=(fill,d)=>'<path fill="'+fill+'" d="'+d+'"/>';
const vein=(d,width=1.2)=>'<path fill="none" d="'+d+'" stroke="#f2f7c0" stroke-width="'+width+'" opacity=".82"/>';
const place=(content,x,y,angle,scale,sy=scale)=>'<g transform="translate('+x+' '+y+') rotate('+angle+') scale('+scale+' '+sy+')">'+content+'</g>';
const tones=['#206940','#438330','#85b833','#bcdb52','#def08c'];
const purple=['#583448','#844156','#b35368','#db7f91'];

// Each blade is drawn from its stem, with the midrib climbing towards the tip.
const blades={
  curved:'M0 0Q-16 -13 -11 -20Q-16 -30 -9 -33Q-5 -44 1 -40Q9 -44 10 -34Q18 -29 11 -19Q13 -9 0 0Z',
  long:'M0 0Q-8 -9 -8 -28Q-12 -37 -7 -42Q-9 -48 -3 -48Q3 -54 7 -46Q10 -45 8 -33Q12 -21 0 0Z',
  frill:'M0 0Q-7 -7 -8 -15Q-17 -15 -13 -22Q-20 -28 -14 -30Q-20 -36 -11 -35Q-14 -44 -6 -40Q-3 -47 2 -41Q10 -47 10 -39Q20 -40 14 -33Q20 -27 14 -25Q19 -17 10 -16Q10 -7 0 0Z',
  oak:'M0 0Q-12 -9 -5 -15C-20 -15 -16 -28 -9 -25C-22 -31 -12 -42 -6 -34C-9 -47 8 -48 7 -35C17 -43 22 -27 9 -25C20 -21 12 -12 6 -14Z',
};
function leaf(shape,tone,red=false){
  const color=red?purple:tones;
  return path(color[tone],blades[shape])+
    path(color[tone+1],'M0 -2Q-12 -25 -5 -35Q0 -40 5 -34Q11 -23 0 -2')+
    vein('M0 -2Q-1 -14 1 -35M0 -14L-7 -22M0 -20L7 -28M0 -25L-5 -31')+
    path('#eff3b8','M-2 0Q0 -8 0 -22L2 0Z');
}

function roundHead(){
  return path('#478534','M20 35C20 2 76 2 80 34Q87 58 54 65Q23 64 20 35')+
    path('#b9da60','M24 36Q20 12 46 10Q76 6 77 38L51 57Z')+
    path('#ddee87','M33 27Q40 8 60 15Q74 20 69 37Z')+
    path('#77ac36','M17 31Q12 25 22 26Q55 26 72 55C51 77 17 58 17 31')+
    path('#98c64a','M20 30Q34 34 43 34Q56 37 63 57Q32 56 20 30')+
    vein('M53 61Q46 49 24 33M45 51L31 51M37 44L33 35M51 57L48 42M30 21Q38 12 53 15',1.8)+
    path('#3d883c','M44 64Q48 43 66 33T84 29Q83 65 44 64')+
    path('#94be3d','M50 60Q55 43 79 30Q76 54 50 60')+
    vein('M46 63Q63 55 75 37M61 52L73 50M57 55L60 44',1.8);
}

function heart(){
  return path('#86b743','M41 64Q26 39 34 19Q31 12 42 13Q44 5 52 10Q63 4 63 16C76 19 65 50 57 64Z')+
    path('#ccdf59','M43 62Q41 41 37 23Q41 13 49 15Q60 8 61 21L54 64Z')+
    path('#f3f3ae','M44 65Q40 45 45 27Q50 15 55 26L56 65Z')+
    path('#e0e684','M44 65L49 22Q54 26 51 40L53 65Z')+
    vein('M42 60L35 28M60 52L64 22M49 62V31M49 53L58 36M48 46L41 30',1.8);
}

function chopped(round){
  const shard=path('#91b83b','M0 5L8 0L18 3L15 14L8 13L5 17Z')+vein('M5 15L10 4');
  const pieces=[[12,35,-22],[22,16,7],[42,13,23],[64,18,-8],[85,31,86],[53,20,-7],
    [23,30,30],[33,34,-19],[48,36,18],[64,46,-65],[22,46,-17],[37,45,10],[55,49,-11],[74,41,29]];
  return pieces.map(([x,y,a],i)=>place(i%3?shard.replace('#91b83b',tones[i%4+(round?1:0)]):path('#d0e976','M2 1L15 1L18 15L4 16Z')+vein('M6 3L8 14',3),x,y,a,1)).join('');
}

function greens(type,form,mix){
  if(form==='chopped')return chopped(type==='round');
  if(form==='hearts'||(form==='head'&&type==='gem')){
    return type==='gem'?'<g transform="translate(50 63) rotate(12) scale(.95 .8) translate(-50 -64)">'+heart()+'</g>':heart();
  }
  if(type==='round'&&form==='head')return roundHead();
  const shape=type==='salanova'?'oak':type==='lalique'?'frill':type==='romaine'?'long':'curved';
  const blades=form==='baby'?[[-47,0,.72],[-17,1,.75],[21,2,.64],[64,1,.75]]:
    form==='leaves'?[[-61,0,1],[-24,1,1.1],[26,2,1.08],[62,1,.92]]:
    type==='romaine'?[[-23,0,.92],[24,1,.96],[0,2,1.12],[-12,1,.83],[13,2,.76]]:
    type==='salanova'?[[-60,0,.98],[60,0,1.04],[-27,1,1.18],[25,1,1.2],[0,2,.94],[-70,2,.8],[72,2,.8],[19,2,.55]]:
    type==='lalique'?[[-49,0,.91],[49,0,.95],[-19,1,1.21],[18,2,1.12],[-39,2,.72],[29,1,.69]]:
    type==='pakchoi'?[[-39,0,.97],[38,0,.92],[1,0,1.27],[-17,1,.94],[15,1,.79]]:
    [[-47,0,1.03],[35,1,1.16],[-9,2,1.27],[54,1,.78],[-25,1,.8]];
  const cluster=blades.map(([angle,tone,size],i)=>{
    const round=type==='round';
    const blade=leaf(shape,round?Math.min(tone+1,2):tone,mix&&i%2===0);
    return place(blade,50,form==='leaves'?58:63,angle,round?size*1.3:size,round?size*.87:size);
  }).join('');
  if(type==='pakchoi')return cluster+path('#d8eaa5','M50 66Q26 65 32 41Q39 47 46 45L49 31L54 45L70 39Q71 67 50 66')+
    path('#f8f8cb','M46 65Q37 56 39 44L43 42Q49 56 50 30Q51 53 60 40Q62 56 53 65Z')+vein('M34 47Q37 59 43 61M64 47Q63 55 59 59');
  return cluster;
}

function packaged(drawing,wrap){
  if(wrap==='loose')return drawing;
  const centered='<g transform="translate(-50 -38)">'+drawing+'</g>';
  if(wrap==='bag'){
    return path('#9cc4b9','M19 4H81L78 16Q87 34 78 58L81 70H19L22 58Q13 33 22 16Z')+
      path('#d9eee4','M24 13H76Q85 36 76 60H24Q15 36 24 13Z')+
      place(centered,50,38,0,.77)+
      vein('M22 9H78M22 66H78M24 21Q20 31 24 43M66 53L73 44',2.5);
  }
  if(wrap==='wrapped'){
    return drawing+path('#44897e','M15 44Q50 52 85 44L80 58Q50 64 20 58Z')+
      path('#81baa7','M15 44Q50 52 72 46L66 58Q49 62 20 58Z')+vein('M19 47L22 55M24 48L26 53');
  }
  const tray=wrap==='tray';
  return path('#76a498','M6 17Q5 11 12 11H88Q95 11 94 17L89 58Q88 65 81 65H19Q12 65 11 58Z')+
    path('#ddede4','M8 18Q7 13 13 13H87Q92 13 92 18L86 57Q86 61 80 61H20Q14 61 14 57Z')+
    place(centered,50,37,0,.94,.77)+(tray?'':path('#ffffff','M11 20L18 14H53L10 25Z')+vein('M15 17H86L80 57H21Z'));
}

export function lettuceArt(key){
  const match=/^lettuce-(round|romaine|salanova|lalique|gem|pakchoi|plain)-(chopped|hearts|baby|leaves|head)-(bag|tray|box|wrapped|loose)-(pair|single)-(mix|green)(-washed)?$/.exec(key);
  if(!match)return '';
  const [,type,form,wrap,quantity,color,washed]=match;
  const drops=washed?path('#4ab5ce','M64 33Q74 47 64 47Q54 47 64 33M39 30Q47 40 39 40Q31 40 39 30')+
    vein('M62 41Q61 44 64 44M38 35L38 37',1.8):'';
  const plant='<g transform="translate(-50 -38)">'+greens(type,form,color==='mix')+drops+'</g>';
  const pair=quantity==='pair';
  const image=pair?place(plant,31,36,-9,.62)+place(plant,68,42,11,.62):place(plant,50,38,0,1);
  return '<svg viewBox="0 0 100 76" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round">'+
    '<ellipse cx="50" cy="66" rx="34" ry="4" fill="#194d39" opacity=".14"/>'+
    packaged(image,wrap)+'</svg>';
}
