import test from 'node:test';
import assert from 'node:assert/strict';
import {classifyProduct} from '../dist/departments.mjs';
import {indexItem} from '../dist/catalog-search.mjs';
import {reviewedShelf} from '../dist/reviewed-shelves.mjs';

const examples = [
  ['7290016319309','פמלי פרלי 1ליטר מאסק','טאהא קימיה','1 ליטר','care/bath'],
  ['3600542399272','גרניה ספריי הילארונית150','SOPROCOS, ST QUENTIN','150 מיליליטר','care/hygiene'],
  ['3600523193158',"מג'יק ריטאצ' 2 חום",'לוריאל ליברמו','75 מיליליטר','care/hair'],
  ['9002240009011','פיטידנט 32 טבליות','דנטל','1 יחידות','care/teeth'],
  ['810912031968','ברזיליאן מיסט 40 240 מ"ל','SOL DE JANEIRO','240 מיליליטר','care/perfume'],
  ['7290114605342','פירסט סמייל פדים מדיום','סין','1 קילוגרם','baby/more'],
  ['7290016437454','דיפנד תחתון סופג לגברS/M','','1 יחידות','care/hygiene'],
  ['7290113705562','HyPerNaturalפלטתצלליות','NATASHA DENONA','1 יחידות','care/beauty'],
  ['7290019715368','בראוני ברונזר מטפח30מל','WECKERLE','30 מיליליטר','care/beauty']
];

test('reviewed imported and abbreviated products reach dedicated care and baby shelves',()=>{
  for(const [id,name,brand,size,path] of examples){
    const shelf=classifyProduct(indexItem({id,name,brand,size,review:id==='7290016319309'?'changed':undefined,category:'מוצרים נוספים'}));
    assert.equal(shelf.id+'/'+shelf.sub,path,name);
  }
});

test('changing any reviewed identity field retires the placement',()=>{
  for(const [id,name,brand,size,path] of examples){
    const original={id,name,brand,size,...(id==='7290016319309'?{review:'changed'}:{})};
    assert.equal(reviewedShelf(original),path);
    for(const key of Object.keys(original)){
      assert.equal(reviewedShelf({...original,[key]:original[key]+'X'}),'',key);
    }
  }
});

test('similar wording in food, laundry and ambiguous records gives no care placement',()=>{
  for(const name of ['תרסיס על בסיס שמנים','גל כב.פרסיל בייבי 2.5 ל','בייבי ברוקולי','מברשת למנגל','אדידס יבואן רשמי','סט מברשות']){
    assert.equal(reviewedShelf({id:'new',name}),'',name);
  }
});
