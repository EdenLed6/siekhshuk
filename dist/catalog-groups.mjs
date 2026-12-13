import {familyForSku} from './equivalents.mjs';

// Only offer automatic selection if the entire reviewed set survived the filters.
// Rows that merely have the same display label still require an exact choice.
export function groupCards(products,flexible=false) {
  const cards=[],positions=new Map();
  const visible=flexible?new Map(products.filter(p=>!p.review).map(p=>[p.id,p])):null;
  const shown=new Set();
  for(const item of products){
    if(item.kind==='weighed'||!item.name){cards.push(item);continue;}
    const family=flexible&&familyForSku(item.id);
    if(family&&family.ids.length>1&&family.ids.every(id=>visible.has(id))){
      if(!shown.has(family.id)){
        cards.push({family,name:family.he,category:item.category,choices:family.ids.map(id=>visible.get(id))});
        shown.add(family.id);
      }
      continue;
    }
    // This audited label spans conflicting unit fields. Show every original pack in the picker.
    const berry=item.name==='אוכמניות 125 גרם';
    if(item.review&&!berry){cards.push(item);continue;}
    const key=berry?item.name:JSON.stringify([item.name,item.brand,item.size,item.category]);
    const pos=positions.get(key);
    if(pos===undefined){positions.set(key,cards.length);cards.push(item);continue;}
    const first=cards[pos];
    if(first.choices)first.choices.push(item);
    else cards[pos]={name:first.name,category:first.category,choices:[first,item]};
  }
  return cards;
}

export function priceMatches(ceiling,range){
  if(!ceiling)return true;
  return range?.channel==='physical'&&Number.isSafeInteger(range.minAgorot)&&
    range.minAgorot>0&&range.minAgorot<=Number(ceiling);
}

export function splitChoices(choices,basket){
  const sections={inBasket:[],current:[],review:[]};
  for(const p of choices){
    const uncertain=p.review||(p.name==='אוכמניות 125 גרם'&&p.size!=='125 גרם');
    sections[basket[p.id]?'inBasket':uncertain?'review':'current'].push(p);
  }
  return sections;
}
