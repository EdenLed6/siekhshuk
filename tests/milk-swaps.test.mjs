import test from 'node:test';
import assert from 'node:assert/strict';
import * as choices from '../dist/equivalents.mjs';
import {auditEquivalents} from '../scripts/equivalence-audit.mjs';
import {groupCards} from '../dist/catalog-groups.mjs';
import {browseProducts,indexItem,searchIndexed} from '../dist/catalog-search.mjs';
import {validBasketItem} from '../server/basket-items.mjs';
import {api,onlineBasket} from '../server/api.mjs';
import reviewed from '../scripts/reviewed-equivalents.json' with {type:'json'};

const yotvata='7290000042411',tnuva='7290004131074',tara2='7290010945306',tnuva2='7290116936291';
const line='swap:'+yotvata+':milk-regular-3-1l';
const rows=reviewed.flatMap(group=>group[3].map(entry=>entry.slice(0,5)));
test('milk is exact by default; opted-in Yotvata permits the Mehadrin carton, never the reverse',()=>{
  assert.equal(choices.swapKey(yotvata),line);
  assert.equal(choices.swapKey(tnuva),null);
  assert.deepEqual(choices.familyById(line).ids,[yotvata,tnuva]);
  for(const id of [tara2,tnuva2])assert.deepEqual(choices.familyById(choices.swapKey(id)).ids,[tara2,tnuva2]);
  for(const id of ['family:milk-regular-3-1l','family:milk-regular-3-2l','swap:'+tnuva+':milk-regular-3-1l',
    'swap:'+yotvata+':milk-regular-3-2l','swap:7290106728127:milk-regular-3-1l']){
    assert.equal(validBasketItem(id,1),false);
  }
  const exact={[yotvata]:2,[tnuva]:3,[tnuva2]:1},allowed=new Set([yotvata,tnuva2]);
  const saved=choices.packSwaps(exact,allowed);
  assert.ok(Object.keys(saved).every(id=>validBasketItem(id,saved[id])));
  assert.deepEqual(choices.unpackSwaps(saved),{items:exact,allowed});
  assert.deepEqual(choices.packSwaps(exact,new Set()),exact);
});
test('milk searches retain individual packs and brand aliases even when all four are available',()=>{
  const products=Array.from(browseProducts({rows}),indexItem).filter(p=>[yotvata,tnuva,tara2,tnuva2].includes(p.id));
  assert.equal(products.length,4);
  assert.deepEqual(groupCards(products,true),products);
  for(const term of ['חלב יוטבטה','חלב יטבתה','Yotvata milk','חלב יוטבתה']){
    assert.deepEqual(searchIndexed(products,[],term).map(p=>p.id),[yotvata],term);
  }
  assert.match(choices.skuInfo(tnuva).he,/מהדרין/);
  assert.match(choices.skuInfo(yotvata).en,/bottle/i);
});
test('milk opt-in never includes another size or synthetic price and preserves a separate exact line',async()=>{
  const city='Example';
  const store={chainId:'test',subChainId:'1',storeId:'A',cities:[city],name:'A',chain:'Test',asOf:'2026-12-08',
    prices:{[yotvata]:720,[tnuva]:690,[tara2]:1}};
  const request=async items=>(await (await onlineBasket(city,items,assert.fail,{stores:[store]},null,Date.now(),true)).json()).results[0];
  const result=await request({[line]:2,[tnuva]:1});
  assert.equal(result.store.selectedSkus[line],tnuva);
  assert.equal(result.totalAgorot,2070);
  assert.equal((await request({[yotvata]:2,[tnuva]:1})).totalAgorot,2130);
});
test('physical milk substitution requests only the reviewed pair and excludes inactive offers',async()=>{
  const city='Example';
  const venue=store_id=>({chain:'sample',chain_name:'Sample',sub_chain_id:'1',store_id,store_name:store_id,
    store_type:'1',city_name:city,address:'Main 3'});
  const price=(id,sku,amount,status='1')=>({...venue(id),item_code_bare:sku,item_status:status,
    item_price:amount,is_current:true,is_weighted:'0',as_of:'2026-12-24'});
  const request=new Request('https://local.example/api/basket',{method:'POST',body:JSON.stringify({city,items:{[line]:2}})});
  const response=await api(request,async url=>{
    if(url.pathname.endsWith('/stores'))return Response.json({stores:['A','B'].map(venue)});
    assert.deepEqual(url.searchParams.get('item_code').split(',').sort(),[yotvata,tnuva]);
    return Response.json({rows:[
      price('A',yotvata,7.20),price('A',tnuva,6.90),price('A',tara2,1),
      price('B',yotvata,7.10),price('B',tnuva,5.50,'0')
    ]});
  });
  assert.equal(response.status,200);
  const {results}=await response.json();
  assert.deepEqual(results.map(r=>[r.store.selectedSkus[line],r.totalAgorot]),[[tnuva,1380],[yotvata,1420]]);
});
test('a changed milk identity is disabled on the next catalog build, other sizes remain eligible',()=>{
  const edited=rows.map(row=>row[0]===tnuva?[row[0],'חלב נטול לקטוז',...row.slice(2)]:row);
  const {source,stats}=auditEquivalents({rows:edited});
  assert.deepEqual(stats.excluded,[tnuva]);
  assert.ok(!source.includes(tnuva));
  assert.ok(source.includes(tnuva2));
  assert.equal(stats.comparableSwaps,1);
});
