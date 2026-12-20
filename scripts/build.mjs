import {readFileSync,writeFileSync,readdirSync,mkdirSync} from 'node:fs';
import {extname,relative,join,resolve,sep} from 'node:path';
import {gzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {isPublicAsset} from './public-assets.mjs';
import {publicKiosks} from '../server/public-kiosks.mjs';
import {branchModulePath,publicBranchModule} from './public-branch-module.mjs';
import {auditEquivalents} from './equivalence-audit.mjs';
import {displayRanges} from './retail-fallback.mjs';
import {packedOffers,groupedOffers} from './local-offers.mjs';
import weekly,{shelf} from '../server/weekly-data.mjs';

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
      url===branchModulePath ? Buffer.from(publicBranchModule()) : readFileSync(path);
    const pack = data.length > 320 && /text|json|svg/.test(type);
    assets[url] = [type,(pack ? gzipSync(data) : data).toString('base64'),pack];
  }
}
collect(root);
const offers=packedOffers();
assets['/data/local-offers.json']=[mime['.json'],gzipSync(offers).toString('base64'),true];
assets.groupedOffers=[mime['.json'],gzipSync(JSON.stringify(groupedOffers(JSON.parse(offers)))).toString('base64'),true];
if (!assets['/data/catalog.json'] || !assets['/index.html'] || !assets['/app.mjs'] && !assets['/app.js']) throw new Error('Incomplete client build');
await build({
  entryPoints:['server/worker.mjs'],
  bundle:true,
  format:'esm',
  platform:'browser',
  target:'es2022',
  outfile:'dist/server/index.js',
  minifyWhitespace:true,
  legalComments:'eof',
  plugins:[{
    name:'public-files',
    setup(builder) {
      for(const [name,data] of [['branch-prices',shelf.observations],['retailer-pricebooks',shelf.books],
        ['produce-observations',shelf.produce]]){
        builder.onLoad({filter:new RegExp('[\\\\/]'+name+'\\.json$')},()=>({contents:JSON.stringify(data),loader:'json'}));
      }
      builder.onLoad({filter:/[\\/]weekly-data\.mjs$/},()=>({contents:'export default '+JSON.stringify(weekly),loader:'js'}));
      builder.onLoad({filter:/[\\/]price-ranges\.json$/},()=>({contents:JSON.stringify(displayRanges()),loader:'json'}));
      builder.onLoad({filter:/[\\/]equivalence-data\.mjs$/},()=>({contents:equivalences,loader:'js'}));
      builder.onLoad({filter:/[\\/]local-kiosks\.json$/},()=>({contents:JSON.stringify(publicKiosks()),loader:'json'}));
      builder.onResolve({filter:/^siekhshuk:assets$/},()=>({path:'files',namespace:'sal-assets'}));
      builder.onLoad({filter:/.*/,namespace:'sal-assets'},()=>({contents:JSON.stringify(assets),loader:'json'}));
    }
  }]
});
mkdirSync('dist/.openai',{recursive:true});
writeFileSync('dist/.openai/hosting.json',readFileSync('.openai/hosting.json'));
console.log(Object.keys(assets).length+' browser assets and live data routes bundled.');
