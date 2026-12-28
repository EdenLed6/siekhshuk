import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import reviewed from '../dist/pack-card-data.mjs';

const root=new URL('../dist/assets/pack-cards/',import.meta.url);
export const credits=JSON.parse(readFileSync(new URL('credits.json',root)));
const digest=b=>createHash('sha256').update(b).digest('hex');

export function validateCards(rows=reviewed,db=credits){
  const files=new Set(readdirSync(root));
  files.delete('credits.json');
  assert.equal(db._licenses.database,'https://opendatacommons.org/licenses/odbl/1-0/');
  assert.equal(db._licenses.contents,'https://opendatacommons.org/licenses/dbcl/1-0/');
  assert.equal(Object.keys(db).length,Object.keys(rows).length+1);
  for(const [id,row] of Object.entries(rows)){
    const r=db[id];
    assert(r&&row.id===id&&row.name&&row.size&&row.hash===r.hash&&row.revision===r.revision,id);
    assert(r.uploader&&row.uploader===r.uploader&&r.changes&&r.credit,id);
    assert.match(r.hash,/^[a-f0-9]{64}$/);
    assert.match(r.sourceHash,/^[a-f0-9]{64}$/);
    if(id.startsWith('produce:')){
      assert.match(id,/^produce:[a-z-]+$/);
      assert.equal(row.commons,r.commons);
      assert.match(r.commons,/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      assert.equal(row.license,r.license);
      assert.equal(row.label,r.label);
      if(r.label==='Public Domain')assert.equal(r.license,r.commons);
      else assert.match(r.license,/^https:\/\/creativecommons\.org\/licenses\/by-sa\/(2\.5|3\.0|4\.0)\/$/);
      assert.equal(new URL(r.source).origin,'https://upload.wikimedia.org');
    }else{
      assert(typeof r.uploader==='string'&&r.uploader.trim()&&r.uploader!=='openfoodfacts-contributors',`Missing specific photo uploader for ${id}`);
      assert.match(id,/^(?:\d{8}|\d{12,14})$/);
      assert.match(r.code,/^(?:\d{8}|\d{12,14})$/);
      assert.equal(r.code,row.code);
      assert.equal(r.code.padStart(14,'0'),id.padStart(14,'0'));
      assert.equal([...r.code].reverse().reduce((a,x,i)=>a+Number(x)*(i%2?3:1),0)%10,0);
      assert.equal(r.product,'https://world.openfoodfacts.org/product/'+r.code);
      assert.equal(r.license,'https://creativecommons.org/licenses/by-sa/3.0/');
      assert.match(r.revision,/^front_[a-z]+-\d+-\d+$/);
      assert.equal(r.source,'https://openfoodfacts-images.s3.eu-west-3.amazonaws.com/data/'+
        r.code.padStart(13,'0').replace(/^(...)(...)(...)/,'$1/$2/$3/')+'/'+r.revision.split('-')[1]+'.jpg');
      assert.ok(['producer','plain'].includes(r.selection));
      if(r.selection==='producer')assert.match(r.uploader,/^org-(barilla-france-sa|lotus-bakeries-france-sa|ferrero-france-commerciale|nestle-france)$/);
    }
    const file=r.hash+'.webp';
    assert(files.delete(file),id);
    const image=readFileSync(new URL(file,root));
    assert.equal(digest(image),r.hash);
    assert.equal(image.toString('ascii',8,16),'WEBPVP8X');
    assert.equal(image[20]&20,20);
    assert(image.includes(r.license)&&image.includes(r.source),id);
  }
  assert.equal(files.size,0);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  validateCards();
  console.log('Verified package and produce photo credits:',Object.keys(reviewed).length);
}
