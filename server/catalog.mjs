// Catalog searches use text or barcodes. Photos use public product identifiers.
import {BodyTooLarge,readBoundedJSON} from './request-json.mjs';
import departments from './departments.json' with {type:'json'};
import {checkoutLine} from '../dist/shopping-eligibility.mjs';
import {sourceQuery} from '../dist/english-data.mjs';
import {cleanBrand,indexItem,isIngredientSearch,searchIndexed} from '../dist/catalog-search.mjs';
import produce from '../dist/data/produce.json' with {type:'json'};
import featured from '../dist/data/featured-labels.json' with {type:'json'};
const featuredByCode=new Map(Object.entries(featured).map(([id,labels])=>[id.replace(/^0+/,''),{id,...labels}]));
const departmentRules=departments.map(([name,pattern])=>[name,new RegExp(pattern)]);
const catalogBase = 'https://www.over.org.il/api/prices/';
const catalogSource = 'https://www.over.org.il/api';
const agentHeader = {'User-Agent':'SiekhShuk/1.0 (+https://github.com/EdenLed6/siekhshuk)'};
const searchCache = new Map();
const photoCache = new Map();

export function packagedGtin(value) {
  let code=String(value || '').trim();
  if (/^\d{7}$|^\d{11}$/.test(code)) code='0'+code;
  if (!/^\d{8}$|^\d{12,14}$/.test(code)||!code.replace(/^0+/,'')) return '';
  if (code.length>=12 && /^2\d/.test(code.padStart(14,'0').slice(1,3))) return '';
  let sum=0;
  for (let i=code.length-1,m=1;i>=0;i--,m=4-m) sum+=Number(code[i])*m;
  return sum%10 ? '' : code;
}
function cleanCatalogText(value) {
  return String(value ?? '').replace(/\s+/g,' ').trim();
}
function normalizeCatalogItem(raw) {
  if (!raw || typeof raw!=='object' || (raw.names!=null&&!Array.isArray(raw.names))) return null;
  if (String(raw.is_weighted)!=='0' || (raw.item_type!==undefined&&String(raw.item_type)!=='1')) return null;
  const id=packagedGtin(raw.item_code);
  const names=(raw.names || [raw.item_name,raw.manufacturer_item_description])
    .filter(value=>typeof value==='string').map(cleanCatalogText).filter(Boolean);
  if (!id || !names.length) return null;
  const score=n=>(n.length>=11&&n.length<=75?3:0)+(/גרם|ליטר|מ"ל|מ״ל|ק"ג|ק״ג/.test(n)?3:0);
  const name=names.sort((a,b)=>score(b)-score(a))[0];
  const qty=Number(raw.quantity);
  const unit=cleanCatalogText(raw.unit_qty);
  const readableQty=qty>0 && unit && unit!=='0' && !(qty>50 && /^(?:ליטר|קילוגרם|ק["״]ג)$/.test(unit));
  const fromTitle=name.match(/(\d+(?:[.,]\d+)?)\s*(ליטר|מ["״]ל|ק["״]ג|גרם)(?![א-ת])/);
  const size=readableQty?[qty,unit].join(' '):fromTitle?fromTitle.slice(1).join(' '):'';
  const category=departmentRules.find(([,rule])=>rule.test(name))?.[0] || 'מוצרים נוספים';
  const reviewed=featuredByCode.get(id.replace(/^0+/,''));
  return {id,name,brand:cleanBrand(raw.manufacturer||raw.manufacturer_name),size,category,...reviewed,searchTerms:names.filter(n=>n!==(reviewed?.name||name)).slice(0,6)};
}
function uniqueCatalogRows(rows) {
  const byBarcode=new Map();
  for (const raw of rows) {
    const item=normalizeCatalogItem(raw);
    if (!item||checkoutLine(item)) continue;
    const key=item.id.replace(/^0+/,'');
    if (!byBarcode.has(key)) byBarcode.set(key,item);
  }
  return [...byBarcode.values()];
}
async function fetchCatalogJson(path,params,fetcher) {
  const u=new URL(path,catalogBase);u.search=new URLSearchParams(params);
  const response=await fetcher(u,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(18000)});
  if (!response.ok) throw Error('Catalog source unavailable');
  return response.json();
}
async function catalogPage(query,cursor,fetcher,digits) {
  if (cursor===null) {
    const data=await fetchCatalogJson('products',{q:query,limit:'100'},fetcher);
    if (!Array.isArray(data.items)) throw Error('Invalid product response');
    const products=uniqueCatalogRows(data.items).filter(p=>!digits||p.id.replace(/^0+/,'')===query.replace(/^0+/,''));
    const more=Boolean(data.truncated)&&!digits;
    const found=isIngredientSearch(query)?searchIndexed(produce.products,products,query).map(({titleKey,searchKey,...p})=>p):products;
    return {products:found,sourceUrl:catalogSource,truncated:more,nextCursor:more?'0':null};
  }
  const columns='item_code,item_type,item_name,manufacturer_item_description,manufacturer_name,quantity,unit_qty,is_weighted';
  const data=await fetchCatalogJson('table/prices_products',{q:query,item_type:'1',is_weighted:'0',current:'true',columns,limit:'650',offset:cursor,order:'item_code_bare,chain,item_code'},fetcher);
  if (!Array.isArray(data.rows)) throw Error('Invalid product page');
  const next=Number(cursor)+data.rows.length;
  const more=Boolean(data.has_more && data.rows.length && next<=100000);
  return {products:uniqueCatalogRows(data.rows),sourceUrl:catalogSource,truncated:more,nextCursor:more?String(next):null};
}
function freshPage(key) {
  const hit=searchCache.get(key);
  if(hit&&hit.until>Date.now())return hit.value;
}
async function searchCatalog(query,cursor,fetcher) {
  const digits=/^\d+$/.test(query);
  if (digits&&!packagedGtin(query)) return {products:[],sourceUrl:catalogSource,truncated:false,nextCursor:null};
  const keyBytes=new TextEncoder().encode(JSON.stringify([query,cursor]));
  const key=btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest('SHA-256',keyBytes))));
  const cached=freshPage(key);
  if(cached)return cached;
  let value;
  try{
    value=await catalogPage(query,cursor,fetcher,digits);
  }catch(error){
    // A concurrent request may have completed while this request was waiting.
    const concurrent=freshPage(key);
    if(concurrent)return concurrent;
    throw error;
  }
  // Keep only validated catalog pages, never raw upstream envelopes or search URLs.
  if(searchCache.size>=36&&!searchCache.has(key))searchCache.delete(searchCache.keys().next().value);
  searchCache.set(key,{value,until:Date.now()+180000});
  return value;
}
// Accept only images large enough to identify an item. Read dimensions from the file format.
function packFormat(b) {
  if(b.length<700) return '';
  const view=new DataView(b.buffer,b.byteOffset,b.length);
  const largeEnough=(width,height)=>width>=48 && height>=48 && width<=10000 && height<=10000;
  const tag=offset=>String.fromCharCode(...b.slice(offset,offset+4));
  if(b[0]===137 && b[1]===80 && tag(12)==='IHDR'){
    return largeEnough(view.getUint32(16),view.getUint32(20))?'image/png':'';
  }
  if(tag(0)==='RIFF' && tag(8)==='WEBP'){
    let width,height;
    if(tag(12)==='VP8 ' && b[23]===157 && b[24]===1 && b[25]===42){
      width=view.getUint16(26,true)&16383; height=view.getUint16(28,true)&16383;
    }else if(tag(12)==='VP8L' && b[20]===47){
      const dimensions=view.getUint32(21,true);
      width=(dimensions&16383)+1; height=((dimensions>>>14)&16383)+1;
    }else if(tag(12)==='VP8X'){
      const uint24=pos=>b[pos]+256*b[pos+1]+65536*b[pos+2];
      width=uint24(24)+1; height=uint24(27)+1;
    }
    return largeEnough(width,height)?'image/webp':'';
  }
  if(b[0]!==255 || b[1]!==216) return '';
  let pos=2;
  while(pos+8<b.length && b[pos]===255){
    while(b[pos]===255)pos++;
    if(pos+7>=b.length)break;
    const marker=b[pos++];
    if(marker===217 || marker===218)break;
    const segment=view.getUint16(pos);
    if(segment<2 || pos+segment>b.length)break;
    if(marker>=192 && marker<=207 && ![196,200,204].includes(marker)){
      return largeEnough(view.getUint16(pos+3),view.getUint16(pos+5))?'image/jpeg':'';
    }
    pos+=segment;
  }
  return '';
}
async function checkPackshot(url,provider,fetcher) {
  const res=await fetcher(url,{headers:{...agentHeader,Accept:'image/webp,image/jpeg,image/png'},signal:AbortSignal.timeout(8500)});
  if (!res.ok||Number(res.headers.get('content-length'))>1200000) return null;
  const claimed=res.headers.get('content-type')||'';
  if(!/^image\/(?:jpe?g|webp|png)(?:;|$)/i.test(claimed)) return null;
  // Limit the body even if the server omits Content-Length.
  const chunks=[];
  const reader=res.body?.getReader();
  if(!reader) return null;
  let length=0;
  while(true){
    const {done,value}=await reader.read();
    if(done)break;
    length+=value.byteLength;
    if(length>1200000){await reader.cancel();return null;}
    chunks.push(value);
  }
  const bytes=new Uint8Array(length);
  let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
  const type=packFormat(bytes);
  return type?{bytes,type,url,provider}:null;
}
const rejectedZooBarcodes=new Set(['7290000093031']); // QA: this bread record links to sunglasses.
async function fetchShufersalPhoto(id,fetcher) {
  const page=await fetcher('https://www.shufersal.co.il/online/he/p/P_'+id,{headers:{...agentHeader,Accept:'text/html'},signal:AbortSignal.timeout(9000)});
  const reader=page.ok && page.body?.getReader();
  if(!reader)return null;
  let text='',length=0;
  const decoder=new TextDecoder();
  try{
    while(length<24000){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.length;text+=decoder.decode(value,{stream:true});
      const canonical=text.match(/<meta\s+property="og:url"\s+content="([^"]+)"/i)?.[1];
      const src=text.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i)?.[1];
      if(canonical && src){
        // The canonical retailer product page and the linked retailer-owned image must both identify this SKU.
        if(!canonical.startsWith('https://www.shufersal.co.il/online/he/')||!canonical.endsWith('/p/P_'+id))return null;
        const url=new URL(src);
        if(url.origin!=='https://res.cloudinary.com' || !url.pathname.startsWith('/shufersal/image/upload/'))return null;
        const code=url.pathname.match(/_P_(\d+)_[0-9]+\.(?:png|jpe?g|webp)$/i)?.[1];
        if(code!==id)return null;
        return await checkPackshot(url.href,'שופרסל',fetcher);
      }
      if(text.includes('</head>'))break;
    }
  }finally{await reader.cancel().catch(()=>{});}
  return null;
}
async function fetchCommunityPhoto(id,fetcher) {
  const bare=id.replace(/^0+/,'');
  const url='https://world.openfoodfacts.org/api/v2/product/'+id+'.json?fields=code,image_front_small_url';
  const res=await fetcher(url,{headers:{...agentHeader,Accept:'application/json'},signal:AbortSignal.timeout(4500)});
  if(!res.ok)return null;
  const data=await res.json();
  const image=data.product?.image_front_small_url;
  if(String(data.code||'').replace(/^0+/,'')!==bare || typeof image!=='string' || !image.startsWith('https://images.openfoodfacts.org/images/products/'))return null;
  return checkPackshot(image,'Open Food Facts',fetcher);
}
async function fetchZooPhoto(id,fetcher) {
  const bare=id.replace(/^0+/,'');
  if(rejectedZooBarcodes.has(bare))return null;
  const page=await fetcher('https://zoozola.co.il/product/'+id,{headers:{...agentHeader,Accept:'text/html'},signal:AbortSignal.timeout(13000)});
  if(!page.ok)return null;
  // The supplier publishes Product JSON-LD early in the page. Stop after that block.
  const reader=page.body?.getReader(),decoder=new TextDecoder();
  if(!reader)return null;
  let text='',length=0;
  try{
    while(length<150000){
      const {value,done}=await reader.read();
      if(done)break;
      length+=value.length;text+=decoder.decode(value,{stream:true});
      const blocks=text.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi);
      for(const block of blocks){
        let product;
        try{product=JSON.parse(block[1]);}catch{continue;}
        if(product['@type']!=='Product')continue;
        if(String(product.gtin13 || product.sku).replace(/^0+/,'')!==bare)return null;
        const url=new URL(product.image);
        const expected=new Set([id,bare].map(code=>'/images/products/full/'+code+'.webp'));
        if(url.origin!=='https://images.zoozola.co.il'||!expected.has(url.pathname))return null;
        return await checkPackshot(url.href,'Zoozola',fetcher);
      }
    }
  }finally{await reader.cancel().catch(()=>{});}
  return null;
}
async function findPackshot(id,fetcher) {
  const cached=photoCache.get(id);
  if(cached && cached.until>Date.now()) return cached.photo;
  const bare=id.replace(/^0+/,'');
  let photo=null;
  for(const code of new Set([id,bare])){
    try{photo=await checkPackshot('https://img.rami-levy.co.il/product/'+code+'/small.jpg','רמי לוי',fetcher);}catch{}
    if(photo)break;
  }
  if(!photo){try{photo=await fetchShufersalPhoto(id,fetcher);}catch{}}
  if(!photo){try{photo=await fetchCommunityPhoto(id,fetcher);}catch{}}
  if(!photo){try{photo=await fetchZooPhoto(id,fetcher);}catch{}}
  // Store a small bounded set per process; browser and edge caches handle the longer tail.
  if(photoCache.size>=48) photoCache.delete(photoCache.keys().next().value);
  if(!photo||photo.bytes.length<150000)photoCache.set(id,{photo,until:Date.now()+(photo?3600000:45000)});
  return photo;
}
export async function catalogAPI(request,fetcher=fetch) {
  const url=new URL(request.url);
  const postedSearch=url.pathname==='/api/products'&&request.method==='POST';
  if(request.method!=='GET'&&!postedSearch) return Response.json({error:'method'},{status:405});
  if(url.pathname==='/api/products') {
    let params;
    try{
      params=postedSearch?await readBoundedJSON(request,2048):{q:url.searchParams.get('q'),cursor:url.searchParams.get('cursor')};
    }catch(error){
      if(error instanceof BodyTooLarge)return Response.json({error:'size'},{status:413});
      return Response.json({error:'query'},{status:400});
    }
    const q=typeof params?.q==='string'?params.q.trim():'',cursor=params?.cursor??null;
    if(q.length<2||q.length>100 || (cursor!==null && (typeof cursor!=='string'||!/^\d{1,6}$/.test(cursor)||Number(cursor)>100000))) return Response.json({error:'query'},{status:400});
    try{return Response.json(await searchCatalog(sourceQuery(q),cursor,fetcher),{headers:{'Cache-Control':postedSearch?'no-store':'private, max-age=90'}});}
    catch{return Response.json({error:'source_unavailable'},{status:503,headers:{'Cache-Control':'no-store'}});}
  }
  if(url.pathname==='/api/photo') {
    const id=packagedGtin(url.searchParams.get('barcode'));
    if(!id) return new Response(null,{status:400});
    const photo=await findPackshot(id,fetcher);
    if(!photo) return new Response(null,{status:404,headers:{'Cache-Control':'private, max-age=60'}});
    if(url.searchParams.get('info')==='1') return Response.json({id,source:photo.provider,url:photo.url});
    return new Response(photo.bytes,{headers:{'Content-Type':photo.type,'Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff','X-Packshot-Source':encodeURIComponent(photo.provider)}});
  }
  return Response.json({error:'not_found'},{status:404});
}
