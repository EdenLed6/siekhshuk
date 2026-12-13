// Display groups never become products or price identities. Apply after all filters.
export function groupCards(products) {
  const cards=[],positions=new Map();
  for(const item of products){
    if(item.kind==='weighed'||!item.name){cards.push(item);continue;}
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
