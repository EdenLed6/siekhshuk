import {latestPriceDate,fetchReport} from './price-health.mjs';

const label=document.querySelector('#data-update');
const time=label.querySelector('time');
let checkedAt=0;

async function update() {
  if (document.hidden || Date.now()-checkedAt<60000) return;
  checkedAt=Date.now();
  const date=latestPriceDate(await fetchReport('/data/price-refresh-status.json'));
  label.hidden=!date;
  if(!date)return;
  time.dateTime=date;
  time.textContent=date.split('-').reverse().join('.');
}

document.addEventListener('visibilitychange',update);
window.addEventListener('online',()=>{checkedAt=0;update();});
update();
