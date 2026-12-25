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
export const displayName = value => isEnglish() ? englishName(value) : String(value ?? '');
export const displayCity = value => isEnglish() ? englishCity(value) : String(value ?? '').replace(/^תל אביב\s*-\s*יפו$/,'תל אביב-יפו');

/** Display known retail brands without changing source IDs, branch names or price evidence. */
export function storeHeading(store){
  const chain=String(store.chain||''),name=String(store.name||'').replace(/^AMPM(?=[א-ת])/i,'AMPM ').replace(/^שופרסלאקספרס/,'שופרסל אקספרס');
  if(store.chainId==='cerberus:paz_bo'||/^cerberus:paz_bo[|/]/.test(store.id||'')||chain==='פז קמעונאות ואנרגיה בע"מ'){
    return ['Yellow',ui('חנות נוחות','Convenience store'),!store.address?displayName(name||store.city):''].filter(Boolean).join(' · ');
  }
  if(store.pricebookScope==='reference'&&chain)return displayName(chain);
  const clean=v=>v.toLowerCase().replace(/[\s\p{P}]/gu,'');
  if(chain&&name&&clean(name).startsWith(clean(chain)))return displayName(name);
  return [...new Set([chain,name].filter(Boolean))].map(displayName).join(' · ')||ui('סניף','Branch');
}
