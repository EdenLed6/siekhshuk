import {test} from 'node:test';
import assert from 'node:assert/strict';
import {displayName,sourceQuery} from '../dist/english-data.mjs';
import {indexItem,searchIndexed} from '../dist/catalog-search.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};
import {browseProducts} from '../dist/catalog-search.mjs';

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
