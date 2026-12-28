import test from 'node:test';
import assert from 'node:assert/strict';
import {lettuceArt,lettuceKey} from '../dist/lettuce-art.mjs';

const draw=name=>lettuceArt(lettuceKey({name}));

test('lettuce varieties and presentations are distinguishable in the drawing itself',()=>{
  const names=[
    'חסה מהדרין','חסה ערבית','חסה אייסברג','חסה סלנובה','חסה לאליק','חסה לאליק צבעונית',
    'חסה ליטל ג\'אם)ק(','חסה סינית פקצ`וי משק בכור','חסה לבבות','זוג לבבות חסה',
    'זוג חסה אייסברג','חסה אייסברג חיתוך גס','עלי חסה שטופים בד"ץ','עלי חסה רומית מרינה',
    'עלי חסה סלנובה שטופי (ק)','עלי חסה לאליק שטופים (ק)','בייבי חסה טעם הטבע',
    'חסה סלנובה-מגשית חסלט','חסה ערבית בשקית יחיד','עלי חסה בקופסא עם מכ','צמד חסות יבולי הכפר',
  ];
  const images=names.map(draw);
  for(const svg of images){
    assert.match(svg,/^<svg viewBox="0 0 100 76".*<\/svg>$/);
    assert.doesNotMatch(svg,/<(?:script|image|text)|href|url\(|\bid=|NaN|undefined/i);
  }
  assert.equal(new Set(images).size,names.length);
  assert.equal(draw('חסה מהדרין'),draw('חסה'));
  assert.equal(draw('חסה רומית'),draw('חסה ערבית'));
  assert.equal(draw('חסה לליק'),draw('חסה לאליק'));
  assert.equal(draw('לבבות קיסר טעם הטבע'),draw('לבבות חסה'));
  assert.equal(draw('זוג לבבות קיסר'),draw('זוג לבבות חסה'));
  assert.notEqual(draw('חסה אייסברג שטופה'),draw('עלי חסה שטופים'));
  assert.notEqual(draw('חסה אייסברג קצוצה'),draw('חסה קצוצה'));
  assert.notEqual(draw('עלי חסה שטופים'),draw('עלי חסה'));
  assert.notEqual(draw('חסה רגילה ארוזה'),draw('חסה רגילה'));
  assert.notEqual(draw('חסה רומית שטופה'),draw('חסה רומית'));
  assert.notEqual(draw('לבבות חסה שטופים'),draw('עלי חסה שטופים'));
  assert.equal(draw('חסה אייסברג קצוצה 28'),draw('חסה אייסברג חיתוך גס'));
});

test('lettuce illustrations do not rely on aliases, brands or untrusted SVG inputs',()=>{
  for(const name of ['זרעי חסה מיקס 20 זרעים','זרעים מיקס חסות','חסה זרעים','מיקס זרעי חסה',
    'סלט עם חסה','כריך טונה חסה','בקבוק מעוצב לליקר','עלי תרד','אייסברג וודקה','חסה מיובשת',
    'לבבות קיסר רוטב','רוטב לבבות קיסר','סלט לבבות קיסר']){
    assert.equal(lettuceKey({name,brand:'חסה',alias:'חסה'}),'',name);
  }
  assert.equal(lettuceKey({}),'');
  assert.equal(lettuceArt('lettuce-<script>'),'');
  assert.equal(lettuceArt('constructor'),'');
  assert.equal(draw('חסה <script>'),draw('חסה'));
});
