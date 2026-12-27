import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {once} from 'node:events';
import {isPublicAsset} from '../scripts/public-assets.mjs';
import {previewServer} from '../scripts/preview.mjs';
import {catalogAPI} from '../server/catalog.mjs';

const archive=['/off/database.json','/off/queue.json','/data/off-policy.json','/assets/off/image.webp','/data/places/off-review.json','/data/photos.json','/data/photo-provenance.json','/data/search-photo-provenance.json',
  '/data/produce-photo-provenance.json','/assets/produce/orange.webp','/assets/products/7290000066134.jpg'];
const source=JSON.parse(readFileSync(new URL('../dist/data/produce.json',import.meta.url)));
const clean=source.products.map(({image,imageCaption,imageStatus,...item})=>item);

test('The build excludes every archived photo, including paths with changed case',()=>{
  for(const folder of ['products','produce']){
    const files=readdirSync(new URL('../dist/assets/'+folder+'/',import.meta.url));
    assert.ok(files.length);
    for(const file of files)assert.equal(isPublicAsset('/assets/'+folder+'/'+file),false,file);
  }
  for(const path of archive){
    assert.equal(isPublicAsset(path),false,path);
    assert.equal(isPublicAsset(path.replace(/photo|products|produce/,s=>s.toUpperCase())),false,path);
  }
  for(const path of ['/assets/brand.svg','/assets/design/grocery-hero.webp','/data/produce.json','/photo-credits/index.html']){
    assert.equal(isPublicAsset(path),true,path);
  }
});

test('Preview blocks photo archives and keeps all produce data except archived image metadata',async t=>{
  previewServer.listen(0,'127.0.0.1');
  t.after(()=>previewServer.close());
  await once(previewServer,'listening');
  const origin='http://127.0.0.1:'+previewServer.address().port;
  for(const path of [...archive,'/data/%70hotos.json','/assets/products%2F7290000066134.jpg']){
    const response=await fetch(origin+path);
    assert.equal(response.status,404,path);
  }
  const response=await fetch(origin+'/data/produce.json');
  assert.equal(response.status,200);
  assert.deepEqual(await response.json(),{...source,products:clean});
});

test('Ingredient searches expose neither archived files nor photo captions',async()=>{
  const req=new Request('https://example.test/api/products',{method:'POST',body:JSON.stringify({q:'תפוז'})});
  const result=await catalogAPI(req,async()=>Response.json({items:[]}));
  assert.equal(result.status,200);
  const {products}=await result.json();
  assert.ok(products.some(p=>p.id==='produce:orange'));
  for(const item of products)for(const key of ['image','imageCaption','imageStatus'])assert.equal(Object.hasOwn(item,key),false,key);
});
