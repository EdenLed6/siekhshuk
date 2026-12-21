import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {browseProducts,indexItem,searchIndexed,productFacet,facetCounts,skuIdentity} from '../dist/catalog-search.mjs';
const load=path=>JSON.parse(readFileSync(new URL('../'+path,import.meta.url)));
const fresh=load('dist/data/produce.json').products;
const assortment=load('dist/data/assortment.json');
const all=[...fresh,...browseProducts(assortment)].map(indexItem);
const aliases=load('server/produce-aliases.json');
const {stores,freshness}=load('server/produce-observations.json');

test('Fresh orange ranks first in singular and plural searches, with distinct fresh, drinks and other facets',()=>{
  for(const q of ['תפוז','תפוזים']){
    const results=searchIndexed(all,[],q);
    assert.equal(results[0].id,'produce:orange');
    assert.equal(results[0].unit,'kg');
    const n=facetCounts(results);
    assert.ok(n.fresh>=3 && n.drinks>=5 && n.other>=5);
    assert.ok(results.every(p=>!(p.name.includes('תפוזינה') && /ענבים|תות בננה/.test(p.name))));
    assert.ok(results.filter(p=>productFacet(p)==='fresh').every(p=>!/(?:משקה|מיץ|שוקולד|קונפיטורה)/.test(p.name)));
  }
  const incomingBottle={id:'7290000000001',name:'קריסטל מוגז תפוזים 2 ליטר פיקדון',category:'פירות וירקות',brand:'קריסטל',size:'2 ליטר'};
  const merged=searchIndexed(all,[incomingBottle],'תפוז');
  const crystal=merged.find(p=>p.id===incomingBottle.id);
  assert.ok(crystal);assert.equal(productFacet(crystal),'drinks');assert.equal(crystal.category,'משקאות');
  const juices=searchIndexed(all,[],'מיץ תפוזים');
  assert.ok(juices.length>=5);
  assert.ok(juices.slice(0,5).every(p=>productFacet(p)==='drinks'));
  assert.ok(juices.every(p=>p.kind!=='weighed'));
  assert.ok(searchIndexed(all,[],'תפוזינה').some(p=>p.name.includes('ענבים')));
  assert.equal(searchIndexed(all,[],'לימון')[0].id,'produce:lemon');
  const apples=searchIndexed(all,[],'תפוח');
  assert.ok(!apples.some(p=>p.id==='produce:potato'));
  assert.ok(apples.filter(p=>productFacet(p)==='fresh').every(p=>!/סיידר|רסק|סמוזי|גמדים|אלוורה/.test(p.name)));
  const cucumbers=searchIndexed(all,[],'מלפפון');
  assert.ok(cucumbers.filter(p=>productFacet(p)==='fresh').every(p=>!/במלח|בחומץ|ניקוי/.test(p.name)));
});
test('Every weighed observation is branch-scoped and traces to an exact named and weighed chain item',()=>{
  assert.ok(new Set(fresh.map(p=>p.id)).size>=10);
  assert.ok(validateProduce(aliases,stores,fresh)>500);
});
function validateProduce(aliases,stores,products){
  const known=new Set(products.map(p=>p.id));
  const owner=new Map();
  for(const [key,chains] of Object.entries(aliases)){
    assert.ok(known.has(key),key);
    for(const [chain,codes] of Object.entries(chains)){
      assert.ok(chain&&Array.isArray(codes),key);
      for(const code of codes){
        assert.equal(typeof code,'string');
        assert.match(code,/^(0|[1-9]\d*)$/);
        const pair=chain+'|'+code;
        assert.ok(!owner.has(pair),'ambiguous code '+pair+' '+owner.get(pair)+' '+key);
        owner.set(pair,key);
      }
    }
  }
  for(const p of products){
    assert.equal(p.kind,'weighed');assert.equal(p.unit,'kg');assert.ok(p.id.startsWith('produce:'));
    assert.ok(Object.keys(aliases[p.id]).length>0);
  }
  assert.equal(freshness.days,30);
  assert.equal((Date.parse(freshness.through)-Date.parse(freshness.from))/86400000,29);
  let oranges=0;
  for(const [id,items] of Object.entries(stores)){
    const [chain,sub,store]=id.split('|');assert.ok(chain && sub && store && id===[chain,sub,store].join('|'));
    for(const [key,observation] of Object.entries(items)){
      assert.ok(known.has(key));assert.ok(aliases[key][chain]?.includes(observation.code),id+' '+key);
      assert.equal(owner.get(chain+'|'+observation.code),key,id+' '+key);
      assert.ok(Number.isInteger(observation.agorot) && observation.agorot>0);
      assert.ok(observation.date>=freshness.from && observation.date<=freshness.through);
      assert.match(observation.sourceUrl,/^https:\/\//);assert.match(observation.date,/^\d{4}-\d\d-\d\d/);
      const url=new URL(observation.sourceUrl);
      if(url.hostname==='www.over.org.il'){
        const expected={chain,sub_chain_id:sub,store_id:store,item_code:observation.code,date:observation.date};
        for(const [field,value] of Object.entries(expected)){
          assert.deepEqual(url.searchParams.getAll(field),[value],'source mismatch '+id+' '+key+' '+field);
        }
      }
      if(key==='produce:orange')oranges++;
    }
  }
  return oranges;
}
test('a retired chain code may disappear only with its observations, without weakening branch evidence',()=>{
  const key='produce:orange',chain='cerberus:ramilevi';
  const mapping={[key]:{[chain]:['7290000000122']},'produce:lemon':{[chain]:['50']}};
  const products=Object.keys(mapping).map(id=>({id,kind:'weighed',unit:'kg'}));
  const check=rows=>validateProduce(mapping,rows,products);
  const source='https://www.over.org.il/api/prices/table/prices_market?chain=cerberus%3Aramilevi&sub_chain_id=1&store_id=39&item_code=122&date='+freshness.through;
  const stale={agorot:500,date:freshness.through,code:'122',sourceUrl:source};
  const current={...stale,code:'7290000000122',sourceUrl:source.replace('item_code=122','item_code=7290000000122')};
  assert.equal(check({[chain+'|1|39']:{[key]:current}}),1);
  assert.throws(()=>check({[chain+'|1|39']:{[key]:stale}}),/ramilevi.*produce:orange/);
  mapping[key][chain].push('122');
  assert.throws(()=>check({[chain+'|1|40']:{[key]:stale}}),/source mismatch/);
  mapping['produce:lemon'][chain].push('122');
  assert.throws(()=>check({}),/ambiguous code/);
});
test('Every loose product uses an attributed local photo or an explicit unavailable state',()=>{
  const images=load('dist/data/produce-photo-provenance.json');
  for(const p of fresh){
    const record=images[p.id];
    if(record){
      assert.equal(p.image,record.localPath);assert.equal(p.imageCaption,record.caption);assert.ok(p.imageCaption);
      assert.notEqual(p.imageStatus,'unavailable');
      assert.ok(readFileSync(new URL('../dist'+p.image,import.meta.url)).byteLength>700);
    }else{
      assert.equal(p.imageStatus,'unavailable',p.id);
      assert.equal(p.image,undefined);assert.equal(p.imageCaption,undefined);
    }
  }
});
test('Exact featured barcode retains the Osem label across source aliases and zero-padded codes',async()=>{
  const {catalogAPI}=await import('../server/catalog.mjs');
  const sku='7290000060880',q='0'+sku;
  const url='https://catalog.example/api/products?'+new URLSearchParams({q});
  const response=await catalogAPI(new Request(url),async()=>Response.json({items:[{item_code:q,names:['פסטה ספגטי מס 8 אסם 500ג'],manufacturer:'פסטה זארה',is_weighted:'0',quantity:500,unit_qty:'גרם'}]}));
  const result=(await response.json()).products;
  assert.equal(result[0]?.name,'ספגטי');assert.equal(result[0]?.brand,'אסם');assert.equal(result[0]?.id,sku);
  assert.ok(result[0].searchTerms.includes('פסטה ספגטי מס 8 אסם 500ג'));
  const raw=assortment.rows.find(r=>skuIdentity(r[0])===sku);
  if(raw)assert.equal(raw[2],'אסם');
  const shopper=searchIndexed(all,[],sku);
  assert.equal(shopper.length,1);
  assert.equal(shopper[0].brand,'אסם');
  if(!raw)assert.equal(shopper[0].review,'missing');
});
