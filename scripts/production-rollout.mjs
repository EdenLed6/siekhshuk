import {createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {isDeepStrictEqual} from 'node:util';

// Same-day recovery keeps the Actions run ID, but changes the actual report.
export function reportURL(origin,report){
  const url=new URL('/data/price-refresh-status.json',origin);
  url.searchParams.set('run',report.runId);
  url.searchParams.set('v',createHash('sha256').update(JSON.stringify(report)).digest('hex'));
  return url.href;
}

export async function verifyRollout({origins,expectedReport,revision,fetcher=fetch,smoke,wait=delay}){
  if(!origins.length||!revision)throw Error('Missing production verification target');
  const deadline=AbortSignal.timeout(120_000);
  let stop=false;
  async function read(request){
    const response=await fetcher(new Request(request,{
      cache:'no-store',redirect:'manual',signal:AbortSignal.any([deadline,AbortSignal.timeout(20_000)])
    }));
    const status=response.status;
    if((status>=300&&status<400)||[401,403,429].includes(status)){
      stop=true;
      throw Error('Verification stopped: HTTP '+status+' at '+request.url);
    }
    return response;
  }
  async function json(request){
    const response=await read(request);
    if(response.status!==200||!/^application\/json\b/i.test(response.headers.get('content-type')||''))
      throw Error('Invalid JSON response (HTTP '+response.status+') at '+request.url);
    return response.json();
  }
  // Probe data first. Do not repeat the full storefront suite while prices propagate.
  for(let attempt=1;attempt<=8;attempt++){
    let origin;
    try{
      for(origin of origins){
        if(expectedReport!==undefined){
          const actual=await json(new Request(reportURL(origin,expectedReport)));
          if(!isDeepStrictEqual(actual,expectedReport))
            throw Error('Refresh report mismatch for run '+expectedReport.runId);
        }
        const directory=await json(new Request(origin+'/data/branches.json',{
          headers:{'X-Offer-Format':'regions-v1'}
        }));
        if(directory.offerRegions?.revision!==revision)throw Error('Regional offer revision differs from build');
      }
      for(origin of origins)await smoke(read,origin);
      return;
    }catch(error){
      console.warn('Production check',attempt,origin,error.message.slice(0,180));
      if(stop||attempt===8||deadline.aborted)throw error;
      await wait(Math.min(3000*attempt,12000),undefined,{signal:deadline});
    }
  }
}
