import assets from 'siekhshuk:assets';
import {shopShell} from '../dist/shop-routes.mjs';
import {priceAsset} from '../scripts/split-workers.mjs';
import {isPhotoArchive} from '../scripts/public-assets.mjs';
import {savedBasketsAPI} from './saved-baskets.mjs';
import {documentHeaders,missingPage,protectSite} from './security-headers.mjs';
import {shoppingDenied} from './account-limits.mjs';
import {publicRedirect} from './public-origins.mjs';

const basketKeys=['city','lat','lon','radiusKm','searchMode','items'];
const publicAPI=new Map([
  ['/api/basket',basketKeys],['/api/online',basketKeys],
  ['/api/products',['q','cursor']],['/api/product-range',['id']],
  ['/api/online-directory',[]],['/api/area-services',[]],['/api/geocode',[]]
]);
const acceptsBody=new Set(['/api/products','/api/basket','/api/online','/api/area-services','/api/geocode']);

function assetBytes(data){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(data);
  const binary=atob(data),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return bytes;
}

function unavailable(){
  return Response.json({error:'source_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});
}

async function forward(request,url,service){
  if(!service)return unavailable();
  // Construct a fresh request so account cookies, credentials and referrers stay on this Worker.
  const target=new URL('https://prices.internal'+url.pathname);
  for(const key of request.method==='POST'?[]:publicAPI.get(url.pathname)||[]){
    if(url.searchParams.has(key))target.searchParams.set(key,url.searchParams.get(key));
  }
  const headers=new Headers();
  for(const key of ['X-Offer-Format','X-Price-Wait','X-Price-Mode']){
    if(request.headers.has(key))headers.set(key,request.headers.get(key));
  }
  const init={method:request.method,headers,redirect:'manual',signal:request.signal};
  if(request.method==='POST'&&acceptsBody.has(url.pathname)){
    headers.set('Content-Type','application/json');
    init.body=request.body;
    init.duplex='half';
  }
  try{
    const result=await service.fetch(new Request(target,init));
    if(result.status>=300&&result.status<400)return unavailable();
    const outgoing=new Response(result.body,result);
    outgoing.headers.delete('Set-Cookie');
    return outgoing;
  }catch{
    return unavailable();
  }
}

export default protectSite({
  async fetch(request,env={}){
    const url=new URL(request.url),path=url.pathname.replace(/\/+$/,'');
    const redirect=publicRedirect(url);
    if(redirect)return redirect;
    if(url.pathname.startsWith('/api/')){
      const account=await savedBasketsAPI(request,env);
      if(account)return account;
      if(!publicAPI.has(url.pathname))return Response.json({error:'not_found'},{status:404});
      return (await shoppingDenied(env,request,url.pathname))??forward(request,url,env.PRICES);
    }
    if(request.method!=='GET'&&request.method!=='HEAD'){
      return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    }
    if(isPhotoArchive(path))return missingPage(path,request.method);
    if(priceAsset(path))return forward(request,url,env.PRICES);
    const asset=assets[shopShell(url.pathname)]||assets[path]||assets[path+'/index.html'];
    if(!asset)return missingPage(path,request.method);
    const [type,data,zipped]=asset;
    const headers={'Content-Type':type,
      ...(type.startsWith('text/html')?documentHeaders:{
        'X-Content-Type-Options':'nosniff',
        'Permissions-Policy':'geolocation=(self)',
        'Referrer-Policy':'strict-origin-when-cross-origin'
      }),
      'Cache-Control':path.startsWith('/assets/')?'private, max-age=3600':'private, no-cache'
    };
    if(request.method==='HEAD')return new Response(null,{headers});
    const bytes=assetBytes(data);
    const body=zipped?new Response(bytes).body.pipeThrough(new DecompressionStream('gzip')):bytes;
    return new Response(body,{headers});
  }
});
