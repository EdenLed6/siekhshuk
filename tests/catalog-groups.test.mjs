import {test} from 'node:test';
import assert from 'node:assert/strict';
import {groupCards, priceMatches, splitChoices} from '../dist/catalog-groups.mjs';
import {indexItem,browseProducts,searchIndexed} from '../dist/catalog-search.mjs';
import data from '../dist/data/assortment.json' with {type:'json'};

const fruit={id:'0012345678905',name:'אוכמניות 125 גרם',size:'125 גרם',brand:'',category:'מוצרים נוספים'};
test('the picker retains every barcode and separates uncertain fields from current packs',()=>{
  const items=[fruit,{...fruit,id:'2',size:'1 יחידות'},{...fruit,id:'3',size:'125 יחידות'},
    {...fruit,id:'4',review:'missing'},{...fruit,id:'5'}];
  const groups=splitChoices(items,{'5':2});
  assert.deepEqual(groups,{inBasket:[items[4]],current:[fruit],review:items.slice(1,4)});
});
test('one title can reveal every blueberry SKU without absorbing other packs or weighed products',()=>{
  const products=[fruit,{...fruit,id:'2',size:'1 יחידות'},{...fruit,id:'3',review:'missing'},
    {...fruit,id:'4',name:'אוכמניות אורגניות 125 גרם'},{...fruit,id:'produce:berry',kind:'weighed'},
    {...fruit,id:'6',name:'משקה אוכמניות 125 גרם'}];
  const cards=groupCards(products);
  assert.equal(cards.length,4);
  assert.deepEqual(cards[0].choices,products.slice(0,3));
  assert.equal(cards[0].choices[0].id,'0012345678905');
  assert.equal(cards[0].choices[2].review,'missing');
});
test('different brand, pack, category and preserved metadata stay separate for ordinary products',()=>{
  const base={...fruit,name:'קרקרים'};
  const all=[base,{...base,id:'2'},{...base,id:'3',brand:'א'},{...base,id:'4',size:'50 גרם'},
    {...base,id:'5',category:'מזווה'},{...base,id:'6',review:'changed'}];
  const cards=groupCards(all);
  assert.equal(cards.length,5);
  assert.deepEqual(cards.flatMap(c=>c.choices||[c]),all);
  assert.deepEqual(groupCards([all[1]]),[all[1]]);
});
test('every saved identity survives folding and barcode lookup stays precise',()=>{
  const list=[...browseProducts(data)].map(indexItem);
  const flat=groupCards(list).flatMap(c=>c.choices||[c]);
  assert.deepEqual(flat.map(p=>p.id).sort(),list.map(p=>p.id).sort());
  const match=list.find(p=>p.name===fruit.name);
  if(match)assert.deepEqual(groupCards(searchIndexed(list,[],match.id)),[match]);
});
test('price ceiling uses positive dated physical estimates only and keeps missing prices visible by default',()=>{
  const range={minAgorot:1000,channel:'physical'};
  assert.ok(priceMatches('',null));
  assert.ok(priceMatches('1000',range));
  for(const r of [null,{...range,minAgorot:0},{...range,minAgorot:1001},{...range,channel:'online'}])
    assert.equal(priceMatches('1000',r),false);
});
