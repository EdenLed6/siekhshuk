// Stream an existing NDJSON export into bounded on-disk branch partitions.
// Full input header, footer, identity and row count must validate before resolution.
import {readFile,mkdtemp,rm,appendFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {buildCanonicalShadow,identity} from '../server/canonical-prices.mjs';
import {weeklyEvents} from '../server/canonical-source-adapters.mjs';
import {resolveWeeklyBranch} from '../server/canonical-weekly-bounded.mjs';
const MAX_ROWS=50000, MAX_BYTES=32*1024*1024, MAX_TOTAL=2*1024*1024*1024;
const paths={regional:'dist/data/catalog.json',national:'dist/data/branch-prices.json',retailer:'server/retailer-pricebooks.json',produce:'server/produce-observations.json',directory:'dist/data/branches.json',aliases:'server/produce-aliases.json',ranges:'dist/data/price-ranges.json'};
const [input,snapshotRoot]=process.argv.slice(2);
if(!input||!snapshotRoot||process.argv.length!==4)throw Error('Usage: node scripts/canonical-weekly-bounded.mjs <events.ndjson> <verified-snapshot-directory>');
const data=Object.fromEntries(await Promise.all(Object.entries(paths).map(async ([k,p])=>[k,JSON.parse(await readFile(join(snapshotRoot,p),'utf8'))])));
const asOf=data.ranges.coverage.produceGeneratedOn??data.ranges.coverage.generatedOn;
const options={asOf,maxAgeDays:30}, baselineShadow=buildCanonicalShadow(data,options);
const baseline=new Map(baselineShadow.history.map(x=>[x.key,x.facts]));
const physical=new Set(data.directory.stores.filter(s=>s.status==='physical').map(s=>s.id));
const tmp=await mkdtemp(join(tmpdir(),'siekh-weekly-'));
const partitions=new Map();let header,footer,count=0,totalBytes=0;
let buffered=0;
async function flush(){
 for(const p of partitions.values())if(p.lines.length){
  await appendFile(p.path,p.lines.join(''));
  p.lines=[];
 }
 buffered=0;
}
try{
 for await(const line of createInterface({input:createReadStream(input),crlfDelay:Infinity})){
  if(!line||footer)throw Error('Unexpected blank or trailing record');
  const bytes=Buffer.byteLength(line)+1;
  totalBytes+=bytes;if(totalBytes>MAX_TOTAL||bytes>1024*1024)throw Error('Weekly evidence size limit exceeded');
  const row=JSON.parse(line);
  if(!header){
   header=row;
   if(row.type!=='header'||row.version!==1||row.asOf!==asOf||row.completeness!=='cached-full-files'||typeof row.chain!=='string')throw Error('Invalid weekly header');
   continue;
  }
  if(row.type==='end'){footer=row;continue}
  if(row.type!=='event'||row.branch?.split('|')[0]!==header.chain||!physical.has(row.branch)||row.channel!=='physical'||row.unit!=='package'||row.evidence?.family!=='over'||row.evidence?.view!=='weekly'||!identity(row))throw Error('Invalid weekly row');
  if(!partitions.has(row.branch))partitions.set(row.branch,{path:join(tmp,String(partitions.size)+'.ndjson'),lines:[],count:0,bytes:0});
  const p=partitions.get(row.branch);p.count++;p.bytes+=bytes;count++;
  if(p.count>MAX_ROWS||p.bytes>MAX_BYTES)throw Error('Single branch partition exceeds review budget');
  p.lines.push(line+'\n');buffered+=bytes;
  if(buffered>=1024*1024)await flush();
 }
 if(!header||!footer||footer.count!==count)throw Error('Incomplete weekly evidence');
 await flush();
 const branches=[];
 for(const [branch,p] of [...partitions].sort(([a],[b])=>a.localeCompare(b))){
  const rows=(await readFile(p.path,'utf8')).trimEnd().split('\n').map(JSON.parse);
  if(rows.length!==p.count)throw Error('Partition row count mismatch');
  const events=weeklyEvents([header,...rows,{type:'end',count:p.count}],{chain:header.chain,asOf});
  branches.push(resolveWeeklyBranch(branch,events,baseline,options));
 }
 console.log(JSON.stringify({asOf,chain:header.chain,rows:count,branches,approval:false},null,2));
}finally{await rm(tmp,{recursive:true,force:true})}
