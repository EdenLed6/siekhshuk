import test from 'node:test';
import assert from 'node:assert/strict';
import {vegetableKey,vegetableArt} from '../dist/vegetable-art.mjs';

const key=name=>vegetableKey({name},'vegetables');
test('distinct herb leaves, stalks, roots, species, colors and cuts stay distinct',()=>{
  const names=['כוסברה','פטרוזיליה','שורש פטרוזיליה','שמיר','עירית','נענע','בזיליקום','בזיל אדום','רוזמרין','טימין','מרווה',
    'מנגולד','תרד','קייל','סלרי','סלרי ראש','בצל ירוק','בצל שאלוט','בצל אדום','בצל לבן','מקלות סלרי',
    'כרוב סיני','כרוב אדום','כרוב לבן קצוץ','כרוב אדום קצוץ','פטריות שמפיניון','פטריות שיטאקי','פטריות פורטובלה',
    'פטריות שמפיניון חתוכות','פטריות מלך היער','שיני שום קלופות','שום ארוז','פלפל צילי','פלפל חלפיניו','פלפלונים',
    'עגבניות שרי צהוב','עגבניות שרי תמר','עגבניות שרי מיקס','עגבניות שרי כתום','מלפפון בייבי','שבבי גזר','גזר צבעוני'];
  const drawings=names.map(name=>{
    const id=key(name),svg=vegetableArt(id);
    assert.match(id,/^veg-/,name);
    assert.match(svg,/^<svg .*<\/svg>$/,name);
    return svg;
  });
  assert.equal(new Set(drawings).size,drawings.length);
  assert.equal(key('סלק עלים'),key('מנגולד'));
  assert.equal(key('קורנית'),key('טימין'));
  assert.equal(key('פלפל צ\'ילי'),key('פלפל צילי'));
  assert.notEqual(key('נענע'),key('נענע בשקית'));
  assert.notEqual(key('פטריות שמפיניון'),key('פטריות שמפיניון מארז'));
});
test('vegetable art excludes processed goods, unrelated prefixes, fruit and lettuce',()=>{
  for(const name of ['זרעי כרוב','גזר לבן 100זרעים','ממרח פטריות','כרוב במיונז','כרובית קפואה','בצל מקורמל','סלקטד פרנץ','חסה ערבית','מיקס חסות','אבוקדו','פטריות ממולאות','פטריות מיובשות','שמן בזיליקום','פלפל שחור טחון','סלק מבושל','מלפפונים בחומץ','עלי חסה שטופים'])assert.equal(key(name),'',name);
  assert.equal(vegetableKey({name:'בזיליקום'},'pantry'),'');
  assert.equal(vegetableArt('veg-<script>'),'');
  assert.doesNotMatch(vegetableArt(key('נענע <script>')),/script/);
});
test('washed greens and florets retain their species on the catalog shelf',()=>{
  const names=['עלי כוסברה שטופים (ק)','עלי שמיר שטופים (ק)','עלי פטרוזיליה שטופים (ק)','עלי רוקט שטופים (ק)',
    'פרחי ברוקולי שטופים (ק)','פרחי כרובית שטופים (ק)','שבבי גזר שטופים (ק)','ברוקלי וכרובית שטופי (ק)'];
  const actual=names.map(name=>vegetableKey({name,category:'חטיפים ומתוקים'}));
  assert.equal(new Set(actual.map(vegetableArt)).size,names.length);
  assert.ok(actual.every(Boolean));
  assert.notEqual(key('פטריות טריו אקזוטי מארז'),key('פטריות פורטבלו מארז'));
  assert.notEqual(key('פלפל רצועות פלפל מרוקאי חריף'),key('פלפל חריף'));
});
