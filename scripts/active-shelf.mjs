// History is immutable. Only positively verified branch prices enter the shopping index.
export function activeShelf({report,branches,books,observations,produce,weekly,withdrawals={}}){
  const sources=new Map(report.sources.map(row=>[row.source,row]));
  const enabled=name=>['updated','unchanged','partial','not-due'].includes(sources.get(name)?.status);
  const current=new Set(branches.stores.filter(s=>s.status==='physical'&&!s.retainedAsOf).map(s=>s.id));
  const failedBooks=new Set(sources.get('retailer-shufersal')?.retainedBranches||[]);
  const blocked=id=>!current.has(id)||(books.stores[id]&&(!enabled('retailer-shufersal')||failedBooks.has(id)));
  const filteredBooks={};
  for(const [id,book] of Object.entries(books.stores)){
    filteredBooks[id]=blocked(id)?{...book,prices:[]}:book;
  }
  // Reuse the live comparison's branch-specific withdrawal check for weekly evidence.
  for(const [id,cutoffs] of Object.entries(withdrawals)){
    const book=filteredBooks[id]||{prices:[]};
    const withheld={...book.withheld};
    for(const [code,date] of Object.entries(cutoffs)){
      if(date>(withheld[code]||''))withheld[code]=date;
    }
    filteredBooks[id]={...book,withheld};
  }
  const bare=code=>code.replace(/^0+(?=\d)/,'');
  const nationalCodes=new Set(observations.codes.map(bare));
  const active={},extra={},weighed={};
  if(enabled('api-national'))for(const [id,rows] of Object.entries(observations.stores)){
    if(blocked(id))continue;
    const excluded=new Set((observations.unverified?.[id]||[]).map(bare));
    const kept=[];
    for(let i=0;i<rows.length;i+=3){
      const code=bare(observations.codes[rows[i]]),day=observations.dates[rows[i+2]];
      // An older secondary quote cannot fill a gap in a newer complete pricebook.
      if(books.stores[id]?.file&&day<=books.stores[id].asOf)continue;
      if(excluded.has(code)||withdrawals[id]?.[code]>=day||books.stores[id]?.withheld?.[code]>=day)continue;
      kept.push(rows[i],rows[i+1],rows[i+2]);
    }
    if(kept.length)active[id]=kept;
  }
  if(enabled('catalog-price-ranges'))for(const [id,rows] of Object.entries(weekly.stores)){
    if(blocked(id))continue;
    const kept=[];
    for(let i=0;i<rows.length;i+=3){
      const code=bare(weekly.codes[rows[i]]);
      if(books.stores[id]?.file&&rows[i+2]<=books.stores[id].asOf)continue;
      // The daily lookup covers every branch for these codes, including negative results.
      if(nationalCodes.has(code)||books.stores[id]?.withheld?.[code]||withdrawals[id]?.[code]>=rows[i+2])continue;
      kept.push(rows[i],rows[i+1],rows[i+2]);
    }
    if(kept.length)extra[id]=kept;
  }
  if(enabled('api-produce'))for(const [id,rows] of Object.entries(produce.stores)){
    if(blocked(id))continue;
    const held=new Set(produce.unverified?.[id]||[]);
    const items=Object.entries(rows).filter(([code])=>!held.has(code));
    if(items.length)weighed[id]=Object.fromEntries(items);
  }
  return {books:{...books,stores:filteredBooks},observations:{...observations,stores:active},
    produce:{...produce,stores:weighed},weekly:{...weekly,stores:extra}};
}
