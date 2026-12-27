import rows from './brand-data.mjs';

export function archiveBrand(product){
  const row=rows.get(product.id);
  if(!row||product.review||product.featured||product.kind==='weighed')return '';
  const [name,source,size,fullName,brand,chains]=row;
  if(product.name!==name||product.brand!==source||product.size!==size||(product.fullName||'')!==fullName)return '';
  return new Set(chains).size>=2?brand:'';
}
