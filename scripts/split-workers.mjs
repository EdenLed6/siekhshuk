export function checkRetailIndex({codes,stores}){
  if(codes.some((code,i)=>typeof code!=='string'||(i>0&&code<=codes[i-1])))
    throw Error('Unsorted retailer codes');
  for(const [id,{prices}] of Object.entries(stores)){
    if(!Array.isArray(prices)||prices.length%2)throw Error('Invalid retailer pairs '+id);
    for(let i=0;i<prices.length;i+=2){
      const index=prices[i];
      if(!Number.isInteger(index)||index<0||index>=codes.length||(i>0&&index<=prices[i-2]))
        throw Error('Invalid retailer index '+id);
    }
  }
}

// Keep large snapshots out of the JavaScript syntax tree. Parse once at startup.
export function snapshotModule(value){
  return {contents:'export default JSON.parse('+JSON.stringify(JSON.stringify(value))+')',loader:'js'};
}

// The same public route boundary is used when packaging and when serving the site.
export function priceAsset(path){
  return path.startsWith('/data/')||path==='/equivalence-data.mjs'||path==='/reviewed-branch-location-data.mjs';
}

export async function buildSplitWorkers(assets,bundle){
  const site={},prices={};
  for(const [path,asset] of Object.entries(assets)){
    if(priceAsset(path)||path==='groupedOffers'||path==='regionalOffers')prices[path]=asset;
    else if(path.startsWith('/'))site[path]=asset;
    else throw Error('Unclassified Worker asset: '+path);
  }
  await bundle('server/site-worker.mjs','dist/server/site.js',site);
  await bundle('server/worker.mjs','dist/server/prices.js',prices);
}
