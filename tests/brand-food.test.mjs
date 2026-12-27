import test from 'node:test';
import assert from 'node:assert/strict';
import {brandLabel} from '../dist/brand-picker.mjs';

test('distinctive food and tobacco names require compatible title evidence',()=>{
  for(const [name,he,en] of [
    ['גבינת חלומי 24% 200ג גד','מחלבות גד','Gad Dairy'],
    ['ארטיק שוקולד קרמל מלוח תמרה','תמרה','Tamara'],
    ['גלידה בטעם וניל1קג RUD','RUD','RUD'],
    ['טבלת היידי חלב מילוי','היידי','Heidi'],
    ['טונה פוסידון במים 98','פוסידון','Poseidon'],
    ['גלידת וניל קרמל DADU 250','DADU','DADU'],
    ['משקה אנרגיה מונסטר500 מל',"מונסטר אנרג'י",'Monster Energy'],
    ['קפסולות ארומה אספרסו','ארומה','Aroma'],
    ['יין בלו נאן מוסקטו','בלו נאן','Blue Nun'],
    ['הר חרמון רוזה 750 מ"ל','הר חרמון','Mount Hermon'],
    ['גמלא קברנה סוביניון','גמלא','Gamla'],
    ['בלנד לבן אימפרשן 750','אימפרשן','Impression'],
    ['בירה בלו מון 330 מ"ל','בלו מון','Blue Moon'],
    ['וודקה פינלנדיה 700 מל','פינלנדיה','Finlandia'],
    ['טבק צ`סטרפילד פיין וירג`יניה','צ׳סטרפילד','Chesterfield'],
    ['אל די סלימס פאקט','אל די','LD'],
    ['טבק נקסט אוריגינל','נקסט','Next'],
    ['טיים רד פאקט','טיים','Time'],
    ['סיגריות ווינסטון אקווה בודד','וינסטון','Winston']
  ]){
    assert.equal(brandLabel({name}),he,name);
    assert.equal(brandLabel({name},true),en,name);
    assert.equal(brandLabel({name:'מוצר',brand:he,importer:en,manufacturer:he}),'',name);
    assert.equal(brandLabel({name,brandConflict:true}),'',name);
  }
});

test('similar names, flavor references and truncated large sizes stay unassigned',()=>{
  for(const name of ['צלחות קריסטל שקוף גד','זרעי גד','זיתים יבנה ירוקים גד',
    'אוזנית מונסטר MH2216','סבון נוזלי ארומה בני','בירה היידי פילזנר 500 מל',
    'ממרח חלפיניו תמרה 200 גרם','ארטיק בטעם תמרה','שמלת ווג','טיול להר חרמון',
    'גבינת בלו','שוקולד יבואן היידי','סומק בלדי 100 גרם','נקסט לילך','פאקט מגבונים','קבב בלדי','פיצה עם גבינת גד','כוס יין הר חרמון','תיק טבק כאמל',
    'כוס יין גולף','מארז תבלינים למנגל בלדי','אריזת מתנה צסטרפילד','אבקת חלב 1 קג גד'])
    assert.equal(brandLabel({name}),'',name);
  assert.equal(brandLabel({name:'גד',fullName:'גבינת חלומי'}),'');
});
