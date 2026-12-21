import {areaBranches} from './local-search.mjs';

async function read(path,format,fetcher,signal){
  const res=await fetcher(path,{headers:{'X-Offer-Format':format},signal});
  if(!res.ok)throw Object.assign(Error(path),{status:res.status});
  return res.json();
}

export async function loadOfferDirectory(fetcher=fetch,signal=AbortSignal.timeout(12000)){
  const directory=await read('/data/branches.json','regions-v1',fetcher,signal);
  if(!Array.isArray(directory?.stores))throw Error('Missing branch directory');
  return directory;
}

export async function loadAreaIndex(area,directory,fetcher=fetch,signal=AbortSignal.timeout(12000)){
  const manifest=directory.offerRegions;
  const download=format=>read('/data/local-offers.json',format,fetcher,signal);
  if(!manifest)return download('groups-v1');
  const selected=areaBranches(area,directory.stores).map(s=>s.id).filter(id=>Object.hasOwn(manifest.stores,id));
  if(!selected.length)return {stores:{}};
  const parts=[...new Set(selected.map(id=>manifest.stores[id]))].sort((a,b)=>a-b);
  const bytes=parts.reduce((sum,i)=>sum+manifest.sizes[i],0);
  const all=parts.length>32||bytes>=manifest.total;
  const result=await download('regions-v1.'+manifest.revision+'.'+(all?'all':parts.join(',')));
  if(all){
    if(!Array.isArray(result?.codes)||!result.stores||selected.some(id=>!Array.isArray(result.stores[id])))
      throw Error('Invalid national index');
    return result;
  }
  if(!Array.isArray(result)||result.length!==parts.length)throw Error('Incomplete regions');
  const regions=new Map();
  for(const [i,group] of result.entries()){
    if(!Array.isArray(group?.codes)||!Array.isArray(group.sources)||!group.stores)throw Error('Invalid region');
    for(const id of Object.keys(group.stores)){
      if(manifest.stores[id]!==parts[i]||!Array.isArray(group.stores[id]))throw Error('Wrong region');
      regions.set(id,group);
    }
  }
  if(selected.some(id=>!regions.has(id)))throw Error('Missing store');
  return {regions,stores:{}};
}
