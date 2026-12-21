import test from 'node:test';
import assert from 'node:assert/strict';
import {publishSplit,publishCombined} from '../scripts/price-deployment.mjs';

function fixture(){
  const root='https://example.invalid/workers/scripts/siekhshuk';
  const scripts=new Map([['',{tags:['production']}]]),uploads=[];
  const call=async (url,method,body)=>{
    const [,name,part]=url.slice(root.length).match(/^(-prices)?(.*)$/);
    const key=name||'';
    if(method==='GET'&&part==='/script-settings')return scripts.get(key)??null;
    if(method==='GET'&&part==='/subdomain')return {enabled:false,previews_enabled:false};
    if(method==='POST'&&part==='/subdomain')return JSON.parse(body);
    assert.equal(method,'PUT');
    const meta=JSON.parse(await body.get('metadata').text());
    scripts.set(key,meta);
    uploads.push(key);
    return {};
  };
  return {uploads,scripts,options:{endpoint:root,name:'siekhshuk',call,date:'2026-12-06',site:Buffer.from('shell'),prices:Buffer.from('data')}};
}
test('a price refresh uploads only the private service, shell changes preserve site bindings',async()=>{
  const {uploads,scripts,options}=fixture();
  await publishSplit(options);
  assert.deepEqual(uploads,['-prices','']);
  assert(scripts.get('').tags.includes('production'));
  assert.deepEqual(scripts.get('').bindings,[{type:'service',name:'PRICES',service:'siekhshuk-prices'}]);
  assert(scripts.get('').keep_bindings.includes('d1'));
  assert.equal(scripts.get('-prices').keep_bindings,undefined);
  uploads.length=0;
  await publishSplit(options);
  assert.deepEqual(uploads,[]);
  options.prices=Buffer.from('next day');
  await publishSplit(options);
  assert.deepEqual(uploads,['-prices']);
  options.site=Buffer.from('updated shell');
  await publishSplit(options);
  assert.deepEqual(uploads,['-prices','']);
});
test('rolling back to the combined service clears the release tag before enabling the split again',async()=>{
  const {uploads,scripts,options}=fixture();
  await publishSplit(options);
  await publishCombined({...options,bytes:Buffer.from('combined')});
  assert.deepEqual(scripts.get('').tags,['production']);
  assert.equal(scripts.get('').bindings,undefined);
  await publishSplit(options);
  assert.deepEqual(uploads,['-prices','','','']);
});
test('an unexpected or public price service blocks uploads',async()=>{
  const {uploads,scripts,options}=fixture();
  scripts.set('-prices',{tags:['unrelated']});
  await assert.rejects(publishSplit(options),/ownership/);
  assert.equal(uploads.length,0);
  scripts.delete('-prices');
  await publishSplit(options);
  uploads.length=0;
  const call=options.call;
  options.call=(url,...args)=>url.endsWith('/subdomain')?{enabled:true}:call(url,...args);
  options.prices=Buffer.from('new');
  await assert.rejects(publishSplit(options),/private/);
  assert.equal(uploads.length,0);
});
test('a failed or unconfirmed price upload cannot switch the site',async()=>{
  const {uploads,options}=fixture();
  const call=options.call;
  options.call=(url,...args)=>url.endsWith('/subdomain')?{enabled:true}:call(url,...args);
  await assert.rejects(publishSplit(options),/private/);
  assert.deepEqual(uploads,['-prices']);
});
