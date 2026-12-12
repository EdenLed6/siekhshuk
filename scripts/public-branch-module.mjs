import {createHash} from 'node:crypto';
import {additionalReviewedBranches,reviewedDuplicateBranches} from '../dist/reviewed-branch-location-data.mjs';

export const branchModulePath='/reviewed-branch-location-data.mjs';

// These four map links encode an existing point or a published Plus Code.
// A change to any field, including the independent evidence URL, requires review.
const navigationOnly=new Map([
  ['cerberus:stop_market|1|15','c396db98ecbc369bafa1e96054a84815765a413792489f81cbf25eac538012a9'],
  ['laib:mshuk|1|78','f182e145529463e24a3a2b86dd0fdbee0a74c07b34bb779cd33fe0c0b8aa78f1'],
  ['bina:kingstore|0|5','4201a123b1f43050a66bb649d2e1fe2424ff8946098eca2e7b8868b54ee6b5bf'],
  ['bina:kingstore|0|338','b40bb3848bfe61afa7fd5b1ce30b36555bea68d06b2ae45e027c5743e9efa220']
]);

export function canPublishPoint(id,point){
  const source=new URL(point.coordinateSource);
  const google=/(^|\.)(google\.[a-z.]+|goo\.gl|googleapis\.com|g\.co)\.?$/.test(source.hostname);
  if(!google)return true;
  return navigationOnly.get(id)===createHash('sha256').update(JSON.stringify([id,point])).digest('hex');
}

export function publicBranchModule(){
  const pins=additionalReviewedBranches.filter(([id,point])=>canPublishPoint(id,point));
  return 'export const additionalReviewedBranches = '+JSON.stringify(pins)+';\n'+
    'export const reviewedDuplicateBranches = new Map('+JSON.stringify([...reviewedDuplicateBranches])+');\n';
}
