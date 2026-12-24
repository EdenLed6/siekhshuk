import {test} from 'node:test';
import assert from 'node:assert/strict';
import {displayName,sourceQuery} from '../dist/english-data.mjs';
import {browseProducts,indexItem,searchIndexed,searchSuggestion} from '../dist/catalog-search.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};

test('a spelling suggestion requires matching eggs, leaves the query alone and retains the exact grade',()=>{
  const records=Array.from(browseProducts(assortment)).filter(p=>p.id==='7290001201589').map(indexItem);
  assert.deepEqual(searchIndexed(records,[],'Malsar eggs L'),[]);
  assert.equal(searchSuggestion('Malsar eggs L',records),'Leser eggs L');
  assert.equal(searchSuggestion('eggs L MALSAR',records),'eggs L Leser');
  for(const term of ['Malsar eggs XL','Malsar milk','NotMalsar eggs L','7290001201589','Malsar eggs L 7290001201589']){
    assert.equal(searchSuggestion(term,records),'',term);
  }
  assert.equal(searchSuggestion('Malsar eggs L',[]),'');
  assert.deepEqual(searchIndexed(records,[],'Leser eggs L').map(p=>p.id),['7290001201589']);
});

test('English milk names retain pack, grade and exact barcode, including carton searches',()=>{
  const records=[
    ['7290010945306','חלב 3% בקרטון 2 ליטר','טרה','2 ליטר'],
    ['7290102398065','חלב 3% בקרטון מהדרין 2ל','','2 ליטר'],
    ['7290019635741','החלב החדש 3% 750מ רימילק','','750 מיליליטר']
  ].map(([id,name,brand,size])=>indexItem({id,name,brand,size}));
  assert.equal(displayName(records[0].name),'Milk 3% Carton 2 L');
  assert.equal(displayName(records[1].name),'Milk 3% Carton Mehadrin 2 L');
  assert.equal(displayName(records[2].name),'Remilk The New Milk 3%');
  assert.equal(displayName(records[2].size),'750 ml');
  assert.equal(displayName(records[0].brand),'Tara');
  assert.equal(sourceQuery('carton'),'פאקט');
  assert.equal(sourceQuery('milk carton'),'חלב קרטון');
  assert.deepEqual(searchIndexed(records,[],'milk carton 3%').map(p=>p.id).sort(),['7290010945306','7290102398065']);
  assert.deepEqual(searchIndexed(records,[],'Remilk').map(p=>p.id),['7290019635741']);
  assert.deepEqual(searchIndexed(records,[],'7290102398065').map(p=>p.id),['7290102398065']);
});

test('pantry labels and search preserve the source barcode, size and dietary claim',()=>{
  const records=[
    ['7290017389028','אננס מיובש ללא סוכר 160ג','Sugar-free dried pineapple 160 g','dried pineapple'],
    ['7290018724132','אבקת אפיה ללא גלוטן 150','Gluten-free baking powder 150','baking powder'],
  ];
  const items=records.map(([id,name])=>indexItem({id,name,category:'מזווה'}));
  for(const [id,name,label,query] of records){
    assert.equal(displayName(name),label);
    assert.equal(displayName(id),id);
    assert.deepEqual(searchIndexed(items,[],query).map(p=>p.id),[id]);
  }
  assert.equal(sourceQuery('dried pineapple'),'אננס מיובש');
  const both=[...items,indexItem({id:'1111111111111',name:'אבקת אפייה 10*10 גרם'})];
  for(const query of ['baking powder','אבקת אפיה','אבקת אפייה']){
    assert.deepEqual(searchIndexed(both,[],query).map(p=>p.id).sort(),['1111111111111','7290018724132']);
  }
  assert.equal(both.at(-1).name,'אבקת אפייה 10*10 גרם');
  assert.equal(displayName('אננס מיובש ללא תוספת סוכר'),'Dried pineapple with no added sugar');
  assert.equal(displayName('אבקת אפייה 10*10 גרם'),'Baking powder 10 * 10 g');
  assert.equal(displayName('משקה חלב נטול לקטוז 2%'),'Drink Milk Lactose-free 2%');
  assert.equal(displayName('אטריות ביצים דקות'),'Thin egg noodles');
  assert.equal(displayName('מנגו מיובש בהקפאה 50 גרם'),'Freeze-dried mango 50 g');
});

test('common product phrases are translated in the saved assortment',()=>{
  const groups=[
    [/אבקת אפי+ה/,/baking powder/i],
    [/ממרח עגבניות מיובשות/,/dried tomato spread/i],
    [/שמן חמניות/,/sunflower oil/i],
    [/איטריות/,/noodles/i],
  ];
  const labels=new Set([...assortment.rows.map(row=>row[1]),...Array.from(browseProducts(assortment),p=>p.name)]);
  for(const [term,expected] of groups){
    const names=[...labels].filter(name=>term.test(name));
    assert.ok(names.length,term.source);
    for(const name of names)assert.match(displayName(name),expected,name);
  }
});
