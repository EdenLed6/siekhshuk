export function merchantOptions(offers,esc,link,action=()=> '') {
  return offers.map(s=>{
    const fee=Number.isSafeInteger(s.deliveryFeeAgorot)?'משלוח '+s.deliveryFeeAgorot/100+' ₪':'';
    const minimum=Number.isSafeInteger(s.minimumAgorot)?'הזמנה מ־'+s.minimumAgorot/100+' ₪':'';
    const details=[s.category,s.coverageNote||s.deliveryNote,fee,minimum].filter(Boolean).join(' · ');
    const verification=s.coverageUrl&&s.coverageUrl!==s.orderUrl?' · '+link(s.coverageUrl,'אזורי משלוח'):'';
    return '<li><strong>'+esc(s.name)+'</strong>'+(details?'<span>'+esc(details)+'</span>':'')+'<div>'+link(s.orderUrl||s.coverageUrl,'לאתר ההזמנות')+verification+'</div>'+action(s)+'</li>';
  }).join('');
}

export function guideMarkup(data,mode,esc,link,money) {
  const groups=[];
  const distance=s=>Number.isFinite(s.distanceKm)?' · '+s.distanceKm.toFixed(1)+' ק״מ':'';
  if(mode!=='online'&&data.stores?.length){
    const stores=data.stores.map(s=>'<li><strong>'+esc(s.name)+'</strong><span>'+esc([s.chain,s.address,s.city].filter(Boolean).join(' · ')+distance(s))+'</span></li>').join('');
    groups.push('<section><h3>סניפים קרובים</h3><p>'+ (data.approximate?'מרחק אווירי מנקודת הייחוס ביישוב.':'מרחק אווירי מהנקודה שבחרת.')+'</p><ul>'+stores+'</ul></section>');
  }
  if(mode!=='physical'&&data.deliveryOptions?.length){
    groups.push('<section><h3>משלוחים ליישוב</h3><ul>'+merchantOptions(data.deliveryOptions,esc,link)+'</ul></section>');
  }
  if(data.kiosks?.length) {
    const stores=data.kiosks.map(s=>{
      const channel=s.channel==='delivery-platform'?'מחירי תפריט משלוחים':s.items?.length?'מחירים שפורסמו בעסק':'פרטי עסק · לא אותר מחירון פומבי';
      const norm=value=>String(value||'').toLowerCase().replace(/[^א-תa-z0-9]/g,'');
      const items=(s.items||[]).slice(0,4).map(item=>'<li>'+esc([item.name,item.size&&!norm(item.name).includes(norm(item.size))?item.size:''].filter(Boolean).join(' · '))+' <bdi>'+money(item.priceAgorot)+'</bdi></li>').join('');
      const menu=items?'<details><summary>דוגמאות מחירים</summary><ul>'+items+'</ul><small>נבדק ב־'+esc(data.checkedAt?.split('-').reverse().join('.')||'')+'</small></details>':'';
      const phone=s.phone && /^[0-9+() -]+$/.test(s.phone)?' · <a href="tel:'+esc(s.phone.replace(/[^+0-9]/g,''))+'"><bdi>'+esc(s.phone)+'</bdi></a>':'';
      return '<li><strong>'+esc(s.name)+'</strong><span>'+esc(s.city+distance(s)+' · '+channel)+'</span>'+menu+'<div>'+link(s.sourceUrl,items?'למחירון המלא':'לפרטי העסק')+phone+'</div></li>';
    }).join('');
    groups.push('<section><h3>קיוסקים ומכולות</h3><ul>'+stores+'</ul></section>');
  }
  if(!groups.length)return '';
  const firstStore=data.stores?.[0], local=data.kiosks?.find(s=>s.local);
  const summary=data.rural?[
    mode!=='online'&&local?local.name:'',
    mode!=='online'&&firstStore?'סניף רשת קרוב: '+firstStore.city+distance(firstStore):'',
    mode!=='physical'&&data.deliveryOptions?.length?'משלוחים: '+data.deliveryOptions.slice(0,2).map(s=>s.name).join(', '):''
  ]:[
    mode!=='online'&&firstStore?'סניפים קרובים':'',
    mode!=='physical'&&data.deliveryOptions?.length?'משלוחים':'',
    data.kiosks?.length?'קיוסקים ומכולות':''
  ];
  return '<details><summary><strong>אפשרויות קנייה באזור '+esc(data.city||'שבחרת')+'</strong><span>'+esc(summary.filter(Boolean).join(' · '))+'</span></summary><div class="guide-columns">'+groups.join('')+'</div></details>';
}
