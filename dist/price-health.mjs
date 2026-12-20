const sources = {
  'branch-directory':['מדריך הסניפים','Branch directory'],
  'assortment-catalog':['קטלוג המוצרים','Product catalog'],
  'api-regional':['מחירים אזוריים','Regional prices'],
  'api-national':['מחירים ארציים','National prices'],
  'retailer-shufersal':['מחירוני שופרסל, רמי לוי, ויקטורי, מחסני השוק וסיטי מרקט','Shufersal, Rami Levy, Victory, Machsanei Hashuk and City Market pricebooks'],
  'api-online':['מחירי אונליין','Online prices'],
  'api-produce':['פירות וירקות','Fresh produce'],
  'catalog-price-ranges':['טווחי המחירים','Price ranges']
};
const weekly = new Set(['branch-directory','assortment-catalog','catalog-price-ranges']);
const paused = new Set(['online-delivery-coverage','retailer-online-local']);
const israel = new Intl.DateTimeFormat('en-CA',{
  timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'
});

export function localTime(date) {
  const fields=Object.fromEntries(israel.formatToParts(date).map(p=>[p.type,p.value]));
  return {day:[fields.year,fields.month,fields.day].join('-'),hour:Number(fields.hour)};
}

function validDate(day) {
  return typeof day==='string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day;
}

function validSource(row,report) {
  const {source,status,oldestPublication,latestPublication,reviewCount=0}=row;
  if(!Number.isSafeInteger(reviewCount)||reviewCount<0||
     (reviewCount>0&&status!=='partial'&&status!=='retained'))return false;
  if (paused.has(source)) return status==='permission-review';
  if (!Object.hasOwn(sources,source)) return false;
  const skipped=status==='not-due' && weekly.has(source) && !report.fullRefresh;
  if (!skipped && !['updated','unchanged','partial','retained'].includes(status)) return false;
  if (source==='branch-directory'||source==='assortment-catalog') return true;
  const count=source==='catalog-price-ranges'?row.rangeRecords:row.observations;
  if (!Number.isSafeInteger(count)||count<1) return false;
  if (source!=='catalog-price-ranges' && (!Number.isSafeInteger(row.stores)||row.stores<1)) return false;
  return validDate(oldestPublication) && validDate(latestPublication) &&
    oldestPublication<=latestPublication && latestPublication<=report.localDate;
}

function hasDailyPrices({source,status,reviewCount=0,retainedBranches,stores}) {
  const someBranches=source==='retailer-shufersal' && Array.isArray(retainedBranches) &&
    retainedBranches.length>0 && retainedBranches.length<stores;
  return !weekly.has(source) && (status==='updated'||status==='unchanged'||
    (status==='partial'&&(reviewCount>0||someBranches)));
}

export function priceHealth(report,now=new Date(),{requireToday=false}={}) {
  const unavailable={state:'unavailable',issues:[],day:null};
  if (!report || !Array.isArray(report.sources) || typeof report.fullRefresh!=='boolean' ||
      typeof report.runId!=='string'||!/^\d+-\d+$/.test(report.runId)||!validDate(report.localDate)||
      typeof report.attemptedAt!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(report.attemptedAt)) return unavailable;
  const attempt=new Date(report.attemptedAt);
  if (!Number.isFinite(+attempt)||attempt>now||localTime(attempt).day!==report.localDate) return unavailable;
  const today=localTime(now);
  const seen=new Set(),issues=[],warnings=[];
  let validated=false;
  for (const row of report.sources) {
    if (!row || typeof row.source!=='string' || seen.has(row.source)||!validSource(row,report)) return unavailable;
    const {source,status,reviewCount=0,latestPublication}=row;
    seen.add(source);
    if(paused.has(source))continue;
    const expired=validDate(latestPublication) && Date.parse(today.day)-Date.parse(latestPublication)>=30*86400000;
    const repeated=Number.isSafeInteger(row.staleAttempts)&&row.staleAttempts>=2;
    if(status==='partial'||status==='retained'||expired||repeated){
      issues.push(source);
      warnings.push({source,status,reviewCount,latestPublication:validDate(latestPublication)?latestPublication:null,
        ...(row.aggregateRetained?{aggregateRetained:true,missingRequiredChains:row.missingRequiredChains,
          completeCount:row.completedChains?.length||0}:{}),
        ...(status==='retained'&&typeof row.reason==='string'?{reason:row.reason}:{}),
        ...(repeated?{staleAttempts:row.staleAttempts}:{})});
    }
    // Metadata and retained snapshots alone cannot establish a successful collection.
    if(!expired&&hasDailyPrices(row))validated=true;
  }
  for (const source of Object.keys(sources)) if (!seen.has(source)) return unavailable;
  // The 03:15 recovery gets its full 150-minute budget before yesterday's report is overdue.
  const days=(Date.parse(today.day)-Date.parse(report.localDate))/86400000;
  const stale=days>1 || (days===1 && (requireToday || today.hour>=6));
  if(!stale&&!validated)return unavailable;
  return {state:stale?'stale':issues.length?'partial':'ok',issues,day:report.localDate,warnings};
}

export function latestPriceDate(report,now) {
  if(!priceHealth(report,now).day)return null;
  let latest=null;
  for(const row of report.sources){
    if(!hasDailyPrices(row)||row.retainedBranches?.length>=row.stores)continue;
    if(!latest||row.latestPublication>latest)latest=row.latestPublication;
  }
  return latest;
}

export function healthCopy({state,issues,day,warnings=[]},english) {
  const date=day?.split('-').reverse().join('.');
  const summary=english?{
    unavailable:'Price update status unavailable',
    stale:'Price update overdue. Last reported attempt on '+date,
    partial:'Partial price update. Last reported attempt on '+date,
    ok:'Price update check on '+date
  }:{
    unavailable:'לא ניתן לאמת את מצב עדכון המחירים',
    stale:'עדכון המחירים מתעכב. ניסיון אחרון שדווח ב־'+date,
    partial:'עדכון מחירים חלקי. ניסיון אחרון שדווח ב־'+date,
    ok:'בדיקת עדכון מחירים ב־'+date
  };
  const names=issues.map(key=>{
    const name=Object.hasOwn(sources,key)?sources[key][english?1:0]:(english?'Other source':'מקור נוסף');
    const row=warnings.find(w=>w.source===key),count=row?.reviewCount;
    const review=count?' ('+count+(english?' under review':' בבדיקה')+')':'';
    const published=row?.staleAttempts&&row.latestPublication?row.latestPublication.split('-').reverse().join('.'):'';
    return name+review+(published?(english?' (latest source date ':' (תאריך אחרון במקור ')+published+')':'');
  });
  const warning=issues.length?(english?'Check these sources. ':'נדרש בירור לגבי ')+names.join(', ')+'. ':'';
  return {summary:summary[state],detail:warning+(english?
    'Prices may be older than the report. Check the date for each price.':
    'המחירים עשויים להיות ישנים מתאריך הדוח. כדאי לבדוק את התאריך של כל מחיר.')};
}

export async function fetchReport(url,fetcher=fetch) {
  try {
    const response=await fetcher(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(10000)});
    return response.ok?await response.json():null;
  } catch {
    return null;
  }
}
