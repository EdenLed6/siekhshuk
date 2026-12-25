// Catalog searches use text or barcodes.
import {BodyTooLarge,readBoundedJSON} from './request-json.mjs';
import departments from './departments.json' with {type:'json'};
import {checkoutLine} from '../dist/shopping-eligibility.mjs';
import {sourceQuery} from '../dist/english-data.mjs';
import {cleanBrand,indexItem,isIngredientSearch,searchIndexed} from '../dist/catalog-search.mjs';
import produce from './public-produce.mjs';
import featured from '../dist/data/featured-labels.json' with {type:'json'};
const featuredByCode=new Map(Object.entries(featured).map(([id,labels])=>[id.replace(/^0+/,''),{id,...labels}]));
const departmentRules=departments.map(([name,pattern])=>[name,new RegExp(pattern)]);
const catalogBase = 'https://www.over.org.il/api/prices/';
const catalogSource = 'https://www.over.org.il/api';
const searchCache = new Map();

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
  return Response.json({error:'not_found'},{status:404});
}
