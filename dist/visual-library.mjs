import {reviewedPacks,formKeys} from './pack-library.mjs';

// Never use a provider URL or untrusted catalog field as a resource name.
const renders=new Set('milk milk-free milk-low plant yogurt cheese butter eggs ice bread pastry cookie chocolate candy chips cereal coffee tea wine beer spirit soda juice water sauce oil spice spread can pasta grain flour nuts frozen fish chicken meat deli greens berry mushroom root tomato cucumber apple banana orange blueberry shampoo soap cream perfume makeup dental hygiene razor cleaner laundry paper pan cup plate bag towel sponge diaper baby pet sock shirt toy pen battery cable box pot glass knife bowl tissue cosmetics mascara nail-polish toothpaste baby-care pacifier pads hair-care skincare stationery cookware cutlery cleaning sweets pantry-pack body-care'.split(' '));
const photos=new Set('fresh-blueberry fresh-apple fresh-avocado fresh-broccoli fresh-zucchini'.split(' '));

for(const [, , , ,key] of reviewedPacks)renders.add(key);
for(const key of formKeys)renders.add(key);

export function visualKind(key){
  return photos.has(key)?'photo':renders.has(key)?'render':'';
}
export const visualKeys=Object.freeze([...renders,...photos]);
