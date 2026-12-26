import {test} from 'node:test';
import assert from 'node:assert/strict';
import {careRecipe,renderCare} from '../dist/care-art.mjs';

test('scented products are not perfume, applicators and accessories are not contents',()=>{
  assert.equal(careRecipe('קרם ידיים מבושם 75מ','care').model,'care-hands');
  assert.equal(careRecipe('תרסיס אקונומיקה','cleaning').model,'care-cleaner');
  assert.equal(careRecipe('דלי מטליות לחיטוי','cleaning').model,'care-wipes');
  assert.equal(careRecipe('חיתולי טטרה','baby').model,'care-linen');
  assert.equal(careRecipe('בקבוק 500 מל טריטן','cleaning').model,'care-water');
  assert.equal(careRecipe('בקבוק אנטי קוליק 160מל','baby').model,'care-bottle');
  assert.equal(careRecipe('אייליינר עמיד','care').model,'care-eyeliner');
  for(const title of ['ללא בושם','סבון ללא בושם','מבושם','מעמד למברשות','קלנדולה לאזור חיתול מארז']){
    assert.equal(careRecipe(title,'baby'),undefined,title);
  }
});

test('care art distinguishes a product from an accessory, a refill and an unrelated department',()=>{
  for(const [t,dept] of [
    ['מרכך כביסה','care'],['מתקן לסבון','care'],['מארז מתנה בושם','care'],
    ['מברשת לניקוי בקבוק','cleaning'],['מרכך שיער','cleaning'],
    ['מילוי למבשם אוויר','cleaning'],['שקיות לחיתולים','baby'],
    ['מברשת שיניים','snacks'],['מחזיק מברשות שיניים','care'],
    ['כרית נוי','care'],['מסיר לק','care'],['חלב לתינוק','baby'],
    ['שקית למכונת כביסה','cleaning']
  ])assert.equal(careRecipe(t,dept),undefined,t);
});

test('related care products and documented variants have distinct renderings',()=>{
  for(const [dept,names] of [
    ['care',['שמפו','שמפו קוקוס','שמפו קמומיל','מרכך שיער','מרכך שיער קוקוס','קרם ידיים','סרום לפנים','סבון נוזלי','סבון מוצק','דאודורנט רול און','דאודורנט ספריי','שמפו 100 מל','שמפו 750 מל']],
    ['care',['בושם','אדפ 50 מל','אדט 50 מל','אדט 100 מל','בושם ורוד','בושם שחור']],
    ['care',['מברשת שיניים','משחת שיניים','חוט דנטלי','קיסמי שיניים','מסקרה','אייליינר','לק לציפורניים','ליפסטיק']],
    ['cleaning',['מרכך כביסה','נוזל כביסה','נוזל כלים','תרסיס לניקוי חלונות','תרסיס מסיר שומנים','אקונומיקה','אטבי כביסה','סל כביסה','רדיד אלומיניום','נייר אפיה','תבנית אפיה','דלי']],
    ['baby',['מוצץ','בקבוק לתינוק','חיתולים','מגבונים לתינוק','טלק לתינוק','משחת החתלה']]
  ]){
    const drawings=new Set();
    for(const title of names){
      const spec=careRecipe(title,dept);
      assert.ok(spec?.model.startsWith('care-'),title);
      assert.equal(Object.keys(spec)[0],'model');
      const svg=renderCare(spec);
      assert.match(svg,/^<svg viewBox="0 0 120 96"/);
      assert.doesNotMatch(svg,/undefined|NaN|href|url\(|id=|<script/);
      assert.equal(drawings.has(svg),false,title);
      drawings.add(svg);
    }
  }
});

test('care artwork uses closed geometry and palette values only',()=>{
  const token='"><script>alert(1)</script>';
  assert.doesNotMatch(renderCare({...careRecipe('שמפו '+token,'care'),tone:token,size:token,note:token}),/alert|script|undefined/);
  assert.deepEqual(careRecipe('שמפו 7290000000000','care'),careRecipe('שמפו','care'));
  assert.equal(renderCare({model:'care-'+token}),'');
});
