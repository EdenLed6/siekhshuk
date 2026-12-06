// All amounts are in agorot. The source may lack a delivery fee or minimum.
export function onlineCosts(row) {
  const {store,totalAgorot,complete}=row;
  const reliable = n => Number.isSafeInteger(n) && n>=0;
  const minimum = reliable(store.minimumAgorot) ? store.minimumAgorot : null;
  const fee = reliable(store.deliveryFeeAgorot) ? store.deliveryFeeAgorot : null;
  const belowMinimum = complete && minimum!==null && totalAgorot<minimum;
  const deliveredTotal = complete && !belowMinimum && minimum!==null && fee!==null && !store.additionalFeesUnknown ? totalAgorot+fee : null;
  return {minimum,fee,belowMinimum,deliveredTotal};
}
