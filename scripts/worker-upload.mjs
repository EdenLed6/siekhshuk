import {accountLimits} from '../server/account-limits.mjs';

const maxBytes=64*1024*1024;
function checkSize(role,size,selected=true){
  if(!Number.isSafeInteger(size)||size<=0||(selected&&size>maxBytes))
    throw Error('Invalid '+role+' Worker size: '+size+' bytes');
}

// Both layouts run smoke checks. Only the selected modules go to Cloudflare.
export function checkWorkerBundles(sizes,useCombined){
  for(const role of ['combined','site','prices']){
    checkSize(role,sizes[role],role==='combined'?useCombined:!useCombined);
  }
  return sizes.combined<=maxBytes;
}

export function workerUpload(bytes, compatibilityDate, {role='combined',service,tags}={}) {
  if(!['combined','site','prices'].includes(role))throw Error('Unexpected Worker role');
  checkSize(role,Buffer.byteLength(bytes));
  if(role==='site' ? typeof service!=='string'||!/^[a-z0-9][a-z0-9-]*$/.test(service) : service!==undefined)
    throw Error('Invalid price service binding');
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify({
    main_module: 'index.js', compatibility_date: compatibilityDate,
    // Google token and signing key requests reject redirects.
    compatibility_flags: ['fetch_redirect_error'],
    ...(tags?{tags}:{}),
    ...(role==='prices'?{}:{keep_bindings:['d1','plain_text','secret_text']}),
    ...(role==='prices'?{}:{bindings:role==='site'?[{name:'PRICES',type:'service',service},...accountLimits]:accountLimits}),
  })], {type:'application/json'}));
  form.append('index.js', new Blob([bytes], {type:'application/javascript+module'}), 'index.js');
  return form;
}
