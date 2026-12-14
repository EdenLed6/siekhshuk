import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogAPI} from '../server/catalog.mjs';
import {appendFileSync} from 'node:fs';
import {checkoutLine,inactiveBasketLine} from '../dist/shopping-eligibility.mjs';
import {browseProducts,indexItem,packSizeConflict,skuIdentity} from '../dist/catalog-search.mjs';
import {classifyProduct} from '../dist/departments.mjs';
import {identityFor} from '../dist/product-identities.mjs';
import {groupCards} from '../dist/catalog-groups.mjs';
import assortment from '../dist/data/assortment.json' with {type:'json'};
import identities from '../dist/data/product-identities.json' with {type:'json'};

test('checkout detection follows the product title through a weekly replacement',()=>{
  const fee=['7290000000091','דמי משלוח - אתר אינט','','1 יחידות','מוצרים נוספים'];
  const food=[fee[0],'קישוא עגול','','1 יחידות','ירקות'];
  for(const [rows,state] of [[[],'missing'],[[food],'changed']]){
    const data={rows,preserved:[[fee,'2026-12-13',state]]};
    const [p]=browseProducts(data);
    assert.equal(p.review,state);
    assert.equal(checkoutLine(p),'delivery');
    assert.equal(inactiveBasketLine(p),true);
    assert.equal(inactiveBasketLine({id:p.id,name:food[1]}),false);
  }
  for(const name of ['מים כולל פיקדון','דמי מייקאפ','דלי למשלוח מנות','יין במבצע','תרומת מזון לחתולים','חלב עם קופון']){
    assert.equal(checkoutLine({name}),'',name);
  }
  assert.equal(checkoutLine({name:'הנ.קופון מגבוני בייב'}),'coupon');
  assert.equal(checkoutLine({name:'ארגז פיקדון'}),'deposit');
  assert.equal(inactiveBasketLine({id:'07290115675894'}),true);
});

test('empty returns and price-only offers stay out of shopping without blocking named goods',()=>{
  for(const name of ['בקבוק בירה חוזר ריק','בקבוק ריק קרלסברג','פקדון 1.20 שח בקבוק']){
    assert.equal(checkoutLine({name}),'deposit',name);
  }
  for(const name of ['גמר מלאי 10שח','גמר מלאי 10 ש"ח','10שח מבצע מאפית','מבצע סוף יום 1']){
    assert.equal(checkoutLine({name}),'promotion',name);
  }
  for(const name of ['בירה גולדסטאר Unfiltered, בקבוק חוזר 500 מ"ל','מבצע חמוציה 10','גמר מלאי 10שח עוגיות','מבצע סוף יום 1 לחם','ארגז פלסטיק בירה חוז']){
    assert.equal(checkoutLine({name}),'',name);
  }
  for(const id of ['7290003119509','7290011018849','7290013584328','7290117903933','7290113196308']){
    assert.equal(inactiveBasketLine({id,name:id}),true,id);
    assert.equal(inactiveBasketLine({id,name:'בירה בבקבוק חוזר'}),false,id);
  }
});

test('every refresh accounts for all saved and active identities, including every grouped choice',t=>{
  const expected=new Set([...assortment.rows,...(assortment.preserved||[]).map(([row])=>row)].map(([id])=>skuIdentity(id)));
  const goods=[],counts={};
  let unassigned=0;
  for(const row of browseProducts(assortment)){
    assert.ok(expected.delete(skuIdentity(row.id)),row.id);
    const reason=checkoutLine(row);
    if(reason){counts[reason]=(counts[reason]||0)+1;continue;}
    const p=indexItem({...row,...identityFor(row,identities)});
    const shelf=classifyProduct(p);
    assert.ok(shelf,p.id);
    if(shelf.id==='other'&&shelf.sub==='more')unassigned++;
    goods.push(p);
  }
  assert.equal(expected.size,0);
  const displayed=groupCards(goods,true).flatMap(card=>card.choices||[card]);
  assert.deepEqual(displayed.map(p=>p.id).sort(),goods.map(p=>p.id).sort());
  const packWarnings=goods.filter(packSizeConflict).length;
  const summary='Shopping catalog '+JSON.stringify({products:goods.length,unassigned,packWarnings,checkout:counts});
  t.diagnostic(summary);
  if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,summary+'\n');
});

test('the catalog API excludes checkout entries before deduplication on both source pages',async()=>{
  const make=(item_code,item_name)=>({item_code,item_name,is_weighted:0,item_type:1});
  const rows=[null,{item_code:'7290000000091',is_weighted:'0',names:{}},make('7290000000091','דמי משלוח'),make('7290000000091','קישוא עגול'),
    make('7290110557676','ה.נ קופון יוגורט גבי'),make('7290118631804','דלי למשלוח מנות'),
    make('7290113196308','מבצע סוף יום 1'),make('7290003119509','בקבוק ריק קרלסברג'),
    make('7290003119509','בירה בבקבוק חוזר')];
  for(const cursor of ['','&cursor=0']){
    const response=await catalogAPI(new Request('https://test.invalid/api/products?q=receiptOnly'+cursor),
      async()=>Response.json({items:rows,rows,has_more:true,truncated:true}));
    const result=await response.json();
    assert.deepEqual(result.products.map(p=>p.name),['קישוא עגול','דלי למשלוח מנות','בירה בבקבוק חוזר']);
    if(cursor)assert.equal(result.nextCursor,String(rows.length));
  }
});
