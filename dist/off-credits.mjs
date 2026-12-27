// This page reads only the current local preview. No account, remote lookup or persistent index.
const license='https://creativecommons.org/licenses/by-sa/3.0/';
const photoHosts=new Set(['images.openfoodfacts.org','openfoodfacts-images.s3.eu-west-3.amazonaws.com']);
const clean=value=>typeof value==='string'&&value.trim()!==''&&!/[<>{}\u0000-\u001f\u202a-\u202e\u2066-\u2069]/u.test(value);
const label=value=>clean(value)&&value.length<=95&&!/[:\/@]|www\.|\w+\.[a-z]{2,}\b/i.test(value);
const digits=/^(?:\d{8}|\d{12,14})$/;
const fold=value=>String(value||'').normalize('NFKD').toLowerCase().replace(/[\p{M}'’״׳"]/gu,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim();

export function authorizedLink(url,fixture){
  if(fixture)return /^\/assets\/visuals\/[a-z0-9-]+\.webp$/.test(url);
  try{
    const u=new URL(url);
    return u.protocol==='https:'&&photoHosts.has(u.hostname)&&!u.username&&!u.password&&!u.port&&
      !u.search&&!u.hash&&u.pathname.startsWith(u.hostname==='images.openfoodfacts.org'?'/images/products/':'/data/')&&
      /^\/(?:data|images\/products)\/(?:\d+\/)*\d+\.jpg$/.test(u.pathname);
  }catch{return false;}
}

export function validRecord(record,manifest){
  if(!record||typeof record.code!=='string'||!digits.test(record.code)||!clean(String(record.revision??'')))return false;
  if(record.url!=='https://world.openfoodfacts.org/product/'+record.code)return false;
  const {photo,brand,aliases}=record;
  const {enabled,fixture}=manifest;
  if(brand!==undefined&&(!enabled.brands||!label(brand)))return false;
  if(aliases!==undefined&&(!enabled.aliases||!Array.isArray(aliases)||!aliases.every(label)))return false;
  if(photo!==undefined){
    if(!enabled.photos||!photo||!clean(photo.id)||!clean(photo.author)||!authorizedLink(photo.original,fixture))return false;
    if(!fixture){
      const front=/^front_[a-z]{2}-([1-9]\d*)-([1-9]\d*)$/.exec(photo.id);
      const folder=record.code.padStart(13,'0').replace(/^(\d{3})(\d{3})(\d{3})/,'$1/$2/$3/');
      if(!front||front[2]!==String(photo.revision)||!photo.original.endsWith('/'+folder+'/'+front[1]+'.jpg'))return false;
    }
    if(!clean(photo.title)||!clean(String(photo.revision??''))||!clean(photo.changes)||(!fixture&&!clean(photo.notices)))return false;
    if(photo.license!==(fixture?'ChicShuk fixture':license))return false;
  }
  return !!(photo||brand||aliases?.length);
}

export function matches(record,local,query,displayName){
  const q=fold(query);
  if(!q)return true;
  return [record.code,record.photo?.id,record.photo?.title,record.brand,...(record.aliases||[]),
    ...local.flatMap(v=>[v,displayName(v)])].some(value=>fold(value).includes(q));
}

const node=(tag,value)=>{
  const el=document.createElement(tag);
  if(value!==undefined)el.textContent=value;
  return el;
};
function link(href,label){
  const a=node('a',label);
  a.href=href;
  a.rel='noreferrer';
  return a;
}

function start(){
  const t=(he,en)=>document.documentElement.lang==='en'?en:he;
  const get=id=>document.getElementById('off-'+id);
  const index=get('index'),input=get('search'),output=get('results'),count=get('count');
  const download=get('download'),more=get('more'),note=get('note');
  const toggle=document.querySelector('header [hreflang]');
  const empty=note.textContent;
  let records=[],guards={},fixture=false,translate=value=>value;
  let generation=0,timer,version='',visible=20;
  const names=code=>[guards[code]?.[1],guards[code]?.[4]].filter(clean);

  function card(record){
    const {code,photo,brand,aliases}=record;
    const article=node('article');
    article.id='off-'+code;
    article.tabIndex=-1;
    const name=names(code)[0];
    const heading=node('h3');
    heading.append(node('bdi',name?t(name,translate(name)):code));
    article.append(heading);
    if(fixture)article.append(node('small',t('דוגמה מקומית לבדיקת התצוגה בלבד','Local demo for display testing only')));
    const field=(label,value)=>{
      if(value===undefined||value===null||value==='')return;
      const p=node('p');
      p.append(node('strong',label+' '),node('bdi',value));
      article.append(p);
    };
    if(name)field(t('ברקוד','Barcode'),code);
    field(t('גרסת הרשומה','Record revision'),record.revision);
    field(t('מותג','Brand'),brand);
    field(t('שמות נוספים לחיפוש','Search aliases'),aliases?.join(' · '));
    article.append(link(record.url,fixture?t('בדיקת ברקוד ב־Open Food Facts','Look up barcode on Open Food Facts'): 'Open Food Facts'));
    if(photo){
      field(t('מזהה תמונה','Image ID'),photo.id);
      field(t('גרסת התמונה','Image revision'),photo.revision);
      if(!fixture)field(t('כותרת','Title'),photo.title);
      field(t('קרדיט','Credit'),photo.author);
      if(!fixture)field(t('שינויים','Changes'),photo.changes);
      field(t('הודעות זכויות','Rights notices'),Array.isArray(photo.notices)?photo.notices.join(' · '):photo.notices);
      article.append(link(photo.original,fixture?t('איור מקומי לדוגמה','Local sample illustration'):t('צילום המקור','Original photo')));
      if(!fixture)article.append(link(license,'CC BY-SA 3.0'));
    }
    article.append(link('#'+article.id,t('קישור ישיר','Direct link')));
    return article;
  }

  function render(focus=false){
    const list=records.filter(record=>matches(record,names(record.code),input.value,translate));
    const first=focus?list.findIndex(r=>location.hash==='#off-'+r.code):-1;
    if(first>0)list.unshift(...list.splice(first,1));
    output.replaceChildren(...list.slice(0,visible).map(card));
    more.hidden=list.length<=visible;
    count.textContent=t('תוצאות','Results')+' ('+list.length+')';
    if(focus&&location.hash.startsWith('#off-')){
      const target=first>=0?output.firstElementChild:note;
      if(first<0)count.textContent=t('הרשומה אינה זמינה בגרסה זו.','This record is unavailable in this version.');
      target.tabIndex=-1;
      target.focus({preventScroll:true});
      target.scrollIntoView({block:'start'});
    }
    toggle.hash=location.hash;
  }
  function clear(){
    clearTimeout(timer);
    generation++;
    records=[];guards={};version='';
    index.hidden=download.hidden=true;
    download.removeAttribute('href');
    output.replaceChildren();
    count.textContent='';
    note.textContent=empty;
  }
  async function update(){
    const current=++generation;
    const signal=AbortSignal.timeout(6000);
    const json=async path=>{
      const r=await fetch('/off/'+path,{cache:'no-store',redirect:'error',credentials:'omit',signal});
      if(!r.ok)throw Error('Missing version');
      return r.json();
    };
    try{
      const meta=await json('manifest.json');
      if(current!==generation)return;
      if(!/^[a-f0-9]{8,64}$/.test(meta.version)||!Number.isFinite(meta.expires)||meta.expires*1000<=Date.now())return clear();
      if(meta.version===version)return;
      const key='?v='+meta.version;
      const [data,local,en]=await Promise.all([json('database.json'+key),json('guards.json'+key),import('./english-data.mjs')]);
      if(current!==generation)return;
      if(!meta.fixture&&(data.licenses?.database!=='https://opendatacommons.org/licenses/odbl/1-0/'||
          data.licenses?.contents!=='https://opendatacommons.org/licenses/dbcl/1-0/'||data.licenses?.photos!==license))
        throw Error('Incomplete licensing');
      if(data.version!==meta.version||local.version!==meta.version||data.expires!==meta.expires||
        data.fixture!==meta.fixture||typeof data.fixture!=='boolean'||!data.records?.length||
        !data.records.every(r=>validRecord(r,meta)&&Array.isArray(local.guards[r.code]))||
        new Set(data.records.map(r=>r.code)).size!==data.records.length)throw Error('Inconsistent credit data');
      const ttl=meta.expires*1000-Date.now();
      if(ttl<=0)return clear();
      clearTimeout(timer);
      timer=setTimeout(clear,Math.min(ttl,2147483647));
      version=data.version;fixture=data.fixture;
      translate=en.displayName;
      records=data.records;
      guards=local.guards;
      download.href='/off/database.json'+key;
      download.hidden=index.hidden=false;
      note.textContent=fixture?
        t('דוגמאות מקומיות לבדיקת התצוגה בלבד. אלה אינם נתונים או תצלומים של קהילת Open Food Facts.',
          'Local demonstration records only. They do not contain Open Food Facts community data or photographs.'):
        t('הרשומות הבאות כוללות מידע או צילומים מ־Open Food Facts ומקהילת התורמים. הרישיונות מפורטים בהמשך.',
          'These records include information or photographs from Open Food Facts and its contributors. Licenses are listed below.');
      render(true);
    }catch{
      if(current!==generation)return;
      clear();
      note.textContent=t('רשימת המקורות אינה זמינה כעת.','The source index is currently unavailable.');
    }
  }
  input.addEventListener('input',()=>{visible=20;render();});
  more.addEventListener('click',()=>{
    const next=visible;
    visible+=20;
    render();
    output.children[next]?.focus();
  });
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#"]');
    if(a)toggle.hash=a.hash;
  });
  window.addEventListener('hashchange',()=>{input.value='';visible=20;render(true);});
  window.addEventListener('pagehide',clear);
  window.addEventListener('pageshow',e=>{if(e.persisted)void update();});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear();else void update();});
  setInterval(()=>{if(!document.hidden)void update();},30000);
  void update();
}

if(typeof document!=='undefined'&&document.getElementById?.('off-index')&&document.documentElement.hasAttribute?.('data-off-preview')&&
   ['localhost','127.0.0.1','[::1]'].includes(location.hostname))start();
