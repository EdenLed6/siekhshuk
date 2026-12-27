import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildIdentities} from '../scripts/catalog-identity.mjs';
import {identityFor,sourceChains} from '../dist/product-identities.mjs';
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
  assert.match(snapshot.asOf,/^\d{4}-\d\d-\d\d$/);
  assert.equal(new Date(snapshot.asOf).toISOString().slice(0,10),snapshot.asOf);
  assert.ok(snapshot.asOf>='2026-12-09');
  assert.ok(!snapshot.rows['59016441']?.[3]);
  assert.ok(Object.keys(snapshot.rows).length);
  for(const [id,[name,brand,size,fullName,manufacturer,titleMask,makerMask,importer,importerMask]] of Object.entries(snapshot.rows)){
    const p={id,name,brand,size};
    const archive=snapshot.brands?.[id];
    const proof=archive&&archive[0]===name&&archive[1]===brand&&archive[2]===size&&archive[3]===fullName?
      {archiveEvidence:{id,row:archive},...(archive[4]===null?{brandConflict:true}:{})}:{};
    assert.deepEqual(identityFor(p,snapshot),{fullName,manufacturer,...(importer?{importer}:{}),...proof});
    assert.ok(fullName||manufacturer||importer);
    for(const [text,mask] of [[fullName,titleMask],[manufacturer,makerMask],[importer,importerMask]]){
      assert.equal(Boolean(mask),Boolean(text));
      if(mask)assert.ok(sourceChains(mask,snapshot.chains).length>=2);
    }
  }
});

test('archive brands bind to exact active listing even without manufacturer enrichment',()=>{
  const proof=[pack.name,pack.brand,pack.size,'','מותג',['A','B']];
  const data={brands:{[id]:proof},chains:['A','B']};
  const archiveEvidence={id,row:proof};
  assert.deepEqual(identityFor(pack,data),{...none,archiveEvidence});
  assert.deepEqual(identityFor(pack,{...data,chains:['A','C']}),none);
  for(const patch of [{review:'changed'},{id:'12345678905'},{name:'חדש'},{brand:'אחר'},{size:'500 גרם'}]){
    assert.deepEqual(identityFor({...pack,...patch},data),none);
  }
  assert.deepEqual(identityFor(pack,{...data,rows:{[id]:['other']}}),{...none,archiveEvidence});
});
test('a conflict marker requires two independent known sources and expires with the full name',()=>{
  const data=build([a,b]),sources=['first','second'];
  const row=[pack.name,pack.brand,pack.size,title,null,sources];
  const check=r=>identityFor(pack,{...data,brands:{[id]:r}});
  assert.equal(check(row).brandConflict,true);
  assert.equal(check(row).manufacturer,a[3]);
  for(const proof of [[],['first'],['first','first'],['first','unknown'],['first','second ']]){
    assert.ok(!check([...row.slice(0,5),proof]).brandConflict);
  }
  assert.ok(!check([...row.slice(0,3),'שונה',null,sources]).brandConflict);
  assert.ok(!check([...row.slice(0,4),'טבע',sources]).brandConflict);
});
test('manufacturer, supplier and importer are distinct even on the same barcode',async()=>{
  const {reportedImporter,reportedMaker}=await import('../dist/maker-label.mjs');
  const company='חברת הגבעה בע"מ';
  const imp=source('יבואן: '+company,'imp1');
  const imp2=source('יבואן ומשווק: '+company,'imp2');
  const decoded=rows=>({...pack,...identityFor(pack,build(rows))});
  const item=decoded([a,b,imp,imp2]);
  assert.equal(reportedImporter(item),company);
  assert.equal(reportedMaker(item),a[3]);
  assert.equal(reportedMaker(decoded([imp,imp2])),'');
  for(const rows of [[imp,imp],[a,b],[imp,source('יבואן: '+company,'other','2','ליטר')],[imp,imp2,source('יבואן: חברה אחרת','third')]]){
    assert.equal(reportedImporter(decoded(rows)),'');
  }
  for(const name of ['הגבעה יבוא','יבואן: ש. שסט','יבואן: לוריאל ישראל בע','יבואן: ספק לא ידוע','יבואן ומשווק: סתם, רחוב השלום']){
    const candidate=decoded([source(name,'a'),source(name,'b')]);
    assert.equal(reportedImporter(candidate),'',name);
    assert.equal(reportedMaker(candidate),'',name);
  }
  assert.equal(reportedImporter({...item,review:'changed'}),'');
  assert.equal(reportedImporter({...item,featured:true}),'');
  assert.equal(reportedMaker({...item,manufacturer:company}),'');
  for(const value of ['לוק הנג טריידינג','החברה לשווק','תמר מפיצים']){
    assert.equal(reportedMaker({...item,manufacturer:value}),'');
  }
  for(const [column,flag] of [[7,'0'],[7,null],[6,'']]){
    const bad=[...imp2];bad[column]=flag;
    assert.equal(reportedImporter(decoded([imp,bad])),'');
    const other=[...b];other[column]=flag;
    assert.equal(reportedMaker(decoded([a,other])),'');
    assert.equal(decoded([a,other]).fullName,'');
  }
});
test('source order does not select a different spelling or turn a maker on and off',()=>{
  const short=source('מחלבות','third');
  const different=source('מחלבות הגבעה','alternate','1000','מל','משקה שיבולת שועל וניל בקרטון');
  const input=[a,b,short,different];
  assert.deepEqual(build(input),build([...input].reverse()));
  assert.equal(identityFor(pack,build([different,b,short,a])).manufacturer,a[3]);
});

test('large weekly chain sets preserve high bits and never count one source twice',()=>{
  const rows=Array.from({length:68},(_,i)=>source('',String(i).padStart(3,'0')));
  const high=source(a[3],'z1');
  assert.equal(identityFor(pack,build([...rows,high,high])).manufacturer,'');
  const data=build([...rows,high,source(a[3],'z2')]);
  assert.equal(identityFor(pack,data).manufacturer,a[3]);
  data.chains[data.chains.length-1]='z1';
  assert.equal(identityFor(pack,data).manufacturer,'');
});
