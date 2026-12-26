import {test} from 'node:test';
import assert from 'node:assert/strict';
import {brandEvidence,brandOptions,brandMatches,applyBrands} from '../dist/brand-picker.mjs';

test('ambiguous pastry names, unrelated household products and manufacturer-only meat labels do not set brands',()=>{
  for(const item of [
    {name:'פס נפוליאון 600 גרם',brand:'נטלי פלוס בע"מ'},
    {name:'קפס.למדיח50י Crystal LU',brand:'גליל כימיקלים'},
    {name:'שניצל דק דק פריך 700 גרם',brand:'תנובה בע"מ'},
    {name:'נקניק סלמי גליל טירת',brand:'תנובה'},
    {name:'אבקה',brand:'תנובה בע"מ'}
  ])assert.equal(brandEvidence(item),null);
  assert.equal(brandEvidence({name:'גבינת שמנת נפוליאון',brand:'תנובה'}).brand,'נפוליאון');
  assert.equal(brandEvidence({name:'חלב טרי 3%',brand:'תנובה'}).brand,'תנובה');
  assert.equal(brandEvidence({name:'יולו שוקולד חלב מעולה123',brand:'תנובה'}).brand,'יולו');
});

test('filter places a store brand under the name printed in product data without importing the seller or the producer',()=>{
  const egg={name:'30ביצי אומגה3 שופרסל',brand:'מ. לסר',manufacturer:'מ. לסר'};
  const sameMaker={name:'30 ביצים',brand:'מ. לסר',seller:'שופרסל',chain:'שופרסל'};
  const unknown={name:'ביצים',manufacturer:'שופרסל',chain:'שופרסל'};
  assert.deepEqual(brandEvidence(egg),{brand:'שופרסל',from:'name'});
  assert.equal(brandEvidence(sameMaker),null);
  assert.equal(brandEvidence(unknown),null);
  assert.deepEqual(applyBrands([egg,sameMaker,unknown],new Set(['שופרסל'])),[egg]);
});

test('brand aliases collapse in filters but do not mutate product identity or merge unrelated brands',()=>{
  const items=[{name:'חלב',brand:'מחלבת יטבתה'},{name:'שוקו יוטבתה',brand:'שטראוס'},
    {name:'חלב',brand:'Yotvata'},{name:'חלב טרי',brand:'תנובה בע"מ'},
    {name:'שוקו',brand:'יטבתה',review:'changed'},{name:'אבקת כביסה',brand:'כללי'}];
  const snapshot=JSON.stringify(items);
  const options=brandOptions(items);
  assert.equal(options.get('יטבתה'),3);
  assert.equal(options.get('תנובה'),1);
  for(const value of ['יטבתה','יוטבתה','Yotvata','yOtVata','מחלבת יטבתה'])assert.ok(brandMatches('יטבתה',value));
  assert.equal(brandMatches('תנובה','יוטבתה'),false);
  assert.ok(brandMatches('תנובה','Tnuva'));
  assert.ok(brandMatches('שופרסל','Shufersal'));
  assert.deepEqual(applyBrands(items,new Set(['תנובה','יטבתה'])),items.slice(0,4));
  assert.equal(applyBrands(items,new Set()),items);
  assert.equal(JSON.stringify(items),snapshot);
});

test('unknown, incompatible, ambiguous or unsupported identities are left out, variant names are respected',()=>{
  assert.equal(brandEvidence({name:'במבה אוסם',brand:'אסם תעשיות מזון בע"מ'}).brand,'במבה');
  assert.equal(brandEvidence({name:'בצק עלים מעדנות600ג',brand:'תנובה בע"מ'}).brand,'מעדנות');
  assert.equal(brandEvidence({name:'שוקו',fullName:'שוקו יטבתה',brand:'שטראוס'}).brand,'יטבתה');
  for(const item of [{name:'לאשופרסלי'},{name:'קפה',brand:'רחוב הדקל 3'},{name:'תנובה יטבתה'},
    {name:'תנובה',review:'missing'}, {name:'שוקו',brand:'שטראוס גרופ בע"מ'},{name:'חלב',brand:'כללי'}]){
    assert.equal(brandEvidence(item),null);
  }
});
