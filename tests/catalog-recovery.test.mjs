import assert from 'node:assert/strict';
import test from 'node:test';
import {catalogAPI} from '../server/catalog.mjs';

const request=(q,cursor)=>new Request('https://example.invalid/api/products',{
  method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({q,cursor})
});
const product={item_code:'7290004131074',names:['חלב טרי 3%'],item_name:'חלב טרי 3%',is_weighted:'0',item_type:1};
const success=()=>Response.json({items:[product],truncated:true});
const unavailable=()=>Response.json({message:'unavailable'},{status:503});

for(const cursor of [undefined,'0'])test('a malformed successful HTTP response cannot pin a catalog error on '+(cursor??'first page'),async()=>{
  let calls=0;
  const q='בדיקת חלב והתאוששות';
  const fetcher=async()=>{
    if(++calls===1)return Response.json(cursor?{items:[]}:{error:'busy'});
    return cursor?Response.json({rows:[product],has_more:false}):success();
  };
  const failed=await catalogAPI(request(q,cursor),fetcher);
  assert.equal(failed.status,503);
  assert.equal(calls,1);
  const recovered=await catalogAPI(request(q,cursor),fetcher);
  assert.equal(recovered.status,200);
  assert.deepEqual((await recovered.json()).products.map(p=>p.id),[product.item_code]);
  assert.equal((await catalogAPI(request(q,cursor),fetcher)).status,200);
  assert.equal(calls,2);
});

test('a late failure can use a concurrently validated match, never a different term or cursor',async()=>{
  const q='חלב',started=Promise.withResolvers(),pending=Promise.withResolvers();
  let calls=0;
  const delayed=catalogAPI(request(q),async()=>{calls++;started.resolve();return pending.promise;});
  await started.promise;
  const good=await catalogAPI(request(q),async()=>{calls++;return success();});
  assert.equal(good.status,200);
  pending.resolve(unavailable());
  const recovered=await delayed;
  assert.equal(recovered.status,200);
  assert.deepEqual(await recovered.json(),await good.json());
  assert.equal(recovered.headers.get('Cache-Control'),'no-store');
  assert.equal(calls,2);
  for(const req of [request(q,'0'),request(q+' אחר')]){
    const failed=await catalogAPI(req,async()=>unavailable());
    assert.equal(failed.status,503);
    assert.deepEqual(await failed.json(),{error:'source_unavailable'});
  }
});

test('expiry never extends on an outage and a failed search makes no automatic reattempt',async t=>{
  let now=1000000,calls=0;
  t.mock.method(Date,'now',()=>now);
  const q='בדיקת תוקף חיפוש';
  const fetcher=async()=>++calls===1?success():unavailable();
  assert.equal((await catalogAPI(request(q),fetcher)).status,200);
  now+=179999;
  assert.equal((await catalogAPI(request(q),fetcher)).status,200);
  assert.equal(calls,1);
  now++;
  const expired=await catalogAPI(request(q),fetcher);
  assert.equal(expired.status,503);
  assert.equal(calls,2);
  assert.deepEqual(await expired.json(),{error:'source_unavailable'});
  assert.equal(expired.headers.get('Cache-Control'),'no-store');
});
