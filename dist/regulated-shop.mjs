// Government dataset snapshot, not offers. Never feed these amounts into the price index.
export const controlSource='https://data.gov.il/he/datasets/moital/price_controlled_consumer_products/0a760550-0426-4eb7-acf6-2ee919bf12e7';
export const verifiedOn='2026-12-26';
export const validThrough='2027-01-26';
export const reviewedGoods=[
  ["7290004131074","חלב טרי 3% מהדרין","1 ליטר","תנובה",8],
  ["7290000497112","לחם אחיד פרוס","750 גרם","ברמן",41],
  ["7290000048185","גבינה לבנה 5%","250 גרם","תנובה",6],
  ["7290000474502","גבינה לבנה 5% שומן 250 ג","250 גרם","טרה",6],
  ["7290000042015","חלב 3% מהדרין שקית 1 ל","1 ליטר","תנובה",10],
  ["7290000574035","לחם אחיד פרוס 750 גרם","750 גרם","דגנית עין בר תעשיות מזון",41],
  ["7290001201596","12 ביצי משק טריות M לסר","1 יחידות","מ.לסר",2],
  ["7290014996045","ביצים 12 יח M ביצי ה","12 יחידות","ביצי הגליל",2],
  ["7290120860032","ביצים 12 יח M רמי לו","12 יחידות","",2],
  ["723098308352","ביצים 12 יח בינוני M","1 יחידות","א.ב. אברהם ביטון בע\"",2],
  ["742259241895","ביצים 12 יח בינוני M","1 יחידות","",2],
  ["7290004125400","אשל מהדרין 4.5% 200 מ\"ל","200 מיליליטר","תנובה בע\"מ",11],
  ["7290004125417","גיל 3% מהדרין 200מ\"ל","200 מיליליטר","תנובה בע\"מ",12],
  ["7290002079477","לחם אחיד פרוס 750 גרם","750 גרם","מאפיית דוידוביץ ובניו בע",41],
  ["7290002037163","לחם אחיד פרוס ודש בר","750 גרם","י. את א. ברמן בע\"מ",41],
  ["723098308338","ביצים 12 יח גדול L","1 יחידות","א.ב. אברהם ביטון בע\"",1],
  ["7290001988114","ביצים 12 יח גדול L","1 יחידות","",1],
  ["742259241901","ביצים 12 יח גדול L","1 יחידות","",1],
  ["7290005271410","ביצים 12 יח' גודל L","1 יחידות","",1],
  ["7290014996007","ביצים גדולות לארג 12","12 יחידות","ביצי הגליל",1],
  ["7290120860049","ביצים גדולות לארג 12","12 יחידות","",1],
  ["7290001464977","ביצים לארג 12 יח רמי","","רמי לוי",1],
  ["72961223","גיל תנובה 3% שומן 20","200 מיליליטר","תנובה",12],
  ["7290000474076","חלב בקרטון 3% בד\"צ","1 ליטר","",8],
  ["7290000002026","לחם אחיד 750 גרם","750 גרם","מאפית ברמן",40],
  ["7290000379623","לחם אחיד אנג'ל 750 ג","750 גרם","אנג'ל",40],
  ["7296073219330","לחם אחיד פרוס שופרסל750ג","750 גרם","",41],
  ["7296073219347","לחם אחיד פרוס750ג שופרסל","750 גרם","מאפית ברמן",41]
];
// Stable internal code, official description, effective date, agorot incl. VAT and Eilat.
const rates=[
  [1,"ביצי מאכל - גודל גדול (L)","2026-11-01",1454,1232],
  [2,"ביצי מאכל - גודל מדיום (M)","2026-11-01",1340,1136],
  [6,"גבינה לבנה 5%","2026-05-01",587,497],
  [8,"חלב טרי בקרטון 3% שומן (רגיל)","2026-05-01",735,623],
  [10,"חלב טרי בשקית 3% שומן (רגיל)","2026-05-01",641,544],
  [11,"אשל 4.5% שומן","2026-05-01",199,169],
  [12,"גיל 3% שומן","2026-05-01",178,151],
  [40,"לחם אחיד (כהה)","2025-01-01",736,624],
  [41,"לחם אחיד (כהה) פרוס וארוז","2025-01-01",838,710]
];
const byId=new Map(reviewedGoods.map(row=>[row[0],row]));
const prices=new Map(rates.map(([key,product,effective,agorot,eilat])=>[key,{product,effective,agorot,eilat}]));
export function regulatedPrice(item,day=new Date().toISOString().slice(0,10)){
  const row=byId.get(String(item.id));
  if(!row||item.review||item.name!==row[1]||(item.size||'')!==row[2]||(item.brand||'')!==row[3])return;
  const rate=prices.get(row[4]);
  if(day>=rate.effective&&day<=validThrough)return rate;
}

export function checkRates(rows,day=new Date().toISOString().slice(0,10)){
  if(!Array.isArray(rows)||day>validThrough)throw Error('Unverified government price data');
  for(const {product,effective,agorot,eilat} of prices.values()){
    const history=rows.filter(r=>r.product===product);
    if(!history.length)throw Error('Government record missing: '+product);
    const dates=history.map(r=>String(r['update date']).split('/').reverse().join('-'));
    if(dates.some(d=>!/^\d{4}-\d{2}-\d{2}$/.test(d)||d>effective))throw Error('Review new rate: '+product);
    const latest=history.filter((r,i)=>dates[i]===effective);
    if(latest.length!==1||Math.round(latest[0]['consumers price includes VAT']*100)!==agorot||
      Math.round(latest[0]['consumer price in Eilat']*100)!==eilat)throw Error('Review published values: '+product);
  }
  return prices.size;
}
