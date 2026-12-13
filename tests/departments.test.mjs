import {test} from 'node:test';
import assert from 'node:assert/strict';
import {browseProducts,indexItem} from '../dist/catalog-search.mjs';
import {departments,classifyProduct} from '../dist/departments.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};
import catalog from '../dist/data/catalog.json' with {type:'json'};
import produce from '../dist/data/produce.json' with {type:'json'};

test('every local item has a reachable bilingual department and shelf',()=>{
  const unique=entries=>{
    assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
    for(const e of entries)assert.ok(e.id&&e.he&&e.en);
  };
  unique(departments);
  const paths=new Set();
  for(const d of departments){
    unique(d.subs);
    for(const sub of d.subs)paths.add(d.id+'/'+sub.id);
  }
  for(const p of [...catalog.products,...produce.products,...browseProducts(assortment)]){
    const {id,sub}=classifyProduct(Object.freeze(indexItem(p)));
    assert.ok(paths.has(id+'/'+sub),p.name);
    if(p.kind==='weighed')assert.ok(['fruit','vegetables'].includes(id),p.name);
  }
});

test('browse staples by title without mistaking an ingredient or a scent for the product',()=>{
  for(const [name,id,sub] of [
    ['חלב טרי 3% מהדרין','dairy','milk'],['חלב עמיד 3%','dairy','milk'],
    ['חלב גוף משזף','care'],['שוקולד חלב','snacks'],['חלב סויה','dairy','plant'],
    ['ביצים 12 יח M','eggs','dozen'],['12ביצי חופש אורגני','eggs','dozen'],
    ['אטריות ביצים','pantry'],['ביצי הפתעה קינדר','snacks'],['סלט ביצים','pantry'],
    ['תפוחי אדמה בתפזורת','vegetables'],['תפוחי עץ בתפזורת','fruit'],
    ['עגבניות מרוסקות 800 גרם','pantry'],['מלפפון במלח','pantry'],
    ['גזר מרוקאי ברוטב פיק','pantry'],['ארלה גבינת שמנת','cheese'],
    ['אצבעות מוצרלה עמק 172גרם','cheese'],['מרכך לשיער יבש','care','hair'],
    ['8פיתות פרו חלבון500 אנגל','bakery','rolls'],['מברשת שיניים רכה','care','teeth'],
    ['אוכמניות 125 גרם','fruit','berries'],['אוכמניות אורגניות 125גרם','fruit','berries'],
    ['אוכמניות קפואות 500','frozen'],['אוכמניות בציפוי שוקולד','snacks'],
    ['יוגורט בטעם אוכמניות','dairy'],['ריבת אוכמניות','pantry'],['מיץ תפוזים','drinks'],
    ['גבינת גאודה פרוסה','cheese'],['סבון בניחוח תות','care'],['חטיף עוף לכלב','pets']
  ]){
    const result=classifyProduct(indexItem({name,category:'מוצרים נוספים'}));
    assert.equal(result.id,id,name);
    if(sub)assert.equal(result.sub,sub,name);
  }
  assert.equal(classifyProduct({}).id,'other');
});
