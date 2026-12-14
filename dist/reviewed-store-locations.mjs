import {additionalReviewedBranches} from './reviewed-branch-location-data.mjs';

// Directory evidence supports address search only. Never derive a point or price identity from it.
const yohananof='https://yochananof.co.il/branches';
const shufersal='https://www.shufersal.co.il/feeds/rsssnifim.json';
const addressReviews=new Map([
  ['cerberus:ramilevi|1|74', ['בית שאן','בית שאן','','בית שאן','שדרות מנחם בגין','https://kolhasuper.com/rami-levy/beit-shean']],
  ['cerberus:yohananof|1|12', ['רמלה','רמלה','שדרות ירושלים פינת נופי חמד','רמלה','שדרות ירושלים פינת נופי חמד','https://kolhasuper.com/yochananof/ramla']],
  ['laib:mshuk|3|207', ['207 גבעת זאב- ירושלים','גבעז זאב','מרכז מסחרי 1','גבעת זאב','המרכז המסחרי','https://www.netunim.co.il/kesef/mechirei-mazon/yishuv/givat-zeev']],
  ['laib:mshuk|1|41', ['41 אופקים אזור תעשיה','','','אופקים','אזור התעשייה שקד','https://myofaqim.co.il/business/mahsanei-hashuk-gt-ofakim']],
  ['netivhesed:netivhesed|2|237', ['אושיות רחובות/ליטני 37,ברכל','רחובות','מבצע לטיני 37','רחובות','מבצע ליטני 37','https://www.d.co.il/80312506/35760/']],
  ['netivhesed:netivhesed|9|304', ['קרית מלאכי  כרמי הנדיב שירה','','שדרות רוטשילד 13','קריית מלאכי','שדרות רוטשילד 13','https://www.netunim.co.il/kesef/mechirei-mazon/yishuv/kiryat-malakhi']],
  ['bina:maayan2000|0|61', ['ויצמן','','','טבריה','הנשיא ויצמן 65','https://branches.m2000.co.il/']],
  ['cerberus:yohananof|1|29', ['בת ים','בת ים','בת ים','בת ים','ניסנבאום 34 פינת החרושת',yohananof]],
  ['cerberus:yohananof|1|33', ['איירפורט סיטי','','','קריית שדה התעופה','שרון 1',yohananof]],
  ['shufersal:shufersal|8|155', ['יוניברס צור יגאל- מרכז מסחרי','1306','מרכז מסחרי','כוכב יאיר','LARO צומת מצפה ספיר',shufersal]],
  ['shufersal:shufersal|6|499', ['יש חסד עפולה עילית','עפולה','24 פנחס רוזן','עפולה','צבי פנקס 42',shufersal]]
]);

export function withReviewedAddress(store) {
  const review=addressReviews.get(store.id);
  if(!review || store.status!=='physical' || store.lat!=null || store.lon!=null || store.coordinateSource)return store;
  const [name,sourceCity,sourceAddress,city,address,locationSourceUrl]=review;
  if(store.name!==name || store.city!==sourceCity || store.address!==sourceAddress)return store;
  return {...store,city,address,locationSourceUrl,reviewedAddress:true};
}

const city = 'תל אביב -יפו';
const coordinateSource = 'https://www.openstreetmap.org/copyright';

// Building address points from the saved Tel Aviv street index, 9031f13503.json.
export const reviewedBranches = new Map([
  ...additionalReviewedBranches,
  ['carrefour:carrefour|1|89', {
    city, address:'קרליבך 4', lat:32.06821, lon:34.78338,
    coordinateSource:'https://www.openstreetmap.org/way/1295004426',
    locationSourceUrl:'https://www.tlvmall.com/stores/carrefour'
  }],
  ['cerberus:ramilevi|1|735', {
    city, address:'החשמונאים 100', lat:32.06911, lon:34.78679, coordinateSource,
    locationSourceUrl:'https://easy.co.il/page/26996672'
  }],
  ['cerberus:tivtaam|1|61', {
    city, address:'החשמונאים 91', lat:32.06975, lon:34.78305, coordinateSource,
    locationSourceUrl:'https://www.tivtaam.co.il/retailer/information?loginOrRegister=1&recipe=5528'
  }]
]);

export const reviewedBusinesses = [
  {
    id:'victory-haarbaa-6', chain:'ויקטורי', name:'ויקטורי הארבעה',
    city, address:'הארבעה 6', lat:32.07029, lon:34.78331, coordinateSourceUrl:coordinateSource,
    locationSourceUrl:'https://victory.co.il/branch/סניף-תל-אביב/'
  },
  {
    id:'blue-market-haarbaa-10', name:'בלו מרקט',
    city, address:'הארבעה 10', lat:32.07027, lon:34.78359, coordinateSourceUrl:coordinateSource,
    locationSourceUrl:'https://easy.co.il/page/24345959'
  },
  {
    id:'super-sarona-kalman-magen-3', name:'סופר שרונה',
    city, address:'אלוף קלמן מגן 3', lat:32.07122, lon:34.78652, coordinateSourceUrl:coordinateSource,
    locationSourceUrl:'https://saronamarket.co.il/סופר-שרונה/'
  }
];
