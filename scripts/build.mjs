import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {extname,relative,join,resolve,sep} from 'node:path';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {isPublicAsset} from './public-assets.mjs';
import {publicKiosks} from '../server/public-kiosks.mjs';
import publicProduce from '../server/public-produce.mjs';
import {branchModulePath,publicBranchModule} from './public-branch-module.mjs';
import {auditEquivalents} from './equivalence-audit.mjs';
import {displayRanges} from './retail-fallback.mjs';
import {packedOffers,groupedOffers} from './local-offers.mjs';
import {makeRegions} from './offer-regions.mjs';
import {buildSplitWorkers,snapshotModule,checkRetailIndex} from './split-workers.mjs';
import weekly,{shelf} from '../server/weekly-data.mjs';

execFileSync(process.execPath,['scripts/visual-rights.mjs'],{stdio:'inherit'});
execFileSync(process.execPath,['scripts/verify-card-photos.mjs'],{stdio:'inherit'});
execFileSync(process.execPath,['scripts/photo-credits.mjs'],{stdio:'inherit'});
const root = resolve('dist');
const mime = {'.jpg':'image/jpeg','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.svg':'image/svg+xml','.html':'text/html; charset=utf-8','.css':'text/css','.mjs':'text/javascript','.js':'text/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.txt':'text/plain; charset=utf-8'};
const assets = {};
// The browser and Worker must use exactly the same reviewed, still-current SKUs.
const {source:equivalences,stats}=auditEquivalents();
if(stats.excluded.length)console.warn('Disabled reviewed SKU links after catalog change',stats.excluded);
const serverDirectories = new Set(['/data/price-ranges.json','/data/branches.json','/data/online-stores.json','/data/online-local.json','/data/local-kiosks.json','/data/branch-prices.json']);
function collect(dir) {
  for (const item of readdirSync(dir,{withFileTypes:true})) {
    if (item.name.startsWith('.') || (dir === root && item.name === 'server')) continue;
    const path = join(dir,item.name);
    if (item.isDirectory()) { collect(path);continue; }
    const type = mime[extname(path)];
    if (!type) continue;
    const url = '/'+relative(root,path).split(sep).join('/');
    if (!isPublicAsset(url) || serverDirectories.has(url)) continue;
    const data = url==='/equivalence-data.mjs' ? Buffer.from(equivalences) :
      url==='/data/produce.json' ? Buffer.from(JSON.stringify(publicProduce)) :
      url===branchModulePath ? Buffer.from(publicBranchModule()) : readFileSync(path);
    const pack = data.length > 320 && /text|json|svg/.test(type);
    assets[url] = [type,(pack ? gzipSync(data) : data).toString('base64'),pack];
  }
}
collect(root);
checkRetailIndex(shelf.books);
const offers=packedOffers();
assets['/data/local-offers.json']=[mime['.json'],gzipSync(offers).toString('base64'),true];
const index=JSON.parse(offers);
const national=gzipSync(JSON.stringify(groupedOffers(index)));
assets.groupedOffers=[mime['.json'],national.toString('base64'),true];
const directory=JSON.parse(readFileSync('dist/data/branches.json'));
const report=JSON.parse(readFileSync('dist/data/price-refresh-status.json'));
const regions=makeRegions(index,directory,report,national.length);
regions.directory=gzipSync(JSON.stringify({...directory,offerRegions:regions.manifest})).toString('base64');
assets.regionalOffers=regions;
if (!assets['/data/catalog.json'] || !assets['/index.html'] || !assets['/app.mjs'] && !assets['/app.js']) throw new Error('Incomplete client build');
async function bundle(entryPoint,outfile,files){
  return build({
    entryPoints:[entryPoint],
    bundle:true,
    format:'esm',
    platform:'browser',
    target:'es2022',
    outfile,
    minifyWhitespace:true,
    legalComments:'eof',
    plugins:[{
      name:'public-files',
      setup(builder) {
        if(outfile==='dist/server/prices.js'){
          builder.onLoad({filter:/[\\/]saved-baskets\.mjs$/},()=>({contents:'export function savedBasketsAPI(){return null}',loader:'js'}));
        }
        for(const [name,data] of [['branch-prices',shelf.observations],['retailer-pricebooks',shelf.books],
          ['produce-observations',shelf.produce]]){
          builder.onLoad({filter:new RegExp('[\\\\/]'+name+'\\.json$')},()=>snapshotModule(data));
        }
        builder.onLoad({filter:/[\\/]weekly-data\.mjs$/},()=>snapshotModule(weekly));
        builder.onLoad({filter:/[\\/]public-produce\.mjs$/},()=>snapshotModule(publicProduce));
        builder.onLoad({filter:/[\\/]price-ranges\.json$/},()=>snapshotModule(displayRanges()));
        builder.onLoad({filter:/[\\/]equivalence-data\.mjs$/},()=>({contents:equivalences,loader:'js'}));
        builder.onLoad({filter:/[\\/]local-kiosks\.json$/},()=>({contents:JSON.stringify(publicKiosks()),loader:'json'}));
        builder.onResolve({filter:/^siekhshuk:assets$/},()=>({path:'files',namespace:'sal-assets'}));
        builder.onLoad({filter:/.*/,namespace:'sal-assets'},()=>({contents:JSON.stringify(files),loader:'json'}));
      }
    }]
  });
}
await bundle('server/worker.mjs','dist/server/index.js',assets);
await buildSplitWorkers(assets,bundle);
mkdirSync('dist/.openai',{recursive:true});
writeFileSync('dist/.openai/hosting.json',readFileSync('.openai/hosting.json'));
console.log(Object.keys(assets).length+' browser assets and live data routes bundled.');
