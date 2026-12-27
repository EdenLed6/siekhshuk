import test from 'node:test';
import assert from 'node:assert/strict';
import {brandLabel} from '../dist/brand-picker.mjs';
import {nonfoodLabels,nonfoodSeries,mentionsNonfoodSeries} from '../dist/brand-nonfood.mjs';

test('the fast range prefilter admits a fixture for every documented nonfood pattern',()=>{
  const titles=[
    'smushy balm','lip iv gloss','fat oil lip','epic wear eyeliner','bare with me concealer',
    'lip lingerie lipstick','marshmellow primer','duck plump liner','the brow glue styler',
    'pro fix corrector','buttermelt bronzer','buttermlt glaze tint','on the rise mascara',
    'lift n snatch brow','goof proof brow pencil','badgal bang mascara','absolue cream',
    'renergie serum','hypnose mascara','labsolu rouge lipstick','teint idole bronzer',
    'la vie est belle parfum','colorstay concealer','super lustrous lipstick',
    'super stay lipstick','superstay foundation','fit me powder','sky high mascara',
    'excellence hair color','infallible lipstick','infallible matte foundation','lash clash mascara',
    'loveshine lipstick','black opium parfum','myslf parfum','hydro boost cleanser',
    'double wear concealer','moisture surge serum','densifique shampoo','metal detox serum',
    'hy gen primer','procomfort tampons','mammafeel בקבוק','brazilian bum bum cream',
    'פודרה לונגיוטי','idyllic powder','seedology serum','hydra sublime cream','true match concealer'
  ];
  for(const [brand,rule] of nonfoodSeries){
    const title=titles.find(text=>rule.test(text));
    assert.ok(title,rule.source);
    assert.ok(mentionsNonfoodSeries.test(title),title);
    assert.equal(brandLabel({name:title}),brand,title);
  }
  assert.ok(!mentionsNonfoodSeries.test('daily shampoo'));
});

test('nonfood labels and documented ranges require a specific same-title match',()=>{
  for(const [name,brand] of [
    ['שפתון סופר סטיי מאט05','מייבלין'],['שפתון מאט אינק 125 יח','מייבלין'],
    ['אקסלנס ניודס בלונד כההU','לוריאל'],['צבע לשיער נטורטינט','נטורטינט'],
    ['פרמיו פטה כבש לכלב','פרמיו'],['פרמיו דליקט טונה וסר','פרמיו'],
    ['סבון אסלה ויטאלטי3*50ברף','ברף'],['מוצץ לאבי פריים','לאבי'],
    ['מוסטלה משחת החתלה','מוסטלה'],['טמפוני או-בה סופר','או בה'],
    ['גלוס עמיד LIP IV 07','ניקס'],['קונסילר BARE WITH ME 1','ניקס'],
    ['סרום הידרובוסט 30 מ"ל','נוטרוגינה'],['פודרה אידיליק מינרלית','ג׳ייד'],
    ['Goof Proof עפרון גבות 04','בנפיט'],['דנסיפיק שמפו לגבר','קרסטס'],
    ['שמפו מטאל דיטוקס','לוריאל פרופסיונל'],['מסקרה היפנוז דרמה','לנקום'],
    ['LASH CLASH 01 מסקרה','איב סן לורן'],['קונסילר קולורסטיי 21','רבלון'],
    ['דאבל וור קונסילר עמיד','אסתי לאודר'],['HY-GEN פריימר סרום','נטשה דנונה']
  ]){
    const row={name,brand:'ספק',manufacturer:'מפעל'};
    assert.equal(brandLabel(row),brand,name);
    assert.ok(brandLabel(row,true),name);
    assert.equal(brandLabel({...row,brandConflict:true}),'',name);
  }
});

test('ignore lookalikes, accessories, shortened premium, and unrelated company fields',()=>{
  for(const name of ['מגבות פלא סושי פרמיו','כוס מאג זכוכית פרמיו','כפית פרמיום',
    'אקסלנס שוקולד מריר','אקסלנס','מסקרה פרו','כיסוי לקונסילר BARE WITH ME',
    'מסקרה דמוי היפנוז','צללית INK','מסקרה היפנוז מייבלין','סרום להבהרת פנים',
    'שמפו יבש לייבוש מהיר','מוצר יבואן נטורטינט צבע לשיער','טקסט או בה מילים',
    'מאכל לחתול','מוצץ פריים','דאבל וור שפתון','צבע שיער קולורסטיי'])
    assert.equal(brandLabel({name}),'',name);
  assert.equal(brandLabel({name:'דנסיפיק',fullName:'שמפו לגבר'}),'');
  for(const names of nonfoodLabels)for(const label of names)
    assert.equal(brandLabel({name:'מוצר',brand:label,manufacturer:label,importer:label}),'',label);
});
