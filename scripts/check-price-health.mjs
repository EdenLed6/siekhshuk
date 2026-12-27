import {pathToFileURL} from 'node:url';
import {appendFileSync,readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {setTimeout as delay} from 'node:timers/promises';
import {reportURL} from './production-rollout.mjs';
import {priceHealth,fetchReport,healthCopy} from '../dist/price-health.mjs';

const reportUrl='https://siekhshuk.edenledom6.workers.dev/data/price-refresh-status.json';

export async function checkProduction(fetcher=fetch,now,options) {
  return priceHealth(await fetchReport(reportUrl,fetcher),now,options);
}

export async function verifyPublished(expected,{fetcher=fetch,wait=delay,hook=''}={}) {
  const url=reportURL(reportUrl,expected);
  for(let attempt=1;attempt<=28;attempt++){
    let status;
    const data=await fetchReport(url,async (address,options)=>{
      const response=await fetcher(address,options);
      status=response.status;
      return response;
    });
    console.log('Report attempt',attempt,status??'unreachable');
    if([401,403,429].includes(status))throw Error('Production report access denied or rate-limited');
    if(data&&isDeepStrictEqual(data,expected))return;
    if(attempt===9&&hook){
      try {
        const response=await fetcher(hook,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000)});
        if(!response.ok)throw Error('Build request rejected');
        console.log('Requested one fallback Cloudflare build',response.status);
      } catch {
        console.warn('::warning::Fallback deploy hook failed');
      }
    }
    if(attempt<28)await wait(15000);
  }
  throw Error('Production refresh report not verified. Check Cloudflare Builds.');
}

export function checkCandidate(report,runId,now) {
  if(!runId||report?.runId!==runId)throw Error('Candidate report does not belong to this run');
  return priceHealth(report,now);
}

export function reportResult(result,title,summaryPath=process.env.GITHUB_STEP_SUMMARY) {
  const {summary,detail}=healthCopy(result,true);
  const lines=[title,summary,detail];
  if(result.state==='partial')lines.unshift('## Partial price update');
  for(const row of result.warnings||[]){
    const parts=[row.source,row.status];
    if(row.reviewCount)parts.push(row.reviewCount+' under review');
    if(row.reason&&/^[\w-]{1,80}$/.test(row.reason))parts.push(row.reason);
    if(row.aggregateRetained){
      const missing=(Array.isArray(row.missingRequiredChains)?row.missingRequiredChains:[])
        .filter(s=>/^[\w:.-]+$/.test(s));
      parts.push('national ranges retained',row.completeCount+' complete chain exports',
        'interrupted exports '+missing.join(', '));
    }
    if(row.latestPublication)parts.push('latest publication '+row.latestPublication);
    lines.push('- '+parts.join(' | '));
    if(row.aggregateRetained||row.status==='retained'){
      console.log('::warning title=Partial price update::'+parts.join(' | '));
    }
  }
  if(summaryPath)appendFileSync(summaryPath,lines.join('\n\n')+'\n\n');
  const success=result.state==='ok'||result.state==='partial';
  const annotation=!success?'::error::':result.state==='partial'?'::warning::':'';
  console.log(annotation+title+' | '+summary+' | '+detail);
  return success;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const verify=process.argv.includes('--verify-published');
  const local=verify||process.argv.includes('--candidate');
  const expected=local&&JSON.parse(readFileSync('dist/data/price-refresh-status.json','utf8'));
  const result=local?checkCandidate(expected,process.env.GITHUB_RUN_ID+'-'+process.env.GITHUB_RUN_ATTEMPT):
    await checkProduction(fetch,undefined,{requireToday:process.argv.includes('--require-today')});
  if(verify){
    if(!['ok','partial'].includes(result.state))throw Error('Invalid refresh candidate');
    await verifyPublished(expected,{hook:process.env.DEPLOY_HOOK});
    const message='Production matches the validated report for run '+expected.runId;
    console.log(message);
    if(process.env.GITHUB_STEP_SUMMARY)appendFileSync(process.env.GITHUB_STEP_SUMMARY,message+'\n');
  }else{
    if(local&&process.env.GITHUB_OUTPUT)appendFileSync(process.env.GITHUB_OUTPUT,'partial='+(result.state==='partial')+'\n');
    if(!reportResult(result,local?'Refresh candidate':'Published report'))process.exitCode=1;
  }
}
