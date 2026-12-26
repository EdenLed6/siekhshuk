// Jump within a document without filling the Back stack with table-of-contents entries.
const back=document.querySelector('.notice-return');
const lang=document.documentElement.lang;
const productTab=new URLSearchParams(location.search).get('from')==='product'&&history.length===1;
if(productTab)back.textContent=lang==='he'?'חזרה למוצר':'Back to product';
document.addEventListener('click',event=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const link=event.target.closest('a');
  if(!link)return;
  if(link===back){
    if(productTab){
      window.close();
      return;
    }
    const entries=window.navigation?.entries();
    const previous=entries?.[window.navigation.currentEntry.index-1];
    if(previous?.url){
      const url=new URL(previous.url);
      if(url.origin===location.origin&&/^\/(?:en\/)?(?:(?:basket|compare|account|saved-baskets|nearby)\/)?$/.test(url.pathname)&&
         url.pathname.startsWith('/en/')===(lang==='en')){
        event.preventDefault();
        history.back();
      }
    }
    return;
  }
  if(!link.getAttribute('href')?.startsWith('#'))return;
  const section=document.getElementById(link.hash.slice(1));
  if(!section)return;
  event.preventDefault();
  history.replaceState(history.state,'',link.hash);
  section.scrollIntoView({block:'start'});
  (section===document.body?back:section).focus({preventScroll:true});
});
