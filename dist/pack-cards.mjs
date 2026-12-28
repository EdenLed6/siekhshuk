import rows from './pack-card-data.mjs';
import {ui} from './locale.mjs';
import {packSizeConflict} from './catalog-search.mjs';

export function packMatch(p,index=rows){
  if(!p||p.choices||p.review||p.previousDate||p.family||p.flexible||packSizeConflict(p))return null;
  const r=Object.hasOwn(index,p.id)?index[p.id]:null;
  if(!r||r.id!==String(p.id)||r.name!==p.name||r.size!==(p.size||'')||r.brand!==(p.brand||''))return null;
  return r;
}

const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const link=(url,text)=>'<a target="_blank" rel="noopener noreferrer" href="'+esc(url)+'">'+esc(text)+'</a>';
export function creditHtml(r){
  if(!r)return '';
  const edit=ui('חיתוך והמרה','Cropped and converted');
  const collective=r.uploader==='openfoodfacts-contributors';
  const refs=r.commons?
    [link(r.commons,'Wikimedia Commons'),'<bdi>'+esc(r.uploader)+'</bdi>',link(r.license,r.label)]:
    [link('https://world.openfoodfacts.org/product/'+r.code,collective?'© Open Food Facts contributors':'© Open Food Facts'),
     ...(collective?[]:['<bdi>'+esc(r.uploader)+'</bdi>']),
     link('https://creativecommons.org/licenses/by-sa/3.0/','CC BY-SA 3.0'),
     link('https://opendatacommons.org/licenses/odbl/1-0/','ODbL'),
     link('/assets/pack-cards/credits.json',ui('מקורות ונתונים','Sources and data'))];
  return '<div class="pack-credit">'+refs.concat(edit).join(' · ')+'</div>';
}

// Keep the existing illustration until the exact local image decodes.
export function loadPackCards(container){
  for(const slot of container.querySelectorAll('.sku-art[data-exact]')){
    const r=rows[slot.dataset.exact];
    if(!r||slot.dataset.loading)continue;
    slot.dataset.loading='1';
    const img=new Image();
    img.alt='';img.className='pack-photo';img.decoding='async';
    img.src='/assets/pack-cards/'+r.hash+'.webp';
    img.decode().then(()=>{
      const parent=slot.parentElement;
      if(!slot.isConnected||!parent||slot.dataset.exact!==r.id)return;
      const caption=parent.querySelector('.sku-caption');
      if(!caption)return;
      const note=document.createElement('small');
      note.className='sku-caption';
      note.dir='ltr';
      note.textContent=r.commons?'Wikimedia Commons':'© Open Food Facts';
      parent.replaceChildren(img,note);
    },()=>{delete slot.dataset.loading;});
  }
}
