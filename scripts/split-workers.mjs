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
