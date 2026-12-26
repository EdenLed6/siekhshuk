import {distanceKm,validItems} from './compare.mjs';

function candidates(stores, items) {
  const seen = new Set();
  const result = [];
  for (const store of stores) {
    if (!store?.id || seen.has(store.id) || store.channel === 'online') continue;
    const prices = items.map(([id, quantity]) => {
      const price = Object.hasOwn(store.prices || {}, id) ? store.prices[id] : null;
      return Number.isSafeInteger(price) && price > 0 && Number.isSafeInteger(price * quantity)
        ? price : Infinity;
    });
    if (prices.every(price => price === Infinity)) continue;
    seen.add(store.id);
    result.push({store, prices});
  }
  return result.sort((a,b) => String(a.store.id).localeCompare(String(b.store.id)));
}

// With linear per-unit prices the cheapest choice for each SKU is independent.
// If all units would go to one branch, the least expensive single-unit transfer
// is the optimal way to put a real purchase in both branches.
function pairCost(left, right, quantities, ceiling) {
  let total = 0, leftUsed = false, rightUsed = false, transfer = Infinity;
  for (let i = 0; i < quantities.length; i++) {
    const a = left[i], b = right[i];
    const cheapest = Math.min(a, b);
    if (!Number.isFinite(cheapest)) return Infinity;
    total += cheapest * quantities[i];
    if (total > ceiling) return Infinity;
    if (a <= b) leftUsed = true;
    else rightUsed = true;
    transfer = Math.min(transfer, Math.abs(a - b));
  }
  if (!leftUsed || !rightUsed) total += transfer;
  return Number.isSafeInteger(total) ? total : Infinity;
}

function planStops(pair, items) {
  const assignments = pair.map(() => items.map(() => 0));
  let transferIndex = -1, transferCost = Infinity;
  for (const [i,[,quantity]] of items.entries()) {
    const a = pair[0].prices[i], b = pair[1].prices[i];
    assignments[a <= b ? 0 : 1][i] = quantity;
    if (Math.abs(a-b) < transferCost) {
      transferCost = Math.abs(a-b);
      transferIndex = i;
    }
  }
  const empty = assignments.findIndex(lines => lines.every(q => q === 0));
  if (empty !== -1) {
    assignments[1-empty][transferIndex]--;
    assignments[empty][transferIndex]++;
  }
  return pair.map(({store, prices}, side) => {
    const lines = [];
    let subtotalAgorot = 0;
    for (const [i,[id]] of items.entries()) {
      const quantity = assignments[side][i];
      if (!quantity) continue;
      const lineAgorot = prices[i] * quantity;
      subtotalAgorot += lineAgorot;
      lines.push({id, quantity, unitAgorot:prices[i], lineAgorot});
    }
    return {store, lines, subtotalAgorot};
  });
}

function* search(stores, basket, maxDistanceKm) {
  const nearby = maxDistanceKm !== undefined;
  if (nearby && (!Number.isFinite(maxDistanceKm) || maxDistanceKm <= 0)) return null;
  const items = validItems(basket);
  const quantities = items.map(([,quantity]) => quantity);
  if (quantities.reduce((sum,n) => sum+n,0) < 2) return null;
  const branches = candidates(stores,items);
  let best = Infinity, bestPair, tieCount = 0;
  for (let i = 0; i < branches.length; i++) {
    const first = branches[i];
    for (let j = i+1; j < branches.length; j++) {
      const second = branches[j];
      // Invalid or missing coordinates yield Infinity. Never round before filtering.
      if (nearby && distanceKm(first.store, second.store) > maxDistanceKm) continue;
      const cost = pairCost(first.prices, second.prices, quantities, best);
      if (!Number.isFinite(cost)) continue;
      if (cost < best) {
        best = cost;
        bestPair = [first, second];
        tieCount = 1;
      } else if (cost === best) tieCount++;
    }
    yield;
  }
  return bestPair ? {totalAgorot:best, tieCount, stops:planStops(bestPair,items)} : null;
}

export function bestTwoStores(stores, basket, maxDistanceKm) {
  const searcher = search(stores,basket,maxDistanceKm);
  let next = searcher.next();
  while (!next.done) next = searcher.next();
  return next.value;
}

export async function bestTwoStoresAsync(stores, basket, signal, maxDistanceKm) {
  const searcher = search(stores,basket,maxDistanceKm);
  let deadline = performance.now() + 12;
  while (!signal.aborted) {
    const next = searcher.next();
    if (next.done) return next.value;
    if (performance.now() >= deadline) {
      await new Promise(resolve => setTimeout(resolve,0));
      deadline = performance.now() + 12;
    }
  }
  return null;
}
