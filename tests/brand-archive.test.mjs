import test from 'node:test';
import assert from 'node:assert/strict';
import {archiveCandidate,buildArchive} from '../scripts/brand-archive.mjs';
import snapshot from '../dist/data/product-identities.json' with {type:'json'};
import {identityFor} from '../dist/product-identities.mjs';
const rows=new Map(Object.entries(snapshot.brands||{}));
import {brandEvidence,brandLabel,brandKeywords} from '../dist/brand-picker.mjs';
import {reportedMaker} from '../dist/maker-label.mjs';

const p={id:'12345678',name:'עוגיות חמאה',brand:'לוריאל',size:'200 גרם'};
const row=(chain,name='עוגיות חמאה אוראו',qty='200')=>[chain,name,name,'סנו',qty,'גרם','0','1'];
const build=raw=>buildArchive({catalog:{products:[]},produce:{products:[]},
  assortment:{rows:[[p.id,p.name,p.brand,p.size,'עוגיות']]}},{[p.id]:raw},'2026-12-09');
test('two distinct stores of one chain, an unmeasured pack or a conflicting brand are insufficient',()=>{
  const a=row('a'),b=row('b');
  assert.equal(archiveCandidate(p,[a,a]),null);
  assert.equal(archiveCandidate(p,[a,row('b',undefined,'')]),null);
  assert.equal(archiveCandidate(p,[a,b,row('c','עוגיות חמאה שופרסל')]),null);
  assert.equal(archiveCandidate(p,[row('a','עוגיות'),row('b','עוגיות')]),null);
  assert.equal(archiveCandidate(p,[a,[...b.slice(0,7),'0']]),null);
  assert.equal(archiveCandidate({...p,review:'changed'},[a,b]),null);
  assert.deepEqual(build([a,b,row('c',undefined,'300')]),[]);
  assert.deepEqual(build([a,b]),[[p.id,[p.name,p.brand,p.size,'','אוראו',['a','b']]]]);
});
test('contradictory retail titles for the same pack veto a name-based brand',()=>{
  const product={...p,name:'עוגיות אוראו'};
  const entry=archiveCandidate(product,[row('a','עוגיות שופרסל'),row('b','עוגיות שופרסל')]);
  assert.deepEqual(entry,[p.id,[product.name,p.brand,p.size,'',null,['a','b']]]);
  assert.equal(brandLabel({...product,brandConflict:true}),'');
  assert.equal(brandLabel({name:'מלפפונים בחומץ קורני'}),'');
  assert.equal(brandLabel({name:'חטיף דגנים קורני'}),'קורני');
  assert.equal(archiveCandidate(p,[row('a'),row(' a ')]),null);
  assert.equal(archiveCandidate({...p,name:'חטיף במבה'},[row('a','חטיף אסם'),row('b','חטיף אסם')]),null);
});
test('every archived label expires on any replacement or review and is searchable in both languages',()=>{
  assert.ok(rows.size);
  for(const [id,[name,brand,size,fullName,key,chains]] of rows){
    const raw={id,name,brand,size};
    const item={...raw,...identityFor(raw,snapshot)};
    assert.equal(item.fullName,fullName);
    assert.ok(new Set(chains).size>=2);
    if(key===null){
      assert.equal(item.brandConflict,true,id);
      assert.equal(brandEvidence(item),null,id);
      assert.equal(identityFor({...raw,size:'changed'},snapshot).brandConflict,undefined);
      continue;
    }
    assert.deepEqual(brandEvidence(item),{brand:key,from:'archive'},id);
    assert.deepEqual(brandKeywords(item),[key,brandLabel(item,true)]);
    for(const field of ['name','brand','size','fullName','id','review']){
      assert.notEqual(brandEvidence({...item,[field]:'changed'})?.from,'archive');
    }
  }
});
test('maker has a distinct display role and unknown, conflicting or historical names stay hidden',()=>{
  assert.equal(brandLabel(p),'');
  assert.equal(reportedMaker(p),'');
  assert.equal(reportedMaker({...p,manufacturer:'לוריאל'}),'לוריאל');
  for(const manufacturer of ['דין שיווק','יבואן: לוריאל','ספק מקומי','ACME Importer','North Distribution','ללא שם','יצרן ומשווק']){
    assert.equal(reportedMaker({...p,manufacturer}),'');
  }
  for(const brand of ['כללי','ספק מקומי','דין שיווק','', '0','<b>']){
    assert.equal(reportedMaker({...p,brand}),'');
  }
  assert.equal(reportedMaker({...p,size:''}),'');
  assert.equal(reportedMaker({...p,brand:'עיר, מדינה'}),'');
  assert.equal(brandLabel({name:'קריסטל מוגז תפוזים'}),'קריסטל');
  assert.equal(brandLabel({name:'צלחת קריסטל שקוף'}),'');
  assert.equal(reportedMaker({...p,review:'missing'}),'');
  assert.equal(reportedMaker({...p,featured:true}),'');
  assert.equal(brandLabel({name:'מכונת פיניש angel gold'}),'');
  assert.equal(brandLabel({name:'קפסולות למדיח פיניש'}),'פיניש');
  assert.equal(brandLabel({name:'שנייק קינמון 400 גרם'}),'');
  assert.equal(brandLabel({name:'ליידי ספיד סטיק אלוו',brand:'קולגייט'}),'ליידי ספיד סטיק');
});
