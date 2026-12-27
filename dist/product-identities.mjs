const unknown=Object.freeze({fullName:'',manufacturer:''});

// Keep small snapshots numeric. Wide masks are decimal strings to survive JSON.
export function sourceChains(mask,chains){
  if(!Array.isArray(chains)||!chains.length)return [];
  if(!(Number.isSafeInteger(mask)&&mask>0)&&!(typeof mask==='string'&&/^[1-9]\d*$/.test(mask)&&mask.length<=chains.length))return [];
  const bits=BigInt(mask);
  if(bits>>BigInt(chains.length))return [];
  return [...new Set(chains.filter((chain,i)=>typeof chain==='string'&&chain.trim()&&(bits&(1n<<BigInt(i)))).map(s=>s.trim()))];
}

// Compare the raw listing so a weekly replacement cannot inherit a previous identity.
export function identityFor(product,data){
  if(!product||product.review)return unknown;
  const match=row=>Array.isArray(row)&&row[0]===product.name&&row[1]===product.brand&&row[2]===product.size;
  const row=data?.rows?.[product.id],archive=data?.brands?.[product.id];
  if(!match(row)&&!match(archive))return unknown;
  const reported=(text,mask)=>typeof text==='string'&&text&&sourceChains(mask,data.chains).length>=2?text:'';
  const identity={...unknown};
  if(match(row)){
    identity.fullName=reported(row[3],row[5]);
    identity.manufacturer=reported(row[4],row[6]);
    const importer=reported(row[7],row[8]);
    if(importer)identity.importer=importer;
  }
  if(match(archive)&&archive[3]===identity.fullName&&Array.isArray(archive[5])&&Array.isArray(data.chains)&&
      new Set(archive[5]).size>=2&&archive[5].every(c=>typeof c==='string'&&c&&c.trim()===c&&data.chains.includes(c))){
    identity.archiveEvidence={id:product.id,row:archive};
    if(archive[4]===null)identity.brandConflict=true;
  }
  return identity;
}
