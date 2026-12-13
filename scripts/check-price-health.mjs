import {pathToFileURL} from 'node:url';
import {appendFileSync,readFileSync} from 'node:fs';
import {priceHealth,fetchReport,healthCopy} from '../dist/price-health.mjs';

const reportUrl='https://siekhshuk.edenledom6.workers.dev/data/price-refresh-status.json';

export async function checkProduction(fetcher=fetch,now) {
  return priceHealth(await fetchReport(reportUrl,fetcher),now);
}

export function checkCandidate(report,runId,now) {
  if(!runId||report?.runId!==runId)throw Error('Candidate report does not belong to this run');
  return priceHealth(report,now);
}

export function reportResult(result,title,summaryPath=process.env.GITHUB_STEP_SUMMARY) {
  const {summary,detail}=healthCopy(result,true);
  const lines=[title,summary,detail];
  for(const row of result.warnings||[]){
    const parts=[row.source,row.status];
    if(row.reviewCount)parts.push(row.reviewCount+' under review');
    if(row.latestPublication)parts.push('latest publication '+row.latestPublication);
    lines.push('- '+parts.join(' | '));
  }
  if(summaryPath)appendFileSync(summaryPath,lines.join('\n\n')+'\n\n');
  const success=result.state==='ok'||result.state==='partial';
  const annotation=!success?'::error::':result.state==='partial'?'::warning::':'';
  console.log(annotation+title+' | '+summary+' | '+detail);
  return success;
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const local=process.argv.includes('--candidate');
  const result=local?checkCandidate(JSON.parse(readFileSync('dist/data/price-refresh-status.json','utf8')),
    process.env.GITHUB_RUN_ID+'-'+process.env.GITHUB_RUN_ATTEMPT):await checkProduction();
  if(!reportResult(result,local?'Refresh candidate':'Published report'))process.exitCode=1;
}
