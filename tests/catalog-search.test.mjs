import test from 'node:test';
import assert from 'node:assert/strict';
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
test('Photo bytes and source metadata are unavailable without any provider requests',async()=>{
  const used=[];
  const feed=async url=>{used.push(String(url));return missing();};
  for(const barcode of ['7290000093031','036000291452','4006381333931','7296073641803','7290019322429','invalid']){
    for(const info of ['0','1']){
      const res=await catalogAPI(request('photo',{barcode,info}),feed);
      assert.equal(res.status,404,barcode);
      assert.equal(res.headers.get('X-Packshot-Source'),null);
      assert.deepEqual(await res.json(),{error:'not_found'});
    }
  }
  assert.deepEqual(used,[]);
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
