import {pathToFileURL} from 'node:url';
import {priceHealth,fetchReport,healthCopy} from '../dist/price-health.mjs';

const reportUrl='https://siekhshuk.edenledom6.workers.dev/data/price-refresh-status.json';

export async function checkProduction(fetcher=fetch,now) {
  return priceHealth(await fetchReport(reportUrl,fetcher),now);
}

if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const result=await checkProduction();
  const {summary,detail}=healthCopy(result,true);
  console.log(summary,detail,reportUrl);
  if (result.state!=='ok') process.exitCode=1;
}
