export function basketEstimate(items,rangeFor) {
  let low=0,high=0,count=0;
  for(const [id,quantity] of items){
    const range=rangeFor(id);
    if(!range||!Number.isSafeInteger(range.minAgorot)||!Number.isSafeInteger(range.maxAgorot)||range.minAgorot<=0||range.maxAgorot<range.minAgorot)continue;
    low+=Math.round(range.minAgorot*quantity);high+=Math.round(range.maxAgorot*quantity);count++;
  }
  return {low,high,count,complete:count===items.length};
}
