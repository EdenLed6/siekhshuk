import providers from '../dist/data/online-local.json' with {type:'json'};
import reviewedTerms from './delivery-terms.json' with {type:'json'};
import {cityKey} from '../dist/compare.mjs';
import {isGroceryDeliveryProvider,publishedFeeRange} from '../dist/online.mjs';
import {inDeliveryArea} from './delivery.mjs';

export function checkoutPriceIsCurrent(book, now=Date.now()) {
  if (book.pricebookScope !== 'checkout-snapshot') return true;
  // Direct checkout prices require explicit permission before entering consumer rankings.
  if (book.collectionPermission !== 'approved') return false;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(book.asOf)) return false;
  const since = Date.parse(book.asOf+'T00:00:00Z');
  if (!Number.isFinite(since) || new Date(since).toISOString().slice(0,10) !== book.asOf) return false;
  return now >= since && now < since+30*86400000;
}

// Manually reviewed factual general tariff; never a checkout quote or a claim of exact address coverage.
export function publishedDeliveryTerms(store) {
  let host='';
  try{host=new URL(store.orderUrl).hostname.replace(/^www\./,'');}catch{}
  const entry=reviewedTerms.entries.find(t=>t.hosts.includes(host)||t.identities.includes(store.chainId)||t.identities.includes(store.id));
  if(!entry)return {};
  const {publishedDeliveryFeeAgorot,publishedMinimumAgorot,deliveryTermsCheckedAt,deliveryTermsUrl,minimumTermsUrl}=entry;
  const range=publishedFeeRange(entry);
  return {publishedDeliveryFeeAgorot,publishedMinimumAgorot,deliveryTermsCheckedAt,deliveryTermsUrl,minimumTermsUrl,...(range?{publishedDeliveryFeeRangeAgorot:range}:{})};
}

export function deliveryOptionsFor(city, point=null, config=providers) {
  const key = cityKey(city);
  const options = [];
  for (const provider of config.providers) {
    if(!isGroceryDeliveryProvider(provider))continue;
    const name = provider.cities.find(c => cityKey(c) === key);
    const checkPoint = Boolean(point && provider.deliveryArea);
    if (checkPoint ? !inDeliveryArea(provider.deliveryArea,point) : !name) continue;
    const fee = provider.feesByCity?.[name] ?? null;
    const cap = provider.maxFeesByCity?.[name] ?? null;
    const coverageNote = provider.coverageNote + (Number.isInteger(cap) ? ' מחיר המשלוח המרבי ליישוב הוא '+cap/100+' ₪, לפי הכתובת.' : '');
    options.push({
      id:provider.id,name:provider.name,chain:provider.chain || provider.name,category:provider.category,
      orderUrl:provider.orderUrl,coverageUrl:provider.coverageUrl,verifiedAt:provider.verifiedAt,
      coverageMatch:checkPoint ? 'published-area' : 'city',coverageNote,deliveryNote:coverageNote,
      minimumAgorot:provider.minimumAgorot ?? null,deliveryFeeAgorot:fee,maximumDeliveryFeeAgorot:cap,
      pricebookScope:'unpriced',addressConfirmationRequired:true,...publishedDeliveryTerms(provider),
    });
  }
  return options;
}
