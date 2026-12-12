import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {catalogAPI,packagedGtin} from '../server/catalog.mjs';
import {browseProducts,cleanBrand,indexItem,searchIndexed} from '../dist/catalog-search.mjs';

test('Historical listings keep exact basket keys, avoid duplicate aliases and never advertise the replacement pack',()=>{
  const old=['036000291452','Apple','Fruit','1 kg','Food'];
  const missing=['054881006972','Rice','','','Food'];
  const rows=[['0036000291452','Orange','Fruit','2 kg','Food']];
  const local=[...browseProducts({rows,preserved:[[old,'2026-12-01','changed'],[missing,'2026-12-01','missing']]})].map(indexItem);
  assert.equal(local.length,2);
  assert.equal(searchIndexed(local,[],'36000291452')[0].id,old[0]);
  assert.equal(local[0].size,'1 kg');
  assert.equal(local[0].review,'changed');
  assert.equal(local[1].id,missing[0]);
  assert.equal(local[1].previousDate,'2026-12-01');
  assert.equal(searchIndexed(local,[],'Orange').length,0);
  assert.equal([...browseProducts({rows})][0].name,'Orange');
});

const request=(path,params)=>new Request('https://example.test/api/'+path+'?'+new URLSearchParams(params));
const missing=()=>new Response(null,{status:404});
test('Exact barcodes tolerate omitted UPC leading zeroes and cannot match a different item',()=>{
  const local=[{id:'036000291452',name:'מוצר A'},{id:'7290000093031',name:'מוצר B'}].map(indexItem);
  assert.equal(packagedGtin('36000291452'),'036000291452');
  assert.equal(packagedGtin('0000000000000'),'');
  assert.equal(packagedGtin('7290000093032'),'');
  assert.deepEqual(searchIndexed(local,[local[0]],'36000291452').map(p=>p.id),['036000291452']);
  assert.equal(cleanBrand('---'),'');
  assert.equal(cleanBrand(', '),'');
});
test('Known supplier mismatch never provides that image for the ciabatta barcode',async()=>{
  const used=[];
  const res=await catalogAPI(request('photo',{barcode:'7290000093031'}),async url=>{
    used.push(String(url));return missing();
  });
  assert.equal(res.status,404);
  assert.ok(used.length);
  assert.ok(!used.some(url=>url.includes('zoozola')));
});
test('A package image requires usable bytes, matching GTIN metadata and trusted origin',async()=>{
  const id='036000291452';
  const photo=await readFile(new URL('../dist/assets/products/7290000066134.jpg',import.meta.url));
  const url='https://images.zoozola.co.il/images/products/full/'+id+'.webp?v=42';
  const meta=JSON.stringify({'@type':'Product',sku:id,image:url});
  const res=await catalogAPI(request('photo',{barcode:id}),async upstream=>{
    if(String(upstream).startsWith('https://zoozola.co.il'))return new Response('<script type="application/ld+json">'+meta+'</script>');
    if(upstream===url)return new Response(photo,{headers:{'Content-Type':'image/jpeg'}});
    if(String(upstream).includes('rami-levy'))return new Response('<html>not a photograph</html>',{headers:{'Content-Type':'image/jpeg'}});
    return missing();
  });
  assert.equal(res.status,200);
  assert.equal(res.headers.get('content-type'),'image/jpeg');
  const info=await (await catalogAPI(request('photo',{barcode:id,info:'1'}))).json();
  assert.equal(info.source,'Zoozola');
  assert.equal(info.url,url);
  const other='4006381333931';
  const negative=await catalogAPI(request('photo',{barcode:other}),async upstream=>String(upstream).startsWith('https://zoozola.co.il')?
    new Response('<script type="application/ld+json">'+meta+'</script>'):missing());
  assert.equal(negative.status,404);
});
test('A positive national cursor advances over raw rows and returns distinct packaged items',async()=>{
  const id='7290001246979';
  const raw={item_code:id,item_type:'1',is_weighted:'0',item_name:'נוזל כלים לימון 1 ליטר',manufacturer_name:'---'};
  const reply=await catalogAPI(request('products',{q:'בדיקת-עמוד',cursor:'650'}),async url=>{
    assert.equal(url.searchParams.get('offset'),'650');
    return Response.json({rows:[raw,raw,{...raw,is_weighted:'1'}],has_more:true});
  });
  const page=await reply.json();
  assert.equal(page.products.length,1);
  assert.equal(page.products[0].brand,'');
  assert.equal(page.products[0].category,'לבית ולניקיון');
  assert.equal(page.products[0].size,'1 ליטר');
  assert.equal(page.nextCursor,'653');
});
test('The Shufersal fallback checks the official page and retailer-owned packshot path',async()=>{
  const id='7296073641803',badId='7290019322429';
  const lookup=(code,src)=>'<meta property="og:url" content="https://www.shufersal.co.il/online/he/super/p/P_'+code+'"><meta property="og:image" content="'+src+'">';
  const src='https://res.cloudinary.com/shufersal/image/upload/v1551800922/prod/product_images/products_medium/OVK56_M_P_'+id+'_1.png';
  const bytes=await readFile(new URL('../dist/assets/products/7290000066134.jpg',import.meta.url));
  const feed=async url=>{
    if(String(url).includes('shufersal.co.il/'))return new Response(lookup(String(url).split('_').at(-1),src));
    if(String(url)===src)return new Response(bytes,{headers:{'Content-Type':'image/jpeg'}});
    return missing();
  };
  const valid=await catalogAPI(request('photo',{barcode:id,info:'1'}),feed);
  assert.equal((await valid.json()).source,'שופרסל');
  const wrongCode=await catalogAPI(request('photo',{barcode:badId}),feed);
  assert.equal(wrongCode.status,404);
});
