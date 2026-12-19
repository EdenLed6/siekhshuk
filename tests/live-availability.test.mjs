import {test} from 'node:test';
import assert from 'node:assert/strict';
import {api} from '../server/api.mjs';
import books from '../server/retailer-pricebooks.json' with {type:'json'};
import produce from '../server/produce-observations.json' with {type:'json'};
import aliases from '../server/produce-aliases.json' with {type:'json'};

const today=new Date().toISOString().slice(0,10);
const yesterday=new Date(Date.now()-86400000).toISOString().slice(0,10);
const orange='produce:orange',loose='4321';
const idx=books.codes.findIndex(code=>/^729\d{10}$/.test(code)),sku=books.codes[idx];
const other='4006381333931';

function fixture(t,city){
  assert.ok(idx>=0);
  const chain='qa:stock',id=chain+'|1|9';
  const store={chain,sub_chain_id:'1',store_id:'9',city_name:city,city_code:8080,store_type:'1',
    chain_name:'QA',store_name:'Test',address:'Street 1'};
  books.stores[id]={prices:[idx,990],asOf:yesterday,sourceUrl:'https://example.invalid/book'};
  aliases[orange][chain]=[loose];
  produce.stores[id]={[orange]:{code:loose,date:yesterday,agorot:425}};
  t.after(()=>{delete books.stores[id];delete aliases[orange][chain];delete produce.stores[id];});
  const row=(code,extra={})=>({...store,item_code_bare:code,as_of:today,item_price:7,
    is_weighted:code===loose?'1':'0',item_status:'1',is_current:true,...extra});
  async function compare(read,items={[sku]:1,[orange]:1}){
    const req=new Request('https://qa.test/api/basket',{method:'POST',body:JSON.stringify({city,items})});
    return api(req,async url=>{
      if(url.pathname.endsWith('/stores'))return Response.json({stores:[store],city_code:8080});
      const rows=read(url.searchParams.get('item_code').split(','));
      return Response.json({rows,has_more:false});
    });
  }
  return {row,compare};
}

test('a complete empty live response never substitutes a retail book or saved produce',async t=>{
  const {compare}=fixture(t,'empty live market');
  const response=await compare(()=>[]);
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).results,[]);
});

test('a live failure cannot complete a partial basket using earlier prices',async t=>{
  const {compare,row}=fixture(t,'failed produce');
  const response=await compare(codes=>{
    if(codes.includes(loose))throw Error('unavailable');
    return [row(other)];
  },{[other]:2,[sku]:1,[orange]:1});
  const {results,truncated}=await response.json();
  assert.equal(truncated,true);
  assert.equal(results.length,1);
  assert.equal(results[0].complete,false);
  assert.deepEqual(results[0].store.prices,{[other]:700});
  assert.deepEqual(new Set(results[0].missing),new Set([sku,orange]));
});

test('a successful response cannot supply a later empty or failed comparison from cache',async t=>{
  const {compare,row}=fixture(t,'source changed');
  const read=codes=>codes.map(c=>row(c));
  const first=await compare(read);
  assert.deepEqual((await first.json()).results[0].store.prices,{[sku]:700,[orange]:700});
  const second=await compare(()=>[]);
  assert.deepEqual((await second.json()).results,[]);
  assert.equal((await compare(()=>{throw Error('unavailable');})).status,503);
  const restored=await compare(read);
  assert.equal((await restored.json()).results[0].complete,true);
});

test('inactive codes suppress earlier prices in either row order until reactivated',async t=>{
  const {compare,row}=fixture(t,'inactive codes');
  for(const reverse of [false,true]){
    const response=await compare(codes=>codes.flatMap(code=>{
      const old=row(code,{as_of:yesterday}),inactive=row(code,{item_status:'0'});
      return reverse?[inactive,old]:[old,inactive];
    }));
    assert.deepEqual((await response.json()).results,[]);
  }
  const reactivated=await compare(codes=>codes.flatMap(code=>[
    row(code,{item_status:'0',as_of:yesterday}),row(code)
  ]));
  assert.equal((await reactivated.json()).results[0].complete,true);
});

test('a same-day withdrawal on a later page suppresses only the matching subchain and SKU',async t=>{
  const city='paged withdrawal';
  const {row}=fixture(t,city);
  const a=row(sku),b={...a,sub_chain_id:'2'};
  const items={[sku]:1,[other]:1};
  const req=new Request('https://qa.test/api/basket',{method:'POST',body:JSON.stringify({city,items})});
  const response=await api(req,async url=>{
    if(url.pathname.endsWith('/stores'))return Response.json({stores:[a,b],city_code:8080});
    if(url.searchParams.get('offset')==='0')return Response.json({rows:[a,b,row(other)],has_more:true});
    return Response.json({rows:[row('0'+sku,{item_status:0})],has_more:false});
  });
  const {results}=await response.json();
  assert.deepEqual(Object.fromEntries(results.map(({store})=>[store.id,store.prices])),{
    'qa:stock|1|9':{[other]:700},'qa:stock|2|9':{[sku]:700}
  });
});
