import assert from 'node:assert/strict';
import test from 'node:test';
import {browseProducts,indexItem,searchIndexed} from '../dist/catalog-search.mjs';
import {groupCards} from '../dist/catalog-groups.mjs';
import {sourceName} from '../dist/source-names.mjs';
import {families} from '../dist/equivalents.mjs';
import {classifyProduct} from '../dist/departments.mjs';
import {orderPrompt} from '../dist/order-prompt.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};
import reviewed from '../scripts/reviewed-equivalents.json' with {type:'json'};

const list=Array.from(browseProducts(assortment),indexItem);
const fixtures=Array.from(browseProducts({rows:[
  ...reviewed.flatMap(g=>g[3].map(m=>m.slice(0,5))),
  ...['7290000051376','7290004120108'].map(id=>[id,'יוגורט דיאט 0% יופלה','יופלה','150 מיליליטר','חלב וביצים']),
  ['7290107280723','סנו ספארק נוזל לכלים','סנו ספארק','700 מיליליטר','לבית ולניקיון']
]}),indexItem);
const find=q=>searchIndexed(fixtures,[],q);
test('one 125 g blueberry card includes manual price extremes without expanding automatic substitution',()=>{
  const pack=families.find(f=>f.id==='family:blueberries-125g');
  const items=fixtures.filter(p=>pack.ids.includes(p.id));
  const other={id:'11111111',name:'אוכמניות 125 גרם',size:'125 גרם'};
  const organic={...other,id:'22222222',name:'אוכמניות אורגניות 125 גרם'};
  const cards=groupCards([other,organic,...items],true);
  assert.equal(cards.length,2);
  const card=cards.find(c=>c.family);
  assert.ok(card.choices.includes(other)&&!card.choices.includes(organic));
  assert.ok(!card.family.ids.includes(other.id));
  assert.equal(groupCards([other],true)[0],other);
});
test('exact copied names, English letters and manufacturer fields stay searchable',()=>{
  const item=indexItem({id:'11111111',name:'11 חיתולי שחיה האגיס L',manufacturer:'The Candy Plus Sweet Factory, s.r.o',fullName:'פריגת MIX תות בננה 1 ליטר'});
  for(const term of [item.name,item.manufacturer,item.fullName])
    assert.equal(searchIndexed([item],[],term)[0],item);
  assert.ok(find('18 ביצים L · מ. לסר').some(p=>p.id==='7290001201602'));
});
test('archived full names disambiguate exact flavors without substituting the other flavors',()=>{
  const yogurt=find('יופלה דיאט אננס').find(p=>p.id==='7290000051376');
  assert.ok(yogurt);
  assert.match(sourceName(yogurt),/אננס/);
  assert.deepEqual(find('יופלה דובדבן').map(p=>p.id),['7290004120108']);
  assert.deepEqual(find('יופלה אננס').map(p=>p.id),['7290000051376']);
  assert.equal(sourceName({...yogurt,size:'1 ק"ג'}),'');
  assert.equal(sourceName({...yogurt,review:'changed'}),'');
  assert.ok(find('סנו ספארק לימון').some(p=>p.id==='7290107280723'));
});
test('flexible cards preserve each SKU and never expand filtered sets',()=>{
  const cards=groupCards(list,true);
  assert.deepEqual(cards.flatMap(c=>c.choices||[c]).map(p=>p.id).sort(),list.map(p=>p.id).sort());
  for(const f of families){
    const rows=list.filter(p=>f.ids.includes(p.id));
    if(rows.length!==f.ids.length||rows.some(p=>p.review))continue;
    assert.equal(new Set(rows.map(p=>classifyProduct(p))).size,1,f.id);
    assert.equal(groupCards(rows,true)[0].family.id,f.id);
    assert.ok(!groupCards(rows.slice(1),true).some(c=>c.family));
    assert.ok(!groupCards(rows,false).some(c=>c.family));
  }
});
test('a manufacturer and an egg grade find the individual pack without expanding XL or litres',()=>{
  for(const q of ['ביצים L מלסר','מ.לסר L ביצי משק','ביצים L מ לסר 12','eggs L Leser','12ביצי משק טריות L לסר']){
    const hits=find(q);
    assert.equal(hits[0]?.id,'7290001201589',q);
    assert.ok(!hits.some(p=>/XL/i.test(p.name)));
    assert.ok(!groupCards(hits,true).some(c=>c.family));
  }
  assert.equal(find('07290001201589').length,1);
  const milk=indexItem({id:'milk',name:'חלב טרי',size:'1 ליטר',category:'חלב וביצים'});
  assert.equal(searchIndexed([milk],[],'ביצים L').length,0);
  assert.equal(searchIndexed([milk],[],'חלב 1 L').length,1);
});

test('a flexible item uses the chosen SKU in the order, an exact line stays exact',()=>{
  const id='family:eggs-l-12', sku='723098308338',exact='7290001201589';
  const prompt=orderPrompt({orderUrl:'https://example.org',selectedSkus:{[id]:sku},prices:{[id]:1200,[exact]:1450}},'',{[id]:2,[exact]:1},k=>fixtures.find(p=>p.id===k));
  assert.ok(prompt.includes(sku)&&prompt.includes(exact)&&prompt.includes('12.00')&&!prompt.includes(id));
});

