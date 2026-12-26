import {Pbf,VectorTile} from './assets/map/vector-tile.mjs';

const planet='https://tiles.openfreemap.org/planet';
const tilePattern=/^https:\/\/tiles\.openfreemap\.org\/planet\/[a-zA-Z0-9_-]+\/\{z\}\/\{x\}\/\{y\}\.pbf$/;

async function download(url,limit,signal){
  const response=await fetch(url,{
    credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
    signal:AbortSignal.any([signal,AbortSignal.timeout(15000)])
  });
  if(!response.ok||!response.body)throw Error('Map '+response.status);
  const reader=response.body.getReader(),chunks=[];
  let length=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    length+=value.length;
    if(length>limit){
      await reader.cancel();
      throw Error('Map response too large');
    }
    chunks.push(value);
  }
  if(!length)throw Error('Empty map response');
  const result=new Uint8Array(length);
  let offset=0;
  for(const chunk of chunks){
    result.set(chunk,offset);
    offset+=chunk.length;
  }
  return result;
}

// Keep only the open map's tiles. Multiple canvases share one source at high zoom.
function tileSource(signal){
  const cache=new Map();
  let pattern;
  async function template(){
    const data=await download(planet,256*1024,signal);
    const value=JSON.parse(new TextDecoder().decode(data)).tiles?.[0];
    if(typeof value!=='string'||!tilePattern.test(value))throw Error('Invalid tile template');
    return value;
  }
  return async (x,y,z)=>{
    if(!pattern)pattern=template().catch(e=>{pattern=null;throw e});
    const url=(await pattern).replace('{x}',x).replace('{y}',y).replace('{z}',z);
    if(!cache.has(url)){
      if(cache.size>=36)cache.delete(cache.keys().next().value);
      const request=download(url,2*1024*1024,signal)
        .then(bytes=>new VectorTile(new Pbf(bytes)))
        .catch(e=>{cache.delete(url);throw e});
      cache.set(url,request);
    }
    return cache.get(url);
  };
}

const roads={__proto__:null,motorway:7,trunk:6,primary:5,secondary:4,tertiary:3,minor:2,service:1,path:.7,track:.6};
function paint(canvas,coords,tile,ratio){
 const ctx=canvas.getContext('2d'),z=coords.z,n=256,ox=(coords.x%ratio)*n,oy=(coords.y%ratio)*n;
 const en=document.documentElement.lang==='en';
 ctx.scale(canvas.width/n,canvas.height/n);ctx.fillStyle='#f5f3ec';ctx.fillRect(0,0,n,n);ctx.lineJoin='round';ctx.lineCap='round';
 const labels=[],lines=[];
 for(const name of ['landcover','landuse','park','water','waterway','building','transportation','transportation_name','place']){
  const layer=tile.layers[name];
  if(!layer||name==='building'&&z<15||name==='transportation_name'&&z<12)continue;
  const scale=n*ratio/layer.extent;
  for(let i=0;i<layer.length;i++){
   const f=layer.feature(i),p=f.properties,k=p.class;
   const label=en?(p['name:en']||p['name:latin']||p.name):(p['name:he']||p.name);
   if(name==='transportation_name'&&!label)continue;
   if(name==='place'&&(!label||z<11&&!['city','town'].includes(k)))continue;
   if(name==='landuse'&&!['grass','park','cemetery','wood','forest','recreation_ground','hospital','school','university','industrial','commercial','retail'].includes(k))continue;
   if(name==='transportation'&&z<13&&(!roads[k]||roads[k]<3))continue;
   const [a,b,c,d]=f.bbox();
   if(c*scale<ox-8||d*scale<oy-8||a*scale>ox+n+8||b*scale>oy+n+8)continue;
   const path=new Path2D();
   for(const line of f.loadGeometry()){
    if(!line.length)continue;
    const pt=line[Math.floor(line.length/2)];
    let x=pt.x*scale-ox,y=pt.y*scale-oy,angle=0;
    if(name==='place'){labels.push({label,x,y,angle,rank:k==='city'?15:10});continue;}
    if(name==='transportation_name'){
      let longest=0;
      for(let j=1;j<line.length;j++){
       const prev=line[j-1],cur=line[j],dx=cur.x-prev.x,dy=cur.y-prev.y;
       const len=Math.hypot(dx,dy);
       const u=(prev.x+cur.x)*scale/2-ox,v=(prev.y+cur.y)*scale/2-oy;
       if(len>longest&&u>10&&u<n-10&&v>10&&v<n-10){
        longest=len;x=u;y=v;angle=Math.atan2(dy,dx);
        if(angle>Math.PI/2)angle-=Math.PI;
        if(angle< -Math.PI/2)angle+=Math.PI;
       }
      }
      if(longest>0)labels.push({label,x,y,angle,rank:roads[k]||1});
      continue;
    }
    line.forEach((q,j)=>path[j?'lineTo':'moveTo'](q.x*scale-ox,q.y*scale-oy));
    if(f.type===3)path.closePath();
   }
   if(name==='transportation'){
    if(f.type===2)lines.push({path,k,width:Math.max(.65,(roads[k]||.7)*Math.pow(1.4,z-13))});
   }else if(name==='waterway'){
    ctx.strokeStyle='#9ecfe5';ctx.lineWidth=1.7;ctx.stroke(path);
   }else if(f.type===3){
    ctx.fillStyle=name==='water'?'#add9ed':name==='building'?'#ddd9d2':k==='sand'?'#f2e3bd':['school','hospital','university'].includes(k)?'#efe4d2':['industrial','commercial','retail'].includes(k)?'#ece5eb':'#d7e9cd';
    ctx.fill(path,'evenodd');
   }
  }
 }
 lines.sort((a,b)=>a.width-b.width);
 for(const outline of [true,false])for(const {path,k,width} of lines){
  ctx.lineWidth=Math.min(42,width)+(outline?1.5:0);
  ctx.strokeStyle=outline?'#d6d4ca':k==='rail'?'#a7aca8':roads[k]>=5?'#ffcf85':roads[k]>=3?'#fff4ce':'#fff';
  ctx.stroke(path);
 }
 const used=[],names=new Set();
 for(const {label,x,y,angle,rank} of labels.sort((a,b)=>b.rank-a.rank)){
  if(names.has(label)||typeof label!=='string')continue;
  const size=rank>=10?14:12;
  ctx.font=(rank>=10?'700 ':'500 ')+size+'px Arial,sans-serif';
  const w=ctx.measureText(label).width/2,h=8;
  const dx=Math.abs(Math.cos(angle))*w+Math.abs(Math.sin(angle))*h+3,dy=Math.abs(Math.sin(angle))*w+Math.abs(Math.cos(angle))*h+3;
  if(x<dx||x>n-dx||y<dy||y>n-dy||used.some(t=>Math.abs(x-t.x)<dx+t.dx+4&&Math.abs(y-t.y)<dy+t.dy+4))continue;
  ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineWidth=3;ctx.strokeStyle='#fff';ctx.fillStyle=rank>=10?'#344f52':'#465659';
  ctx.strokeText(label,0,0);ctx.fillText(label,0,0);ctx.restore();
  used.push({x,y,dx,dy});names.add(label);
 }
 canvas.dataset.ready='true';canvas.dataset.roads=lines.length;canvas.dataset.labels=names.size;
}

export function streetLayer(){
  const layer=L.gridLayer({
    tileSize:256,maxZoom:19,updateWhenIdle:true,keepBuffer:1,
    attribution:'<a href="https://openfreemap.org/" rel="noreferrer" target="_blank">OpenFreeMap</a> · <a href="https://www.openmaptiles.org/" rel="noreferrer" target="_blank">© OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright" rel="noreferrer" target="_blank">OpenStreetMap</a>'
  });
  let controller,source;
  layer.on('remove',()=>{
    controller?.abort();
    source=null;
  });
  layer.createTile=(coords,done)=>{
    if(!source){
      controller=new AbortController();
      source=tileSource(controller.signal);
    }
    const canvas=document.createElement('canvas');
    const z=Math.min(14,Math.max(0,coords.z-1)),ratio=2**(coords.z-z);
    canvas.width=canvas.height=512;
    source(Math.floor(coords.x/ratio),Math.floor(coords.y/ratio),z)
      .then(tile=>paint(canvas,coords,tile,ratio))
      .then(()=>done(null,canvas),error=>{canvas.dataset.failed='true';done(error,canvas)});
    return canvas;
  };
  return layer;
}
