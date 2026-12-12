const sources = {
  'branch-directory':['מדריך הסניפים','Branch directory'],
  'assortment-catalog':['קטלוג המוצרים','Product catalog'],
  'api-regional':['מחירים אזוריים','Regional prices'],
  'api-national':['מחירים ארציים','National prices'],
  'retailer-shufersal':['סניפי שופרסל','Shufersal branches'],
  'api-online':['מחירי אונליין','Online prices'],
  'api-produce':['פירות וירקות','Fresh produce'],
  'catalog-price-ranges':['טווחי המחירים','Price ranges']
};
const weekly = new Set(['branch-directory','assortment-catalog','catalog-price-ranges']);
const paused = new Set(['online-delivery-coverage','retailer-online-local']);
const israel = new Intl.DateTimeFormat('en-CA',{
  timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'
});

function localTime(date) {
  const fields=Object.fromEntries(israel.formatToParts(date).map(p=>[p.type,p.value]));
  return {day:[fields.year,fields.month,fields.day].join('-'),hour:Number(fields.hour)};
}

function validDate(day) {
  return typeof day==='string' && /^\d{4}-\d{2}-\d{2}$/.test(day) &&
    Number.isFinite(Date.parse(day)) && new Date(day).toISOString().slice(0,10)===day;
}

function sourceOk(row,report,today) {
  const {source,status,oldestPublication,latestPublication}=row;
  if (paused.has(source)) return status==='permission-review';
  if (!Object.hasOwn(sources,source)) return false;
  const skipped=status==='not-due' && weekly.has(source) && !report.fullRefresh;
  if (!skipped && status!=='updated' && status!=='unchanged') return false;
  if (source==='branch-directory'||source==='assortment-catalog') return true;
  const count=source==='catalog-price-ranges'?row.rangeRecords:row.observations;
  if (!Number.isSafeInteger(count)||count<1) return false;
  if (source!=='catalog-price-ranges' && (!Number.isSafeInteger(row.stores)||row.stores<1)) return false;
  return validDate(oldestPublication) && validDate(latestPublication) &&
    oldestPublication<=latestPublication && latestPublication<=report.localDate &&
    Date.parse(today)-Date.parse(latestPublication)<30*86400000;
}

export function priceHealth(report,now=new Date()) {
  const unavailable={state:'unavailable',issues:[],day:null};
  if (!report || !Array.isArray(report.sources) || typeof report.fullRefresh!=='boolean' ||
      typeof report.runId!=='string'||!report.runId.trim()||!validDate(report.localDate)||
      typeof report.attemptedAt!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(report.attemptedAt)) return unavailable;
  const attempt=new Date(report.attemptedAt);
  if (!Number.isFinite(+attempt)||attempt>now||localTime(attempt).day!==report.localDate) return unavailable;
  const today=localTime(now);
  const seen=new Set(),issues=new Set();
  for (const row of report.sources) {
    if (!row || typeof row.source!=='string' || !row.source) return unavailable;
    if (seen.has(row.source)||!sourceOk(row,report,today.day)) issues.add(row.source);
    seen.add(row.source);
  }
  for (const source of Object.keys(sources)) if (!seen.has(source)) issues.add(source);
  // The 03:15 recovery gets its full 150-minute budget before yesterday's report is overdue.
  const days=(Date.parse(today.day)-Date.parse(report.localDate))/86400000;
  const stale=days>1 || (days===1 && today.hour>=6);
  return {state:stale?'stale':issues.size?'partial':'ok',issues:[...issues],day:report.localDate};
}

export function healthCopy({state,issues,day},english) {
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
  const names=issues.map(key=>Object.hasOwn(sources,key)?sources[key][english?1:0]:(english?'Other source':'מקור נוסף'));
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
