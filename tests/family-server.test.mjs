import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validBasketItem} from '../server/basket-items.mjs';
import {familyById} from '../dist/equivalents.mjs';
import {bestTwoStores} from '../dist/split.mjs';
import {branchById} from '../server/nearby.mjs';
import books from '../server/retailer-pricebooks.json' with {type:'json'};

const family='family:eggs-l-12';
const [a,b]=familyById(family).ids;
const bare=id=>id.replace(/^0+(?=\d)/,'');
// Index both fixture products before the API builds its branch lookup. Real
// pricebook contents may change on any nightly refresh.
const length=books.codes.length;
for(const sku of [a,b]) if(!books.codes.includes(bare(sku))) books.codes.push(bare(sku));
const indexes=[a,b].map(sku=>books.codes.indexOf(bare(sku)));
const {api,onlineBasket}=await import('../server/api.mjs');
books.codes.length=length;
const city='Example City';
const venue=id=>({chain:'demo',sub_chain_id:'1',store_id:id,store_type:'1',store_name:id,
  chain_name:'Demo',city_name:city,address:'Main 4'});
const price=(id,sku,amount,overrides={})=>({...venue(id),item_code_bare:bare(sku),is_current:true,
  is_weighted:'0',item_status:'1',item_price:amount,as_of:'2026-12-10',...overrides});
const request=(items,headers={})=>new Request('https://local.example/api/basket',{
  method:'POST',body:JSON.stringify({city,items}),headers
});
const source={chainId:'demo',subChainId:'1',storeId:'A',cities:[city],name:'Demo',chain:'Demo'};

test('only registered families can be saved and compared',async()=>{
  assert.ok(validBasketItem(family,999));
  assert.ok(!validBasketItem(family,1000));
  for(const id of ['family:unlisted','family:'+a,'constructor','__proto__']){
    assert.ok(!validBasketItem(id,1));
    assert.equal((await api(request({[id]:1}),assert.fail)).status,400);
  }
});

test('each branch chooses its own lowest accepted SKU and keeps explicit quantities independent',async()=>{
  const queries=[];
  const response=await api(request({[family]:3,[a]:2}),async url=>{
    if(url.pathname.endsWith('/stores')) return Response.json({stores:['A','B','C'].map(venue)});
    queries.push(url.searchParams.get('item_code').split(','));
    return Response.json({rows:[
      price('A',a,8),price('A',b,5),price('A','7290000066318',1),
      price('B',b,1,{item_status:'0'}),price('B',a,7),
      price('C',a,1),price('C',a,2),price('C',b,6)
    ]});
  });
  assert.equal(response.status,200);
  assert.equal(queries.length,1);
  assert.deepEqual(queries[0].sort(),familyById(family).ids.map(bare).sort());
  const {results}=await response.json();
  const [x,y,z]=results;
  assert.equal(x.totalAgorot,3100);
  assert.deepEqual(x.store.prices,{[family]:500,[a]:800});
  assert.deepEqual(x.store.selectedSkus,{[family]:b});
  assert.equal(y.totalAgorot,3500);
  assert.equal(y.store.selectedSkus[family],a);
  assert.equal(z.totalAgorot,1800);
  assert.deepEqual(z.missing,[a]);
  assert.equal(z.store.selectedSkus[family],b);
  const split=bestTwoStores(results.map(r=>r.store),{[family]:3,[a]:2});
  assert.equal(split.totalAgorot,2900);
  assert.equal(split.stops.find(stop=>stop.lines.some(line=>line.id===family)).store.selectedSkus[family],b);
});

test('an unpriced group remains missing when other products have prices',async()=>{
  const other='7290000066318';
  const response=await onlineBasket(city,{[family]:1,[other]:2},async()=>Response.json({rows:[
    price('A',a,0),price('A',b,1,{is_current:false}),price('A',other,7)
  ]}),{stores:[source]});
  const {results:[row]}=await response.json();
  assert.deepEqual(row.missing,[family]);
  assert.equal(row.store.selectedSkus,undefined);
  assert.deepEqual(row.store.prices,{[other]:700});
});

test('a saved family survives catalog changes and uses only remaining reviewed SKUs',async t=>{
  const group=familyById(family), original=group.ids;
  t.after(()=>{group.ids=original;});
  const other='7290000066318';
  const stores=[{...source,asOf:'2026-12-08',prices:{[a]:200,[b]:850,[other]:315}}];
  const compare=async()=>{
    assert.ok(validBasketItem(family,2));
    const response=await onlineBasket(city,{[family]:2,[other]:1},assert.fail,{stores},null,Date.now(),true);
    return (await response.json()).results[0];
  };
  group.ids=[b];
  const single=await compare();
  assert.equal(single.totalAgorot,2015);
  assert.equal(single.store.selectedSkus[family],b);
  group.ids=[];
  const empty=await compare();
  assert.deepEqual(empty.missing,[family]);
  assert.equal(empty.totalAgorot,315);
  assert.equal(empty.store.selectedSkus,undefined);
});

test('online live prices project the winning date and exclude invalid or unrequested rows',async()=>{
  const fetcher=async()=>Response.json({rows:[
    price('A',a,12,{as_of:'2026-12-01'}),price('A',b,10),
    price('A',b,1,{is_weighted:'1'}),price('A','7290000066318',1)
  ]});
  const response=await onlineBasket(city,{[family]:4},fetcher,{stores:[source]});
  const {results:[row],asOf}=await response.json();
  assert.equal(row.totalAgorot,4000);
  assert.deepEqual(row.store.prices,{[family]:1000});
  assert.deepEqual(row.store.priceSourceCodes,{[family]:b});
  assert.deepEqual(row.store.priceDates,{[family]:'2026-12-10'});
  assert.equal(asOf,'2026-12-10');
});

test('snapshot comparison resolves ties consistently and preserves checkout evidence without network',async()=>{
  const stores=[
    {...source,asOf:'2026-12-08',prices:{[b]:700,[a]:700}},
    {...source,storeId:'B',asOf:'2026-12-06',pricebookScope:'checkout-snapshot',collectionPermission:'approved',
      prices:{[bare(a)]:1000,[bare(b)]:950},priceSourceUrls:{[bare(a)]:'https://example.org/A',[bare(b)]:'https://example.org/B'}}
  ];
  let calls=0;
  const response=await onlineBasket(city,{[family]:2},()=>{calls++;assert.fail();},{stores},null,Date.parse('2026-12-11'),true);
  const {results:[x,y],dataMode}=await response.json();
  assert.equal(calls,0);
  assert.equal(dataMode,'snapshot');
  assert.equal(x.store.selectedSkus[family],[a,b].sort()[0]);
  assert.equal(x.totalAgorot,1400);
  assert.equal(y.totalAgorot,1900);
  assert.deepEqual(y.store.priceSourceUrls,{[family]:'https://example.org/B'});
  assert.deepEqual(y.store.priceDates,{[family]:'2026-12-06'});
});

test('physical saved prices retain the chosen branch book and SKU',async t=>{
  const id='fixture|1|55';
  branchById.set(id,{id,city,status:'physical',address:'Main 5',chainId:'fixture',storeId:'55'});
  const prices=[[indexes[0],0],[indexes[1],855]].sort(([i],[j])=>i-j).flat();
  books.stores[id]={prices,sourceUrl:'https://example.org/book',
    file:'book.xml',asOf:'2026-12-05'};
  t.after(()=>{branchById.delete(id);delete books.stores[id];});
  let calls=0;
  const response=await api(request({[family]:2},{'X-Price-Mode':'snapshot'}),()=>{calls++;assert.fail();});
  const {results:[row]}=await response.json();
  assert.equal(calls,0);
  assert.equal(row.totalAgorot,1710);
  assert.deepEqual(row.store.selectedSkus,{[family]:b});
  assert.deepEqual(row.store.priceModes,{[family]:'snapshot'});
  assert.deepEqual(row.store.priceSourceUrls,{[family]:'https://example.org/book'});
  assert.equal(row.store.retailerFilename,'book.xml');
});
