import {priceHealth,healthCopy,fetchReport} from './price-health.mjs';

const panel=document.querySelector('#price-health');
const reportUrl=panel.querySelector('a').href;
let checkedAt=0;

async function update() {
  if (document.hidden || Date.now()-checkedAt<60000) return;
  checkedAt=Date.now();
  const result=priceHealth(await fetchReport(reportUrl));
  const copy=healthCopy(result,document.documentElement.lang==='en');
  panel.querySelector('summary').textContent=copy.summary;
  panel.querySelector('span').textContent=copy.detail;
  panel.dataset.state=result.state;
  panel.hidden=false;
}

document.addEventListener('visibilitychange',update);
window.addEventListener('online',()=>{checkedAt=0;update();});
update();
