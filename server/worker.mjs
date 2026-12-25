import {api} from './api.mjs';
import {savedBasketsAPI} from './saved-baskets.mjs';
import assets from 'siekhshuk:assets';
import ranges from '../dist/data/price-ranges.json' with {type:'json'};
import branches from '../dist/data/branches.json' with {type:'json'};
import branchPrices from '../dist/data/branch-prices.json' with {type:'json'};
import {publicOnlineData} from './public-online-data.mjs';
import {isPhotoArchive} from '../scripts/public-assets.mjs';
import {shopShell} from '../dist/shop-routes.mjs';
import {documentHeaders,missingPage,protectSite} from './security-headers.mjs';
import {shoppingDenied} from './account-limits.mjs';
import {publicRedirect} from './public-origins.mjs';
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

function inflate(data){
  return new Response(assetBytes(data)).body.pipeThrough(new DecompressionStream('gzip'));
}

async function* regionBytes(parts,ids){
  yield Uint8Array.of(91);
  for(const [i,id] of ids.entries()){
    if(i)yield Uint8Array.of(44);
    yield* inflate(parts[id]);
  }
  yield Uint8Array.of(93);
}

function regionResponse(format,method){
  const headers={'Content-Type':'application/json','Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff',Vary:'X-Offer-Format'};
  const [version,revision,list,...extra]=format.split('.');
  const region=assets.regionalOffers;
  if(!region||revision!==region.manifest.revision)return new Response(null,{status:409,headers});
  const bad=()=>new Response(null,{status:400,headers});
  if(version!=='regions-v1'||!list||extra.length)return bad();
  if(list==='all')return new Response(method==='HEAD'?null:inflate(assets.groupedOffers[1]),{headers});
  if(list.length>192||!/^\d+(,\d+)*$/.test(list))return bad();
  const ids=list.split(',').map(Number);
  if(ids.length>32||ids.some((id,i)=>id>=region.parts.length||(i&&id<=ids[i-1])))return bad();
  if(method==='HEAD')return new Response(null,{headers});
  const chunks=regionBytes(region.parts,ids);
  return new Response(new ReadableStream({
    async pull(controller){
      const {done,value}=await chunks.next();
      if(done)controller.close();
      else controller.enqueue(value);
    },
    cancel(){return chunks.return();}
  }),{headers});
}

export default protectSite({
  async fetch(request,env) {
    const url = new URL(request.url);
    const redirect = publicRedirect(url);
    if (redirect) return redirect;
    const path = url.pathname.replace(/\/+$/, '');
    if(isPhotoArchive(path))return missingPage(path,request.method);
    const snapshot=path==='/data/local-offers.json'||path==='/data/branch-prices.json'||
      (path==='/api/basket'&&request.headers.get('X-Price-Mode')==='snapshot');
    if(snapshot && !['ok','partial'].includes(priceHealth(report).state)){
      return Response.json({error:'source_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
    }
    if (url.pathname.startsWith('/api/')) return (await savedBasketsAPI(request,env)) ?? (await shoppingDenied(env,request,url.pathname)) ?? api(request);
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, {status:405,headers:{Allow:'GET, HEAD'}});
    }
    const publicData=publicOnlineData(path,request.method);
    if(publicData)return publicData;
    const format=request.headers.get('X-Offer-Format')||'';
    if (directories.has(path)) {
      const headers={'Content-Type':'application/json','Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff'};
      if(path==='/data/branches.json'){
        headers.Vary='X-Offer-Format';
        if(format==='regions-v1'&&assets.regionalOffers)
          return new Response(request.method==='HEAD'?null:inflate(assets.regionalOffers.directory),{headers});
      }
      return new Response(request.method==='HEAD' ? null : JSON.stringify(directories.get(path)),{headers});
    }
    const offers=path==='/data/local-offers.json';
    if(offers&&format.startsWith('regions-v1.'))return regionResponse(format,request.method);
    const grouped=offers&&format==='groups-v1';
    const asset = (grouped&&assets.groupedOffers) || assets[shopShell(url.pathname)] || assets[path] || assets[path + '/index.html'];
    if (!asset) return missingPage(path,request.method);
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
});
