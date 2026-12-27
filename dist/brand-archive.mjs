import {cleanBrand} from './catalog-search.mjs';

export function archiveBrand(product){
  const proof=product.archiveEvidence;
  if(!proof||proof.id!==product.id||product.review||product.featured||product.kind==='weighed')return '';
  const [name,source,size,fullName,brand,chains]=proof.row;
  if(product.name!==name||cleanBrand(product.brand)!==cleanBrand(source)||product.size!==size||(product.fullName||'')!==fullName)return '';
  return new Set(chains.filter(c=>typeof c==='string'&&c.trim()===c&&c)).size>=2?brand:'';
}
