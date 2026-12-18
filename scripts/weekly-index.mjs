import {browseProducts,skuIdentity} from '../dist/catalog-search.mjs';
import {checkoutLine} from '../dist/shopping-eligibility.mjs';
import {recentEstimateDate} from '../dist/price-ranges.mjs';
import {barcode} from '../server/basket-items.mjs';

// Recheck against the current directory and catalog, which may change between weekly runs.
export function weeklyIndex({ranges,branches,assortment,books,observations,now=new Date()}){
  const weekly=ranges.weeklyOffers,stores={};
  if(!weekly)return {codes:[],stores};
  const {codes,evidence}=weekly,active=new Set();
  const isolated=Object.hasOwn(weekly,'evidence');
  const complete=new Set(isolated?evidence?.fullChainArchives||[]:ranges.coverage.fullChainArchives);
  if(codes.some((code,i)=>typeof code!=='string'||(i&&code<=codes[i-1])))throw Error('Invalid weekly barcode order');
  for(const p of browseProducts(assortment)){
    if(p.name&&!p.review&&!checkoutLine(p)&&barcode(p.id))active.add(skuIdentity(p.id));
  }
  const indexed=new Set(ranges.stores);
  for(const {id,status,retainedAsOf} of branches.stores){
    const rows=weekly.stores[id];
    if(!rows||status!=='physical'||retainedAsOf||(!isolated&&!indexed.has(id))||id===ranges.onlineStoreId||
      !complete.has(id.split('|')[0])||!/^[^|]+\|[^|]+\|[^|]+$/.test(id)||rows.length%3)continue;
    const book=books.stores[id],reserved=new Set(Object.keys(book?.withheld||{}));
    const pairs=book?.prices||[],triples=observations.stores[id]||[];
    for(let i=0;i<pairs.length;i+=2)reserved.add(books.codes[pairs[i]]);
    for(let i=0;i<triples.length;i+=3)reserved.add(skuIdentity(observations.codes[triples[i]]));
    const valid=[];
    for(let i=0;i<rows.length;i+=3){
      const idx=rows[i],code=codes[idx],amount=rows[i+1],date=rows[i+2];
      if(!Number.isInteger(idx)||idx<0||idx>=codes.length||(i&&idx<=rows[i-3])){
        valid.length=0;
        break;
      }
      const r=isolated?evidence?.rows?.[code]:ranges.rows[code];
      if(!Array.isArray(r)||!active.has(code)||reserved.has(code))continue;
      if(isolated?r.length!==4:ranges.stores[r[6]]===ranges.onlineStoreId||ranges.stores[r[7]]===ranges.onlineStoreId)continue;
      const first=isolated?r[2]:ranges.dates[r[3]],last=isolated?r[3]:ranges.dates[r[4]];
      if(!Number.isSafeInteger(amount)||amount<1||
        !(r[0]<=amount&&amount<=r[1])||!recentEstimateDate(date,now)||
        !(first<=date&&date<=last))continue;
      valid.push(idx,amount,date);
    }
    if(valid.length)stores[id]=valid;
  }
  return {codes,stores};
}
