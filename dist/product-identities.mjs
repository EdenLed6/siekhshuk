const unknown=Object.freeze({fullName:'',manufacturer:''});

// Compare the raw listing so a weekly replacement cannot inherit a previous identity.
export function identityFor(product,data){
  if(!product||product.review||!Object.hasOwn(data?.rows??{},product.id))return unknown;
  const row=data.rows[product.id];
  if(!Array.isArray(row)||row[0]!==product.name||row[1]!==product.brand||row[2]!==product.size)return unknown;
  const reported=(text,mask)=>typeof text==='string'&&Number.isSafeInteger(mask)&&mask>0&&(mask&(mask-1))?text:'';
  return {fullName:reported(row[3],row[5]),manufacturer:reported(row[4],row[6])};
}
