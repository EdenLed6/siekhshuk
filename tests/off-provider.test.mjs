import test from 'node:test';
import assert from 'node:assert/strict';
import {createOffProvider,loadOff,watchOff} from '../dist/off-provider.mjs';
import {brandLabel,brandKeywords} from '../dist/brand-picker.mjs';
import {groupCards} from '../dist/catalog-groups.mjs';
import {indexItem,searchIndexed} from '../dist/catalog-search.mjs';

const primor=indexItem({id:'7290001045688',name:'מיץ תפוזים סחוט בק.400מל',size:'400 מיליליטר',brand:'גניר'});
const danone=indexItem({id:'7290112330352',name:'דנונה פרו 20 וניל0% 200ג',size:'200 גרם',brand:'שטראוס בריאות בע"מ'});
const held=indexItem({id:'7290110328764',name:'יוגורט GO קרמי תות 200ג',size:'200 גרם',brand:'תנובה',brandConflict:true});
const foco=indexItem({id:'016229914578',name:'מי קוקוס טבעי פוקו',size:'1 ליטר',brand:'ספק מקומי'});
const pineapple=indexItem({id:'12345670',name:'מי קוקוס פוקו אננס',size:'1 ליטר'});
const products=[primor,danone,held,foco,pineapple];
const photo={id:'fixture-1',path:'/off/assets/'+'1'.repeat(64)+'.webp',small:'/off/assets/'+'2'.repeat(64)+'.webp',
  width:480,height:600,author:'ChicShuk',title:'Fixture',original:'/assets/visuals/test.webp',license:'ChicShuk fixture',
  changes:'Local test illustration',retrieved:'2026-12-27',verified:'2026-12-27',revision:'12',sha256:'1'.repeat(64)};
const version='abcde12345678900',expires=1900000000,now=()=>1800000000000;
const enabled={brands:true,photos:true,aliases:true};
const manifest={version,expires,fixture:true,enabled};
const entry=(p,values)=>({code:p.id,url:'https://world.openfoodfacts.org/product/'+p.id,revision:'1',checked:'2026-12-27',...values});
const records=[entry(primor,{photo,brand:'פרימור',aliases:['Primor squeezed orange drink','מיץ הדרים פרימור']}),
  entry(danone,{photo,brand:'טחול',aliases:['טחול']}),
  entry(held,{brand:'יופלה',aliases:['יופלה']}),
  entry(foco,{aliases:['Foco pure coconut water','מי קוקוס צלולים פוקו']})];
const db={version,expires,fixture:true,records};
const guard={version,guards:Object.fromEntries(products.map(p=>[p.id,[p.id,p.name,p.size,p.brand,p.fullName||'']]))};
const make=(config=manifest,data=db,bindings=guard,clock=now)=>createOffProvider(config,data,bindings,products,clock);
test('presentation cannot mutate an independent SKU, supplier or index and conflicts have priority',()=>{
  const original=JSON.stringify(products),off=make();
  assert.equal(off.brand(primor),'פרימור');
  assert.equal(off.brand(danone),'');
  assert.equal(brandLabel(danone),'דנונה');
  assert.equal(off.photo(danone).path,photo.path);
  assert.equal(off.brand(held),'');
  assert.deepEqual(off.extra('טחול',[]),[]);
  assert.deepEqual(off.extra('יופלה',[]),[]);
  assert.equal(off.photo({choices:[primor,danone]}),null);
  assert.equal(off.brand({choices:[primor,danone]}),'');
  assert.equal(primor.brand,'גניר');
  assert.equal(primor.size,'400 מיליליטר');
  assert.deepEqual(brandKeywords(primor),[]);
  assert.equal(JSON.stringify(products),original);
});
test('only eligible duplicate-free supplemental matches survive and native order stays intact',()=>{
  const off=make();
  for(const query of ['Foco pure coconut water','מי קוקוס צלולים פוקו','FOCO pure coconut-water','Foco pure coconut water 1L']){
    const native=searchIndexed(products,[],query);
    assert.equal(native.length,0);
    assert.deepEqual(off.extra(query,native),[foco]);
    assert.deepEqual(off.extra(query,[pineapple,foco]),[]);
    assert.deepEqual(off.extra(query,[pineapple]),[foco]);
  }
  assert.equal(groupCards([foco,pineapple]).length,2);
  for(const query of ['Foco pure coconut water 500ml','Foco pure coconut water pineapple','016229914578','7290112330352','12345670','coconut water','מי קוקוס אננס',''])
    assert.deepEqual(off.extra(query,[]),[]);
  assert.deepEqual(off.extra('פרימור',[]),[primor]);
  assert.deepEqual(off.extra('Primor squeezed orange drink',[]),[primor]);
  for(const patch of [{review:'changed'},{previousDate:'2026-01-01'},{brandConflict:true},{size:'350 מיליליטר'},{name:'מיץ אחר'},{fullName:'משקה אחר'},{kind:'weighed'}]){
    assert.equal(off.brand({...primor,...patch}),'');
    assert.equal(off.photo({...primor,...patch}),null);
  }
});
test('untrusted entries, ambiguous brands and stale versions cannot become labels',()=>{
  for(const brand of ['יצרן פרימור','A, B','A / B','<strong>שם</strong>','https://x.test','Unknown','0','ImportER B','גניר']){
    const off=make(manifest,{...db,records:[entry(primor,{brand})]});
    assert.equal(off.brand(primor),'',brand);
  }
  for(const alias of ['Lactose-free juice','כשר לפסח','מיץ ללא סוכר','משקה טבעוני','allergen free','<a>Shop</a>','www.test.co.il']){
    const off=make(manifest,{...db,records:[entry(primor,{aliases:[alias]})]});
    assert.deepEqual(off.extra(alias,[]),[],alias);
  }
  for(const bad of [{...db,version:'bad'},{...db,expires:0},{...db,records:[records[0],records[0]]}]){
    assert.equal(make(manifest,bad)?.brand(primor)||'','');
  }
  assert.equal(make(manifest,db,guard,()=>expires*1000),null);
  const off=make(manifest,db,guard,()=>expires*1000-10);
  assert.equal(off.brand(primor),'פרימור');
});
test('independent switches, exact pack bindings and image boundaries',()=>{
  const disabled=which=>make({...manifest,enabled:{...enabled,[which]:false}});
  assert.equal(disabled('photos').photo(primor),null);
  assert.equal(disabled('photos').brand(primor),'פרימור');
  assert.equal(disabled('brands').brand(primor),'');
  assert.ok(disabled('brands').photo(primor));
  assert.deepEqual(disabled('brands').extra('Primor squeezed orange drink',[]),[]);
  assert.deepEqual(disabled('brands').extra('Foco pure coconut water',[]),[foco]);
  assert.deepEqual(disabled('aliases').extra('Foco pure coconut water',[]),[]);
  assert.equal(disabled('aliases').brand(primor),'פרימור');
  for(const patch of [{original:'http://bad.test'},{license:''},{author:''},{width:0},{path:'/assets/products/1.webp'},{sha256:'3'.repeat(64)},{small:'//bad.test'}]){
    const off=make(manifest,{...db,records:[entry(primor,{brand:'פרימור',photo:{...photo,...patch}})]});
    assert.equal(off.photo(primor),null);
    assert.equal(off.brand(primor),'פרימור');
  }
});
test('the same approved brand filter can be found in English without editing native synonyms',()=>{
  const off=make();
  assert.deepEqual(off.extra('Primor',[]),[primor]);
  assert.equal(off.credit(primor),'#off-7290001045688');
  assert.equal(off.credit(foco),'#off-016229914578');
  assert.equal(off.credit(held),'');
  assert.equal(off.credit({choices:[primor,danone]}),'');
  const current={...primor};
  const preview=createOffProvider(manifest,db,guard,[current],now);
  assert.equal(preview.brand(current),'פרימור');
  current.name='מיץ תפוזים תנובה 400 מל';
  assert.equal(preview.brand(current),'');
  assert.equal(preview.photo(current),null);
  assert.deepEqual(preview.extra('Primor squeezed orange drink',[]),[]);
  assert.deepEqual(brandKeywords(primor),[]);
});
test('native product facts supersede late provider replies and a new clock invalidates all fields',()=>{
  let clock=expires*1000-1;
  const off=make(manifest,db,guard,()=>clock);
  assert.equal(off.credit(primor),'#off-'+primor.id);
  clock++;
  assert.equal(off.credit(primor),'');
  assert.deepEqual(off.extra('Primor',[]),[]);
  assert.equal(off.photo(primor),null);
  assert.equal(off.brand(primor),'');
  const conflict={...primor,brandConflict:true};
  assert.equal(make().credit(conflict),'');
  assert.equal(make().credit({...primor,review:'missing'}),'');
});
test('GTINs are validated as strings and only equivalent, non-colliding keys may join',()=>{
  const rowFor=code=>entry({id:code},{brand:'פרימור'});
  const check=(code,id=code,others=[])=>{
    const local={...primor,id};
    const bindings={version,guards:{[code]:[id,local.name,local.size,local.brand,'']}};
    return createOffProvider(manifest,{...db,records:[rowFor(code)]},bindings,[local,...others],now)?.brand(local);
  };
  const checked=prefix=>{
    let sum=0;
    for(const [i,digit] of [...prefix].reverse().entries())sum+=Number(digit)*(i%2?1:3);
    return prefix+(10-sum%10)%10;
  };
  for(const prefix of ['1234567','01622991457','729000104568','1729000104568']){
    const id=checked(prefix);
    assert.equal(check(id),'פרימור',id);
    assert.equal(check(id.padStart(14,'0'),id),'פרימור',id);
    assert.equal(check(id.slice(0,-1)+(Number(id.at(-1))+1)%10),'',id);
  }
  for(const prefix of ['2234567','0234567','281234567890','041234567890','981234567890','991234567890','9729000104568'])
    assert.equal(check(checked(prefix)),'',prefix);
  assert.equal(check(primor.id,primor.id,[{...primor,id:'0'+primor.id}]),'');
  assert.equal(check(checked('1729000104568'),primor.id),'');
  assert.equal(check(''), '');
});
test('provider delivery is same origin, uncached, all-or-nothing and skips unchanged blobs',async()=>{
  const requests=[];
  const get=async(path,options)=>{
    assert.equal(options.cache,'no-store');
    assert.equal(options.redirect,'error');
    assert.equal(options.credentials,'omit');
    assert.ok(options.signal instanceof AbortSignal);
    requests.push(path);
    return {ok:true,json:async()=>path.includes('manifest')?manifest:path.includes('guards')?guard:db};
  };
  const off=await loadOff(products,get,now);
  assert.equal(off.brand(primor),'פרימור');
  assert.deepEqual(requests,['/off/manifest.json','/off/database.json?v='+version,'/off/guards.json?v='+version]);
  assert.equal(await loadOff(products,get,now,off),off);
  assert.equal(requests.length,4);
  for(const invalid of [null,{}, {...manifest,enabled:{...enabled,master:false}},{...manifest,version:'../catalog'}]){
    let calls=0;
    const empty=await loadOff(products,async()=>{calls++;return {ok:true,json:async()=>invalid};},now,off);
    assert.equal(empty,null);assert.equal(calls,1);
  }
  assert.equal(await loadOff(products,async()=>{throw Error('offline');},now,off),null);
  assert.equal(await loadOff(products,async()=>({ok:false}),now,off),null);
});
test('an old or offline response cannot restore approval after a removal',async()=>{
  const loads=[],updates=[];
  const current={version,expires:Math.floor(Date.now()/1000)+60};
  const provider=watchOff([],next=>updates.push(next),()=>new Promise(resolve=>loads.push(resolve)));
  const previous=provider.refresh(),fresh=provider.refresh();
  loads[1](current);await fresh;
  loads[0](null);await previous;
  assert.deepEqual(updates,[current]);
  const stale=provider.refresh();
  provider.clear();
  loads[2](current);await stale;
  assert.deepEqual(updates,[current,null]);
});
test('real image attribution must identify the source barcode, image ID and revision',()=>{
  const real={...photo,id:'front_he-4-12',revision:'12',notices:'Review record',changes:'Resize, WebP',
    original:'https://openfoodfacts-images.s3.eu-west-3.amazonaws.com/data/729/000/104/5688/4.jpg',
    author:'Fixture author',license:'https://creativecommons.org/licenses/by-sa/3.0/'};
  const result=patch=>make({...manifest,fixture:false},{...db,fixture:false,
    records:[entry(primor,{brand:'פרימור',photo:{...real,...patch}})]});
  assert.ok(result({}).photo(primor));
  for(const patch of [{id:'front_he-6-12'},{revision:'2'},{original:real.original.replace('5688','5689')},
      {notices:''},{changes:''},{title:'<b>untrusted</b>'}]){
    assert.equal(result(patch).photo(primor),null);
    assert.equal(result(patch).brand(primor),'פרימור');
  }
});
