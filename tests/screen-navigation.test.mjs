import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const app=readFileSync(new URL('../dist/app.js',import.meta.url),'utf8');
const start=app.indexOf('function screenFromHash(){');
const end=app.indexOf('function clearComparison(){',start);
const routing=app.slice(start,end);
function harness(hash=''){
  const nodes=new Map();
  const make=()=>({hidden:false,focus(){},classList:{toggle(){}},setAttribute(){},removeAttribute(){}});
  const location={hash};
  const document={body:{dataset:{}},querySelectorAll(){return [];}};
  const ctx={location,document,activeScreen:'catalog',comparisonOpen:true,compareEpoch:0,comparisonTimer:undefined,clearTimeout(){},quantities:()=>3,window:{scrollTo(){}},history:{pushState(_s,_t,h){location.hash=h;}},$:key=>{if(!nodes.has(key))nodes.set(key,make());return nodes.get(key);}};
  vm.createContext(ctx);vm.runInContext(routing,ctx);
  return {ctx,nodes,document,location};
}
test('shopping pages are mutually exclusive and preserve the active cart',()=>{
  const {ctx,nodes,document,location}=harness();
  for(const screen of ['catalog','basket','comparison','basket','catalog']){
    ctx.setScreen(screen);
    assert.equal(document.body.dataset.screen,screen);
    assert.equal(nodes.get('#catalog').hidden,screen!=='catalog');
    assert.equal(nodes.get('#basket').hidden,screen!=='basket');
    assert.equal(nodes.get('#comparison').hidden,screen!=='comparison');
    assert.equal(nodes.get('.workspace').hidden,screen==='comparison');
    assert.equal(nodes.get('#mobile-basket').hidden,screen!=='catalog');
    assert.equal(ctx.quantities(),3);
    assert.equal(ctx.screenFromHash(),screen);
  }
  assert.equal(location.hash,'#catalog');
});
test('leaving results invalidates in-flight comparison and does not mutate browser history on back',()=>{
  const {ctx,location}=harness('#comparison');
  ctx.setScreen('comparison',{record:false});
  const epoch=ctx.compareEpoch;
  location.hash='#basket';
  ctx.setScreen(ctx.screenFromHash(),{record:false});
  assert.equal(ctx.comparisonOpen,false);
  assert.equal(ctx.compareEpoch,epoch+1);
  assert.equal(location.hash,'#basket');
});
test('comparison channel anchors retain the comparison route',()=>{
  for(const hash of ['#comparison','#physical-results','#online-results'])assert.equal(harness(hash).ctx.screenFromHash(),'comparison');
});
