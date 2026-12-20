import {readFileSync} from 'node:fs';
import {barcode} from '../server/basket-items.mjs';
import {isProduce} from '../server/produce-prices.mjs';
import {proof,recentEstimateDate} from '../dist/price-ranges.mjs';
import {shelf} from '../server/weekly-data.mjs';

function observationSource(id,code){
  const [chain,sub_chain_id,store_id]=id.split('|');
  const params=new URLSearchParams({chain,sub_chain_id,store_id,item_code:code,current:'true'});
  return 'https://www.over.org.il/api/prices/table/prices_market?'+params;
}

function validCode(code){
  return typeof code==='string'&&/^[1-9]\d{0,13}$/.test(code)&&barcode(code.padStart(14,'0'));
}

// Project only exact saved basket rows. A national range endpoint is never a fallback.
export function localOffers({books,observations,branches,produce,weekly,now=new Date()}){
  const stores={};
  const observationCodes=observations.codes.map(code=>String(code).replace(/^0+(?=\d)/,''));
  for(const {id,status,retainedAsOf} of branches.stores){
    if(status!=='physical'||retainedAsOf||!/^[^|]+\|[^|]+\|[^|]+$/.test(id))continue;
    const book=books.stores[id],pairs=book?.prices??[],triples=observations.stores[id]??[];
    const offers=new Map();
    function record(code,amount,date,source){
      if(!validCode(code))return;
      const eligible=Number.isSafeInteger(amount)&&amount>0&&recentEstimateDate(date,now)&&
        typeof source==='string'&&source.startsWith('https://')&&URL.canParse(source);
      offers.set(code,eligible&&!offers.has(code)?[code,amount,date,source]:null);
    }
    // As in collectPhysical, a retailer quote wins unless the SKU has a withdrawal.
    // Reserve invalid quotes too so they cannot accidentally expose a different price.
    for(let i=0;i<pairs.length;i+=2){
      const code=books.codes[pairs[i]];
      if(!book.withheld?.[code])record(code,pairs[i+1],book.asOf,book.sourceUrl);
    }
    const reserved=new Set(offers.keys());
    for(let i=0;i<triples.length;i+=3){
      const code=observationCodes[triples[i]],date=observations.dates[triples[i+2]];
      const cutoff=book?.withheld?.[code];
      if(reserved.has(code)||(cutoff&&!(date>cutoff)))continue;
      record(code,triples[i+1],date,observationSource(id,code));
    }
    const extra=weekly?.stores[id]||[];
    for(let i=0;i<extra.length;i+=3){
      const code=weekly.codes[extra[i]],date=extra[i+2];
      if(!book?.withheld?.[code]&&!offers.has(code))record(code,extra[i+1],date,proof(id,code,date));
    }
    const rows=[...offers.values()].filter(Boolean);
    for(const [key,quote] of Object.entries(produce?.stores?.[id]||{})){
      if(!isProduce(key)||!/^\d+$/.test(quote?.code)||!recentEstimateDate(quote.date,now)||
        !Number.isSafeInteger(quote.agorot)||quote.agorot<1)continue;
      const source=quote.sourceUrl||observationSource(id,quote.code);
      if(typeof source==='string'&&source.startsWith('https://')&&URL.canParse(source))
        rows.push([key,quote.agorot,quote.date,source]);
    }
    if(rows.length)stores[id]=rows;
  }
  return {stores};
}

export function packedOffers(){
  const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));
  const local=localOffers({...shelf,branches:read('../dist/data/branches.json')});
  return packLocal(local);
}

export function packLocal(local){
  // A pricebook URL may repeat thousands of times. Dated OVER links can be reconstructed.
  const sources=new Map();
  for(const [id,rows] of Object.entries(local.stores))for(const row of rows){
    if(row[3].includes('&date=')&&row[3]===proof(id,row[0],row[2])){
      row[3]=-1;
      continue;
    }
    if(!sources.has(row[3]))sources.set(row[3],sources.size);
    row[3]=sources.get(row[3]);
  }
  return JSON.stringify({...local,sources:[...sources.keys()]});
}

// Consecutive quotes in a full pricebook share their date and source.
export function groupedOffers(index){
  const codes=new Map(),stores={};
  for(const [id,rows] of Object.entries(index.stores)){
    const groups=stores[id]=[];
    let group;
    for(const [code,amount,date,ref] of rows){
      if(!group||group[0]!==date||group[1]!==ref){
        group=[date,ref,[],[]];
        groups.push(group);
      }
      if(!codes.has(code))codes.set(code,codes.size);
      group[2].push(codes.get(code));
      group[3].push(amount);
    }
  }
  return {codes:[...codes.keys()],sources:index.sources,stores};
}
