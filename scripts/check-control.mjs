import {checkRates,controlSource,validThrough} from '../dist/regulated-shop.mjs';
const resource=controlSource.split('/').at(-1);
const url='https://data.gov.il/api/3/action/datastore_search?resource_id='+resource;
const response=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(20000)});
if(!response.ok)throw Error('Official table returned '+response.status);
const data=await response.json();
if(!data.success||data.result.resource_id!==resource||data.result.total!==data.result.records.length)
  throw Error('Incomplete price control table');
console.log('Government tariff records verified:',checkRates(data.result.records));

if(Date.parse(validThrough+'T23:59:59Z')-Date.now()<=7*86400000)
  throw Error('Review packaging and renewed effective dates before the control filter expires.');
