import {test} from 'node:test';
import assert from 'node:assert/strict';
import {brandLabel,brandEvidence,brandOptions,brandMatches,applyBrands} from '../dist/brand-picker.mjs';

test('ambiguous pastry names, unrelated household products and manufacturer-only meat labels do not set brands',()=>{
  for(const item of [
    {name:'פס נפוליאון 600 גרם',brand:'נטלי פלוס בע"מ'},
    {name:'קפס.למדיח50י Crystal LU',brand:'גליל כימיקלים'},
    {name:'שניצל דק דק פריך 700 גרם',brand:'תנובה בע"מ'},
    {name:'נקניק סלמי גליל טירת',brand:'תנובה'},
    {name:'אבקה',brand:'תנובה בע"מ'}
  ])assert.equal(brandEvidence(item),null);
  assert.equal(brandEvidence({name:'גבינת שמנת נפוליאון',brand:'תנובה'}).brand,'נפוליאון');
  assert.equal(brandEvidence({name:'חלב טרי 3%',brand:'תנובה'}),null);
  assert.equal(brandEvidence({name:'חלב טרי 3%',brand:'תנובה',featured:true}).brand,'תנובה');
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
  const items=[{name:'חלב',brand:'מחלבת יטבתה',featured:true},{name:'שוקו יוטבתה',brand:'שטראוס'},
    {name:'חלב',brand:'Yotvata',featured:true},{name:'חלב טרי',brand:'תנובה בע"מ',featured:true},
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

test('a flavour, a supplier conflict and a name spanning two fields do not establish a brand',()=>{
  for(const name of ['עוגיות בטעם אוראו','מסקרה לאש סנסישנאל באדי','שוקולד בטעם טורטית','MILKY SPLAS']){
    assert.equal(brandEvidence({name}),null);
  }
  assert.equal(brandEvidence({name:'קוקה',fullName:'קולה'}),null);
  assert.equal(brandEvidence({name:'בירה',brand:'קוקה קולה'}),null);
  assert.equal(brandEvidence({name:'קולה זירו',brand:'ספרייט'}),null);
  assert.equal(brandEvidence({name:'קרם ניוואה'}).brand,'ניבאה');
  assert.equal(brandEvidence({name:'בירה קרלסברג',brand:'קוקה קולה'}).brand,'קרלסברג');
});

test('a private brand on the product wins over a packer, and source names alone stay out',()=>{
  const eggs={id:'7290001201640',name:'30ביצי אומגה3 שופרסל',brand:'מ.לסר'};
  assert.equal(brandLabel(eggs,true),'Shufersal');
  assert.equal(brandLabel({name:'ספגטי',brand:'אסם'}),'');
  assert.equal(brandLabel({name:'ספגטי',brand:'אסם',featured:true}),'אסם');
  assert.equal(brandLabel({name:'בקבוק',brand:'טובורג'}),'');
  assert.equal(brandLabel({name:'קפה',manufacturer:'עלית'}),'');
  assert.equal(brandLabel({name:'תנובה',kind:'weighed'}),'');
  assert.equal(brandLabel({name:'משקה',brand:'כללי',review:'changed'}),'');
});
test('a shared label requires complete agreement and partial groups do not inherit one label',()=>{
  const a={name:'שוקו יטבתה'}, b={name:'שוקו יוטבתה'}, c={name:'שוקו תנובה'}, d={name:'שוקו'};
  assert.equal(brandLabel({choices:[a,b]},true),'Yotvata');
  assert.equal(brandLabel({choices:[a,d]}),'');
  assert.equal(brandLabel({choices:[a,c,d]}),'כמה מותגים');
  assert.equal(brandLabel({choices:[c,a]},true),'Multiple brands');
  assert.equal(brandLabel({choices:[]}), '');
});

test('context distinguishes dairy from electronics, and toiletries from coffee',()=>{
  assert.equal(brandLabel({name:'מולר טלוויזיה'}),'');
  assert.equal(brandLabel({name:'יוגורט מולר'},true),'Müller');
  assert.equal(brandLabel({name:'קפה קרמה'}),'');
  assert.equal(brandLabel({name:'קרמה תחליב רחצה'}),'קרמה');
  assert.equal(brandLabel({name:'באדי תות 3% 125 גרם'}),'באדי');
});

test('real manufacturer labels cannot masquerade as consumer brands',()=>{
  const cosmetics={id:'3600542431996',name:'צבע שיער קולור נטורל5.15',size:'1 יחידות',brand:'לוריאל'};
  assert.equal(brandLabel(cosmetics,true),'Garnier');
  for(const brand of ['לוריאל','סנו','מיה','תנובה','ניוואה','רמי לוי']){
    const p={id:'30001234',name:'מוצר',brand,manufacturer:brand};
    assert.equal(brandEvidence(p),null);
    assert.equal(brandOptions([p]).size,0);
  }
  assert.equal(brandEvidence({...cosmetics,name:'צבע שיער לא מזוהה'}),null);
  assert.equal(brandLabel({name:'קרם ידיים קרמה 100 מ'}),'קרמה');
  assert.equal(brandLabel({name:'כובע מצחייה נייק'},true),'Nike');
  assert.equal(brandLabel({name:'יוג.מולר מיקס גליליות170'}),'מולר');
  assert.equal(brandLabel({name:'שלגון מגנום דאבל 71 גר גלידות שטראוס'}),'מגנום');
});
