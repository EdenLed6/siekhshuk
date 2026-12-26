import {test} from 'node:test';
import assert from 'node:assert/strict';
import {catalogText} from '../dist/catalog-search.mjs';
import {pantryRecipe,renderPantry} from '../dist/pantry-art.mjs';

const recipe=(name,dept='pantry')=>pantryRecipe(catalogText(name),dept);
test('ingredients, extracts and baked goods respect explicit product and department cues',()=>{
  for(const [name,dept,model] of [
    ['קמח פיצה','pantry','powder'],['רוטב לפיצה','pantry','sauce'],
    ['פירורי לחם','bakery','crumbs'],['לחם שיפון פרוס','bakery','slice'],
    ['חלה מתוקה','bakery','braid'],['שמן זית כתית','pantry','cruet'],
    ['חומוס שלם','pantry','pearls'],['חומוס עם טחינה','pantry','hummus'],
    ['פסטה ספגטי','pantry','strands'],['פסטה מסולסלת','pantry','spirals'],
    ['שקדים טחונים','pantry','crumbs'],['שקדים קלויים','pantry','nuts'],
    ['פילה סלמון','meat','fillet'],['נקניקיות עוף','meat','links'],
    ['מנגו קפוא','frozen','cubes'],['גלידת מנגו','frozen','scoops']
  ])assert.equal(recipe(name,dept)?.model,'pantry-'+model,name);
});

test('unrelated products, equipment, pet food and ambiguous alternatives are excluded',()=>{
  for(const [name,dept] of [
    ['שמן עיסוי','pantry'],['תרסיס שמן קנולה','pantry'],['שמן זית','care'],
    ['תערובת להכנת לחם','bakery'],['סכין לחם','bakery'],['בצק','care'],
    ['קציצות צמחוניות','meat'],['קבב מהצומח','frozen'],['המבורגר לכלב','meat'],
    ['פסטרמה לחתול','meat'],['סלט טונה','meat'],['מקלות קינמון','pantry']
  ])assert.equal(recipe(name,dept),undefined,name);
});

test('the silhouettes of foods with similar colours stay distinct without text or external resources',()=>{
  for(const [[left,a],[right,b]] of [
    [['מנגו','frozen'],['רביולי בטטה','pantry']],
    [['סלט כרוב לבן'],['פירורי לחם לבן']],
    [['סופגניות','bakery'],['לחמניות','bakery']],
    [['גרעיני חמניות לבנים'],['אורז לבן']],
    [['אוכמניות','frozen'],['פתיתים סלק']],
    [['שעועית ירוקה','frozen'],['פסטה פנה ירוקה']]
  ]){
    const one=recipe(left,a),two=recipe(right,b);
    assert.equal(one.colour,two.colour,left);
    assert.notEqual(renderPantry(one),renderPantry(two),left);
  }
  const hostile=recipe('רוטב עגבניות <script> חומר 889899877 <image>');
  assert.deepEqual(hostile,recipe('רוטב עגבניות'));
  const svg=renderPantry(hostile);
  assert.match(svg,/^<svg viewBox="0 0 120 96"/);
  assert.doesNotMatch(svg,/script|<image|style=|<text|NaN|undefined|889899877|url\(|href=/i);
  assert.notEqual(svg,renderPantry(recipe('רוטב פסטו')));
});
