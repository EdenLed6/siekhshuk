import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewedShelf} from '../dist/reviewed-shelves.mjs';

const cleaner={id:'7290115480757',name:'ברף כ.אסלה אקונומיק50*3ג',brand:'הנקל',size:'150 גרם'};

test('reviewed household shelf follows the exact packaged product',()=>{
  assert.equal(reviewedShelf(cleaner),'cleaning/clean');
  assert.equal(reviewedShelf({id:'7296073375548',name:'סולם 2 שלבים ביתי KR-102',brand:'כללי',size:'1 יחידות'}),'cleaning/tools');
  assert.equal(reviewedShelf({id:'7290116514024',name:'עקביות בנות חמישייה',brand:'',size:'1 יחידות'}),'other/clothes');
  assert.equal(reviewedShelf({id:'7290000302126',name:'אירופה פקט',brand:'דובק בע"מ',size:'1 יחידות'}),'smoking/cigarettes');
});

test('no carryover to changed products, ambiguous brands, pastries or dental brushes',()=>{
  for(const patch of [{id:'0'},{name:'קרם'},{brand:''},{size:'1 יחידות'},{review:true},{kind:'weighed'}]){
    assert.equal(reviewedShelf({...cleaner,...patch}),'');
  }
  for(const name of ['אדידס יבואן רשמי','סיגרים בשר 1 קג','איזולה קצרה 1.9/5 מ"מ']){
    assert.equal(reviewedShelf({name}),'');
  }
});
