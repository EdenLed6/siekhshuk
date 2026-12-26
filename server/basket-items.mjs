import aliases from './produce-aliases.json' with {type:'json'};
import {familyById,originalSku} from '../dist/equivalents.mjs';

export function barcode(code) {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  let sum = 0;
  for (let i = code.length - 2, factor = 3; i >= 0; i--, factor = 4 - factor) sum += Number(code[i]) * factor;
  return (10 - sum % 10) % 10 === Number(code.at(-1));
}

export function validBasketItem(id,n) {
  return (barcode(id) || Object.hasOwn(aliases,id) || Boolean(familyById(id))) && Number.isSafeInteger(n) && n >= 1 && n <= 999;
}

export function conflictingSwaps(items){
  return Object.keys(items).some(id=>{
    const sku=originalSku(id);
    return sku&&Object.hasOwn(items,sku);
  });
}
