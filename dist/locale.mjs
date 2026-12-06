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
export const displayCity = value => isEnglish() ? englishCity(value) : String(value ?? '');
