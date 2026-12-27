import {reviewRow,summarizeReview,artworkIdentity} from './visual-review.mjs';
import {appendFileSync,mkdirSync,readFileSync,realpathSync,writeFileSync} from 'node:fs';
import {dirname,isAbsolute,join,relative,resolve,sep} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {browseProducts,indexItem,skuIdentity} from '../dist/catalog-search.mjs';
import {checkoutLine} from '../dist/shopping-eligibility.mjs';
import {identityFor} from '../dist/product-identities.mjs';
import {groupCards} from '../dist/catalog-groups.mjs';
import {classifyProduct} from '../dist/departments.mjs';

// Match the expanded, unfiltered shop in app.js, including previous listings and pinned packs.
export function listings({catalog,produce,assortment,identities}){
  const input={featured:catalog.products.length,produce:produce.products.length,
    assortment:assortment.rows.length,preserved:assortment.preserved?.length||0};
  input.raw=input.featured+input.produce+input.assortment+input.preserved;
  const excluded={superseded:0,duplicate:0,nonWeighed:0,invalid:0,checkout:0},excludedRows=[];
  const items=new Map(),pinned=new Set();
  function exclude(reason,source,item){
    excluded[reason]++;
    const {id,name,brand,size}=item;
    excludedRows.push({reason,source,id,name,brand,size});
  }
  function add(item,source){
    const featured=source==='featured'||source==='produce';
    if(!item.id||!item.name)return exclude('invalid',source,item);
    if(checkoutLine(item))return exclude('checkout',source,item);
    const key=skuIdentity(item.id);
    const identity=featured?{}:identityFor(item,identities);
    if(items.has(key)){
      exclude('duplicate',source,item);
      if(!featured&&pinned.has(key)){
        const old=items.get(key);
        items.set(key,indexItem({...old,...(old.size===item.size?identity:{}),
          searchTerms:[...(old.searchTerms||[]),item.name]}));
      }
      return;
    }
    if(featured)pinned.add(key);
    items.set(key,indexItem({...item,id:String(item.id),featured:source==='featured',...identity}));
  }
  for(const item of catalog.products)add(item,'featured');
  for(const item of produce.products){
    if(item.kind==='weighed'&&item.unit==='kg')add(item,'produce');
    else exclude('nonWeighed','produce',item);
  }
  // Trace the raw rows replaced by browseProducts without treating them as additional SKUs.
  const previous=new Map();
  function superseded(source,[id,name,brand,size]){
    exclude('superseded',source,{id,name,brand,size});
  }
  for(const [row] of assortment.preserved||[]){
    const key=skuIdentity(row[0]);
    if(previous.has(key))superseded('preserved',previous.get(key));
    previous.set(key,row);
  }
  for(const row of assortment.rows)if(previous.delete(skuIdentity(row[0])))superseded('assortment',row);
  for(const item of browseProducts(assortment))add(item,item.review?'preserved':'assortment');
  return {input,excluded,excludedRows,products:[...items.values()]};
}

const kinds=['exact','photo','render','illustration'];
function counter(){
  const assets=new Set();
  const counts={total:0,exact:0,photo:0,render:0,illustration:0,noPhoto:0,distinctAssets:0};
  function add({kind,key}){
    if(!kinds.includes(kind)||typeof key!=='string'||!key.trim())throw Error('Unknown visual or missing asset key');
    counts.total++;
    counts[kind]++;
    if(kind==='illustration'||kind==='render')counts.noPhoto++;
    counts.distinctAssets=assets.add(kind+':'+key).size;
  }
  return {counts,add};
}

export function auditVisuals(data,match,{render=false}={}){
  const {input,excluded,excludedRows,products}=listings(data);
  const skus=counter(),cards=counter(),grouped=counter(),departments=new Map();
  const assets=Object.fromEntries(kinds.map(k=>[k,new Set()]));
  const summary={input,excluded,review:0,packaged:0,loose:0,exactPackShotsMissing:0,currentPackShotsMissing:0,
    packageIllustrations:{reviewed:0,form:0,unmatched:0},skus:skus.counts,cards:cards.counts,grouped:grouped.counts,automaticGroups:0};
  const rows=[];
  for(const card of groupCards(products,true)){
    const cover=match(card);
    const cardHash=render?artworkIdentity(card,cover):null;
    cards.add(cover);
    assets[cover.kind].add(cover.key);
    if(card.choices)grouped.add(cover);
    if(card.family)summary.automaticGroups++;
    const group=card.family?.id||(card.choices?'group:'+card.choices[0].id:'');
    for(const item of card.choices||[card]){
      const visual=card.choices?match(item):cover;
      skus.add(visual);
      assets[visual.kind].add(visual.key);
      const {id:department,sub}=classifyProduct(item);
      if(!departments.has(department))departments.set(department,counter());
      departments.get(department).add(visual);
      const loose=item.kind==='weighed';
      if(item.review)summary.review++;
      if(loose)summary.loose++;
      else{
        summary.packaged++;
        summary.packageIllustrations[visual.pack||'unmatched']++;
        if(visual.kind!=='exact'){
          summary.exactPackShotsMissing++;
          if(!item.review)summary.currentPackShotsMissing++;
        }
      }
      const gap=visual.kind==='exact'||(loose&&visual.kind==='photo')?'':loose?'produce-photo':'pack-shot';
      rows.push({id:item.id,name:item.name,fullName:item.fullName||'',brand:item.brand,size:item.size,
        department,sub,review:item.review||'',group,kind:visual.kind,key:visual.key,cardKind:cover.kind,gap,pack:visual.pack||'',mark:visual.mark||'',
        ...(render?reviewRow(item,visual,cover.key,cardHash):{})});
    }
  }
  if(!rows.length||rows.length+Object.values(excluded).reduce((a,b)=>a+b,0)!==input.raw)
    throw Error('Catalog visual audit did not reconcile');
  summary.gaps=rows.filter(row=>row.gap).length;
  summary.producePhotosMissing=summary.gaps-summary.exactPackShotsMissing;
  summary.assetsByKind=Object.fromEntries(kinds.map(k=>[k,assets[k].size]));
  summary.distinctAssets=Object.values(summary.assetsByKind).reduce((a,b)=>a+b,0);
  summary.departments=Object.fromEntries([...departments].map(([id,report])=>[id,report.counts]));
  if(render)summary.reviewReport=summarizeReview(rows);
  return {summary,rows,excludedRows};
}

function csvCell(value){
  const text=String(value??'').replace(/[\r\n\t]/g,' ');
  return '"'+(/^\s*[=+@-]/.test(text)?"'":'')+text.replaceAll('"','""')+'"';
}

export function writePrivateAudit({summary,rows,excludedRows},directory){
  const dir=resolve(directory);
  const repo=realpathSync(fileURLToPath(new URL('..',import.meta.url)));
  const parent=relative(repo,realpathSync(dirname(dir)));
  if(!isAbsolute(parent)&&parent!=='..'&&!parent.startsWith('..'+sep))
    throw Error('Choose a new directory outside the repository');
  mkdirSync(dir,{mode:0o700});
  const save=(name,text)=>writeFileSync(join(dir,name),text,{flag:'wx',mode:0o600});
  save('summary.json',JSON.stringify(summary,null,2)+'\n');
  function csv(products,keys=Object.keys(rows[0])){
    return '\uFEFF'+keys.join(',')+'\r\n'+products.map(p=>keys.map(k=>csvCell(p[k])).join(',')+'\r\n').join('');
  }
  save('products.csv',csv(rows));
  save('gaps.csv',csv(rows.filter(p=>p.gap)));
  save('excluded.csv',csv(excludedRows,['reason','source','id','name','brand','size']));
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const args=process.argv.slice(2);
  if(args.length&&(args.length!==2||args[0]!=='--private'||!args[1]||process.env.GITHUB_ACTIONS))
    throw Error('Usage: node scripts/catalog-visual-audit.mjs [--private NEW_LOCAL_DIRECTORY]');
  const {productVisual}=await import('../dist/product-visuals.mjs');
  const read=name=>JSON.parse(readFileSync(new URL('../dist/data/'+name+'.json',import.meta.url),'utf8'));
  const audit=auditVisuals({catalog:read('catalog'),produce:read('produce'),assortment:read('assortment'),
    identities:read('product-identities')},productVisual,{render:true});
  if(args.length)writePrivateAudit(audit,args[1]);
  const {summary}=audit;
  console.log(JSON.stringify(summary,null,2));
  if(summary.reviewReport.statuses.conflict)throw Error('Visual conflicts require review');
  if(process.env.GITHUB_STEP_SUMMARY){
    const data=summary.reviewReport;
    appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Artwork checks\n\n'+data.scanned+' SKUs checked, '+data.distinctDrawings+' different drawings before size captions, '+data.singleUse+' used for one SKU, '+(data.statuses.neutral||0)+' neutral fallbacks.\n\n');
    const table=['|Scope|Total|Exact photos|Representative photos|Renders|Illustrations|Without photos|Distinct assets|',
      '|---|---:|---:|---:|---:|---:|---:|---:|'];
    for(const scope of ['skus','cards','grouped']){
      const c=summary[scope];
      table.push('|'+[scope,c.total,...kinds.map(k=>c[k]),c.noPhoto,c.distinctAssets].join('|')+'|');
    }
    appendFileSync(process.env.GITHUB_STEP_SUMMARY,'## Catalog visuals\n\n'+table.join('\n')+
      '\n\nPackaged SKUs without an exact photo: '+summary.exactPackShotsMissing+' of '+summary.packaged+'.\n'+
      '\nReviewed color and form: '+summary.packageIllustrations.reviewed+
      '. Form only: '+summary.packageIllustrations.form+
      '. No matched package: '+summary.packageIllustrations.unmatched+'.\n');
  }
}
