import {test} from 'node:test';
import assert from 'node:assert/strict';
import {displayName,sourceQuery} from '../dist/english-data.mjs';
import {indexItem,searchIndexed} from '../dist/catalog-search.mjs';

test('new pet food labels do not turn into feta cheese and preserve exact search',()=>{
  const food='פטה בטעם טונה 100 גרם';
  const products=[food,'גבינת פטה','סנדוויץ חטיפי ברווז 80 גרם'].map((name,i)=>indexItem({name,id:String(i)}));
  assert.equal(displayName(food),'Tuna-flavored pet pâté 100 g');
  assert.match(displayName('גבינת פטה'),/feta/i);
  assert.deepEqual(searchIndexed(products,[],'dog treats').map(p=>p.id),['2']);
  assert.deepEqual(searchIndexed(products,[],'פטה בטעם טונה').map(p=>p.id),['0']);
  assert.equal(displayName('מוגו מוגו ארטיק ענבי'),'Mogu Mogu grape drink');
});

test('smoking labels distinguish cartons, packs, rolling tobacco and accessories',()=>{
  for(const [name,english] of [
    ['טבק לגלגול נקסט פיין (40 גרם)','Next Fine rolling tobacco (40 g)'],
    ['מרלבורו פיוזן קפסולה פקט','Marlboro Fusion Capsule Carton'],
    ['חפיסת סיגריות','Pack of cigarettes'],
    ['נייר גילגול','Rolling paper'],
    ['פילטר לסיגריות 30 יח','Cigarette filters 30 units'],
    ['מצת קליפר','Clipper lighter'],
    ['סיגריה אלקטרונית','E-cigarette']
  ])assert.equal(displayName(name),english,name);
});

test('home and pet supplies use the full expression and preserve quantities and brands',()=>{
  for(const [name,english] of [
    ['ארדל דבק ריסים כהה .','Ardell dark eyelash glue.'],
    ['דבק סטיק 15 גרם','Glue stick 15 g'],
    ['רולר נייר דבק לניקוי','Adhesive cleaning roller'],
    ['דבק מגע שפורפרת','Contact adhesive tube'],
    ['דנטלייף חתול סלמון 40 גר','Dentalife for cats Salmon 40 g'],
    ['מזון לח לחתול','Wet cat food'],
    ['נר נשמה בכוס זכוכית 24 שעות','Memorial candle in a glass holder 24 hours'],
    ['נרות חנוכה','Hanukkah candles'],
    ['עיפרון גבות','Eyebrow pencil'],
    ['מגבונים להסרת איפור','Makeup remover wipes']
  ])assert.equal(displayName(name),english,name);
});

test('shared words do not turn other items into tobacco or glue products',()=>{
  for(const [name,english] of [
    ['קפה פילטר','Filter coffee'],
    ['עלי סיגר','Pastry sheets'],
    ['סיגרים בשר','Meat-filled pastry rolls'],
    ['תמצית וניל','Extract Vanilla'],
    ['קפסולות קפה','Capsules Coffee'],
    ['מדבקות','Stickers'],
    ['דבק 3 שניות','Instant glue (3 seconds)'],
    ['מיץ תפוזים','Orange juice'],
    ['074764650573','074764650573']
  ])assert.equal(displayName(name),english,name);
  assert.doesNotMatch(displayName('מטרייה'),/lighter/i);
  assert.doesNotMatch(displayName('תה ירוק אורגני קליפר'),/lighter/i);
  assert.doesNotMatch(displayName('צעצוע חתול'),/cat food/i);
});

test('English product search keeps an exact choice and the original Hebrew title',()=>{
  const names=['טבק לגלגול נקסט פיין (40 גרם)','קפסולות קפה','דבק סטיק 15 גרם','סיגרים בשר'];
  const items=names.map((name,i)=>indexItem({id:String(i+1),name,category:'מוצרים נוספים'}));
  for(const [q,id] of [['rolling tobacco','1'],['Next Fine','1'],['glue stick','3'],['דבק סטיק','3'],['pastry rolls','4']]){
    assert.deepEqual(searchIndexed(items,[],q).map(p=>p.id),[id],q);
  }
  assert.equal(sourceQuery('rolling tobacco'),'טבק לגלגול');
  assert.deepEqual(items.map(p=>p.name),names);
});
