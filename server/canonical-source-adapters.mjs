// Shadow-only source adapters. No network or production call sites.
import {identity,resolvePrice} from './canonical-prices.mjs';
function exactAgorot(value){
 const s=String(value??'');if(!/^\d{1,7}(?:\.\d+)?$/.test(s))return null;
 const [whole,fraction='']=s.split('.');if(/[1-9]/.test(fraction.slice(2)))return null;
 const amount=Number(whole)*100+Number((fraction+'00').slice(0,2));return Number.isSafeInteger(amount)&&amount>0?amount:null;
}

function branchId(row){return [row.chain,row.sub_chain_id,row.store_id].map(String).join('|')}

function codeKey(code){return String(code).replace(/^0+(?=\d)/,'')}

export function liveEvents(pages,{branches,codes,channel='physical',aliases={}}){
 if(!['physical','online'].includes(channel)||!Array.isArray(pages)||!pages.length)throw Error('Missing query scope or pages');
 const requested=new Set(codes.map(codeKey)),stores=new Set(branches);
 const events=[];let skipped=0;
 for(let i=0;i<pages.length;i++){
  const p=pages[i];
  if(!p||!Array.isArray(p.rows)||typeof p.has_more!=='boolean'||p.has_more!==(i<pages.length-1)||p.has_more&&p.rows.length===0)throw Error('Incomplete live response');
  for(const r of p.rows){
   const branch=branchId(r),code=String(r.item_code_bare??'');
   if(!stores.has(branch)||!requested.has(codeKey(code))){skipped++;continue}
   const unit=String(r.is_weighted)==='1'?'kg':String(r.is_weighted)==='0'?'package':null;
   if(!unit)throw Error('Unverified live unit');
   // Weighed items require the pre-verified chain-local kilogram mapping, not just a weighted flag.
   const logical=unit==='kg'?(aliases[r.chain]?.[codeKey(code)]):undefined;
   const active=['true','1'].includes(String(r.is_current)),status=String(r.item_status??'').trim();
   const agorot=exactAgorot(r.item_price);
   const state=!active||!['0','1','2'].includes(status)||unit==='kg'&&!logical?'unverified':status==='0'?'inactive':agorot===null?'unverified':'available';
   const url='https://www.over.org.il/api/prices/table/prices_market?chain='+encodeURIComponent(r.chain)+'&sub_chain_id='+encodeURIComponent(r.sub_chain_id)+'&store_id='+encodeURIComponent(r.store_id)+'&item_code='+encodeURIComponent(code)+'&date='+encodeURIComponent(r.as_of??'');
   const event={branch,code,unit,channel,currency:'ILS',status:state,date:r.as_of,agorot,evidence:{family:'over',view:'live',url},...(logical?{logical}:{})};
   if(!identity(event))throw Error('Invalid exact live identity');
   events.push(event);
  }
 }
 return {events,skipped};
}

export function onlineSnapshotEvents(config,{asOf,maxAgeDays=30}){
 const events=[],books=[],excluded={},seen=new Set();
 for(const book of config.stores){
  const branch=[book.chainId,book.subChainId,book.storeId].map(String).join('|'),scope=book.pricebookScope,rows=Object.entries(book.prices??{});
  const reject=reason=>{excluded[reason]=(excluded[reason]??0)+rows.length;books.push({branch,scope,status:reason,rows:rows.length})};
  if(seen.has(branch))throw Error('Duplicate online pricebook identity');seen.add(branch);
  if(scope==='reference'){reject('reference');continue}
  if(scope==='checkout-snapshot'&&book.collectionPermission!=='approved'){reject('permission-review');continue}
  if(!['delivery','venue','fulfillment','checkout-snapshot'].includes(scope)){reject('unknown-scope');continue}
  if(!Array.isArray(book.cities)||!book.cities.some(c=>typeof c==='string'&&c.trim())&&!book.deliveryArea){reject('coverage-unverified');continue}
  // These are pricebook candidates, never address-level availability or a checkout guarantee.
  let count=0;
  for(const [code,agorot] of rows){
   const url=book.priceSourceUrls?.[code]||book.priceSourceUrl;
   const event={branch,code,channel:'online',currency:'ILS',unit:'package',status:'available',date:book.asOf,agorot,evidence:{family:scope==='checkout-snapshot'?'retailer-checkout':'over',view:'online-snapshot',url}};
   if(!identity(event)){excluded['identity']=(excluded.identity??0)+1;continue}
   const resolved=resolvePrice([event],{asOf,maxAgeDays});
   if(resolved.status!=='available'){excluded[resolved.status]=(excluded[resolved.status]??0)+1;continue}
   events.push(event);count++;
  }
  books.push({branch,scope,status:'candidate-only',rows:rows.length,accepted:count,cityCount:book.cities.length,hasDeliveryArea:!!book.deliveryArea});
 }
 return {events,books,excluded};
}

export function resolveOnline(snapshot,extra,{asOf,maxAgeDays=30}){
 const eligible=new Set(snapshot.books.filter(b=>b.status==='candidate-only').map(b=>b.branch));
 const groups=new Map();
 for(const e of [...snapshot.events,...extra]){
  if(e.channel!=='online'||!eligible.has(e.branch))throw Error('Online event lacks eligible pricebook scope');
  const key=identity(e);if(!key)throw Error('Invalid online event');
  if(!groups.has(key))groups.set(key,[]);groups.get(key).push(e);
 }
 return [...groups].sort(([a],[b])=>a.localeCompare(b)).map(([key,events])=>({key,...resolvePrice(events,{asOf,maxAgeDays})}));
}

export function weeklyEvents(records,{chain,asOf}){
 if(!Array.isArray(records)||records.length<2)throw Error('Missing archive manifest');
 const header=records[0],end=records.at(-1);
 if(header.type!=='header'||header.version!==1||header.chain!==chain||header.asOf!==asOf||header.completeness!=='cached-full-files'||end.type!=='end'||end.count!==records.length-2)throw Error('Incomplete or mismatched weekly replay');
 const events=[];
 for(const row of records.slice(1,-1)){
  if(row.type!=='event'||row.branch?.split('|')[0]!==chain||row.channel!=='physical'||row.unit!=='package'||row.evidence?.family!=='over'||row.evidence?.view!=='weekly'||!identity(row))throw Error('Invalid weekly event');
  const {type,...e}=row;events.push(e);
 }
 return events;
}
