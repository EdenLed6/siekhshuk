import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildIdentities} from '../scripts/catalog-identity.mjs';
import {identityFor} from '../dist/product-identities.mjs';
import snapshot from '../dist/data/product-identities.json' with {type:'json'};

const id='0012345678905';
const row=[id,'משקה שיבולת שועל ונ','טבע','1 ליטר','חלב וביצים'];
const pack={id,name:row[1],brand:row[2],size:row[3]};
const title='משקה שיבולת שועל וניל בקרטון';
const source=(brand,chain,quantity='1000',unit='מ"ל',name=title)=>[chain,name,name,brand,quantity,unit,'0','1'];
const a=source('מחלבות הגבעה בע"מ','first');
const b=source('מחלבות הגבעה בעמ','second','1.00','ליטר');
const build=(sources,extra={})=>buildIdentities({rows:[row],...extra},{[id.slice(2)]:sources},'2026-12-09').data;
const none={fullName:'',manufacturer:''};
test('confirmed names and reported manufacturers use the same pack and two distinct chains',()=>{
  const data=build([a,b]);
  assert.deepEqual(identityFor(pack,data),{fullName:title,manufacturer:a[3]});
  assert.deepEqual(identityFor(pack,build([a,a])),none);
  assert.equal(identityFor(pack,build([a,source('','second')])).manufacturer,'');
  assert.equal(identityFor(pack,build([a,b,source('מפעל אחר','third')])).manufacturer,'');
  assert.equal(identityFor(pack,build([a,b,source('מפעל אחר','third','0','')])).manufacturer,'');
  assert.equal(identityFor(pack,build([a,b,source('מחלבות','third')])).manufacturer,a[3]);
  assert.equal(identityFor(pack,build([a,b,source('מחלבות אחרות','third')])).manufacturer,'');
  assert.equal(identityFor(pack,build([source('קריות זול','first'),source('קריות זול','second')])).manufacturer,'');
});
test('identity never survives metadata drift, retained rows or a change of pack',()=>{
  const data=build([a,b]);
  for(const patch of [{id:'12345678905'},{name:'משקה אחר'},{size:'2 ליטר'},{brand:'אחר'},{review:'changed'}]){
    assert.deepEqual(identityFor({...pack,...patch},data),none);
  }
  assert.deepEqual(identityFor(pack,build([a,b],{preserved:[[row,'2026-12-01','missing']]})),none);
  assert.deepEqual(identityFor(pack,build([a,b,source(a[3],'third','2','ליטר')])),none);
  assert.deepEqual(identityFor(pack,build([a,b,source(a[3],'third','1000','גרם')])),none);
  assert.deepEqual(identityFor(pack,build([a,b],{rows:[row,row]})),none);
  for(const label of ['משקה שיבולת שועל 2 ליטר','משקה שיבולת שועל 12*1 ליטר']){
    const changed=[...row];changed[1]=label;
    assert.deepEqual(identityFor({...pack,name:label},build([a,b],{rows:[changed]})),none);
  }
  assert.deepEqual(identityFor(pack),none);
});
test('conflicting, unrelated and clipped titles cannot become the full name',()=>{
  for(const name of ['מיץ תפוזים סחוט טרי בפרדס','משקה שיבולת שועל וניל 2 ליטר','משקה שיבולת שועל וניל עם','<script>משקה שיבולת שועל וניל</script>',
    'משקה שיבולת שועל וניל ללא תוספת סוכר','משקה שיבולת שועל וניל 12*1 ליטר']){
    const data=build([source('','first','1','ליטר',name),source('','second','1','ליטר',name)]);
    assert.deepEqual(identityFor(pack,data),none,name);
  }
  const sources=[a,b,...['third','fourth'].map(chain=>source('',chain,'1','ליטר','משקה שיבולת שועל וניל בבקבוק'))];
  assert.equal(identityFor(pack,build(sources)).fullName,'');
});
test('all released enrichments carry two chain references for every populated field',()=>{
  assert.equal(snapshot.asOf,'2026-12-09');
  assert.ok(!snapshot.rows['59016441']?.[3]);
  assert.ok(Object.keys(snapshot.rows).length);
  for(const [id,[name,brand,size,fullName,manufacturer,titleMask,makerMask]] of Object.entries(snapshot.rows)){
    const p={id,name,brand,size};
    assert.deepEqual(identityFor(p,snapshot),{fullName,manufacturer});
    assert.ok(fullName||manufacturer);
    for(const [text,mask] of [[fullName,titleMask],[manufacturer,makerMask]]){
      assert.equal(Boolean(mask),Boolean(text));
      if(mask)assert.ok(snapshot.chains.filter((chain,i)=>mask&(1<<i)).length>=2);
    }
  }
});
