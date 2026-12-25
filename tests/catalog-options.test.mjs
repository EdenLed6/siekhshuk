import assert from 'node:assert/strict';
import {test} from 'node:test';
import * as catalog from '../dist/catalog-search.mjs';

test('catalog suggestions repair one misspelling using known words in the original language',()=>{
  const list=[catalog.indexItem({id:'7290004131074',name:'חלב טרי 3%',category:'חלב וביצים'})];
  assert.equal(catalog.searchSuggestion('חללב',list),'חלב');
  assert.equal(catalog.searchSuggestion('mlik',list),'milk');
  for(const unrelated of ['7290004131075','חלב 4%','!!!','m','zzzzzz','חלב','milk']){
    assert.equal(catalog.searchSuggestion(unrelated,list),'');
  }
  assert.equal(catalog.searchSuggestion('mlik',[]),'');
});

test('sorting preserves relevance and ties and leaves unknown prices last in both directions',()=>{
  const rows=['z','d','a','c','b','e','f'].map((name,i)=>({name,price:[null,900,0,300,300,NaN,-1][i]}));
  const sorted=order=>catalog.sortCatalogCards(rows,order,row=>row.name,row=>row.price,new Intl.Collator('en')).map(r=>r.name).join('');
  assert.equal(sorted('ascending'),'cbdzaef');
  assert.equal(sorted('descending'),'dcbzaef');
  assert.equal(sorted('name'),'abcdefz');
  assert.equal(sorted('relevance'),'zdacbef');
  assert.equal(sorted('invalid'),'zdacbef');
  assert.equal(rows.map(r=>r.name).join(''),'zdacbef');
});
