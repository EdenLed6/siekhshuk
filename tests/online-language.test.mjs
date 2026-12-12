import test from 'node:test';
import assert from 'node:assert/strict';
import {areaGuide} from '../server/area-services.mjs';
import {guideMarkup,deliveryText} from '../dist/area-guide.mjs';
import {orderPrompt} from '../dist/order-prompt.mjs';
import onlineStores from '../dist/data/online-stores.json' with {type:'json'};
import localProviders from '../dist/data/online-local.json' with {type:'json'};

function useEnglish(t){
  const prior=Object.getOwnPropertyDescriptor(globalThis,'location');
  Object.defineProperty(globalThis,'location',{value:new URL('https://example.test/en/'),configurable:true});
  t.after(()=>{
    if(prior)Object.defineProperty(globalThis,'location',prior);
    else delete globalThis.location;
  });
}

test('the English ordering prompt preserves exact SKUs, packages and weighed units',t=>{
  useEnglish(t);
  const code='07290004131074';
  const product={name:'חלב',brand:'תנובה',size:'1 ליטר'};
  const orange={name:'תפוזים בתפזורת',unit:'kg'};
  const s={name:'רמי לוי',orderUrl:'https://shop.example/basket',prices:{[code]:735},minimumAgorot:10000,deliveryFeeAgorot:3500};
  const p=orderPrompt(s,'חיפה',{[code]:2,'produce:orange':1},id=>id===code?product:orange);
  for(const word of [s.orderUrl,code,'2 packs','1 kg','₪7.35 per pack','minimum order ₪100.00','delivery fee ₪35.00','explicit approval','before placing the order'])assert.ok(p.includes(word),word);
  assert.doesNotMatch(p,/[א-ת]|produce:orange/);
});

test('rural shopping guide and delivery terms appear in English, including retailer-specific fees',t=>{
  useEnglish(t);
  const data=areaGuide('נתיב העשרה');
  const html=guideMarkup(data,'both',s=>s,(href,label)=>'<a href="'+href+'">'+label+'</a>',n=>'₪'+(n/100).toFixed(2));
  assert.match(html,/Shopping near/);assert.match(html,/Nearby stores/);assert.match(html,/Delivery to your town/);assert.match(html,/Kiosks and grocers/);
  assert.match(html,/Menu prices are withheld pending permission review/);
  assert.doesNotMatch(html,/Sample prices|Full price list/);
  const menu=data.kiosks.find(s=>s.status==='menu-permission-review');
  assert.ok(menu?.sourceUrl && html.includes(menu.sourceUrl));
  assert.doesNotMatch(html.replace(/<[^>]+>/g,''),/[א-ת]/);
  for(const source of [...onlineStores.stores,...localProviders.providers]){
    for(const note of [source.deliveryNote,source.coverageNote].filter(Boolean)){
      const translated=deliveryText(note);
      assert.ok(translated.length>12);assert.doesNotMatch(translated,/[א-ת]/);
    }
  }
  const retailerNote=localProviders.providers.find(p=>p.coverageNote).coverageNote;
  assert.match(deliveryText(retailerNote+' מחיר המשלוח המרבי ליישוב הוא 25 ₪, לפי הכתובת.'),/maximum delivery fee is ₪25/);
});


test('independent supermarket with a public online catalog but unmatched prices appears without a price claim',t=>{
  useEnglish(t);
  const data=areaGuide('פתח תקווה');
  const shop=data.kiosks.find(s=>s.id==='hyper-mor-petah-tikva');
  assert.ok(shop);assert.equal(shop.status,'catalog-unmatched');
  assert.equal(shop.items.length,0);assert.equal(shop.orderUrl,'https://hypermor.shopo.co.il/');
  assert.equal(shop.lat,32.07793);assert.equal(shop.lon,34.90639);
  const html=guideMarkup(data,'both',s=>s,(href,label)=>'<a href="'+href+'">'+label+'</a>',n=>'₪'+(n/100).toFixed(2));
  assert.match(html,/no matched prices yet/);assert.match(html,/https:\/\/hypermor\.shopo\.co\.il\//);
});
