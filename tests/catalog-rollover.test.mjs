import test from 'node:test';
import assert from 'node:assert/strict';
import * as catalog from '../dist/catalog-search.mjs';
import {classifyProduct} from '../dist/departments.mjs';
import {reviewedShelf} from '../dist/reviewed-shelves.mjs';
import {comparablePack} from '../dist/catalog-groups.mjs';

test('approved shelf states follow only the reviewed identity and never clear price review',()=>{
  const product={id:'8445291537590',name:'פליקס שלוקים עוף 40גרם',brand:'כללי',size:'40 גרם'};
  assert.equal(reviewedShelf(product),'pets/cats');
  const held=Object.freeze({...product,review:'changed'});
  assert.equal(reviewedShelf(held),'pets/cats');
  assert.equal(comparablePack(held),false);
  for(const patch of [{review:'missing'},{review:'invalid'},{name:'עוף טרי'},{size:'1 קילוגרם'},{brand:'אחר'},{kind:'weighed'}])
    assert.equal(reviewedShelf({...held,...patch}),'');
});

test('batteries, makeup wipes and plate packs override misleading generic categories',()=>{
  for(const [name,path] of [
    ['סוללות GP אלקליין רב','electronics/power'],['מגבוני הסרת איפור לעור רגיש','care/beauty'],
    ['צלחות נייר 23סמ עגול','occasion/table']
  ]){
    const result=classifyProduct(catalog.indexItem({name,category:'משקאות'}));
    assert.equal(result.id+'/'+result.sub,path);
  }
});

test('pet food and a grape drink are recognized without converting ordinary feta',()=>{
  for(const [id,name,size,path] of [
    ['6977681740485','פטה בטעם טונה 100 גרם','1 קילוגרם','pets/more'],
    ['6970053870483','סנדוויץ חטיפי ברווז 80 גרם','1 קילוגרם','pets/dogs'],
    ['8850389111680','מוגו מוגו ארטיק ענבי','1000 מיליליטר','drinks/soft']
  ]){
    assert.equal(reviewedShelf({id,name,size}),path);
    assert.equal(reviewedShelf({id,name:'גבינת פטה',size}),'');
  }
});

test('conflicting kilogram fields stay in the source but cannot be used as a confirmed pack size',()=>{
  const product=catalog.indexItem({id:'6977681740485',name:'פטה בטעם טונה 100 גרם',size:'1 קילוגרם'});
  assert.equal(product.size,'1 קילוגרם');
  assert.ok(!product.searchKey.includes('קילוגרם'));
  assert.equal(catalog.packSizeConflict(product),true);
  assert.equal(catalog.searchIndexed([product],[],'6977681740485')[0],product);
  for(const patch of [{unit:'kg'},{kind:'weighed'},{size:'100 גרם'},{name:'אורז 1000 גרם'},{name:'מארז 2 * 500 גרם'},{name:'מארז 500 גרם x 2'}])
    assert.equal(catalog.packSizeConflict({...product,...patch}),false);
});
