import test from 'node:test';
import assert from 'node:assert/strict';
import {brandLabel,brandEvidence} from '../dist/brand-picker.mjs';

test('lactose-free cheese and milk show their consumer brands, independent of manufacturer',()=>{
  const milk={id:'7290114310239',name:'חלב מוע.נטול לקטוז2% 1.5',size:'1.50 ליטר',brand:''};
  assert.equal(brandLabel(milk),'טרה');
  assert.equal(brandLabel(milk,true),'Tara');
  for(const change of [{id:'000'},{size:'1 ליטר'},{name:'חלב אחר'},{fullName:'חלב אחר'},{brand:'אחר'},{review:'changed'}]){
    assert.equal(brandEvidence({...milk,...change}),null);
  }
  const cheese={id:'7290114313582',name:'גבינת נעם נטול לקטוז200ג',size:'200 גרם',brand:''};
  assert.equal(brandLabel(cheese),'נעם');
  assert.equal(brandLabel(cheese,true),'Noam');
  assert.equal(brandLabel({name:'מארז נעם'}),'');
});
test('role declarations and unrelated flavor references cannot supply brand names',()=>{
  for(const name of ['קרקרים יצרן: אסם','מוצר יבואן רשמי: שופרסל','עוגה בטעם אוראו','עוגיות משווק על ידי אסם','טבליות תואמות לפיניש','חלב יצרן טרה','משקה imported by Tnuva']){
    assert.equal(brandLabel({name}),'',name);
  }
  assert.equal(brandLabel({name:'עוגיות אוראו יבואן: אסם'}),'אוראו');
});
