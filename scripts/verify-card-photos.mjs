import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import reviewed from '../dist/pack-card-data.mjs';

const root=new URL('../dist/assets/pack-cards/',import.meta.url);
export const credits=JSON.parse(readFileSync(new URL('credits.json',root)));
const digest=b=>createHash('sha256').update(b).digest('hex');

// Approvals cover individual fronts, never an entire organization's uploads.
const producerFronts={
  '4779039730276':'org-auga front_en-6-34',
  '4779039730306':'org-auga front_en-3-9',
  '4779039731167':'org-auga front_en-3-8',
  '5410126006360':'org-lotus-bakeries-france-sa front_es-19-152',
  '5410126006377':'org-lotus-bakeries-france-sa front_fr-22-127',
  '5411188110835':'org-danone-gmbh front_de-142-509',
  '5411188115472':'org-danone-ag front_de-64-222',
  '5413548280189':'org-ferrero-france-commerciale front_en-19-70',
  '7613037204797':'org-nestle-france front_fr-13-200',
  '7613037204889':'org-nestle-france front_fr-11-198',
  '7613287121783':'org-nestle-france front_fr-7-77',
  '8000500009673':'org-ferrero-france-commerciale front_it-16-79',
  '8000500129890':'org-ferrero-france-commerciale front_fr-36-201',
  '8000500269169':'org-ferrero-france-commerciale front_de-15-214',
  '8000500289877':'org-ferrero-france-commerciale front_en-11-75',
  '8000500310397':'org-ferrero-france-commerciale front_fr-36-311',
  '80135463':'org-ferrero-france-commerciale front_fr-59-324',
  '8076800195019':'org-barilla-france-sa front_de-37-2343',
  '8076800195033':'org-barilla-france-sa front_fr-47-379',
  '8076800195057':'org-barilla-france-sa front_hr-44-3570',
  '8076802085738':'org-barilla-france-sa front_en-74-3506',
  '8076802085981':'org-barilla-france-sa front_bg-50-3743',
  '8076808050440':'org-barilla-france-sa front_en-44-271',
  '8076808070882':'org-barilla-france-sa front_de-15-122',
  '8076809513388':'org-barilla-france-sa front_fr-67-1823',
  '8076809583503':'org-barilla-france-sa front_fr-2-18',
  '8076809585644':'org-barilla-france-sa front_fr-2-26',
  '8445290183286':'org-nestle-france front_fr-2-144',
  '8710447284117':'org-unilever-france-gms front_fr-5-71',
};

// These package photos show the variant and size. Pin the separate GTIN evidence.
const packEvidence={
  '3068320055008':'https://www.ufinternational.co.uk/products/evian-mineral-water-500ml',
  '7290112494290':'https://www.unileverfoodsolutions.co.il/product/קליק-חטיף-שוקולד-עוגי-65-גרם-11-HE-729025.html',
  '7290112494221':'https://www.unileverfoodsolutions.co.il/product/קליק-ביסקוויט-65-גרם-11-HE-720705.html',
  '7290116537375':'https://www.unileverfoodsolutions.co.il/product/65-11-HE-720706.html?ptp=1719&tp=2716',
  '7290112494238':'https://www.unileverfoodsolutions.co.il/product/קליק-כדורים-חלב-65-גרם-11-HE-834813.html',
  '7296073121183':'https://www.pricez.co.il/Item-Prices.html?P=47429',
  '7290000416021':'https://www.pricez.co.il/Item-Prices.html?P=63836',
  '011210000094':'https://ntzn.co.il/wp-content/uploads/catalog/index.html',
  '90162602':'https://www.pricez.co.il/Item-Prices.html?P=63985',
};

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

    assert.equal(row.provider,r.provider);
    assert.equal(row.commons,r.commons);
    if(r.commons){
      assert.equal(r.provider,undefined);
      if(id.startsWith('produce:')){
        assert.match(id,/^produce:[a-z-]+$/);
        assert.equal(r.selection,'produce');
      }else{
        assert.ok(Object.hasOwn(packEvidence,id));
        assert.equal(r.selection,'pack-variant');
        assert.ok(r.subject);
        assert.equal(decodeURI(r.identitySource),packEvidence[id]);
      }
      assert.equal(r.product,r.commons);
      assert.equal(decodeURIComponent(r.commons),'https://commons.wikimedia.org/wiki/File:'+r.revision);
      assert.equal(row.license,r.license);
      assert.equal(row.label,r.label);
      const licenses={
        'Public Domain':r.commons,
        'CC0 1.0':'https://creativecommons.org/publicdomain/zero/1.0/',
        'CC BY 3.0 us':'https://creativecommons.org/licenses/by/3.0/us/',
        'CC BY 4.0':'https://creativecommons.org/licenses/by/4.0/',
        'CC BY-SA 3.0 de':'https://creativecommons.org/licenses/by-sa/3.0/de/',
        ...Object.fromEntries(['2.5','3.0','4.0'].map(v=>['CC BY-SA '+v,'https://creativecommons.org/licenses/by-sa/'+v+'/'])),
      };
      assert.ok(Object.hasOwn(licenses,r.label));
      assert.equal(r.license,licenses[r.label]);
      assert.equal(new URL(r.source).origin,'https://upload.wikimedia.org');
      assert.equal(decodeURIComponent(new URL(r.source).pathname.split('/').pop()),r.revision);
    }else{
      assert(typeof r.uploader==='string'&&r.uploader.trim(),`Missing photo uploader for ${id}`);
      assert.equal(r.selection==='collective',r.uploader==='openfoodfacts-contributors',`Collective uploader mismatch for ${id}`);
      assert.match(id,/^(?:\d{8}|\d{12,14})$/);
      assert.match(r.code,/^(?:\d{8}|\d{12,14})$/);
      assert.equal(r.code,row.code);
      assert.equal(r.code.padStart(14,'0'),id.padStart(14,'0'));
      assert.equal([...r.code].reverse().reduce((a,x,i)=>a+Number(x)*(i%2?3:1),0)%10,0);
      assert.ok(!r.provider||['beauty','petfood'].includes(r.provider));
      const domain='open'+(r.provider||'food')+'facts.org';
      assert.equal(r.product,'https://world.'+domain+'/product/'+r.code);
      assert.equal(r.license,'https://creativecommons.org/licenses/by-sa/3.0/');
      assert.match(r.revision,/^front_[a-z]+-\d+-\d+$/);
      if(r.provider){
        assert.ok(['community','collective'].includes(r.selection));
        const [tag,,version]=r.revision.split('-');
        const folder=r.code.length>9?r.code.replace(/^(...)(...)(...)/,'$1/$2/$3/'):r.code;
        assert.equal(r.source,'https://images.'+domain+'/images/products/'+folder+'/'+tag+'.'+version+'.400.jpg');
      }else{
        assert.equal(r.source,'https://openfoodfacts-images.s3.eu-west-3.amazonaws.com/data/'+
          r.code.padStart(13,'0').replace(/^(...)(...)(...)/,'$1/$2/$3/')+'/'+r.revision.split('-')[1]+'.jpg');
      }
      assert.ok(['producer','plain','community','collective','contributor-org'].includes(r.selection));
      const organization=['org-app-foodbowel','org-database-sciensano'].includes(r.uploader);
      assert.equal(r.selection==='contributor-org',organization,`Organization uploader mismatch for ${id}`);
      if(r.selection==='producer'||producerFronts[r.code]||(!organization&&r.uploader.startsWith('org-'))){
        assert.equal(r.selection,'producer',`Producer classification for ${id}`);
        assert.equal(producerFronts[r.code],r.uploader+' '+r.revision,`Unreviewed producer front for ${id}`);
      }
    }
    const file=r.hash+'.webp';
    assert(files.delete(file),id);
    const image=readFileSync(new URL(file,root));
    assert.equal(digest(image),r.hash);
    assert.equal(image.toString('ascii',8,16),'WEBPVP8X');
    assert.equal(image[20]&20,20);
    assert(image.includes(r.license)&&image.includes(r.source),id);
    const contributor=['community','collective','contributor-org'].includes(r.selection)||image.includes(' | community | ')||image.includes(' | collective | ')||image.includes(' | contributor-org | ');
    if(contributor){
      assert.equal(r.credit,'© Open Food Facts contributors');
      assert.equal(r.label,'CC BY-SA 3.0');
    }
    if(contributor||r.commons){
      const attribution=[r.credit,r.uploader,r.product,r.source,r.revision,r.label,r.license,r.changes].join(' | ')
        .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
      // The initial produce exports ended immediately after the adaptation note.
      const legacy=r.selection==='produce'&&image.includes(attribution+'</rdf:li>');
      assert(legacy||image.includes(attribution+' | '+r.selection+' | '+r.sourceHash),`Embedded attribution mismatch for ${id}`);
    }
  }
  assert.equal(files.size,0);
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  validateCards();
  console.log('Verified package and produce photo credits:',Object.keys(reviewed).length);
}
