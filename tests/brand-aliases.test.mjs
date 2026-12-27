import assert from 'node:assert/strict';
import test from 'node:test';
import {brandEvidence,brandLabel} from '../dist/brand-picker.mjs';
import aliases,{aliasExtensions,titleContexts} from '../dist/brand-aliases.mjs';

test('additional labels require consumer title evidence and preserve the English label',()=>{
  for(const [name,brand,en] of [
    ['קמח תירס 400 גרם מיה','מיה','Mia'],
    ['מטליות לחות פרקט10 ניקול','ניקול','Nikol'],
    ['שמנת מתוקה טרה 250 מ','טרה','Tara'],
    ['פתיתי עמק 28% 200 גרם','עמק','Emek'],
    ['אבקת כביסה אריאל שוש','אריאל','Ariel'],
    ['אריאל קפס לכתמים 41יח','אריאל','Ariel'],
    ['כייף תחליב רחצה שמן','כיף','Keff'],
    ['סכיני גילוח שיק נשים','שיק','Schick'],
    ['מיני קרלו שוניל 8*100גרם','קרלו','Carlo'],
    ['שמפו לחיזוק גליס 400מל','גליס','Gliss'],
    ['קליק ביסקוויט 65 גרם','קליק','Klik'],
    ['עגבניות שרי טעם הטבע','טעם הטבע','Taam Hateva'],
    ['לור קפסולות אספרסו','לור','L’OR'],
    ['רוטב פסטו פרסקו','פרסקו','Fresco'],
    ['ייגרמייסטר 700 מ"ל','ייגרמייסטר','Jägermeister'],
    ['סלרי יבולי הכפר','יבולי הכפר','Yevulei Hakfar'],
    ['בן גריס גלידה','בן אנד ג\'ריס','Ben and Jerry\'s'],
    ['PARO 1061 קיסם שיניים','פארו','Paro'],
    ['קברנה הר תבור 750 מ"ל','יקב תבור','Tabor Winery'],
    ['ממרח שוקולד אם אנד אם','אם אנד אם','M&M’s'],
    ['AIWA Webos Qied SMART','AIWA','AIWA'],
    ['סלט חצילים מונטה קרלו','סלטי מונטה קרלו','Monte Carlo Salads'],
    ['וילדה-מטליות רב שימושיות','וילדה','Vileda'],
    ['גב.נפולאון שום-שמיר 225ג','נפוליאון','Napoleon']
  ]){
    const p={name,manufacturer:'אחר',brand:'אחר'};
    assert.equal(brandEvidence(p)?.brand,brand,name);
    assert.equal(brandLabel(p,true),en,name);
    assert.equal(brandLabel({...p,review:'changed'}),'');
  }
});

test('ordinary words, product styles, short names and incidental brand references stay unassigned',()=>{
  for(const name of [
    'משקל עם לחצן טרה','מפת עמק יזרעאל','בובת אריאל','אריאל מסיבת תחפושות',
    'צלחת גליס 7 שקוף כסף','פס נפולאון','רכב קליק','צלחת מיה','סדין ניקול',
    'יין פאלאס בלנד אדום','אורז רמי','בוקסר קלוין','מיחם בוס','טבק טאץ',
    'כיף של משחק','שמיכה לילי','שמלת שיק','לק שיק כסף','וודקה קרלו',
    'מיץ בטעם ספרינג','מגבונים בניחוח הוואי','מברשת תואם ל וילדה','בקבוק עם פקק קליק',
    'מטלית אריאל','פיצה הוואי','קרם שיזוף הוואי','חלב אורגני מהגולן','סולם עלית המדרגה',
    'תבלין בטעם מיה','בירה ספרינג','שקית עם סגירת קליק','כרובית שמיר','רידיפיין מרכך קרטין400מל','רידיפיין סרום מאצה125מל',
    'כיסוי הפלא טפאל','שמן תירס אנטואן שוקחה ובניו בעמ','מארז קופסאות XL','אלבום תמונות מטיול להר תבור','עט פארו','בית האופה אורז','ספרינג רול עם פירות'
  ])assert.equal(brandLabel({name}),'',name);
});

test('new aliases never promote a manufacturer, importer, seller or chain to brand',()=>{
  assert.ok(aliases.length>0&&titleContexts.length>0&&aliasExtensions.length>0);
  for(const row of [...aliases,...aliasExtensions]){
    for(const label of row){
      assert.equal(brandLabel({name:'מוצר',manufacturer:label,importer:label,brand:label,chain:label,seller:label}),'',label);
    }
  }
});
test('official product ranges require a matching product type in the same title',()=>{
  for(const [name,brand] of [
    ['HY-GLAM פאונדיישן','נטשה דנונה'],['HY-GLAMפאודר פאונדיישן','נטשה דנונה'],['HY-GLAM-מייקאפ','נטשה דנונה'],['HY-GLAM-קונסילר','נטשה דנונה'],['HY-BLUSH סומק','נטשה דנונה'],
    ['מייקאפ Double Wear 1C1','אסתי לאודר'],['מייק-אפ Futurist סרום 1N','אסתי לאודר'],
    ['מייק אפ פיט מי 230','מייבלין'],['מייק אפ קולורסטיי 110','רבלון'],
    ['טיינט אידול אולטרה 105W','לנקום'],['קונסילר טיינט איידול105W','לנקום'],
    ['לק גל קוטור 470','אססי'],['סרי אקספרט כרומה שמפו','לוריאל פרופסיונל'],
    ['גלוס מנפח DUCK PLUMP 01','ניקס'],['עפרון תוחם 03 LINE LOUD','ניקס'],
    ['אייליינר EPIC INK 01','ניקס'],['BARE WITH ME 05 מייקאפ','ניקס'],
    ['רויטליפט קרם יוםאדום50מל','לוריאל'],['TRUE MATCH מייק אפ C3','לוריאל'],
    ['קונסילר אינפליבל 330','לוריאל'],['מייק אפ איבן בטר 16','קליניק']
  ]){
    assert.equal(brandLabel({name}),brand,name);
    assert.equal(brandLabel({name:'מוצר',fullName:name}),brand,name);
    assert.equal(brandLabel({name:'מוצר',manufacturer:name}),'',name);
  }
  for(const name of ['משאבה למייקאפ Double Wear','מכנסיים DOUBLE WEAR','קונסילר היי גלם',
    'HY-BLUSH ריק','צבע לשיער קולורסטיי','מייק אפ פיט מיטב','משחק TRUE MATCH',
    'מייקאפ תואם Double Wear','עיפרון בצבע LINE LOUD','ליפ גלוס בסגנון DUCK PLUMP',
    'מייק אפ Double Wearful','שפתון קרם סרום Futurist','כיסוי למייקאפ TRUE MATCH','מייקאפ Double Wear מייבלין']){
    assert.equal(brandLabel({name}),'',name);
  }
  assert.equal(brandLabel({name:'HY-GLAM',fullName:'קונסילר'}),'');
  assert.equal(brandLabel({name:'קוקי תבניות מתקפלות'},true),'Cooky');
  assert.equal(brandLabel({name:'cookie שקיות ביסקוויט'},true),'');
});
