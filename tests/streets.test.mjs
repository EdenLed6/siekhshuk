import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {streetLayer} from '../dist/streets.mjs';
import {Pbf} from '../dist/assets/map/vector-tile.mjs';

const origin='https://tiles.openfreemap.org';
const pattern=origin+'/planet/20261220_080001_pt/{z}/{x}/{y}.pbf';
const coordinates={x:19486,y:13232,z:15};

function roadTile(){
  const writer=new Pbf();
  writer.writeMessage(3,(_,layer)=>{
    layer.writeVarintField(15,2);
    layer.writeStringField(1,'transportation');
    layer.writeMessage(2,(_,feature)=>{
      feature.writeVarintField(3,2);
      feature.writePackedVarint(4,[9,0,0,10,2048,2048]);
    });
    layer.writeVarintField(5,4096);
  });
  return new Response(writer.finish());
}

function simulate(t,request){
  const calls=[];
  for(const [key,value] of Object.entries({
    document:{documentElement:{lang:'he'},createElement(name){
      assert.equal(name,'canvas');
      const ctx={scale(){},fillRect(){},stroke(){}};
      return {dataset:{},getContext:()=>ctx};
    }},
    Path2D:class {moveTo(){} lineTo(){}},
    L:{gridLayer:options=>({options,on(name,cb){this[name]=cb}})},
    fetch:async(url,options)=>{calls.push({url,options});return request(url,calls.length)}
  })){
    const prior=Object.getOwnPropertyDescriptor(globalThis,key);
    t.after(()=>prior?Object.defineProperty(globalThis,key,prior):delete globalThis[key]);
    globalThis[key]=value;
  }
  const layer=streetLayer();
  function draw(point=coordinates){
    return new Promise(resolve=>layer.createTile(point,(error,canvas)=>resolve({error,canvas})));
  }
  return {calls,draw,layer};
}

test('opening a map requests a tile, never an address, referrer, credential or GPS value',async t=>{
  const {calls,draw,layer}=simulate(t,(url,n)=>n===1?Response.json({tiles:[pattern]}):roadTile());
  for(const provider of ['OpenFreeMap','OpenMapTiles','OpenStreetMap'])assert.match(layer.options.attribution,new RegExp(provider));
  assert.equal(calls.length,0);
  const [a,b]=await Promise.all([draw(),draw({...coordinates,x:19487})]);
  assert.ifError(a.error);
  assert.ifError(b.error);
  assert.equal(a.canvas.dataset.ready,'true');
  assert.equal(Number(a.canvas.dataset.roads),1);
  assert.deepEqual(calls.map(c=>c.url),[origin+'/planet',origin+'/planet/20261220_080001_pt/14/9743/6616.pbf']);
  for(const {options} of calls){
    assert.equal(options.credentials,'omit');
    assert.equal(options.referrerPolicy,'no-referrer');
    assert.equal(options.redirect,'error');
    assert.ok(options.signal instanceof AbortSignal);
  }
});

test('invalid tile templates never receive requests and retry can recover',async t=>{
  const invalid=[
    pattern.replace(origin,'https://tiles.openfreemap.org.invalid'),
    pattern+'?tracking=1',pattern.replace('planet','other'),pattern.replace('{x}','..'),
    pattern.replace('https:','http:'),pattern.replace('{y}','missing')
  ];
  const {calls,draw}=simulate(t,(url,n)=>n>invalid.length+1?roadTile():Response.json({tiles:[invalid[n-1]??pattern]}));
  for(const template of invalid){
    const {error,canvas}=await draw();
    assert.ok(error,template);
    assert.equal(canvas.dataset.failed,'true');
  }
  assert.ok(calls.every(c=>c.url===origin+'/planet'));
  assert.ifError((await draw()).error);
});

test('a failed or malformed tile is not cached, retries are explicit',async t=>{
  const {calls,draw}=simulate(t,(url,n)=>{
    if(url===origin+'/planet')return Response.json({tiles:[pattern]});
    if(n===2)return new Response(null,{status:503});
    if(n===3)return new Response(new Uint8Array());
    return roadTile();
  });
  for(let i=0;i<2;i++){
    const {error,canvas}=await draw();
    assert.ok(error);
    assert.equal(canvas.dataset.failed,'true');
    assert.equal(calls.filter(c=>c.url!==origin+'/planet').length,i+1);
  }
  assert.ifError((await draw()).error);
});

test('reject oversized metadata or tile bodies and cancel on map removal',async t=>{
  const {calls,draw,layer}=simulate(t,(url,n)=>{
    if(n===1)return new Response(new Uint8Array(256*1024+1));
    if(url===origin+'/planet')return Response.json({tiles:[pattern]});
    if(n===3)return new Response(new Uint8Array(2*1024*1024+1));
    return roadTile();
  });
  for(let i=0;i<2;i++)assert.match((await draw()).error.message,/too large/);
  assert.ifError((await draw()).error);
  const signal=calls.at(-1).options.signal;
  assert.equal(signal.aborted,false);
  layer.remove();
  assert.equal(signal.aborted,true);
  assert.ifError((await draw()).error);
  assert.equal(calls.at(-1).options.signal.aborted,false);
});

test('both map disclosures name the tile service and the affected views',()=>{
  for(const [prefix,label] of [['','השוואה'],['en/','comparison']]){
    const doc=readFileSync('dist/'+prefix+'privacy/index.html','utf8').split('id="maps"')[1].split('</section>')[0];
    for(const detail of ['OpenFreeMap','OpenStreetMap','IP',label])assert.ok(doc.includes(detail),detail);
  }
});
