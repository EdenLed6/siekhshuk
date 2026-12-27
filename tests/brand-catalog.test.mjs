import assert from 'node:assert/strict';
import test from 'node:test';
import {snapshot} from '../scripts/brand-archive.mjs';
import {identityFor} from '../dist/product-identities.mjs';
import {brandLabel,brandKeywords} from '../dist/brand-picker.mjs';

const product=['7290000060163','אטריות דקות 400 גרם','אסם תעשיות מזון בע"מ','400 גרם','מזווה'];
const row=chain=>[chain,'אטריות דקות','','','400','גרם','0','1'];
const a=row('one'),b=row('two');
function verify(rows,listing=product){
  const [id,name,brand,size]=listing;
  const input={catalog:{products:[]},produce:{products:[]},assortment:{rows:[listing]}};
  const {data}=snapshot(input,{[id]:rows},'2026-12-09');
  const p={id,name,brand,size};
  return {...p,...identityFor(p,data)};
}
test('official pack requires an exact listing and two distinct matching retailer packs on each replay',()=>{
  const p=verify([a,b]);
  assert.deepEqual(brandKeywords(p),['אסם','Osem']);
  assert.equal(p.manufacturer,'');
  assert.equal(p.importer,undefined);
  for(const rows of [[a],[a,a],[],[a,[...b.slice(0,4),'401','גרם','0','1']],
    [a,b,row('three').with(1,'אטריות דקות שופרסל')],[a,b,row('three').with(4,'300')],
    [a,b.with(6,'1')],[a,b.with(7,'0')],[a,b.with(0,' one ')]]){
    assert.equal(brandLabel(verify(rows)),'',JSON.stringify(rows));
  }
  for(const [i,value] of ['7290000060164','אטריות אחרות','יצרן אחר','410 גרם'].entries())
    assert.equal(brandLabel(verify([a,b],product.with(i,value))),'');
  assert.equal(brandLabel(verify([a.with(1,'אטריות מקמח מלא ארוכות'),b.with(1,'אטריות מקמח מלא ארוכות')])),'');
});
test('barcode-only aliases do not become generic title rules',()=>{
  for(const name of ['טומי','טומי מיונז','סושי בגליל','עוגת הבית','דובונים','עסיס תפוזים','רוטב טומי']){
    assert.equal(brandLabel({name}), '',name);
  }
});

test('identical spellings and clipped brand names require product context',()=>{
  for(const [name,expected] of [
    ['שיק לק עמיד 005','שיק לקים'],['שיק.לק 59','שיק לקים'],['סכיני גילוח שיק נשים','שיק'],
    ['ממרח עוגיות לוטוס 400ג','לוטוס ביסקוף'],['מלפפו.במלח7-9 560ג יבנה','קבוצת יבנה'],
    ['ממתק פנדה קרם בוטנים100ג','פנדה'],['סוללות מקס D אנרגייזר2יח','אנרגייזר'],
    ['בליסטקס אינפיוזן כתום','בליסטקס'],['דולצה דיבושן מסקרה','דולצ׳ה וגבאנה'],
    ['נרסיסו פור הר אדט 100מל','נרסיסו רודריגז']
  ])assert.equal(brandLabel({name}),expected,name);
  for(const name of ['צעצוע פנדה','גלידה דולצה דה לצה','סט צלחות לוטוס','רחוב יבנה','שיק לקוח 90',
    'קרם בניחוח לוטוס','סבון בסגנון שיק לק עמיד 005','מסקרה לאש סנסישנאל באדי'])
    assert.equal(brandLabel({name}),'',name);
});
test('contradictory pack measurements veto a catalog claim even from a non-voting row',()=>{
  assert.equal(brandLabel(verify([a,b,row('third').with(4,'250').with(7,'0')])),'');
});
test('reviewed barcode conflicts cannot fall back to one of the disputed names',()=>{
  for(const [id,name] of [['7290115480757','ברף כ.אסלה אקונומיק50*3ג'],['5410769800097','בירה צרי שוף בקבוק330מ'],
    ['7290000327242','טמפו סודה בנגיעות טעם אפרסק 275 מ"ל']])assert.equal(brandLabel({id,name}),'');
});
import {packs,sources} from '../scripts/official-packs.mjs';
import saved from '../dist/data/product-identities.json' with {type:'json'};

test('all approved catalog GTINs are unique, sourced, correctly checksummed and pack-bound',()=>{
  assert.ok(packs.length);
  const ids=new Set();
  for(const [id,name,source,size,full,label,index] of packs){
    assert.match(id,/^\d{13}$/);
    assert.equal([...id].reverse().reduce((n,d,i)=>n+Number(d)*(i%2?3:1),0)%10,0,id);
    assert.ok(!ids.has(id),id);
    ids.add(id);
    const url=new URL(sources[index]);
    assert.equal(url.protocol,'https:');
    assert.ok(['www.maya-foods.com','www.osem-nestle.co.il','www.sano.co.il'].includes(url.hostname));
    assert.ok(name&&size&&label);
    const row=saved.brands[id];
    if(row?.[6]==='catalog')assert.deepEqual(row.slice(0,5),[name,source,size,full,label]);
  }
  for(const [id,row] of Object.entries(saved.brands)){
    if(row[6]==='catalog')assert.ok(ids.has(id),id);
  }
});
