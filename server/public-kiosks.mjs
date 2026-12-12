import directory from '../dist/data/local-kiosks.json' with {type:'json'};

// Publish only fields needed for discovery. Menu observations stay in the source archive.
const fields=['id','name','city','address','sourceUrl','sourceName','status','channel','checkedAt',
  'phone','lat','lon','coordinateSourceUrl','orderUrl','addressSourceUrl'];
export function publicKiosks(config=directory){
  return {checkedAt:config.checkedAt,stores:config.stores.map(store=>{
    const listing=Object.fromEntries(fields.filter(k=>Object.hasOwn(store,k)).map(k=>[k,store[k]]));
    if(store.status==='menu'||store.items?.length)listing.status='menu-permission-review';
    return {...listing,items:[]};
  })};
}
