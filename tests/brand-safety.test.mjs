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
test('pack sizes cannot erase reviewed egg brands or supply an energy drink label',()=>{
  assert.equal(brandLabel({name:'ביצים ארוזות XL 12יחידות',id:'7290001201572'}),'מ. לסר');
  assert.equal(brandLabel({name:'ביצים 30יח ענקיות XL',id:'7290006684264'}),'ביצי הגליל');
  assert.equal(brandLabel({name:'משקה במארז XL'}),'');
  assert.equal(brandLabel({name:'משקה אנרגיה XL TEN'}),'אקס אל');
});
test('ambiguous series need context and cannot displace a distinct brand',()=>{
  assert.equal(brandLabel({name:'מרק דגש עוף שקית 1ק קנור'}),'קנור');
  assert.equal(brandLabel({name:'מרק דגש טעם עוף כשר לפסח'}),'');
  assert.equal(brandLabel({name:'קורני בייס קרמל סולט138ג'}),'קורני');
  assert.equal(brandLabel({name:'מלפפונים בחומץ קורני'}),'');
  assert.equal(brandLabel({name:'תה חמוציות ויסוצקי הגן הקסום (25)'}),'הגן הקסום');
});
test('role declarations and unrelated flavor references cannot supply brand names',()=>{
  for(const name of ['קרקרים יצרן: אסם','מוצר יבואן רשמי: שופרסל','עוגה בטעם אוראו','עוגיות משווק על ידי אסם','טבליות תואמות לפיניש','חלב יצרן טרה','משקה imported by Tnuva']){
    assert.equal(brandLabel({name}),'',name);
  }
  assert.equal(brandLabel({name:'עוגיות אוראו יבואן: אסם'}),'אוראו');
});
