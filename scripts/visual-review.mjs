import {creamTableware} from '../dist/departments.mjs';
import {catalogText} from '../dist/catalog-search.mjs';
import {createHash} from 'node:crypto';
import {productImage} from '../dist/catalog-images.mjs';
import {illustrationFacts} from '../dist/pack-details.mjs';
import {brandEvidence} from '../dist/brand-picker.mjs';

// Count actual drawing markup, never barcodes, size labels or arbitrary rendering keys.
export function artworkIdentity(item,visual){
  const html=productImage(item);
  if(!html.includes('<svg ')||/NaN|undefined/.test(html)||/<script|<img|<foreignObject|onerror=|href=|style=/i.test(html))
    throw Error('Unusable visual: '+(item.id||item.name));
  const graphics=html.match(/<svg [\s\S]*?<\/svg>/g);
  if(!graphics?.length)throw Error('Missing drawing: '+item.id);
  const fingerprint=visual.kind==='illustration'?graphics.join(''):visual.key+(graphics[1]||'');
  const hash=createHash('sha256').update(fingerprint).digest('hex');
  return hash;
}
export function checkConflict(item,key){
  const text=item.name.replace(/['׳’]/g,'');
  if(key==='cream'&&creamTableware(catalogText(text)))return 'tableware-conflict';
  if(key==='chips'&&/במבה|ביסלי|דוריטוס|נאצו|שוקו|קקאו|עוג|מאפין|פרינגלס|בוטנים|מיקס|chocolate|bamba/i.test(text))return 'chip-conflict';
  if(key==='cosmetics'&&/רצועות שעווה|הסרת שיער/.test(text))return 'wax-conflict';
  if(key==='spice'&&/חמאה|לורפק/.test(text))return 'butter-conflict';
  return '';
}
export function reviewRow(item,visual,cardKey,cardHash){
  const facts=illustrationFacts(item,visual);
  const issue=checkConflict(item,visual.key)||checkConflict(item,cardKey);
  const status=issue?'conflict':item.review?'archived':visual.pack==='reviewed'?'reviewed-pack':
    visual.studio?'semantic':visual.pack==='form'?'form':visual.kind==='photo'?'representative':
    visual.art==='neutral'&&visual.kind==='illustration'?'neutral':'generic';
  return {cardKey,artwork:artworkIdentity(item,visual),cardArtwork:cardHash,status,issue,
    motif:facts?.motif||'',amount:facts?.size||'',model:visual.studio?.model||'',
    label:brandEvidence(item)?.brand||''};
}
export function summarizeReview(rows){
  const usage=new Map(),statuses={},byDepartment={};
  for(const row of rows){
    usage.set(row.artwork,(usage.get(row.artwork)||0)+1);
    statuses[row.status]=(statuses[row.status]||0)+1;
    const group=byDepartment[row.department]??={scanned:0,semantic:0,neutral:0,conflicts:0};
    group.scanned++;
    if(row.status==='semantic')group.semantic++;
    if(row.status==='neutral')group.neutral++;
    if(row.issue)group.conflicts++;
  }
  let unique=0;
  for(const row of rows){
    row.usedBy=usage.get(row.artwork);
    if(row.usedBy===1)unique++;
  }
  return {scanned:rows.length,statuses,distinctDrawings:usage.size,singleUse:unique,
    models:new Set(rows.map(r=>r.model).filter(Boolean)).size,byDepartment};
}
