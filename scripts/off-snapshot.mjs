import {readFileSync} from 'node:fs';
import {listings} from './catalog-visual-audit.mjs';
import {brandLabel,acceptsBrandSuggestion} from '../dist/brand-picker.mjs';
import {classifyProduct} from '../dist/departments.mjs';
import {productVisual} from '../dist/product-visuals.mjs';
import {skuInfo} from '../dist/equivalents.mjs';

const read=name=>JSON.parse(readFileSync(new URL('../dist/data/'+name+'.json',import.meta.url),'utf8'));
const {products}=listings({catalog:read('catalog'),produce:read('produce'),assortment:read('assortment'),
  identities:read('product-identities')});

// Private input for the OFF audit. No prices, locations, user data or derived external claims.
const core=products.map(p=>{
  const brand=brandLabel(p);
  // Use the same missing-brand test as the storefront. A safety rejection
  // is distinguishable from a missing value.
  const brandBlocked=!brand&&!acceptsBrandSuggestion(p);
  return {id:p.id,name:p.name,size:p.size||'',fullName:p.fullName||'',rawSource:p.brand||'',
    department:classifyProduct(p).id,brand,brandBlocked,featured:!!p.featured,review:!!p.review,
    weighed:p.kind==='weighed',exactPhoto:productVisual(p).kind==='exact',
    identityConflict:!!skuInfo(p.id)?.warning};
});
process.stdout.write(JSON.stringify(core)+'\n');
