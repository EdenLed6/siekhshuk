import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {gzipSync} from 'node:zlib';
import {workerUpload} from '../scripts/worker-upload.mjs';
import {accountLimits} from '../server/account-limits.mjs';
import {snapshotModule,checkRetailIndex} from '../scripts/split-workers.mjs';

test('the packed retailer lookup requires unique ordered codes and branch offsets',()=>{
  const data=(codes,prices)=>({codes,stores:{a:{prices}}});
  assert.doesNotThrow(()=>checkRetailIndex(data(['10','11','2'],[0,55,2,99])));
  for(const row of [data(['2','10'],[]),data(['1','1'],[]),data(['1'],[1,99]),
    data(['1','2'],[1,10,0,10]),data(['1'],[0,20,0,20]),data(['1'],[0]),data(['1'],[-1,80])]){
    assert.throws(()=>checkRetailIndex(row),/retailer/);
  }
});

test('large snapshots use a single JSON parse and preserve code keys and text exactly',async()=>{
  const data=JSON.parse('{"__proto__":{"name":"safe"}}');
  data.stores={'a|1|2':['001',105,'2026-12-22','תפוזים "טריים"','\n','\\','${doNotEvaluate()}']};
  const {contents,loader}=snapshotModule(data);
  assert.equal(loader,'js');
  assert.match(contents,/^export default JSON\.parse\(/);
  const result=(await import('data:text/javascript;base64,'+Buffer.from(contents).toString('base64'))).default;
  assert.deepEqual(result,data);
  assert.equal(Object.getPrototypeOf(result),Object.prototype);
});
import {buildSplitWorkers} from '../scripts/split-workers.mjs';

const host='https://shop.test';
const page=['text/html',gzipSync('storefront').toString('base64'),true];
const account='/api/saved-baskets';
const assets={'/index.html':page,'/en/index.html':page,'/data/catalog.json':[],
  '/data/price-refresh-status.json':[],'/data/local-offers.json':[],'/app.js':[],
  '/equivalence-data.mjs':[],'/reviewed-branch-location-data.mjs':[],groupedOffers:[],regionalOffers:{}};

test('separate builds keep every price asset private to the price service',async()=>{
  const calls={};
  await buildSplitWorkers(assets,async(entry,out,files)=>{calls[out]={entry,files};});
  const site=calls['dist/server/site.js'],prices=calls['dist/server/prices.js'];
  assert.equal(site.entry,'server/site-worker.mjs');
  assert.equal(prices.entry,'server/worker.mjs');
  assert.deepEqual(Object.keys(site.files).sort(),['/app.js','/en/index.html','/index.html']);
  assert.deepEqual({...site.files,...prices.files},assets);
  assert.equal(Object.keys(site.files).length+Object.keys(prices.files).length,Object.keys(assets).length);
  await assert.rejects(buildSplitWorkers({...assets,unknownIndex:{}},async()=>{}));
});

test('the price upload inherits no credentials and the site retains its account bindings',async()=>{
  const meta=async options=>JSON.parse(await workerUpload('source','2026-12-06',options).get('metadata').text());
  const site=await meta({role:'site',service:'siekhshuk-prices'});
  assert.deepEqual(site.keep_bindings,['d1','plain_text','secret_text']);
  assert.deepEqual(site.bindings,[{name:'PRICES',type:'service',service:'siekhshuk-prices'},...accountLimits]);
  const prices=await meta({role:'prices'});
  assert(!prices.keep_bindings&&!prices.bindings);
  for(const options of [{role:'site'},{role:'site',service:'https://other'},{role:'wrong'},{role:'prices',service:'other'}]){
    await assert.rejects(meta(options));
  }
});

const hooks=registerHooks({
  resolve(specifier,context,next){
    if(specifier!=='siekhshuk:assets')return next(specifier,context);
    return {shortCircuit:true,url:'data:text/javascript,export default {}'};
  }
});
const fixture=(await import('siekhshuk:assets')).default;
Object.assign(fixture,{'/index.html':page,'/en/index.html':page,'/data/catalog.json':page});
const site=(await import('../server/site-worker.mjs').finally(()=>hooks.deregister())).default;

test('unknown pages recover in either language without echoing the requested URL',async()=>{
  for(const [prefix,lang] of [['/','he'],['/en/','en']]){
    const path=host+prefix+'missing-private?name=customer';
    const response=await site.fetch(new Request(path));
    assert.equal(response.status,404);
    const body=await response.text();
    assert.ok(body.includes('lang="'+lang+'"'));
    assert.ok(body.includes('href="'+prefix+'#search"'));
    assert.ok(body.includes('href="'+prefix+'"'));
    assert.doesNotMatch(body,/missing-private|customer/);
    assert.ok(response.headers.has('content-security-policy'));
    assert.equal((await site.fetch(new Request(path,{method:'HEAD'}))).body,null);
  }
});

test('site protects documents and private API responses with HTTPS policy',async()=>{
  for(const path of ['/','/api/saved-baskets','/api/nonexistent']){
    const response=await site.fetch(new Request(host+path));
    assert.equal(response.headers.get('Strict-Transport-Security'),'max-age=86400');
    assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff');
  }
});

test('shopping limits apply before external services without affecting account or asset reads',async()=>{
  const keys=[];
  const env={SHOPPING_LIMIT:{limit:async({key})=>{keys.push(key);return {success:false};}},
    PRICES:{fetch:()=>{throw Error('should not forward');}}};
  for(const path of ['products','basket','online','geocode','area-services','product-range']){
    const r=await site.fetch(new Request(host+'/api/'+path,{headers:{'CF-Connecting-IP':'192.0.2.99'}}),env);
    assert.equal(r.status,429);
    assert.equal(r.headers.get('Retry-After'),'60');
    assert.equal(r.headers.get('Cache-Control'),'no-store');
  }
  assert.equal(keys.length,6);
  assert.ok(keys.every(key=>key.length>=40&&!key.includes('192.0.2.99')));
  assert.equal((await site.fetch(new Request(host+'/api/saved-baskets'),env)).status,200);
  assert.equal((await site.fetch(new Request(host+'/'),env)).status,200);
  assert.equal((await site.fetch(new Request(host+'/api/photo'),env)).status,404);
  assert.equal(keys.length,6);
});

test('public domain redirects preserve path and query without redirecting to an arbitrary host',async()=>{
  for(const source of ['http://chicshuk.net','http://www.chicshuk.net','https://www.chicshuk.net']){
    for(const path of ['/en/basket/?a=1&b=%2F','//example.org/?next=https://other.test','/api/saved-baskets']){
      const response=await site.fetch(new Request(source+path));
      assert.equal(response.status,308);
      assert.equal(response.headers.get('location'),'https://chicshuk.net'+path);
    }
  }
  for(const origin of ['https://chicshuk.net','https://siekhshuk.edenledom6.workers.dev','https://www.chicshuk.net.example']){
    assert.equal((await site.fetch(new Request(origin+'/'))).status,200);
  }
});

test('site handles navigation, account sessions and unknown routes without a price-service call',async()=>{
  const calls=[];
  const ask=(path,opts)=>site.fetch(new Request(host+path,opts),{PRICES:{fetch:r=>calls.push(r)}});
  for(const path of ['/','/en/account/','/saved-baskets/','/basket/']){
    const res=await ask(path);
    assert.equal(await res.text(),'storefront');
    assert(res.headers.get('Content-Security-Policy'));
  }
  assert.equal((await ask('/',{method:'HEAD'})).body,null);
  assert.equal((await ask('/',{method:'POST'})).status,405);
  assert.deepEqual(await (await ask(account)).json(),{enabled:false});
  const config={SAVED_BASKETS_ORIGIN:host,SAVED_BASKETS_DB:{prepare(){},batch(){}},
    GOOGLE_CLIENT_ID:'test.apps.googleusercontent.com',GOOGLE_CLIENT_SECRET:'fixture',
    PRICES:{fetch:r=>calls.push(r)}};
  const current=await site.fetch(new Request(host+account),config);
  assert.deepEqual(await current.json(),{enabled:true,signedIn:false});
  const write=await site.fetch(new Request(host+account,{method:'POST',headers:{Origin:'https://other.test'}}),config);
  assert.equal(write.status,403);
  for(const path of ['/auth/callback?code=PRIVATE','/auth/start','/logout','/123']){
    assert.equal((await ask(account+path)).status,503);
  }
  for(const path of ['/api/unknown',account+'%2Fauth','/regionalOffers'])assert.equal((await ask(path)).status,404);
  assert.deepEqual(calls,[]);
});

test('only public comparison input and approved headers reach PRICES',async()=>{
  const calls=[];
  const PRICES={async fetch(r){
    calls.push({path:new URL(r.url).pathname,query:new URL(r.url).search,headers:Object.fromEntries(r.headers),body:await r.text()});
    return Response.json({stores:[],offerRegions:{revision:'abc'}},{headers:{
      'X-Price-Retry':'extended','Set-Cookie':'session=not-allowed',Vary:'X-Offer-Format'}});
  }};
  const headers={Cookie:'PRIVATE',Authorization:'PRIVATE','X-Private':'PRIVATE',Referer:'PRIVATE',
    'X-Offer-Format':'regions-v1','X-Price-Wait':'extended','X-Price-Mode':'snapshot','Content-Type':'application/json'};
  const ask=(path,opts)=>site.fetch(new Request(host+path,{headers,...opts}),{PRICES});
  const manifest=await ask('/data/branches.json?code=PRIVATE');
  assert.equal((await manifest.json()).offerRegions.revision,'abc');
  assert.equal(manifest.headers.get('Vary'),'X-Offer-Format');
  assert.equal(manifest.headers.get('Set-Cookie'),null);
  assert.equal(calls[0].headers['x-offer-format'],'regions-v1');
  const body=JSON.stringify({city:'Haifa',items:{'7290111347658':1}});
  const reply=await ask('/api/basket',{method:'POST',body});
  assert.equal(reply.headers.get('X-Price-Retry'),'extended');
  assert.equal(calls[1].body,body);
  assert.equal(calls[1].headers['x-price-mode'],'snapshot');
  assert.equal(calls[1].headers['x-price-wait'],'extended');
  await ask('/api/products?q=milk&cursor=2&code=PRIVATE');
  assert.equal(calls[2].query,'?q=milk&cursor=2');
  const searchBody=JSON.stringify({q:'milk',cursor:'0'});
  await ask('/api/products?q=PRIVATE&cursor=9',{method:'POST',body:searchBody});
  assert.equal(calls[3].query,'');
  assert.equal(calls[3].body,searchBody);
  for(const path of ['/data/local-offers.json','/data/catalog.json','/equivalence-data.mjs',
    '/reviewed-branch-location-data.mjs','/api/online','/api/area-services','/api/geocode',
    '/api/product-range','/api/online-directory']){
    await ask(path);
    assert.equal(calls.at(-1).path,path);
  }
  const count=calls.length;
  for(const path of ['/api/photo?barcode=7290000066134','/api/photo?barcode=7290000066134&info=1',
    '/data/photos.json','/data/photo-provenance.json','/data/search-photo-provenance.json','/data/produce-photo-provenance.json']){
    assert.equal((await ask(path)).status,404,path);
  }
  assert.equal(calls.length,count);
  assert(!JSON.stringify(calls).includes('PRIVATE'));
});

test('missing, unavailable or redirecting PRICES never exposes fallback data',async()=>{
  for(const PRICES of [undefined,{fetch:()=>{throw Error('private');}},{fetch:()=>Response.redirect('https://invalid.test')}]){
    const res=await site.fetch(new Request(host+'/data/catalog.json'),{PRICES});
    assert.equal(res.status,503);
    assert.equal(res.headers.get('Cache-Control'),'no-store');
    assert.deepEqual(await res.json(),{error:'source_unavailable'});
  }
});

test('regional requests preserve revision checks and block stale prices',async()=>{
  for(const status of [409,503]){
    const key='regions-v1.abc.1,3';
    const req=new Request(host+'/data/local-offers.json?location=private',{headers:{'X-Offer-Format':key}});
    const seen=[];
    const res=await site.fetch(req,{PRICES:{async fetch(r){
      seen.push([r.headers.get('X-Offer-Format'),new URL(r.url).search]);
      return new Response(null,{status,headers:{'Cache-Control':'private, no-store'}});
    }}});
    assert.deepEqual(seen,[[key,'']]);
    assert.equal(res.status,status);
    assert.equal(res.headers.get('Cache-Control'),'private, no-store');
  }
});

test('large binary site assets use a fixed-size buffer even without fromBase64',async t=>{
  const bytes=Buffer.alloc(1_200_000,173);
  fixture['/assets/large.png']=['image/png',bytes.toString('base64'),false];
  const from=Uint8Array.from;
  t.mock.method(Uint8Array,'from',function(input,...rest){
    if(typeof input==='string'&&input.length>1_000_000)assert.fail('unbounded expansion');
    return from.call(this,input,...rest);
  });
  const response=await site.fetch(new Request(host+'/assets/large.png'));
  assert.deepEqual(Buffer.from(await response.arrayBuffer()),bytes);
});
