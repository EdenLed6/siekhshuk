import online from '../dist/data/online-stores.json' with {type:'json'};
import local from '../dist/data/online-local.json' with {type:'json'};
import {checkoutPriceIsCurrent} from './online-local.mjs';
import {publicKiosks} from './public-kiosks.mjs';

// A ranking restriction must also apply to the public JSON download.
// Retain original files for review; don't expose raw checkout evidence.
export function publicOnlinePricebooks(config=online,now=Date.now()){
  return {...config,stores:config.stores.filter(book=>checkoutPriceIsCurrent(book,now))};
}
export function publicOnlineLocal(config=local){
  return {providers:config.providers};
}
export function publicOnlineData(path,method='GET'){
  if(!['/data/online-stores.json','/data/online-local.json','/data/local-kiosks.json'].includes(path))return null;
  if(method!=='GET'&&method!=='HEAD')return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  const data=path==='/data/online-stores.json'?publicOnlinePricebooks():path==='/data/online-local.json'?publicOnlineLocal():publicKiosks();
  return new Response(method==='HEAD'?null:JSON.stringify(data),{headers:{
    'Content-Type':'application/json','Cache-Control':'private, no-cache','X-Content-Type-Options':'nosniff'
  }});
}
