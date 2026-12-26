import {displayName as englishName, displayCity as englishCity} from './english-data.mjs';

let lastHref, lastDocumentLanguage, english;

export function isEnglish() {
  const href = globalThis.location?.href || 'https://siekhshuk.invalid/';
  const documentLanguage = globalThis.document?.documentElement?.lang;
  if (href !== lastHref || documentLanguage !== lastDocumentLanguage) {
    const url = new URL(href);
    const requested = url.searchParams.get('lang');
    english = requested === 'en' || (requested !== 'he' && (/^\/en(?:\/|$)/.test(url.pathname) || documentLanguage === 'en'));
    lastHref = href;
    lastDocumentLanguage = documentLanguage;
  }
  return english;
}
export const ui = (he, en) => isEnglish() ? en : he;
// Display-only normalization of documented abbreviations. Do not infer a dietary
// claim from the visual, brand, barcode, search keywords or other family members.
export function productLabel(value){
  if(!/^חלב /.test(value))return displayName(value);
  const name=String(value).replace(/נטו\s*\.\s*לקטוז/g,'נטול לקטוז')
    .replace(/נטול לקטז/g,'נטול לקטוז')
    .replace(/(לקטוז|מועשר|וניל)(?=\d)/g,'$1 ')
    .replace(/(\d)\s*ל(?:יטר)?(?= |$)/g,'$1 ליטר');
  if(!isEnglish())return name.replace(/(\d%)\s*(?=\d+(?:[.,]\d+)?\s*ליטר)/g,'$1 · ');
  return displayName(name).replace(/^Milk Lactose-free\b/,'Lactose-free milk');
}

export const displayName = value => isEnglish() ? englishName(value) : String(value ?? '');
export const displayCity = value => isEnglish() ? englishCity(value) : String(value ?? '').replace(/^תל אביב\s*-\s*יפו$/,'תל אביב-יפו');

/** Display known retail brands without changing source IDs, branch names or price evidence. */
export function storeLabels(store){
  const normalize=value=>String(value||'').replace(/^AM[: -]?PM(?=[א-ת])/i,'AMPM ').replace(/^שופרסלאקספרס/,'שופרסל אקספרס');
  const chain=normalize(store.chain);
  const yellow=store.chainId==='cerberus:paz_bo'||/^cerberus:paz_bo[|/]/.test(store.id||'')||chain==='פז קמעונאות ואנרגיה בע"מ';
  let name=normalize(store.name);
  if(chain==='שופרסל אקספרס')name=name.replace(/^אקספרס\s+/,'').replace(/^ת["״]א\s*-\s*/,'תל אביב - ');
  return {name,chain,yellow};
}
export function storeHeading(store){
  const {name,chain,yellow}=storeLabels(store);
  if(yellow){
    return ['Yellow',ui('חנות נוחות','Convenience store'),!store.address?displayName(name||store.city):''].filter(Boolean).join(' · ');
  }
  if(store.pricebookScope==='reference'&&chain)return displayName(chain);
  const clean=v=>v.toLowerCase().replace(/[\s\p{P}]/gu,'');
  if(chain&&name&&clean(name).startsWith(clean(chain)))return displayName(name);
  return [...new Set([chain,name].filter(Boolean))].map(displayName).join(' · ')||ui('סניף','Branch');
}
