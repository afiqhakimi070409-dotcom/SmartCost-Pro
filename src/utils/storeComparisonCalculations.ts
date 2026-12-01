/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import {
  BahanMentah,
  PurchaseComparisonItem,
  StoreComparisonConfig,
  StoreLocation,
} from "../types";
import { roundToPrecision } from "./financialColors";

export interface AnalyzedComparisonItem {
  item: PurchaseComparisonItem;
  lineCosts: Record<string, number | null>;
  pricedStoreIds: string[];
  minPrice: number | null;
  maxPrice: number | null;
  cheapestStoreIds: string[];
  priciestStoreIds: string[];
  spreadRM: number;
  spreadPct: number;
  status: "single_winner" | "tie" | "single_store_only" | "empty";
  assignedOptimalStoreId: string | null;
}

export interface AnalyzedStoreSummary {
  store: StoreLocation;
  itemsSubtotal: number;
  comparableSubtotal: number;
  transportCost: number;
  totalWithTransport: number;
  comparableTotalWithTransport: number;
  pricedCount: number;
  missingCount: number;
  soleCheapestCount: number;
  cheapestOrTiedCount: number;
  mostExpensiveCount: number;
  rank: number;
  diffFromBestRM: number;
  diffFromBestPct: number;
}

export interface StoreShoppingGroup {
  store: StoreLocation;
  items: {
    item: PurchaseComparisonItem;
    cost: number;
    isTie: boolean;
    savingVsWorstRM: number;
  }[];
  itemsSubtotal: number;
  transportCost: number;
  totalWithTransport: number;
}

export interface StoreComparisonAnalysis {
  itemCount: number;
  comparableItemCount: number;
  tiedItemCount: number;
  incompleteItemCount: number;
  items: AnalyzedComparisonItem[];
  storeSummaries: AnalyzedStoreSummary[];
  bestSingleStore: AnalyzedStoreSummary | null;
  runnerUpStore: AnalyzedStoreSummary | null;
  worstStore: AnalyzedStoreSummary | null;
  singleStoreSavingsVsRunnerUpRM: number;
  singleStoreSavingsVsRunnerUpPct: number;
  singleStoreSavingsVsWorstRM: number;
  singleStoreSavingsVsWorstPct: number;
  optimalItemsTotal: number;
  optimalTransportTotal: number;
  optimalGrandTotal: number;
  splitExtraSavingsOverBestSingleRM: number;
  splitTotalSavingsVsWorstRM: number;
  splitTotalSavingsVsWorstPct: number;
  splitStoresCount: number;
  recommendedStrategy: "single_store" | "split_strategy" | "tie" | "insufficient";
  topPriceGaps: AnalyzedComparisonItem[];
  shoppingGroups: StoreShoppingGroup[];
}

export function createEmptyStoreComparison(): StoreComparisonConfig {
  return {
    pricingMode: "line_total",
    splitTripExtraTransport: 0,
    updatedAt: new Date().toISOString(),
    stores: [
      {
        id: "store-1",
        name: "Store A",
        transportOrDeliveryCost: 0,
      },
      {
        id: "store-2",
        name: "Store B",
        transportOrDeliveryCost: 0,
      },
    ],
    items: [],
  };
}

export function createSampleStoreComparison(): StoreComparisonConfig {
  return {
    pricingMode: "line_total",
    splitTripExtraTransport: 0,
    updatedAt: new Date().toISOString(),
    stores: [
      {
        id: "store-tf",
        name: "TF VALUE MART",
        transportOrDeliveryCost: 0,
      },
      {
        id: "store-fresh",
        name: "FRESH MART",
        transportOrDeliveryCost: 0,
      },
    ],
    items: [
      { id: "sci-1", name: "Bawang putih", quantityLabel: "1kg", multiplier: 1, prices: { "store-tf": 4.99, "store-fresh": 3.00 } },
      { id: "sci-2", name: "Halia", quantityLabel: "1kg", multiplier: 1, prices: { "store-tf": 9.99, "store-fresh": 10.90 } },
      { id: "sci-3", name: "Yee Mee (cap kunci)", quantityLabel: "1 paket", multiplier: 1, prices: { "store-tf": 2.60, "store-fresh": 2.90 } },
      { id: "sci-4", name: "Telur gred B", quantityLabel: "sepapan", multiplier: 1, prices: { "store-tf": 10.00, "store-fresh": 8.40 } },
      { id: "sci-5", name: "Sawi", quantityLabel: "1kg", multiplier: 1, prices: { "store-tf": 2.79, "store-fresh": 3.80 } },
      { id: "sci-6", name: "Garam", quantityLabel: "1kg", multiplier: 1, prices: { "store-tf": 0.70, "store-fresh": 0.70 } },
      { id: "sci-7", name: "Ayam", quantityLabel: "6kg", multiplier: 6, prices: { "store-tf": 6.40, "store-fresh": 10.00 } },
      { id: "sci-8", name: "Cili Kering", quantityLabel: "6kg", multiplier: 6, prices: { "store-tf": 10.00, "store-fresh": 7.35 } },
      { id: "sci-9", name: "Minyak masak (Buruh)", quantityLabel: "5kg", multiplier: 5, prices: { "store-tf": 25.90, "store-fresh": 21.90 } },
      { id: "sci-10", name: "Tepung jagung (cap bintang)", quantityLabel: "3 paket", multiplier: 3, prices: { "store-tf": 1.50, "store-fresh": 1.60 } },
      { id: "sci-11", name: "Cendawan shitake", quantityLabel: "8 paket", multiplier: 8, prices: { "store-tf": 2.49, "store-fresh": 4.99 } },
      { id: "sci-12", name: "Kicap Manis (Jalen)", quantityLabel: "1 l", multiplier: 1, prices: { "store-tf": 14.50, "store-fresh": 14.90 } },
      { id: "sci-13", name: "Sos Tiram (Emas)", quantityLabel: "5kg", multiplier: 5, prices: { "store-tf": 6.50, "store-fresh": 10.90 } },
      { id: "sci-14", name: "Kicap Cair (Emas)", quantityLabel: "3kg", multiplier: 3, prices: { "store-tf": 3.90, "store-fresh": 5.30 } },
      { id: "sci-15", name: "Gas", quantityLabel: "3 tong", multiplier: 3, prices: { "store-tf": 30.00, "store-fresh": 30.00 } },
    ],
  };
}

export function createComparisonFromMaterials(
  materials: BahanMentah[],
  existingStores?: StoreLocation[]
): StoreComparisonConfig {
  const stores: StoreLocation[] =
    existingStores && existingStores.length >= 2
      ? existingStores
      : [
          { id: "store-1", name: "Pembekal / Kedai A", transportOrDeliveryCost: 0 },
          { id: "store-2", name: "Pembekal / Kedai B", transportOrDeliveryCost: 0 },
        ];

  const primaryStoreId = stores[0].id;
  const secondaryStoreId = stores[1]?.id;

  const items: PurchaseComparisonItem[] = materials.map((m, idx) => {
    const qty = m.sebenarKuantitiJumlah > 0 ? m.sebenarKuantitiJumlah : Math.max(1, m.stdKuantitiPerUnit || 1);
    const stdUnitPrice = roundToPrecision(m.stdHargaPerUnit || 0, 4);
    const actUnitPrice = roundToPrecision(m.sebenarHargaPerUnit || m.stdHargaPerUnit || 0, 4);
    const prices: Record<string, number | null> = {};
    stores.forEach((s) => {
      if (s.id === primaryStoreId) prices[s.id] = stdUnitPrice;
      else if (s.id === secondaryStoreId) prices[s.id] = actUnitPrice;
      else prices[s.id] = null;
    });

    return {
      id: `mat-${m.id}-${idx}`,
      name: m.nama,
      quantityLabel: `${qty} ${m.unit || "unit"}`,
      multiplier: qty,
      prices,
      linkedMaterialId: m.id,
    };
  });

  return {
    stores,
    items,
    pricingMode: "unit_times_qty",
    splitTripExtraTransport: 0,
    updatedAt: new Date().toISOString(),
  };
}

const EPSILON = 0.00001;

export function calculateStoreComparisonAnalysis(
  config: StoreComparisonConfig
): StoreComparisonAnalysis {
  const stores = config.stores || [];
  const items = config.items || [];
  const pricingMode = config.pricingMode || "line_total";

  // Pass 1: Compute line costs and per-item min/max/spread
  const rawAnalyzedItems = items.map((item) => {
    const lineCosts: Record<string, number | null> = {};
    const pricedStoreIds: string[] = [];
    let minPrice: number | null = null;
    let maxPrice: number | null = null;

    for (const store of stores) {
      const rawVal = item.prices[store.id];
      if (rawVal === null || rawVal === undefined || Number.isNaN(Number(rawVal)) || Number(rawVal) < 0) {
        lineCosts[store.id] = null;
      } else {
        const mult = pricingMode === "unit_times_qty" ? Math.max(0.0001, Number(item.multiplier) || 1) : 1;
        const cost = roundToPrecision(Number(rawVal) * mult, 4);
        lineCosts[store.id] = cost;
        pricedStoreIds.push(store.id);
        if (minPrice === null || cost < minPrice) minPrice = cost;
        if (maxPrice === null || cost > maxPrice) maxPrice = cost;
      }
    }

    const cheapestStoreIds: string[] = [];
    const priciestStoreIds: string[] = [];
    if (minPrice !== null && maxPrice !== null) {
      for (const sid of pricedStoreIds) {
        const c = lineCosts[sid]!;
        if (Math.abs(c - minPrice) <= EPSILON) cheapestStoreIds.push(sid);
        if (Math.abs(c - maxPrice) <= EPSILON) priciestStoreIds.push(sid);
      }
    }

    const spreadRM =
      minPrice !== null && maxPrice !== null ? Math.max(0, roundToPrecision(maxPrice - minPrice, 4)) : 0;
    const spreadPct =
      maxPrice !== null && maxPrice > 0 && spreadRM > EPSILON
        ? roundToPrecision((spreadRM / maxPrice) * 100, 1)
        : 0;

    let status: AnalyzedComparisonItem["status"] = "empty";
    if (pricedStoreIds.length === 0) {
      status = "empty";
    } else if (pricedStoreIds.length === 1) {
      status = "single_store_only";
    } else if (spreadRM <= EPSILON || cheapestStoreIds.length === pricedStoreIds.length) {
      status = "tie";
    } else {
      status = "single_winner";
    }

    return {
      item,
      lineCosts,
      pricedStoreIds,
      minPrice,
      maxPrice,
      cheapestStoreIds,
      priciestStoreIds,
      spreadRM,
      spreadPct,
      status,
    };
  });

  const comparableItems = rawAnalyzedItems.filter(
    (row) => stores.length > 0 && row.pricedStoreIds.length === stores.length
  );

  // Pass 2: Store totals & win counts
  const rawStoreSummaries: AnalyzedStoreSummary[] = stores.map((store) => {
    let itemsSubtotal = 0;
    let comparableSubtotal = 0;
    let pricedCount = 0;
    let missingCount = 0;
    let soleCheapestCount = 0;
    let cheapestOrTiedCount = 0;
    let mostExpensiveCount = 0;

    for (const row of rawAnalyzedItems) {
      const cost = row.lineCosts[store.id];
      if (cost === null) {
        missingCount += 1;
      } else {
        pricedCount += 1;
        itemsSubtotal += cost;

        const isAllComparable = row.pricedStoreIds.length === stores.length;
        if (isAllComparable) {
          comparableSubtotal += cost;
        }

        if (row.pricedStoreIds.length >= 2 && row.cheapestStoreIds.includes(store.id)) {
          cheapestOrTiedCount += 1;
          if (row.cheapestStoreIds.length === 1) {
            soleCheapestCount += 1;
          }
        }
        if (
          row.pricedStoreIds.length >= 2 &&
          row.spreadRM > EPSILON &&
          row.priciestStoreIds.includes(store.id)
        ) {
          mostExpensiveCount += 1;
        }
      }
    }

    const transportCost = Math.max(0, roundToPrecision(Number(store.transportOrDeliveryCost) || 0, 4));
    itemsSubtotal = roundToPrecision(itemsSubtotal, 4);
    comparableSubtotal = roundToPrecision(comparableSubtotal, 4);
    const totalWithTransport = roundToPrecision(itemsSubtotal + transportCost, 4);
    const comparableTotalWithTransport = roundToPrecision(comparableSubtotal + transportCost, 4);

    return {
      store,
      itemsSubtotal,
      comparableSubtotal,
      transportCost,
      totalWithTransport,
      comparableTotalWithTransport,
      pricedCount,
      missingCount,
      soleCheapestCount,
      cheapestOrTiedCount,
      mostExpensiveCount,
      rank: 1,
      diffFromBestRM: 0,
      diffFromBestPct: 0,
    };
  });

  // Sort stores: stores with priced items first, preferring fewest missing items, then lowest totalWithTransport
  const sortedStores = [...rawStoreSummaries].sort((a, b) => {
    if (a.pricedCount === 0 && b.pricedCount > 0) return 1;
    if (b.pricedCount === 0 && a.pricedCount > 0) return -1;
    if (a.missingCount !== b.missingCount) return a.missingCount - b.missingCount;
    return a.totalWithTransport - b.totalWithTransport;
  });

  const bestSingleStore = sortedStores.find((s) => s.pricedCount > 0) || null;
  const pricedStoresRanked = sortedStores.filter((s) => s.pricedCount > 0);
  const runnerUpStore = pricedStoresRanked.length >= 2 ? pricedStoresRanked[1] : null;
  const worstStore = pricedStoresRanked.length >= 2 ? pricedStoresRanked[pricedStoresRanked.length - 1] : null;

  const storeRankMap = new Map<string, number>();
  sortedStores.forEach((s, idx) => storeRankMap.set(s.store.id, idx + 1));

  const storeSummaries = rawStoreSummaries.map((s) => {
    const rank = storeRankMap.get(s.store.id) || 1;
    const diffFromBestRM = bestSingleStore
      ? roundToPrecision(s.totalWithTransport - bestSingleStore.totalWithTransport, 4)
      : 0;
    const diffFromBestPct =
      bestSingleStore && bestSingleStore.totalWithTransport > 0 && diffFromBestRM > 0
        ? roundToPrecision((diffFromBestRM / bestSingleStore.totalWithTransport) * 100, 2)
        : 0;
    return {
      ...s,
      rank,
      diffFromBestRM,
      diffFromBestPct,
    };
  });

  // Re-fetch enriched best/runnerUp/worst
  const enrichedSorted = [...storeSummaries].sort((a, b) => a.rank - b.rank);
  const enrichedBest = enrichedSorted.find((s) => s.pricedCount > 0) || null;
  const enrichedPriced = enrichedSorted.filter((s) => s.pricedCount > 0);
  const enrichedRunnerUp = enrichedPriced.length >= 2 ? enrichedPriced[1] : null;
  const enrichedWorst = enrichedPriced.length >= 2 ? enrichedPriced[enrichedPriced.length - 1] : null;

  // Pass 3: Assign optimal store for each item (prefer overall best store on ties so we minimize unnecessary trips)
  const itemsWithAssignment: AnalyzedComparisonItem[] = rawAnalyzedItems.map((row) => {
    let assignedOptimalStoreId: string | null = null;
    if (row.cheapestStoreIds.length === 1) {
      assignedOptimalStoreId = row.cheapestStoreIds[0];
    } else if (row.cheapestStoreIds.length > 1) {
      if (enrichedBest && row.cheapestStoreIds.includes(enrichedBest.store.id)) {
        assignedOptimalStoreId = enrichedBest.store.id;
      } else {
        assignedOptimalStoreId = row.cheapestStoreIds[0];
      }
    }
    return {
      ...row,
      assignedOptimalStoreId,
    };
  });

  // Group shopping list by store
  const groupMap = new Map<string, StoreShoppingGroup>();
  for (const s of stores) {
    groupMap.set(s.id, {
      store: s,
      items: [],
      itemsSubtotal: 0,
      transportCost: Math.max(0, Number(s.transportOrDeliveryCost) || 0),
      totalWithTransport: 0,
    });
  }

  let optimalItemsTotal = 0;
  for (const row of itemsWithAssignment) {
    if (row.assignedOptimalStoreId && row.minPrice !== null) {
      optimalItemsTotal += row.minPrice;
      const grp = groupMap.get(row.assignedOptimalStoreId);
      if (grp) {
        grp.items.push({
          item: row.item,
          cost: roundToPrecision(row.minPrice, 4),
          isTie: row.status === "tie",
          savingVsWorstRM: row.spreadRM,
        });
        grp.itemsSubtotal = roundToPrecision(grp.itemsSubtotal + row.minPrice, 4);
      }
    }
  }
  optimalItemsTotal = roundToPrecision(optimalItemsTotal, 4);

  const shoppingGroups = Array.from(groupMap.values())
    .filter((g) => g.items.length > 0)
    .map((g) => ({
      ...g,
      totalWithTransport: roundToPrecision(g.itemsSubtotal + g.transportCost, 4),
    }))
    .sort((a, b) => b.items.length - a.items.length);

  const splitStoresCount = shoppingGroups.length;
  const splitExtraTripTransport =
    splitStoresCount > 1 ? Math.max(0, roundToPrecision(Number(config.splitTripExtraTransport) || 0, 4)) : 0;
  const storesUsedTransportSum = shoppingGroups.reduce((acc, g) => acc + g.transportCost, 0);
  const optimalTransportTotal = roundToPrecision(storesUsedTransportSum + splitExtraTripTransport, 4);
  const optimalGrandTotal = roundToPrecision(optimalItemsTotal + optimalTransportTotal, 4);

  const singleStoreSavingsVsRunnerUpRM =
    enrichedBest && enrichedRunnerUp
      ? Math.max(0, roundToPrecision(enrichedRunnerUp.totalWithTransport - enrichedBest.totalWithTransport, 4))
      : 0;
  const singleStoreSavingsVsRunnerUpPct =
    enrichedRunnerUp && enrichedRunnerUp.totalWithTransport > 0 && singleStoreSavingsVsRunnerUpRM > 0
      ? roundToPrecision((singleStoreSavingsVsRunnerUpRM / enrichedRunnerUp.totalWithTransport) * 100, 2)
      : 0;

  const singleStoreSavingsVsWorstRM =
    enrichedBest && enrichedWorst
      ? Math.max(0, roundToPrecision(enrichedWorst.totalWithTransport - enrichedBest.totalWithTransport, 4))
      : 0;
  const singleStoreSavingsVsWorstPct =
    enrichedWorst && enrichedWorst.totalWithTransport > 0 && singleStoreSavingsVsWorstRM > 0
      ? roundToPrecision((singleStoreSavingsVsWorstRM / enrichedWorst.totalWithTransport) * 100, 2)
      : 0;

  const splitExtraSavingsOverBestSingleRM = enrichedBest
    ? roundToPrecision(enrichedBest.totalWithTransport - optimalGrandTotal, 4)
    : 0;

  const splitTotalSavingsVsWorstRM = enrichedWorst
    ? roundToPrecision(enrichedWorst.totalWithTransport - optimalGrandTotal, 4)
    : 0;
  const splitTotalSavingsVsWorstPct =
    enrichedWorst && enrichedWorst.totalWithTransport > 0 && splitTotalSavingsVsWorstRM > 0
      ? roundToPrecision((splitTotalSavingsVsWorstRM / enrichedWorst.totalWithTransport) * 100, 2)
      : 0;

  const splitWorthwhileThreshold = Math.min(
    0.5,
    Math.max(0.005, roundToPrecision((enrichedBest?.totalWithTransport || 0) * 0.02, 4))
  );

  let recommendedStrategy: StoreComparisonAnalysis["recommendedStrategy"] = "insufficient";
  if (!enrichedBest || itemsWithAssignment.every((i) => i.pricedStoreIds.length < 2)) {
    recommendedStrategy = "insufficient";
  } else if (
    enrichedRunnerUp &&
    Math.abs(enrichedBest.totalWithTransport - enrichedRunnerUp.totalWithTransport) <= EPSILON &&
    splitExtraSavingsOverBestSingleRM <= EPSILON
  ) {
    recommendedStrategy = "tie";
  } else if (splitStoresCount > 1 && splitExtraSavingsOverBestSingleRM > splitWorthwhileThreshold) {
    recommendedStrategy = "split_strategy";
  } else {
    recommendedStrategy = "single_store";
  }

  const topPriceGaps = [...itemsWithAssignment]
    .filter((row) => row.spreadRM > EPSILON)
    .sort((a, b) => b.spreadRM - a.spreadRM)
    .slice(0, 6);

  return {
    itemCount: items.length,
    comparableItemCount: comparableItems.length,
    tiedItemCount: itemsWithAssignment.filter((i) => i.status === "tie").length,
    incompleteItemCount: itemsWithAssignment.filter(
      (i) => i.pricedStoreIds.length > 0 && i.pricedStoreIds.length < stores.length
    ).length,
    items: itemsWithAssignment,
    storeSummaries,
    bestSingleStore: enrichedBest,
    runnerUpStore: enrichedRunnerUp,
    worstStore: enrichedWorst,
    singleStoreSavingsVsRunnerUpRM,
    singleStoreSavingsVsRunnerUpPct,
    singleStoreSavingsVsWorstRM,
    singleStoreSavingsVsWorstPct,
    optimalItemsTotal,
    optimalTransportTotal,
    optimalGrandTotal,
    splitExtraSavingsOverBestSingleRM,
    splitTotalSavingsVsWorstRM,
    splitTotalSavingsVsWorstPct,
    splitStoresCount,
    recommendedStrategy,
    topPriceGaps,
    shoppingGroups,
  };
}
