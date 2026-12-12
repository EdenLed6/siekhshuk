import {additionalReviewedBranches} from './reviewed-branch-location-data.mjs';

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
