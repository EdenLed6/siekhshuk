// Deploy the already-built, self-contained Worker using the Cloudflare REST API.
// Credentials come from the Cloudflare build environment, never the repository.
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import {publishSplit,publishCombined} from './price-deployment.mjs';

const name = 'siekhshuk';
const compatibilityDate = '2026-12-06';
const sourcePath = new URL('../dist/server/index.js', import.meta.url);
const bytes = await readFile(sourcePath);
assert(bytes.length > 0 && bytes.length <= 64 * 1024 * 1024, 'Invalid Worker bundle size');

// Verify that the exact deployment artifact handles pages and the API.
const {default: worker} = await import(sourcePath.href);
const origin = 'https://siekhshuk.edenledom6.workers.dev';
// The first-ever build may not yet have a refresh report. Once present, verify the
// exact report in both the built bundle and production, not just a generic 200.
let expectedReport;
try {
  expectedReport = JSON.parse(await readFile(new URL('../dist/data/price-refresh-status.json', import.meta.url), 'utf8'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
if (expectedReport !== undefined) {
  assert.match(expectedReport.runId, /^\d+-\d+$/);
  assert(Array.isArray(expectedReport.sources) && expectedReport.sources.length > 0);
}
async function smoke(handler) {
  const {branchModulePath,publicBranchModule}=await import('./public-branch-module.mjs');
  const moduleResponse=await handler(new Request(origin+branchModulePath));
  assert.equal(moduleResponse.status,200);
  assert((await moduleResponse.text())===publicBranchModule(),'Unexpected public branch data');
  console.log('Verified public branch coordinate sources');
  for (const path of ['/project','/project/','/project/release/','/project/team.css','/en/project/','/en/project/qa/index.html',
                      '/design-system/','/en/design-system/index.html','/assets/products/7290000066134.jpg',
                      '/assets/produce/orange.webp','/data/photos.json','/data/photo-provenance.json',
                      '/data/produce-photo-provenance.json','/data/search-photo-provenance.json','/api/photo']) {
    const result = await handler(new Request(origin + path,{redirect:'manual'}));
    assert.equal(result.status,404,'Restricted path is public: '+path);
  }
  const produce=await handler(new Request(origin+'/data/produce.json'));
  assert.equal(produce.status,200);
  const {products}=await produce.json();
  assert(products.length>0&&products.every(p=>!('image' in p||'imageCaption' in p||'imageStatus' in p)),
    'Produce must omit archived photo metadata');
  for (const path of ['/', '/en/', '/privacy/', '/en/privacy/', '/terms/', '/en/terms/', '/accessibility/',
                      '/en/accessibility/', '/photo-credits/', '/en/photo-credits/', '/data/catalog.json']) {
    const response = await handler(new Request(origin + path));
    assert.equal(response.status, 200, path);
    if (path.endsWith('.json')) assert(response.headers.get('content-type').includes('application/json'));
    else {
      const html = await response.text();
      const english = path.startsWith('/en/');
      assert(html.includes(english ? 'lang="en"' : 'lang="he"'), path);
      assert(html.includes(english ? 'ChicShuk' : 'שיקשוק'), `Incorrect public brand on ${path}`);
      assert.doesNotMatch(html, /(?:href|src)\s*=\s*["']\/(?:en\/)?(?:project|design-system)(?:[/?#'"])/i, path);
    }
  }
  const notice = await handler(new Request(origin + '/data/places/NOTICE.txt'));
  assert.equal(notice.status,200);
  assert.match(await notice.text(), /OpenStreetMap/);
  if (expectedReport !== undefined) {
    const url = origin + '/data/price-refresh-status.json?run=' + encodeURIComponent(expectedReport.runId);
    const report = await handler(new Request(url,{headers:{'Cache-Control':'no-cache'}}));
    assert.equal(report.status,200,'Refresh report HTTP status');
    assert.match(report.headers.get('content-type') || '', /application\/json/i);
    const actual = await report.json();
    assert.equal(actual.runId, expectedReport.runId, 'Production refresh report identity differs from build');
    assert.deepEqual(actual,expectedReport,'Refresh report contents differ from build');
    console.log('Verified refresh report:',expectedReport.runId);
  }
  // The public data endpoints must not bypass the ranking permission gate.
  const books = await handler(new Request(origin+'/data/online-stores.json'));
  assert.equal(books.status,200);
  const publicBooks=await books.json();
  assert(Array.isArray(publicBooks.stores)&&publicBooks.stores.length>0);
  assert(publicBooks.stores.every(s=>s.pricebookScope!=='checkout-snapshot'||s.collectionPermission==='approved'));
  const local=await handler(new Request(origin+'/data/online-local.json'));
  assert.equal(local.status,200);
  const publicLocal=await local.json();
  assert(Array.isArray(publicLocal.providers)&&publicLocal.providers.length>0);
  assert(!Object.hasOwn(publicLocal,'evidence'),'Raw checkout evidence must not be served');
  console.log('Public checkout data boundary verified');
  const kiosks=await handler(new Request(origin+'/data/local-kiosks.json'));
  assert.equal(kiosks.status,200);
  const publicKiosks=await kiosks.json();
  assert(Array.isArray(publicKiosks.stores)&&publicKiosks.stores.length>0);
  assert(publicKiosks.stores.every(s=>Array.isArray(s.items)&&s.items.length===0));
  assert(publicKiosks.stores.some(s=>s.status==='menu-permission-review'&&s.sourceUrl));
  const guide=await handler(new Request(origin+'/api/area-services',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'נתיב העשרה'})}));
  assert.equal(guide.status,200);
  const area=await guide.json();
  assert(area.kiosks.length>0&&area.kiosks.every(s=>s.items.length===0));
  console.log('Public kiosk menu boundary verified');
  const invalid = await handler(new Request(origin + '/api/basket', {
    method: 'POST', headers: {'Content-Type':'application/json'}, body: '{}'
  }));
  assert.equal(invalid.status, 400);
  assert.equal((await invalid.json()).error, 'basket');
}
await smoke(request => worker.fetch(request));
console.log('Built Worker smoke checks passed; bundle bytes:', bytes.length);
const site=await readFile(new URL('site.js',sourcePath));
const prices=await readFile(new URL('prices.js',sourcePath));
for(const bundle of [site,prices])assert(bundle.length>0&&bundle.length<=64*1024*1024,'Invalid split Worker size');
const shell=(await import(new URL('site.js',sourcePath))).default;
const service=(await import(new URL('prices.js',sourcePath))).default;
const split=request=>shell.fetch(request,{PRICES:service});
await smoke(split);
const regional=new Request(origin+'/data/branches.json',{headers:{'X-Offer-Format':'regions-v1'}});
const revision=(await (await split(regional.clone())).json()).offerRegions.revision;
assert.match(revision,/^[0-9a-f]{64}$/);
console.log('Split Worker smoke checks passed. Site bytes:',site.length,'Price bytes:',prices.length);
if (process.argv.includes('--dry-run')) process.exit(0);

const token = process.env.CLOUDFLARE_API_TOKEN;
const account = process.env.CLOUDFLARE_ACCOUNT_ID;
assert(token, 'Cloudflare build token missing (CLOUDFLARE_API_TOKEN)');
assert(account && /^[a-f0-9]{32}$/i.test(account), 'Cloudflare account ID missing or invalid');
const endpoint = 'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/scripts/' + name;
const headers = {Authorization: 'Bearer ' + token};
async function call(url, method, body, extra = {}) {
  const response = await fetch(url, {method, headers: {...headers,...extra}, body, signal: AbortSignal.timeout(180000)});
  const json = await response.json();
  if(method==='GET'&&url===endpoint+'-prices/script-settings'&&response.status===404&&
    json.errors?.some(error=>error.code===10007))return null;
  if (!response.ok || !json.success) {
    const error=new Error('Cloudflare ' + method + ' failed: ' + response.status + ' ' + JSON.stringify(json.errors || []));
    throw Object.assign(error,{status:response.status,errors:json.errors,retryAfter:response.headers.get('Retry-After')});
  }
  return json.result;
}
const combined=process.env.CHICSHUK_COMBINED_WORKER==='1';
if(combined){
  await publishCombined({endpoint,call,date:compatibilityDate,bytes});
  await call(endpoint+'/subdomain','POST',JSON.stringify({enabled:true,previews_enabled:false}),{'Content-Type':'application/json'});
}else{
  const changed=await publishSplit({endpoint,name,call,date:compatibilityDate,site,prices});
  console.log('Changed services:',changed);
}
// Allow for edge propagation. Do not announce success without successful HTTP checks.
let lastError;
for (let attempt=0; attempt<8; attempt++) {
  try {
    await smoke(request => fetch(request, {signal:AbortSignal.timeout(20000)}));
    const live=await fetch(regional.clone(),{cache:'no-store',signal:AbortSignal.timeout(20000)});
    assert.equal(live.status,200);
    assert.equal((await live.json()).offerRegions?.revision,revision,'Regional offer revision differs from build');
    console.log('Production smoke checks passed:', origin);
    process.exit(0);
  } catch(error) {
    lastError = error;
    console.warn('Production smoke attempt',attempt+1,error.name);
    // Stop instead of polling when the production endpoint is rate-limited.
    if (error.actual === 429) throw error;
    await new Promise(resolve=>setTimeout(resolve,3000));
  }
}
throw lastError;
