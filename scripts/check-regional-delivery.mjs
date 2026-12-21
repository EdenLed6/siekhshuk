// Run after npm run build. Requests go only to the local Worker bundle.
import assert from 'node:assert/strict';
import {mock} from 'node:test';
import {gzipSync} from 'node:zlib';
import {areaPrices} from '../dist/local-search.mjs';
import report from '../dist/data/price-refresh-status.json' with {type:'json'};
import standalone from '../dist/server/index.js';
import site from '../dist/server/site.js';
import PRICES from '../dist/server/prices.js';
const worker={fetch:request=>site.fetch(request,{PRICES})};

const origin='https://example.invalid';
const offers='/data/local-offers.json';
const format='X-Offer-Format';
const local=(path,version)=>worker.fetch(new Request(origin+path,{headers:{[format]:version}}));
const bytes=body=>gzipSync(body).length;
const points=[
  ['Sarona',32.0718,34.7866],['Holon',32.024928,34.776768],['Petah Tikva',32.08444,34.89695],
  ['Jerusalem',31.7683,35.2137],['Haifa',32.794,34.99],['Beer Sheva',31.252,34.79]
];

function decoded(index,id){
  return index.stores[id].map(([day,ref,codes,amounts])=>[
    day,ref===-1?-1:index.sources[ref],codes.map(i=>index.codes[i]),amounts
  ]);
}

async function checkShards(prefix,regions,national){
  const seen=new Set();
  for(const part of regions.sizes.keys()){
    const res=await local(offers,prefix+part);
    assert.equal(res.status,200,'Shard '+part);
    const payload=await res.json();
    assert.equal(payload.length,1);
    const [index]=payload;
    for(const id of Object.keys(index.stores)){
      assert.equal(regions.stores[id],part,id+' missed its assigned shard');
      assert(!seen.has(id),id+' occurs more than once');
      seen.add(id);
      assert.deepEqual(decoded(index,id),decoded(national,id),id+' changed grouped price or evidence');
    }
  }
  assert.deepEqual(seen,new Set(Object.keys(national.stores)),'Incomplete national reconstruction');
  console.log('Reconstructed',seen.size,'branches across',regions.sizes.length,'shards');
}

async function check(){
  const directoryResponse=await local('/data/branches.json','regions-v1');
  assert.equal(directoryResponse.status,200);
  const rawDirectory=await directoryResponse.text();
  const directory=JSON.parse(rawDirectory);
  const {offerRegions:regions,stores:branches}=directory;
  assert(regions?.revision,'Built directory lacks regional offers metadata');
  const {loadAreaIndex}=await import('../dist/region-loader.mjs');
  const legacy=await standalone.fetch(new Request(origin+'/data/branches.json'));
  const legacyText=await legacy.text();
  assert.deepEqual(JSON.parse(legacyText).stores,branches,'Regional mode changed the branch directory');
  const overhead=bytes(rawDirectory)-bytes(legacyText);
  const baseline=await standalone.fetch(new Request(origin+offers,{headers:{[format]:'groups-v1'}}));
  assert.equal(baseline.status,200);
  const nationalText=await baseline.text();
  assert((await (await local(offers,'groups-v1')).text())===nationalText,'Split services changed the grouped index');
  const national=JSON.parse(nationalText);
  const nationalBytes=bytes(nationalText);
  assert(nationalBytes>0&&national.codes.length>0);
  const prefix='regions-v1.'+regions.revision+'.';
  await checkShards(prefix,regions,national);
  let checks=0;
  for(const [name,lat,lon] of points){
    const position={lat,lon};
    const city=areaPrices({position,physicalScope:'nearest'},branches,national).stores.values().next().value.city;
    const cases=[['radius',5],['nearest'],['city']];
    if(name==='Sarona')cases.push(['radius',1],['radius',50]);
    for(const [physicalScope,radiusKm] of cases){
      const label=name+' '+physicalScope+(radiusKm?' '+radiusKm+'km':'');
      const area={mode:'physical',physicalScope,city,radiusKm,...(physicalScope==='city'?{}:{position})};
      const expected=areaPrices(area,branches,national);
      let transferred=overhead;
      const index=await loadAreaIndex(area,directory,async (input,init)=>{
        const req=new Request(typeof input==='string'?new URL(input,origin):input,init);
        assert.equal(req.url,origin+offers);
        assert.equal(req.method,'GET');
        assert(req.headers.get(format)?.startsWith(prefix),label+' requested a different revision');
        const res=await worker.fetch(req);
        assert.equal(res.status,200,label);
        transferred+=bytes(Buffer.from(await res.clone().arrayBuffer()));
        return res;
      });
      const actual=areaPrices(area,branches,index);
      assert.deepEqual(actual.stores,expected.stores,label+' changed store selection');
      assert.deepEqual(actual.prices,expected.prices,label+' changed prices or evidence');
      if(name==='Sarona'&&radiusKm===5){
        assert(expected.prices.size>0&&transferred>overhead,'Sarona must exercise actual prices');
        assert(transferred<nationalBytes,'Regional download exceeded the national index');
      }
      checks++;
      console.log(label,'barcodes',actual.prices.size,'gzip bytes including directory overhead',transferred);
    }
  }
  const revision=regions.revision;
  const obsolete=(revision[0]==='0'?'1':'0')+revision.slice(1);
  assert.equal((await local(offers,'regions-v1.'+obsolete+'.0')).status,409);
  for(const invalid of ['',',0','0,0','1,0','0.1','-1','none',String(regions.sizes.length),
    Array.from({length:33},(_,i)=>i).join(',')]){
    assert.equal((await local(offers,prefix+invalid)).status,400,'Invalid shard list: '+invalid);
  }
  mock.timers.setTime(Date.parse(report.attemptedAt)+48*3600000);
  for(const selection of ['0','all'])assert.equal((await local(offers,prefix+selection)).status,503);
  console.log('Verified',checks,'areas, obsolete revision and stale snapshot rejection. National gzip bytes',nationalBytes);
}

// The same committed snapshot must be testable after its real publication window closes.
mock.timers.enable({apis:['Date'],now:Date.parse(report.attemptedAt)});
try{await check();}finally{mock.timers.reset();}
