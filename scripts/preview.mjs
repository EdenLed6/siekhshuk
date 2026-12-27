import {families,optInGroups} from '../dist/equivalents.mjs';
import {auditEquivalents} from './equivalence-audit.mjs';
import http from 'node:http';
import {Readable} from 'node:stream';
import {readFile, stat} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {pathToFileURL} from 'node:url';
import {api} from '../server/api.mjs';
import {publicOnlineData} from '../server/public-online-data.mjs';
import publicProduce from '../server/public-produce.mjs';
import {displayRanges} from './retail-fallback.mjs';
import {packedOffers,groupedOffers} from './local-offers.mjs';
import {shopShell} from '../dist/shop-routes.mjs';
import {documentHeaders,missingPage} from '../server/security-headers.mjs';
import {isPublicAsset} from './public-assets.mjs';
import {branchModulePath,publicBranchModule} from './public-branch-module.mjs';

// The server imports reviewed families directly, while the browser gets the
// audited module. Apply the same exclusions to the preview process at startup.
const reviewed=auditEquivalents();
const excluded=new Set(reviewed.stats.excluded);
for(const family of [...families,...optInGroups])family.ids=family.ids.filter(id=>!excluded.has(id));
const root = resolve('dist');
const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.mjs':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.svg':'image/svg+xml','.webp':'image/webp','.jpg':'image/jpeg','.png':'image/png','.woff2':'font/woff2'};
const portArg = process.argv.indexOf('--port');
const port = Number(portArg >= 0 ? process.argv[portArg+1] : process.env.PORT || 3000);
const offArg=process.argv.indexOf('--off-home');
const preview=offArg>0?await import('./off-preview.mjs'):null;
const off=preview?.openProvider(process.argv[offArg+1]);
export const previewServer=http.createServer(async (req,res) => {
  try {
    const url = new URL(req.url,'http://localhost');
    if(off&&!preview.loopback(req))return res.writeHead(403).end();
    if(off&&url.pathname.startsWith('/off/'))return off(req,res,url);
    if (url.pathname.startsWith('/api/')) {
      const options = {method:req.method,headers:req.headers};
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        options.body = Readable.toWeb(req);
        options.duplex = 'half';
      }
      const response = await api(new Request(url,options));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      if (response.body) Readable.fromWeb(response.body).pipe(res);
      else res.end();
      return;
    }
    let path = resolve(root,'.'+decodeURIComponent(shopShell(url.pathname)));
    if (path !== root && !path.startsWith(root+sep)) {res.writeHead(404).end();return;}
    const assetPath='/'+path.slice(root.length+1).split(sep).join('/').toLowerCase();
    if(assetPath==='/equivalence-data.mjs'){
      res.writeHead(200,{'Content-Type':types['.mjs'],'Cache-Control':'no-cache'});
      res.end(req.method==='HEAD'?null:reviewed.source);
      return;
    }
    if(assetPath===branchModulePath){
      res.writeHead(200,{'Content-Type':types['.mjs'],'Cache-Control':'no-cache'});
      res.end(req.method==='HEAD'?null:publicBranchModule());
      return;
    }
    if(assetPath==='/data/local-offers.json'){
      res.writeHead(200,{'Content-Type':types['.json'],'Cache-Control':'no-cache',Vary:'X-Offer-Format'});
      const offers=packedOffers();
      res.end(req.method==='HEAD'?null:req.headers['x-offer-format']==='groups-v1'?
        JSON.stringify(groupedOffers(JSON.parse(offers))):offers);
      return;
    }
    if(assetPath==='/data/produce.json'){
      res.writeHead(200,{'Content-Type':types['.json'],'Cache-Control':'no-cache'});
      res.end(req.method==='HEAD'?null:JSON.stringify(publicProduce));
      return;
    }
    if(assetPath==='/data/price-ranges.json'){
      res.writeHead(200,{'Content-Type':types['.json'],'Cache-Control':'no-cache'});
      res.end(req.method==='HEAD'?null:JSON.stringify(displayRanges()));
      return;
    }
    const publicData=publicOnlineData(assetPath,req.method);
    if(publicData){
      res.writeHead(publicData.status,Object.fromEntries(publicData.headers));
      if(publicData.body)Readable.fromWeb(publicData.body).pipe(res);else res.end();
      return;
    }
    if ((await stat(path)).isDirectory()) path = resolve(path,'index.html');
    if (!isPublicAsset('/'+path.slice(root.length+1).split(sep).join('/'))) {res.writeHead(404).end();return;}
    const type=types[extname(path)] || 'application/octet-stream';
    if(off&&type.startsWith('text/html')){
      res.writeHead(200,{...documentHeaders,'Content-Type':type,'Cache-Control':'no-store','X-Robots-Tag':'noindex'});
      res.end((await readFile(path,'utf8')).replace(/<html\b/,'<html data-off-preview'));
      return;
    }
    res.writeHead(200,{'Content-Type':type,...(type.startsWith('text/html')?documentHeaders:{'Permissions-Policy':'geolocation=(self)'})});
    res.end(await readFile(path));
  } catch {
    const missing=missingPage(req.url.split('?')[0],req.method);
    res.writeHead(404,Object.fromEntries(missing.headers)).end(await missing.text());
  }
});
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) previewServer.listen(port,off?'127.0.0.1':'0.0.0.0');
