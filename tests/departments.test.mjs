import {test} from 'node:test';
import assert from 'node:assert/strict';
import {browseProducts,indexItem} from '../dist/catalog-search.mjs';
import {departments,classifyProduct} from '../dist/departments.mjs';
import {departmentArt} from '../dist/department-art.mjs';
import {reviewedShelf} from '../dist/reviewed-shelves.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};
import catalog from '../dist/data/catalog.json' with {type:'json'};
import produce from '../dist/data/produce.json' with {type:'json'};

test('every local item has a reachable bilingual department and shelf',()=>{
  const unique=entries=>{
    assert.equal(new Set(entries.map(e=>e.id)).size,entries.length);
    for(const e of entries)assert.ok(e.id&&e.he&&e.en);
  };
  unique(departments);
  assert.equal(new Set(departments.map(d=>departmentArt(d.id))).size,departments.length);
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

test('the reviewed catalog is reachable with distinct filters for unidentified, smoking and service listings',()=>{
  const cases=[
    ['7290000074245','קרם קרקר 250 גרם','אסם תעשיות מזון בע"מ','250 גרם','snacks/salty'],
    ['7290113453739','דובי מוברק שקית 500','','500 גרם','snacks/sweet'],
    ['7638900431797','סוללות מקס אלקליין פ','','12 גרם','electronics/power'],
    ['7290116514024','עקביות בנות חמישייה','','1 יחידות','fashion/socks'],
    ['7290000302126','אירופה פקט','דובק בע"מ','1 יחידות','other/smoking']
  ];
  for(const [id,name,brand,size,path] of cases){
    const item=Object.freeze(indexItem({id,name,brand,size,category:'מוצרים נוספים'}));
    const result=classifyProduct(item);
    assert.equal(result.id+'/'+result.sub,path,name);
    assert.equal(reviewedShelf({...item,review:'missing'}),'');
  }
  const other=departments.find(d=>d.id==='other');
  assert.deepEqual(other.subs.map(s=>s.id),['smoking','services','more']);
  assert.deepEqual(classifyProduct({id:'4067892595980',name:'אדידס יבואן רשמי',brand:'',size:'1 קילוגרם'}),{id:'other',sub:'more'});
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
