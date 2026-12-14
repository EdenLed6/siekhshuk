import {familyForSku,skuInfo} from './equivalents.mjs';
import {catalogText} from './catalog-search.mjs';
import {validRange} from './price-ranges.mjs';

function brandRequested(p,query){
  const terms=[p.brand,p.manufacturer,...(skuInfo(p.id)?.terms.slice(2)||[])];
  return terms.some(t=>t&&(' '+query+' ').includes(' '+catalogText(t)+' '));
}

// Only offer automatic selection if the entire reviewed set survived the filters.
// Rows that merely have the same display label still require an exact choice.
export function groupCards(products,flexible=false,query='') {
  const search=catalogText(query);
  const cards=[],positions=new Map();
  const visible=flexible?new Map(products.filter(p=>!p.review).map(p=>[p.id,p])):null;
  const shown=new Set();
  for(const item of products){
    if(item.kind==='weighed'||!item.name){cards.push(item);continue;}
    const family=flexible&&familyForSku(item.id);
    if(family&&family.ids.length>1&&family.ids.every(id=>visible.has(id)&&(!search||!brandRequested(visible.get(id),search)))){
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
  // Display all matching packs together, but keep the approved automatic SKU list immutable.
  if(shown.has('family:blueberries-125g')&&positions.has('אוכמניות 125 גרם')){
    const group=cards.find(c=>c.family?.id==='family:blueberries-125g');
    const [manual]=cards.splice(positions.get('אוכמניות 125 גרם'),1);
    group.choices.push(...(manual.choices||[manual]));
  }
  return cards;
}

export function priceMatches(ceiling,range){
  if(!ceiling)return true;
  const price=range?.channel==='mixed'?range.physicalMin:range?.channel==='physical'?range.minAgorot:null;
  return Number.isSafeInteger(price)&&price>0&&price<=Number(ceiling);
}

export function comparablePack(p){
  return !p.review && p.kind!=='weighed' && !(p.name==='אוכמניות 125 גרם'&&p.size!=='125 גרם');
}

// This is the envelope of all offers, independent of the cheapest SKU chosen per store.
export function combinedRange(choices,lookup,now=new Date()){
  let high,low,asOf,latestAsOf,count=0;
  const channels=new Set();
  for(const p of choices){
    if(!comparablePack(p))continue;
    const r=lookup(p.id);
    if(!validRange(r,now)||r.id!==p.id||r.unit!=='package'||!['physical','online','mixed'].includes(r.channel))continue;
    if(!high||r.maxAgorot>high.maxAgorot)high=r;
    if(!low||r.minAgorot<low.minAgorot)low=r;
    if(!asOf||r.asOf<asOf)asOf=r.asOf;
    if(!latestAsOf||r.latestAsOf>latestAsOf)latestAsOf=r.latestAsOf;
    channels.add(r.channel);
    count++;
  }
  if(!count)return null;
  return {minAgorot:low.minAgorot,maxAgorot:high.maxAgorot,low,high,asOf,latestAsOf,
    count,total:choices.length,channel:channels.size>1?'mixed':low.channel,unit:'package'};
}

export function splitChoices(choices,basket){
  const sections={inBasket:[],current:[],review:[]};
  for(const p of choices){
    const uncertain=p.review||(p.name==='אוכמניות 125 גרם'&&p.size!=='125 גרם');
    sections[basket[p.id]?'inBasket':uncertain?'review':'current'].push(p);
  }
  return sections;
}
