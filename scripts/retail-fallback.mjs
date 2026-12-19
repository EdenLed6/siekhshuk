import {readFileSync} from 'node:fs';
import {shelf} from '../server/weekly-data.mjs';

const read=path=>JSON.parse(readFileSync(new URL(path,import.meta.url),'utf8'));

// Project already accepted retailer snapshots. Keep the national index unchanged.
export function retailFallback(books,directory){
  const allowed=new Set(directory.stores.filter(s=>s.status==='physical').map(s=>s.id));
  return projectPrices(books,allowed);
}
function projectPrices(books,allowed){
  const stores=[],dates=[],sources=[],rows={};
  for(const [id,book] of Object.entries(books.stores)){
    if(!allowed.has(id)||!/^https:\/\//.test(book.sourceUrl)||!/^\d{4}-\d{2}-\d{2}$/.test(book.asOf))continue;
    const pos=stores.push(id)-1;
    dates.push(book.asOf);
    sources.push(book.sourceUrl);
    const prices=new Map();
    for(let i=0;i<book.prices.length;i+=2){
      const code=books.codes[book.prices[i]],amount=book.prices[i+1];
      if(!/^\d+$/.test(code)||book.withheld?.[code]>=book.asOf)continue;
      prices.set(code,prices.has(code)&&prices.get(code)!==amount?null:amount);
    }
    for(const [code,amount] of prices){
      if(!Number.isSafeInteger(amount)||amount<=0)continue;
      const row=rows[code]??=[amount,amount,0,pos,pos,pos,pos];
      ++row[2];
      if(amount<row[0]){row[0]=amount;row[3]=pos;}
      if(amount>row[1]){row[1]=amount;row[4]=pos;}
      if(book.asOf<dates[row[5]])row[5]=pos;
      if(book.asOf>dates[row[6]])row[6]=pos;
    }
  }
  return {stores,dates,sources,rows};
}

export function displayRanges(){
  const data=read('../dist/data/price-ranges.json');
  delete data.weeklyOffers;
  delete data.withdrawals;
  const books=shelf.books;
  data.retail=retailFallback(books,read('../dist/data/branches.json'));
  // Only carry removals that affect a published endpoint. Never revive a withdrawn quote.
  const withdrawn={};
  for(const [code,row] of Object.entries(data.rows)){
    const latest=data.dates[row[4]];
    for(const i of [6,7]){
      const id=data.stores[row[i]];
      if(books.stores[id]?.withheld?.[code]>=latest)(withdrawn[code]??=[]).push(id);
    }
  }
  data.retail.withdrawn=withdrawn;
  const online={codes:[],stores:{}};
  for(const s of read('../dist/data/online-stores.json').stores){
    if(!['delivery','venue','fulfillment'].includes(s.pricebookScope)||!s.prices||!s.priceSourceUrl)continue;
    const id=[s.chainId,s.subChainId,s.storeId].join('|');
    const prices=[];
    for(const [sku,amount] of Object.entries(s.prices)){
      prices.push(online.codes.length,amount);
      online.codes.push(sku.replace(/^0+(?=\d)/,''));
    }
    online.stores[id]={prices,sourceUrl:s.priceSourceUrl,asOf:s.asOf};
  }
  data.online={...projectPrices(online,new Set(Object.keys(online.stores))),online:true};
  return data;
}
