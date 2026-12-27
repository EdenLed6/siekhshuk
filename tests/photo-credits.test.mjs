import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import {departmentArt} from '../dist/department-art.mjs';

const dist=new URL('../dist/',import.meta.url);
const read=path=>readFile(new URL(path,dist),'utf8');
const archive=async name=>JSON.parse(await read('data/'+name+'.json'));

// These archived records remain auditable independently of the published illustrations.
test('historical images retain source, licence and exact file identity',async()=>{
  const groups=await Promise.all(['photo-provenance','produce-photo-provenance','search-photo-provenance'].map(archive));
  for(const records of groups){
    assert.ok(Object.keys(records).length);
    for(const [id,record] of Object.entries(records)){
      assert.ok(record.source,id);
      assert.equal(new URL(record.sourceUrl||record.imageUrl).protocol,'https:',id);
      if(record.licenseUrl){
        assert.ok(record.author,id);
        assert.equal(new URL(record.licenseUrl).origin,'https://creativecommons.org',id);
      }
      const path=record.localPath||record.path;
      assert.match(path,/^\/assets\/(?:products|produce)\/[\w-]+\.(?:webp|jpg)$/i,id);
      const bytes=await readFile(new URL(path.slice(1),dist));
      assert.equal(createHash('sha256').update(bytes).digest('hex'),record.sha256,id);
    }
  }
});

test('historical product and search records are linked to each exact barcode and provider',async()=>{
  const [featured,search,photos]=await Promise.all(['photo-provenance','search-photo-provenance','photos'].map(archive));
  const rows=[...Object.entries(featured),...Object.entries(search)];
  assert.equal(new Set(rows.map(([id])=>id)).size,rows.length);
  assert.equal(rows.length,Object.keys(photos).length);
  for(const [id,record] of rows){
    assert.match(id,/^\d{8,14}$/);
    assert.equal(photos[id],record.path,id);
    assert.equal(record.path.split('/').at(-1).split('.')[0],id);
    assert.ok(new URL(record.sourceUrl).pathname.includes(id),id);
    if(search[id])assert.ok(record.name?.trim(),id);
  }
});

test('credits preserve local artwork, local scripts and a narrow license link allowlist',async()=>{
  for(const lang of ['he','en']){
    const en=lang==='en';
    const html=await read((en?'en/':'')+'photo-credits/index.html');
    assert.ok(html.includes('<html lang="'+lang+'" dir="'+(en?'ltr':'rtl')+'">'));
    const label=en?'Product images and illustrations':'תמונות ואיורי מוצרים';
    assert.ok(html.includes('<h1>'+label+'</h1>'));
    assert.ok(html.includes('<title>'+label+' · '));
    const home=await read((en?'en/':'')+'index.html');
    assert.ok(home.includes('href="'+(en?'/en/':'/')+'photo-credits/">'+label+'</a>'));
    assert.ok(html.includes('id="off"')&&html.includes('href="#off"'));
    assert.ok(html.includes('for="off-search"')&&html.includes('role="status"'));
    assert.ok(html.includes('href="mailto:chic.shuk.inquiries@gmail.com"'));
    const links=new Set(['https://world.openfoodfacts.org/','https://opendatacommons.org/licenses/odbl/1-0/',
      'https://opendatacommons.org/licenses/dbcl/1-0/','https://creativecommons.org/licenses/by-sa/3.0/']);
    for(const url of links)assert.ok(html.includes('href="'+url+'"'),url);
    assert.ok(html.includes('src="/off-credits.mjs"'));
    assert.ok(html.includes(en?'For illustration only':'להמחשה בלבד'));
    assert.ok(html.includes(en?'barcode':'ברקוד'));
    assert.ok(html.includes(en?'/photo-credits/?lang=he':'/en/photo-credits/?lang=en'));
    for(const kind of ['eggs','fruit','pantry'])assert.ok(html.includes(departmentArt(kind)),kind);
    assert.doesNotMatch(html,/<(?:img|image|picture|source|iframe)\b|\/(?:data|api|assets\/(?:products|produce))\/|provenance|barcode-\d|\.webp|\.jpe?g|Zoozola|Rami Levy|Shufersal/i);
    for(const [,attribute,path] of html.matchAll(/\b(src|href)="([^"]+)"/g)){
      if(attribute==='href'&&(links.has(path)||path==='mailto:chic.shuk.inquiries@gmail.com'))continue;
      assert.match(path,/^(?:\/(?!\/)|#)/,path);
    }
    if(en)assert.doesNotMatch(html.match(/<main>([\s\S]+?)<\/main>/)[1],/[א-ת]/);
  }
  assert.doesNotMatch(await read('photo-credits/credits.css'),/url\((?!\/assets\/fonts\/)|@import/i);
});

test('illustration pages retain named links to each section, localized home and legal pages',async()=>{
  for(const prefix of ['/','/en/']){
    const html=await read(prefix.slice(1)+'photo-credits/index.html');
    const footer=html.match(/<footer>([\s\S]*?)<\/footer>/)?.[1]||'';
    assert.match(footer,/<nav aria-label="[^"]+">/);
    for(const path of ['','privacy/','terms/','accessibility/']){
      assert.ok(footer.includes('href="'+prefix+path+'"'),path);
    }
    for(const id of ['featured','produce','search','off','top']){
      assert.ok(html.includes('href="#'+id+'"')&&html.includes('id="'+id+'"'),id);
    }
  }
});

test('credits honor field switches, source attribution, allowed originals and fixture boundaries',async()=>{
  const {validRecord,authorizedLink,matches}=await import('../dist/off-credits.mjs');
  const meta={fixture:false,enabled:{photos:true,brands:true,aliases:true}};
  const code='7290001045688',url='https://world.openfoodfacts.org/product/'+code;
  const original='https://openfoodfacts-images.s3.eu-west-3.amazonaws.com/data/729/000/104/5688/1.jpg';
  const photo={id:'front_he-1-8',revision:'8',title:'Test package',author:'Contributor',original,
    changes:'Test resize',notices:'Test notice',license:'https://creativecommons.org/licenses/by-sa/3.0/'};
  const row={code,revision:'3',url,photo};
  const data={code,revision:'3',url,aliases:['Foco coconut water','מי קוקוס פוקו']};
  assert.ok(validRecord(row,meta));
  for(const mismatch of [{original:original.replace('/5688/','/5689/')},
    {id:'front_he-2-8'},{revision:'9'},{original:original.replace('1.jpg','2.jpg')}]){
    assert.equal(validRecord({...row,photo:{...photo,...mismatch}},meta),false);
  }
  assert.ok(validRecord(data,meta));
  assert.ok(matches(data,[],'FOCO',x=>x));
  assert.ok(matches(data,[],'קוקוס',x=>x));
  assert.ok(matches(row,['מיץ תפוזים'],'orange juice',()=> 'Orange juice'));
  for(const key of ['author','license','original','title','revision','changes','notices'])
    assert.equal(validRecord({...row,photo:{...photo,[key]:''}},meta),false,key);
  for(const key of ['photos','aliases','brands']){
    const sample=key==='photos'?row:key==='aliases'?data:{code,url,revision:'4',brand:'Example'};
    assert.equal(validRecord(sample,{...meta,enabled:{...meta.enabled,[key]:false}}),false);
  }
  for(const bad of ['https://images.openfoodfacts.org.evil.invalid/images/products/123/1.jpg',
    'http://images.openfoodfacts.org/images/products/123/1.jpg','javascript:alert(1)',original+'?redirect=1',
    'https://images.openfoodfacts.org/data/123/1.jpg',original.replace('amazonaws.com','amazonaws.com@evil.invalid')]){
    assert.equal(authorizedLink(bad,false),false,bad);
  }
  assert.equal(validRecord(row,{...meta,fixture:true}),false);
  for(const bad of ['https://x.invalid','<b>fake</b>','אחר\u202eדוגמה']){
    assert.equal(validRecord({...data,aliases:[bad]},meta),false);
    assert.equal(validRecord({...row,brand:bad},meta),false);
  }
});
