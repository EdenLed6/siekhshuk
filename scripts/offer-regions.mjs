import {createHash} from 'node:crypto';
import {gzipSync} from 'node:zlib';
import {groupedOffers} from './local-offers.mjs';

export function makeRegions(index,directory,report,total){
  const byCity=new Map(),stores={},sizes=[],parts=[];
  for(const {id,cityCode,city} of directory.stores){
    const rows=index.stores[id];
    if(!rows)continue;
    const key=cityCode||city||id;
    if(!byCity.has(key))byCity.set(key,[]);
    byCity.get(key).push([id,rows]);
  }
  for(const entries of byCity.values()){
    const refs=new Map(),local={};
    for(const [id,rows] of entries){
      stores[id]=parts.length;
      local[id]=rows.map(([code,amount,day,ref])=>{
        if(ref!==-1&&!refs.has(ref))refs.set(ref,refs.size);
        return [code,amount,day,ref===-1?-1:refs.get(ref)];
      });
    }
    const grouped=groupedOffers({stores:local,sources:[...refs.keys()].map(i=>index.sources[i])});
    const bytes=gzipSync(JSON.stringify(grouped));
    sizes.push(bytes.length);
    parts.push(bytes.toString('base64'));
  }
  if(Object.keys(stores).length!==Object.keys(index.stores).length)throw Error('Incomplete branch directory');
  const hash=createHash('sha256').update(JSON.stringify(['regions-v1',directory,report,stores,sizes,total]));
  for(const part of parts)hash.update(part);
  return {manifest:{revision:hash.digest('hex'),stores,sizes,total},parts};
}
