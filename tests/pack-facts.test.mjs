import assert from 'node:assert/strict';
import {test} from 'node:test';
import {packFacts} from '../dist/pack-facts.mjs';

test('only unambiguous packaging words supply a form, including joined volumes and pack-size fields',()=>{
  for(const [form,name] of [
    ['carton','חלב 3% בקרטון 2 ליטר'],['bottle','חלב מועשר3%בקבוק1ל יטבתה'],
    ['can','בירה גולדסטאר פחית 500מל'],['jar','טחינה בצנצנת 500 גרם'],
    ['tub','יוגורט עיזים בדלי600ג'],['cup','יוגורט תות בגביע'],
    ['box','שוקולית בקופסא 500ג עלית'],['pouch','מחית תפוח גזר פאוץ90ג'],
    ['tube','שפופרת מוטי רכז עגבניות'],['pump','סבון ידיים עם משאבה'],
    ['spray','תרסיס לניקוי חלונות400מל'],['bag','חלב 3% מהדרין שקית 1 ל'],
    ['roll','נייר אפייה בגליל 20 מטר'],['pack','מארז שוקולד חלב'],
    ['pack','מאגדת גלידה וניל'],['pack','יוגורט 6*100 גרם'],['can','Soda can 330 ml']
  ])assert.deepEqual(packFacts({name}),{form,color:'',cap:''},name);
  assert.equal(packFacts({name:'חלב טרי',size:'קרטון 1 ליטר'})?.form,'carton');
});

test('no implied packaging from brand, ingredient, object for sale or conflicting evidence',()=>{
  for(const name of [
    'חלב נטול לקטוז 2%','ספרייט זירו 1.5 ליטר','מספריים','גלילי וופל שוקולד',
    'לחם הארץ גלילי קל','יין דלתון אדום גליל750','גבינת עיזים גליל','תבניות אפייה מקרטון',
    'כוסות קרטון לאספרסו','בקבוק תינוק 270מל','מנקה בקבוקים','שקית לבקבוק יין',
    'סט קופסת אוכל ובקבוק','בקבוק ריק','סט משאבה עם בלונים','מארז סיגריות',
    'קופון לבקבוק','פיקדון בקבוק חוזר','מארז שמפו + מרכך','שקית או קופסא גרנולה',
    'שקית אשפה 90*75','מארז פחית ובקבוק','חלב בבקבוק או בקרטון','גלילית בטעם וניל',
    'דלי משחק לחול','גביע גלידה','שמפו ללא משאבה','סט 3 בקבוקי שתייה',
    'אושן ספריי חמוציות','דיאודורנט ללא ספריי','שקית שומרת קור','מארז קרטון חלון כשר',
    'צנצנת זכוכית עם מכסה','אריזת מתנה צ׳סטרפילד','סוכריות בקבוק חלב'
  ])assert.equal(packFacts({name}),null,name);
  for(const p of [null,{}, {name:'חלב',brand:'קרטון',searchTerms:['בקבוק']},
    {name:'חלב בקרטון',review:'changed'}, {name:'משקה פחית',department:'smoking'},
    {name:'חלב בקרטון',size:'בקבוק 1 ליטר'}, {name:'חלב',size:'https://example.invalid/bottle'},
    {name:'ספיד סטיק גל 85גרם 5X',size:'85 גרם'}])
    assert.equal(packFacts(p),null,JSON.stringify(p));
});

test('colors require direct attribution to the packaging, never a flavor, brand or variety',()=>{
  for(const name of ['מיץ תפוזים בבקבוק','יין אדום בבקבוק','סבון משאבה ורוד','חלב בקרטון כתום'])
    assert.equal(packFacts({name})?.color,'',name);
  assert.deepEqual(packFacts({name:'חלב בקרטון בצבע כתום עם פקק בצבע כחול'}),{form:'carton',color:'#ed821b',cap:'#2166b1'});
});
