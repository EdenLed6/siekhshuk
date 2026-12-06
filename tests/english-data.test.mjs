import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {displayCity,displayName,sourceQuery} from '../dist/english-data.mjs';
import {indexItem,searchIndexed,facetCounts} from '../dist/catalog-search.mjs';
import {canonicalCity,canonicalStreet,registeredAnchor,searchPlaces} from '../dist/location.mjs';
import {catalogAPI} from '../server/catalog.mjs';

const dist=new URL('../dist/',import.meta.url);
const data=async file=>JSON.parse(await readFile(new URL('data/'+file+'.json',dist),'utf8'));

test('Featured products, packaged brands, package quantities and all fresh produce have English labels',async()=>{
  const featured=(await data('catalog')).products;
  const fresh=(await data('produce')).products;
  for(const p of [...featured,...fresh]){
    for(const value of [p.name,p.brand,p.size,p.category].filter(Boolean)){
      assert.doesNotMatch(displayName(value),/[א-ת]/);
    }
    assert.equal(displayName(p.id),p.id);
  }
  assert.match(displayName(featured.find(p=>p.name.includes('חלב טרי')).name),/Fresh milk 3%/i);
  assert.equal(displayName('שופרסל'),'Shufersal');
  assert.match(displayName('250 מיליליטר'),/^250 ml$/i);
  assert.equal(displayName('קוקה קולה'),'Coca-Cola');
  assert.equal(displayName('036000291452'),'036000291452');
});

test('English ingredient, juice and leading-zero barcode searches resolve to their Hebrew SKU records',async()=>{
  const fresh=(await data('produce')).products;
  const packaged=[
    {id:'036000291452',name:'מיץ תפוזים סחוט',category:'משקאות'},
    {id:'7290000000013',name:'שוקולד תפוז',category:'חטיפים ומתוקים'},
    {id:'7290000000020',name:'חלב טרי 3% מהדרין',category:'חלב וביצים'}
  ];
  const records=[...fresh,...packaged].map(indexItem);
  const search=q=>searchIndexed(records,[],q);
  const all=search('orange');
  assert.equal(all[0].id,'produce:orange');
  assert.deepEqual(all.map(p=>p.id),search('תפוז').map(p=>p.id));
  const facets=facetCounts(all);
  assert.ok(facets.fresh>0 && facets.drinks===1 && facets.other===1);
  assert.deepEqual(search('orange juice').map(p=>p.id),[packaged[0].id]);
  assert.deepEqual(search('36000291452').map(p=>p.id),[packaged[0].id]);
  assert.equal(search('milk').length,1);
  assert.equal(sourceQuery('036000291452'),'036000291452');
});

test('All displayed town suggestions round-trip to their exact Hebrew source and rural anchors',async()=>{
  const names=(await data('places/index')).localityNames;
  assert.ok(names.length>1200);
  for(const he of names){
    const english=displayCity(he);
    assert.doesNotMatch(english,/[א-ת]/);
    assert.equal(canonicalCity(english),he,english);
  }
  const index=await data('places/settlements');
  for(const [en,he] of [['Netiv HaAsara','נתיב העשרה'],['Gan HaDarom','גן הדרום'],['Ben Ami','בן עמי'],['Haifa','חיפה'],['Beer Sheva','באר שבע'],['Tel Aviv','תל אביב -יפו']]){
    assert.equal(canonicalCity(en),he);
    assert.deepEqual(registeredAnchor(index,en),registeredAnchor(index,he));
    assert.ok(registeredAnchor(index,en));
  }
  assert.equal(displayCity('צוחר'),'Tzohar');
  assert.equal(displayCity('זוהר'),'Zohar');
});

test('English address and neighborhood lookup preserve exact registered names and house numbers',async t=>{
  t.mock.method(globalThis,'fetch',async path=>new Response(await readFile(new URL('.'+path,dist))));
  const input={kind:'address',city:'Tel Aviv',query:'Marmorek Street',number:'10'};
  const english=await searchPlaces(input);
  const hebrew=await searchPlaces({...input,city:'תל אביב',query:'מרמורק'});
  assert.ok(english.some(p=>p.label==='מרמורק 10'));
  assert.deepEqual(english,hebrew);
  assert.deepEqual(await searchPlaces({...input,number:'989898'}),[]);
  assert.equal(await canonicalStreet('Marmorek Street','Tel Aviv'),'מרמורק');
  assert.deepEqual(await searchPlaces({...input,city:'תל אביב',query:'רחוב מרמורק'}),hebrew);
  assert.equal(await canonicalStreet('רחוב מרמורק','תל אביב'),'מרמורק');
  const neighborhoods=await searchPlaces({kind:'neighborhood',city:'Tel Aviv',query:'Florentin'});
  assert.ok(neighborhoods.some(p=>p.label==='פלורנטין'));
});

test('National English catalog queries are translated upstream without altering raw products',async()=>{
  const request=new Request('https://example.test/api/products?q=orange%20juice');
  let upstream;
  const result=await catalogAPI(request,async url=>{
    upstream=url.searchParams.get('q');
    return Response.json({items:[{item_type:'1',is_weighted:'0',item_name:'מיץ תפוזים בבקבוק',item_code:'036000291452'}]});
  });
  assert.equal(upstream,'מיץ תפוזים');
  const [item]=(await result.json()).products;
  assert.equal(item.id,'036000291452');
  assert.equal(item.name,'מיץ תפוזים בבקבוק');
});
