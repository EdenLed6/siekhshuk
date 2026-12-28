import {renderCare} from './care-art.mjs';
import {renderPantry} from './pantry-art.mjs';
import {illustrationFacts,drawDetails} from './pack-details.mjs';
import {visualKind} from './visual-library.mjs';
import {ui} from './locale.mjs';
import {productVisual} from './product-visuals.mjs';
import {renderStudio} from './studio-art.mjs';
import {departmentArt} from './department-art.mjs';
import {packMatch,loadPackCards} from './pack-cards.mjs';
import {fruitArt} from './fruit-art.mjs';
import {lettuceArt} from './lettuce-art.mjs';
import {vegetableArt} from './vegetable-art.mjs';

// Local, unbranded illustrations. No product text is interpolated into an SVG.
const cream='#fffefa',green='#368940',leaf='#75b943',sky='#9ad8ee',blue='#2666ba',red='#ec4345',gold='#f4bc52';
const path=(fill,d)=>'<path fill="'+fill+'" d="'+d+'"/>';
const line=(stroke,d,w=3)=>'<path fill="none" stroke="'+stroke+'" stroke-width="'+w+'" d="'+d+'"/>';
const oval=(fill,x,y,rx,ry=rx)=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'" fill="'+fill+'"/>';
const turn=(angle,pieces)=>'<g transform="rotate('+angle+' 50 38)">'+pieces+'</g>';
const fruitTop=path('#785429','M48 22Q47 13 43 6L49 5L53 22Z')+path(green,'M50 17Q53 1 73 6Q66 21 50 17');
const glint=line(cream,'M33 36Q34 29 40 27',3.5);
const berry=(x,y)=>'<g transform="translate('+x+' '+y+')">'+
  oval('#303b85',0,0,14)+oval('#516ac6',-1,-2,12)+
  path('#253680','M-5-7L-2-6L1-9L3-6L8-6L5-2L6 1L2 0L0 3L-3 0L-7 0L-4-3Z')+
  line('#b3c8ff','M-10-2L-10 1',2.5)+'</g>';
const citrus=(light,dark,lemon)=>oval(dark,49,42,29,25)+oval(light,46,39,26,24)+
  (lemon?path(light,'M22 34Q8 43 22 47L65 52Q85 46 78 40L71 37Z'):'')+fruitTop+glint+
  oval(dark,59,49,1.8)+oval(dark,52,53,1.4)+oval(dark,59,55,1.2);
const onion=(light,dark)=>path(dark,'M49 4C46 23 20 22 22 45Q24 67 49 67C79 68 86 34 62 24Q53 18 53 5Z')+
  path(light,'M49 13C45 28 23 25 25 47C32 75 72 62 65 39Q62 29 49 13')+
  line(dark,'M44 63Q30 44 49 21M55 61Q62 39 52 24',2)+line(cream,'M30 42L32 36');
const tub=(accent)=>path('#9ac2cf','M19 19H81L72 60Q50 70 28 60Z')+
  path(cream,'M19 19H74L65 60Q45 66 28 60Z')+path(accent,'M21 28Q50 33 79 28L75 49Q50 56 25 49Z')+
  oval(accent,50,19,33,7)+oval(cream,50,18,28,4)+oval(cream,50,41,13,7);
const bottle=(liquid,accent)=>path(liquid,'M41 8H59V19Q70 23 70 33V60Q70 68 50 68T30 60V33Q30 23 41 19Z')+
  path(accent,'M38 4H62V14H38ZM30 35Q50 41 70 35V53Q50 60 30 53Z')+
  line(cream,'M36 31Q36 27 43 24M36 58V60')+oval(cream,50,46,8,5);
const bag=(body,accent,mark)=>path(body,'M24 9L76 9Q69 37 77 65H23Q31 37 24 9')+
  path(accent,'M22 6H78V14H22ZM22 60H78V67H22Z')+oval(cream,50,37,19,18)+mark;
const dots=Array.from({length:12},(_,i)=>oval(i%3?'#f4dfae':'#deb57c',40+i%4*6,30+Math.floor(i/4)*7,2,3)).join('');
const grains=Array.from({length:12},(_,i)=>oval(i%3?'#df8b33':'#edb051',39+i%4*7,30+Math.floor(i/4)*7,3)).join('');
const pretzelLoop='M34 47C72 11 85 29 65 49Q50 63 35 49C15 29 28 11 66 47';
const chocolateSquares=Array.from({length:6},(_,i)=>{
  const start='M'+(29+i%3*15)+' '+(11+Math.floor(i/3)*15);
  return path('#9a5130',start+'h13v13h-13Z')+path('#c87f52',start+'h13l-3 3h-7l-3 3Z');
}).join('');
const art={
  neutral:path('#abc4ba','M21 23H79L84 67H16Z')+path('#538472','M23 24H65L70 67H18Z')+
    path('#285e50','M65 24L73 58L82 64H70Z')+line('#285e50','M35 29V19A10 10 0 0 1 55 19V29',4)+
    path('#ffdc8c','M44 34Q46 43 54 44Q46 46 44 54Q42 46 34 44Q42 43 44 34'),
  tea:path('#1a6850','M67 28H85C101 30 86 55 67 54V48Q82 47 82 34H67Z')+
    path('#39875f','M14 24H73Q72 63 51 63H36Q17 62 14 24')+
    path('#68b77f','M14 25H65Q61 60 45 60Q18 60 14 25')+
    oval(cream,43.5,24,29.5,9)+oval('#ac5216',43.5,25,25,6)+oval('#e59335',41,24,21,4)+
    line(cream,'M34 24Q22 26 28 44',2)+path('#ffe297','M23 42L27 39L33 42V51H23Z')+
    path(green,'M46 21Q29 21 26 7Q44 4 46 21')+path(leaf,'M45 21Q50 3 66 5Q63 19 45 21'),
  chocolate:turn(-13,path('#522819','M26 8H75V66H26Z')+chocolateSquares+
    path(cream,'M22 31L36 39L48 34L67 39L78 36V63H22Z')+
    path('#763373','M22 37Q46 49 78 41V66H22Z')+path('#b1548d','M22 37Q45 47 68 42L59 66H22Z')+
    oval('#ffe1a1',48,53,12,6)),
  tahini:tub('#9b5e36')+oval('#e7c28e',50,19,24,3)+line('#98612b','M43 42L56 39',2)+
    oval('#c99457',46,39,2,3)+oval('#c99457',51,43,2,3),
  ptitim:bag('#df6337','#9b302c',grains),
  couscous:bag('#339475','#185749',grains),
  cereal:path('#429bc4','M24 30H80Q76 64 52 64Q28 64 24 30')+
    path('#8bd7e9','M24 30H72Q66 64 44 61Q28 58 24 30')+
    oval(cream,52,30,29,9)+line('#5f778c','M65 29L86 7',6)+
    [[35,28],[42,22],[49,28],[55,18],[63,23],[69,29],[58,31],[42,33]].map(([x,y])=>
      oval('#c77313',x,y,7,5)+oval('#ffcc4d',x-1,y-2,6,4)).join(''),
  pretzel:line('#9c4c25',pretzelLoop,11)+line('#df892c',pretzelLoop,7)+
    line(cream,'M31 28L33 30M52 30L55 32M68 42L71 43M42 51L44 49M54 54V52',2.5),
  slices:path('#ca7723','M10 39L47 12L90 31V45L53 69L10 51Z')+
    line('#ffe38c','M12 44L52 60L89 36M12 49L53 65L89 41',3)+
    path('#ffdb60','M10 39L47 12L90 31L53 55Z')+
    oval('#eca72f',37,34,6,4)+oval('#eca72f',58,29,5,3)+oval('#eca72f',57,41,8,4),
  blueberry:path(green,'M44 28Q13 29 15 7Q33 5 44 28')+path(leaf,'M50 27Q57 1 83 9Q75 32 50 27')+
    berry(34,33)+berry(56,26)+berry(75,40)+berry(22,50)+berry(46,51)+berry(66,56),
  strawberry:path('#aa2446','M19 31C17 13 82 9 81 32Q75 51 52 68Q31 62 19 31')+
    path(red,'M19 31C17 13 78 10 73 34Q65 54 49 64Q31 62 19 31')+
    path(green,'M45 20Q29 15 26 9L48 14L54 2L59 13L74 8L66 19L73 27L54 23L45 33L43 23L25 26Z')+
    line('#ffe49c','M31 35L32 37M46 42V44M61 32V34M53 52L54 50M63 41V43'),
  orange:citrus('#ffa527','#e27018',false),lemon:citrus('#fddd33','#eca724',true),
  avocado:path('#195536','M48 7Q39 6 34 20L21 45C15 71 82 83 79 47Q78 39 63 16Q59 7 48 7')+
    path(leaf,'M48 10Q41 10 36 23L25 45C21 67 78 77 75 47Q61 10 48 10')+
    path('#e6ef82','M49 14Q43 14 39 26L29 44C25 63 74 70 70 47Q56 14 49 14')+
    oval('#763621',50,46,14)+oval('#b8662f',48,44,11)+line('#f7b579','M41 42L44 39'),
  tomato:oval('#ba3031',50,42,35,26)+oval('#f14630',46,39,31,24)+
    path(green,'M50 18Q39 6 26 13L40 20L26 26L46 24L55 32L54 24L73 24L59 19L70 10Z')+
    line('#206138','M51 20Q53 10 46 6',4)+line('#ffbd98','M24 38L28 31',4),
  cucumber:turn(-31,path('#236b36','M13 32Q14 21 26 22L81 27Q94 39 81 51L23 49Q7 46 13 32')+
    path('#6daf3c','M16 30Q28 19 79 30L77 42Q11 43 16 30')+
    line('#b8db6e','M24 29L68 32')+oval(leaf,79,39,11,13)+oval('#e0f2a7',80,39,8,10)+
    oval('#b1d272',80,35,2)+oval('#b1d272',80,43,2)),
  carrot:turn(40,path(green,'M49 29Q19 6 40 8L47 17Q51-12 55 16Q79 3 61 24L55 29')+
    path('#db5920','M33 28Q50 17 67 28Q62 55 49 73Q34 44 33 28')+
    path('#ff9529','M33 28Q50 17 61 26L49 68Q34 44 33 28')+
    line('#ffc164','M38 33L44 49')+line('#db5920','M58 37H51M50 50H56',2)),
  apple:path('#b92536','M50 20C-8 0 23 82 50 65Q79 82 84 36Q83 11 50 20')+
    path(red,'M50 20C-3 0 22 75 50 62Q81 68 73 29Q73 12 50 20')+fruitTop+glint,
  pear:path('#86ae39','M51 9Q38 10 37 24C33 34 16 38 25 57C34 73 82 75 75 43C70 32 62 31 62 19Q61 9 51 9')+
    path('#d5db42','M49 10Q39 10 37 24C30 38 16 42 29 58C51 75 77 57 62 36Q54 27 56 13Z')+fruitTop+line(cream,'M31 48L34 43'),
  banana:path('#d48c12','M15 20Q37 57 77 15L84 18Q83 63 44 66Q14 62 10 23Z')+
    path('#ffdb33','M15 20Q37 57 77 15L83 17Q65 66 31 58Q15 50 10 23')+
    line('#fff19f','M29 47Q53 55 72 33')+line('#63532a','M77 17L80 11M11 22L15 21',5),
  onion:onion('#efbc5b','#c87026'),purpleOnion:onion('#c65e9b','#8a336b'),
  potato:turn(-22,oval('#b86a31',49,39,37,24)+oval('#e6af65',48,36,34,21)+
    oval('#cb873d',31,29,2)+oval('#bb7433',54,45,2)+oval('#985623',68,38,2)+line('#ffda97','M41 22L56 22')),
  yogurt:tub('#ca4773'),cottage:tub('#339561'),whiteCheese:tub(blue),
  hummus:path('#287785','M13 32H87Q85 64 50 64Q15 64 13 32')+
    path('#46aec4','M13 32H79Q75 60 47 60Q20 60 13 32')+
    oval(cream,50,32,38,19)+oval('#e5ba74',50,31,33,15)+oval('#ffd78d',50,29,31,13)+
    oval('#dfa031',50,30,19,8)+oval('#ffdf86',45,28,5)+oval('#ffe79d',55,31,4)+
    line(green,'M27 28L31 29M33 24L33 21M71 34L73 30M66 23L61 21',3),
  water:bottle(sky,blue),oil:bottle('#e4be34',green),
  cola:bottle('#623422','#c92137'),rice:bag(blue,sky,dots),flour:bag('#e4bc77','#a95721',dots),
  pasta:bag('#bf3135',gold,line('#de9e21','M39 33L39 44M46 27L46 49M53 26L53 49M60 32L60 43',4)),
  coffee:bag('#734630','#471f19',turn(28,oval('#64372a',50,37,9,13)+line('#eab068','M50 26Q56 35 50 39T50 48',2))),
};
const labels={};
for(const [id,drawing] of Object.entries(art)){
  labels[id]='<svg viewBox="0 0 100 76" aria-hidden="true" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="50" cy="66" rx="37" ry="5" fill="#194d39" opacity=".14"/>'+drawing+'</svg>';
}
function illustration(visual){
  const {kind,key,art,category,pack,mark,studio}=visual;
  if(studio)return '<span class="sku-art" aria-hidden="true" data-art="'+art+'" data-studio="'+key+'">'+(studio.model.startsWith('pantry-')?renderPantry(studio):studio.model.startsWith('care-')?renderCare(studio):renderStudio(studio))+'</span>';
  const marker=kind==='illustration'?'':' data-visual="'+key+'"';
  const detail=pack?' data-pack="'+pack+'"'+(/^[0-9]{1,2}(?:\.[0-9])?%$/.test(mark)?' data-fat="'+mark+'"':''):'';
  const drawing=art.startsWith('lettuce-')?lettuceArt(art):
    art.startsWith('veg-')?vegetableArt(art):art.startsWith('fruit-')?fruitArt(art):labels[art];
  return '<span class="sku-art" aria-hidden="true" data-art="'+art+'"'+marker+detail+'>'+(drawing||departmentArt(category))+'</span>';
}

export function productImage(product){
  const visual=productVisual(product);
  const row=packMatch(product);
  const art=illustration(visual);
  return (row?art.replace('<span ','<span data-exact="'+row.id+'" '):art)+drawDetails(illustrationFacts(product,visual))+'<small class="sku-caption">'+ui('להמחשה בלבד','For illustration only')+'</small>';
}
export {productImage as variantImage};

// Only decode the distinct resources on the current page. A broken image keeps the SVG.
const pending=new Map();
export function loadVisuals(container){
  if(typeof Image==='undefined'||!container?.querySelectorAll)return;
  loadPackCards(container);
  for(const node of container.querySelectorAll('.sku-art[data-visual]')){
    const key=node.dataset.visual;
    if(!visualKind(key))continue;
    const url='/assets/visuals/'+key+'.webp';
    if(!pending.has(key)){
      const image=new Image();
      image.src=url;
      pending.set(key,image.decode().then(()=>true,()=>{
        pending.delete(key);
        return false;
      }));
    }
    pending.get(key).then(ok=>{
      if(ok&&node.isConnected&&node.dataset.visual===key){
        node.style.backgroundImage='url("'+url+'")';
        node.classList.add('visual-loaded');
      }
    });
  }
}
