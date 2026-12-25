import {test} from 'node:test';
import assert from 'node:assert/strict';
import {displayName,sourceQuery} from '../dist/english-data.mjs';
import {browseProducts,indexItem,searchIndexed,searchSuggestion} from '../dist/catalog-search.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};
import {catalogAPI} from '../server/catalog.mjs';

test('Leser egg searches use the supplier spelling and share a single lookup',async()=>{
  const queries=[];
  const fetcher=async url=>{
    const q=new URL(url).searchParams.get('q');
    queries.push(q);
    return Response.json({items:q==='ביצים l לסר'?
      [{item_code:'7290001201589',item_name:'לסר ביצים L גדול 12',is_weighted:0,item_type:1}]:[]});
  };
  for(const q of ['eggs L Leser','ביצים L מלסר','ביצים L לסר','ביצים L מ. לסר','eggs large Leser']){
    const r=await catalogAPI(new Request('https://example.org/api/products',{method:'POST',body:JSON.stringify({q})}),fetcher);
    assert.equal(r.status,200);
    assert.equal(r.headers.get('cache-control'),'no-store');
    assert.deepEqual((await r.json()).products.map(p=>p.id),['7290001201589'],q);
  }
  assert.deepEqual(queries,['ביצים l לסר']);
  assert.equal(sourceQuery('Leser eggs XL'),'לסר ביצים xl');
  assert.equal(sourceQuery('ביצים מלסר'),'ביצים לסר');
  assert.equal(sourceQuery('eggs medium Leser'),'ביצים m לסר');
  assert.equal(sourceQuery('ביצים מלסרים'),'ביצים מלסרים');
  assert.equal(sourceQuery('מלסר'),'מלסר');
});

test('singular berry searches use the same source and pack filters as plural searches',()=>{
  const records=[
    ['1230000292009','אוכמניות 125 גרם'],['10000002','אוכמניות 200 גרם'],
    ['10000003','פטל 125 גרם'],['10000004','חמוציות 125 גרם']
  ].map(([id,name])=>indexItem({id,name}));
  for(const [fruit,source,id] of [['blueberry','אוכמניות','1230000292009'],['raspberry','פטל','10000003'],['cranberry','חמוציות','10000004']]){
    assert.equal(sourceQuery(fruit+' 125'),source+' 125');
    for(const name of [fruit,fruit.slice(0,-1)+'ies',source]){
      assert.deepEqual(searchIndexed(records,[],name+' 125').map(p=>p.id),[id]);
    }
  }
});

test('English egg grades distinguish L and XL while milk still uses litres',()=>{
  const ids=['7290001201572','7290001201589','7290001201596'];
  const records=Array.from(browseProducts(assortment)).filter(p=>ids.includes(p.id)).map(indexItem);
  for(const [grade,id] of [['extra large',ids[0]],['extra-large',ids[0]],['large',ids[1]],['medium',ids[2]],['L',ids[1]],['M',ids[2]]]){
    assert.deepEqual(searchIndexed(records,[],grade+' eggs').map(p=>p.id),[id],grade);
  }
  assert.equal(sourceQuery('eggs L'),'ביצים l');
  assert.equal(sourceQuery('eggs M'),'ביצים m');
  assert.equal(sourceQuery('milk 1 L'),'חלב 1 ליטר');
  assert.equal(sourceQuery('7290001201589'),'7290001201589');
  assert.equal(displayName('12 ביצי משק טריות L לסר'),'Leser fresh farm eggs (L), 12 pack');
  assert.equal(displayName('ביצים אומגה3 12יחידות L'),'Eggs Omega 3 12 units L');
  assert.equal(displayName('טבעונית'),'Vegan');
  assert.equal(displayName('טבעוניות'),'Vegan');
});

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
