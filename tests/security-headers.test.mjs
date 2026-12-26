import assert from 'node:assert/strict';
import {once} from 'node:events';
import {registerHooks} from 'node:module';
import test from 'node:test';
import {previewServer} from '../scripts/preview.mjs';

// Substitute only the build-time asset manifest. Exercise the actual Worker routes.
const assets = Object.fromEntries(['/index.html','/en/index.html','/privacy/index.html','/en/terms/index.html','/sw.js'].map(path=>
  [path,[path.endsWith('.html')?'text/html; charset=utf-8':'text/javascript',btoa('asset'),false]]));
const hooks=registerHooks({
  resolve(specifier,context,next){
    if(specifier!=='siekhshuk:assets')return next(specifier,context);
    const source='export default '+JSON.stringify(assets);
    return {shortCircuit:true,url:'data:text/javascript,'+encodeURIComponent(source)};
  }
});
const worker=(await import('../server/worker.mjs').finally(()=>hooks.deregister())).default;

function verifyDocument(response){
  assert.equal(response.status,200);
  const csp=response.headers.get('content-security-policy');
  assert.ok(csp,'Missing document policy');
  const rules=new Map(csp.split(';').map(rule=>{
    const [name,...sources]=rule.trim().split(/\s+/);
    return [name,sources];
  }));
  for(const name of ['default-src','base-uri','frame-ancestors','object-src','frame-src','script-src-attr']){
    assert.deepEqual(rules.get(name),["'none'"],name);
  }
  for(const name of ['script-src','font-src','worker-src','manifest-src','style-src','form-action']){
    assert.deepEqual(rules.get(name),["'self'"],name);
  }
  assert.deepEqual(rules.get('style-src-attr'),["'unsafe-inline'"]);
  assert.deepEqual(rules.get('img-src'),["'self'",'data:']);
  assert.deepEqual(rules.get('connect-src'),["'self'",'https://tiles.openfreemap.org']);
  assert.equal(response.headers.get('x-frame-options'),'DENY');
  assert.equal(response.headers.get('x-content-type-options'),'nosniff');
  assert.match(response.headers.get('permissions-policy'),/geolocation=\(self\)/);
  assert.match(response.headers.get('permissions-policy'),/camera=\(\)/);
  assert.equal(response.headers.get('referrer-policy'),'strict-origin-when-cross-origin');
}

test('production document policy covers storefront, account, deep links and public legal pages',async()=>{
  for(const path of ['/','/nearby/','/en/account/','/saved-baskets','/privacy/','/en/terms/']){
    for(const method of ['GET','HEAD']){
      const response=await worker.fetch(new Request('https://example.invalid'+path,{method}));
      verifyDocument(response);
      assert.equal(await response.text(),method==='HEAD'?'':'asset');
    }
  }
  const serviceWorker=await worker.fetch(new Request('https://example.invalid/sw.js'));
  assert.equal(serviceWorker.headers.get('content-security-policy'),null);
  assert.equal(serviceWorker.headers.get('content-type'),'text/javascript');
});

test('browser QA preview enforces the same document policy in both languages',async t=>{
  previewServer.listen(0,'127.0.0.1');
  await once(previewServer,'listening');
  t.after(()=>previewServer.close());
  const origin='http://127.0.0.1:'+previewServer.address().port;
  for(const path of ['/','/en/basket/','/privacy/','/en/terms/']){
    const response=await fetch(origin+path);
    verifyDocument(response);
    assert.doesNotMatch(await response.text(),/<script\b(?![^>]*\bsrc="\/(?!\/))|<style\b|\son\w+\s*=/i);
  }
});
