import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reviewedShelf} from '../dist/reviewed-shelves.mjs';

test('an ambiguous dessert name uses the reviewed barcode, not the word mascarpone',()=>{
  const frozen={id:'7290101114604',name:'טריקולד מסקרפונה 1.2 ק"ג',brand:'',size:'1.20 ליטר'};
  assert.equal(reviewedShelf(frozen),'frozen/ice');
  assert.equal(reviewedShelf({...frozen,size:'1.20 קילוגרם'}),'');
});

test('reviewed food assignments retire when the SKU identity changes',()=>{
  const pasta={id:'8076809523714',review:'changed',name:'ברילה צ.מ טליאטלה 50',brand:'ברילה',size:'500 גרם'};
  assert.equal(reviewedShelf(pasta),'pantry/grains');
  for(const field of Object.keys(pasta)){
    assert.equal(reviewedShelf({...pasta,[field]:''}),'',field);
    assert.equal(reviewedShelf({...pasta,[field]:'invalid'}),'',field);
  }
});

test('same truncated pet treat title can refer to two different species',()=>{
  const treat={name:'א.ש. מיני רולים רכים',brand:'',size:'1 יחידות'};
  assert.equal(reviewedShelf({...treat,id:'8595657306817'}),'pets/dogs');
  assert.equal(reviewedShelf({...treat,id:'8595657306824'}),'pets/cats');
  assert.equal(reviewedShelf(treat),'');
});

test('food words in branded products and cosmetics need context',()=>{
  assert.equal(reviewedShelf({id:'7290120091146',name:'גומיבורגר 9 יח20* גרם',brand:'גונגדונג סאטר פודס',size:'180 גרם'}),'snacks/sweet');
  assert.equal(reviewedShelf({id:'7290010193394',name:'מ.ב גלאט תה מעושן 20',brand:'מ.א.ד.פ',size:'200 גרם'}),'meat/deli');
  assert.equal(reviewedShelf({id:'7290019715368',name:'בראוני ברונזר מטפח30מל',brand:'WECKERLE',size:'30 מיליליטר'}),'care/beauty');
  assert.equal(reviewedShelf({id:'9000100886383',name:'פאלטה נטורלס קולור ל',brand:'הנקל',size:'1 יחידות'}),'care/hair');
});
