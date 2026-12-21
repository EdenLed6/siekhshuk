import {createHash} from 'node:crypto';
import {workerUpload} from './worker-upload.mjs';

const owner='chicshuk-prices-v1';
const prefix='chicshuk-build-';

function requirePrivate(settings){
  if(settings?.enabled!==false||settings?.previews_enabled!==false)throw Error('Price service is not private');
}

export async function publishSplit({endpoint,name,call,date,site,prices}){
  const service=name+'-prices',target=endpoint+'-prices';
  const current=await call(endpoint+'/script-settings','GET');
  if(!current)throw Error('Missing production site');
  const previous=await call(target+'/script-settings','GET');
  if(previous){
    if(!previous.tags?.includes(owner))throw Error('Unknown price service ownership');
    requirePrivate(await call(target+'/subdomain','GET'));
  }
  const uploaded=[];
  async function update(url,role,bytes,settings){
    const tag=prefix+createHash('sha256').update([role,date,service,owner].join('/')).update(bytes).digest('hex');
    const existing=settings?.tags||[];
    if(existing.includes(tag))return;
    const tags=existing.filter(key=>!key.startsWith(prefix));
    if(role==='prices'&&!settings)tags.push(owner);
    tags.push(tag);
    await call(url,'PUT',workerUpload(bytes,date,{role,tags,service:role==='site'?service:undefined}));
    uploaded.push(role);
  }
  await update(target,'prices',prices,previous);
  if(!previous){
    await call(target+'/subdomain','POST',JSON.stringify({enabled:false,previews_enabled:false}),{'Content-Type':'application/json'});
    requirePrivate(await call(target+'/subdomain','GET'));
  }
  await update(endpoint,'site',site,current);
  return uploaded;
}

export async function publishCombined({endpoint,call,date,bytes}){
  const current=await call(endpoint+'/script-settings','GET');
  if(!current)throw Error('Missing production site');
  const tags=(current.tags||[]).filter(tag=>!tag.startsWith(prefix));
  await call(endpoint,'PUT',workerUpload(bytes,date,{tags}));
}
