import {packSizeConflict,catalogText} from './catalog-search.mjs';

// Original ingredient drawings, not claims about actual ingredients or allergens.
const leaf='<path fill="#448450" d="M21 10Q24 0 36 4Q30 13 21 10"/>';
const motifs={
 orange:'<circle fill="#ea7d1a" cx="20" cy="21" r="17"/><circle fill="#ffe5bd" cx="20" cy="21" r="14"/>'+Array.from({length:8},(_,i)=>'<path transform="rotate('+i*45+' 20 21)" fill="#ffab2c" d="M21 19L21 9Q25 9 28 12Z"/>').join(''),
 lemon:'<path fill="#f4c12a" d="M2 30C1 8 27 6 35 10Q43 29 15 35L4 36Z"/><path d="M7 24Q11 14 23 14" stroke="#fff3a8" stroke-width="4" fill="none"/>'+leaf,
 strawberry:'<path fill="#c83539" d="M3 16Q3 6 20 9Q39 6 37 17Q33 31 20 39Q5 30 3 16"/><path fill="#f8d489" d="M8 17l4 1-1 4zM15 24l4-1-2 5zM24 27l-1-5 4 1zM30 19l-1-5 4 1zM20 20l-2-5 4 1z"/><path fill="#41804d" d="M4 4L17 6L20 0L25 6L36 4L29 10L32 15L20 11L9 15L11 10Z"/>',
 apple:'<path fill="#ba363b" d="M20 11C-9-2 4 44 20 36C41 44 43 0 20 11"/><path d="M9 21Q7 13 15 14" fill="none" stroke="#ff9790" stroke-width="3"/>'+leaf,
 coconut:'<path fill="#784524" d="M1 18Q6 41 28 34Q41 31 37 11Z"/><ellipse fill="#fff" stroke="#945132" stroke-width="3" cx="19" cy="15" rx="18" ry="10" transform="rotate(-12 19 15)"/><ellipse fill="#dcebea" cx="19" cy="15" rx="11" ry="6"/>',
 vanilla:'<path d="M8 31L33 3M13 38L37 10" stroke="#784524" stroke-linecap="round" stroke-width="4"/>'+[0,72,144,216,288].map(i=>'<ellipse transform="rotate('+i+' 16 19)" cx="16" cy="11" rx="5" ry="10" fill="#fff9da" stroke="#cdac77"/>').join('')+'<circle cx="16" cy="19" r="5" fill="#ffa527"/>',
 mint:leaf+'<path fill="#2b8762" d="M22 37Q-3 35 3 8Q25 9 22 37"/><path fill="#77b440" d="M22 37Q13 16 38 14Q39 34 22 37"/><path stroke="#d5eec0" stroke-width="1.5" fill="none" d="M6 12L21 35L33 19"/>',
 cocoa:'<path fill="#693e2a" d="M4 17L21 3L39 15L35 25L18 38L1 26Z"/><path fill="#995831" d="M4 17L21 3L39 15L20 29Z"/><path stroke="#573628" stroke-width="3" d="M11 10L30 22M11 23L30 9"/>',
 olive:'<ellipse cx="14" cy="19" rx="11" ry="15" fill="#708638"/><ellipse cx="27" cy="26" rx="10" ry="12" fill="#a0ab37"/><circle fill="#b03927" cx="27" cy="19" r="4"/>'+leaf,
 grape:[ [13,13],[25,13],[8,21],[20,21],[31,21],[15,29],[26,29],[21,35] ].map(([x,y],i)=>'<circle cx="'+x+'" cy="'+y+'" r="5" fill="'+(i%2?'#854e8d':'#643f73')+'"/>').join('')+leaf,
 chili:'<path fill="#be3532" d="M1 35Q19 28 21 11C27-1 40 10 35 18Q24 39 1 35"/>'+leaf,
 tomato:'<ellipse fill="#d5372b" cx="20" cy="23" rx="18" ry="15"/><path fill="#53844a" d="M3 6L16 9L20 1L24 9L37 5L28 12L31 17L20 13L9 18L13 12Z"/>',
};
const cues=[['orange','תפוזים','תפוז'],['lemon','לימון'],['strawberry','תות','תותים'],['apple','תפוח','תפוחים'],['coconut','קוקוס'],['vanilla','וניל'],['mint','נענע','מנטה'],['cocoa','שוקולד','קקאו','שוקו'],['olive','זיתים','זית'],['grape','ענבים'],['chili','צילי','חלפיניו'],['tomato','עגבניות','עגבניה']];
const sizeUnits={'מיליליטר':'ml','ליטר':'L','גרם':'g','קילוגרם':'kg'};
function measure(item){
  const m=/^(\d{1,4}(?:\.\d{1,3})?) (מיליליטר|ליטר|גרם|קילוגרם)$/.exec(item.size);
  if(!m||Number(m[1])<=0||packSizeConflict(item))return '';
  const unit=sizeUnits[m[2]],qty=Number(m[1]);
  const title=catalogText(item.name);
  const data=[...title.matchAll(/(?:(\d{1,2})\s*[*×x]\s*)?(\d+(?:\.\d+)?)\s*(מיליליטר|ליטר|גרם|קילוגרם|קג|מל|גר|ג|ל|ml|kg|g|l)(?= |$)/g)];
  const scaled=(x,u)=>x*(u==='L'||u==='kg'?1000:1);
  let amount=qty+' '+unit;
  if(data.length>1||/\d\s*[*×x]/.test(title)&&!data[0]?.[1])return '';
  if(data.length){
    const [,count,v,u]=data[0];
    const named=sizeUnits[u]||({קג:'kg',מל:'ml',גר:'g',ג:'g',ל:'L',l:'L'})[u]||u;
    if(unit.endsWith('g')!==named.endsWith('g')||scaled(qty,unit)!==scaled((count||1)*Number(v),named))return '';
    if(count)amount=count+'×'+v+' '+named;
  }else if(qty===1&&unit==='kg')return '';
  return amount.length<=11?amount:'';
}

export function illustrationFacts(item,visual){
  if(item.choices||item.review||item.kind==='weighed'||visual.pack==='reviewed'||visual.kind==='photo'||
     ['smoking','fruit','vegetables','other','electronics','fashion','leisure','occasion','eggs'].includes(visual.category))return null;
  const t=catalogText(item.name);
  let motif='';
  if(!visual.studio&&!/ללא|נטול|תחליף|בטעם מלאכותי|תפוחי? אדמה|תפוא|תות שדה מלאכותי/.test(t)){
    const words=t.split(/[^א-ת]+/);
    motif=cues.find(([, ...terms])=>terms.some(term=>words.includes(term)))?.[0]||'';
  }
  const size=measure(item);
  return motif||size?{motif,size}:null;
}
export function drawDetails(facts){
  if(!facts)return '';
  const graphic=facts.motif&&Object.hasOwn(motifs,facts.motif)?'<svg class="ingredient" aria-hidden="true" viewBox="0 0 40 40">'+motifs[facts.motif]+'</svg>':'';
  const measure=/^[\d.×]{1,8} (?:L|ml|kg|g)$/.test(facts.size)?'<bdi class="art-amount" dir="ltr">'+facts.size+'</bdi>':'';
  return graphic+measure;
}
