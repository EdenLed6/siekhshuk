import {api} from './api.mjs';
import {savedBasketsAPI} from './saved-baskets.mjs';
import assets from 'siekhshuk:assets';
import ranges from '../dist/data/price-ranges.json' with {type:'json'};
import branches from '../dist/data/branches.json' with {type:'json'};
import branchPrices from '../dist/data/branch-prices.json' with {type:'json'};
import {publicOnlineData} from './public-online-data.mjs';
import {shopShell} from '../dist/shop-routes.mjs';
import {documentHeaders} from './security-headers.mjs';
import {priceHealth} from '../dist/price-health.mjs';
import report from '../dist/data/price-refresh-status.json' with {type:'json'};

const directories = new Map([['/data/price-ranges.json',ranges],['/data/branches.json',branches],['/data/branch-prices.json',branchPrices]]);

function assetBytes(data) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(data);
  // Allocate once. Iterating a large string with Uint8Array.from materializes every character.
  const binary = atob(data);
  const bytes = new Uint8Array(binary.length);
  for (let i=0;i<binary.length;i++) bytes[i]=binary.charCodeAt(i);
  return bytes;
}

export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    const snapshot=path==='/data/local-offers.json'||path==='/data/branch-prices.json'||
      (path==='/api/basket'&&request.headers.get('X-Price-Mode')==='snapshot');
    if(snapshot && !['ok','partial'].includes(priceHealth(report).state)){
      return Response.json({error:'source_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
    if (url.pathname.startsWith('/api/')) return (await savedBasketsAPI(request,env)) ?? api(request);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, {status:405,headers:{Allow:'GET, HEAD'}});
    }
    const publicData=publicOnlineData(path,request.method);
    if(publicData)return publicData;
    if (directories.has(path)) {
      const headers={'Content-Type':'application/json','Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff'};
      return new Response(request.method==='HEAD' ? null : JSON.stringify(directories.get(path)),{headers});
    }
    const offers=path==='/data/local-offers.json';
    const grouped=offers&&request.headers.get('X-Offer-Format')==='groups-v1';
    const asset = (grouped&&assets.groupedOffers) || assets[shopShell(url.pathname)] || assets[path] || assets[path + '/index.html'];
    if (!asset) return new Response(path === '/en' || path.startsWith('/en/') ? 'Page not found' : 'העמוד לא נמצא',{status:404});
    const [type,data,zipped] = asset;
    const headers = {
      'Content-Type':type,
      ...(offers?{Vary:'X-Offer-Format'}:{}),
      ...(type.startsWith('text/html')?documentHeaders:{
        'X-Content-Type-Options':'nosniff',
        'Permissions-Policy':'geolocation=(self)',
        'Referrer-Policy':'strict-origin-when-cross-origin'
      }),
      'Cache-Control':path.startsWith('/assets/') ? 'private, max-age=3600' : 'private, no-cache'
    };
    if (request.method === 'HEAD') return new Response(null,{headers});
    const bytes = assetBytes(data);
    const body = zipped ? new Response(bytes).body.pipeThrough(new DecompressionStream('gzip')) : bytes;
    return new Response(body,{headers});
  }
};
