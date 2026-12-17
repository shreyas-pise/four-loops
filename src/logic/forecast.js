import { getSummary } from "./derive.js";

export const DEFAULT_SITE_CONFIG = {
  dailyDemandCartons: 150,
  targetDays: 3,
  onHandAdjustment: 0,
};

export function normalizeForecastSite(site) {
  return typeof site === "string" ? site.trim().toLowerCase().replace(/\s+/g, " ") : "";
}

function clampDemand(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 0 ? Math.min(100000, Math.round(num)) : DEFAULT_SITE_CONFIG.dailyDemandCartons;
}

function clampTargetDays(value) {
  const num = Number(value);
  return Number.isFinite(num) && num >= 1 ? Math.min(30, Math.round(num)) : DEFAULT_SITE_CONFIG.targetDays;
}

function clampAdjustment(value) {
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num) : 0;
}

function pickBestOrigin(destination, originCounts) {
  const destNorm = normalizeForecastSite(destination);
  let bestOrigin = null;
  let bestCount = -1;
  for (const [origin, count] of originCounts.entries()) {
    if (normalizeForecastSite(origin) !== destNorm && count > bestCount) {
      bestOrigin = origin;
      bestCount = count;
    }
  }
  if (bestOrigin) return bestOrigin;
  return destNorm === "scranton" ? "Albany" : "Scranton";
}

/**
 * Aggregates live shipments per destination site to predict carton shortages
 * and generate actionable restock load recommendations.
 */
export function forecastInventory(rows = [], siteConfigs = {}, nowMs = Date.now()) {
  const bySite = new Map();

  for (const row of Array.isArray(rows) ? rows : []) {
    const shipment = row?.shipment;
    if (!shipment || typeof shipment.destination !== "string" || !shipment.destination.trim()) continue;

    let summary;
    try {
      summary = getSummary(shipment, Array.isArray(row.events) ? row.events : [], nowMs);
    } catch {
      continue;
    }

    const destName = shipment.destination.trim();
    const key = normalizeForecastSite(destName);
    if (!bySite.has(key)) {
      bySite.set(key, {
        key,
        site: destName,
        shipmentCount: 0,
        confirmedCartons: 0,
        inboundCartons: 0,
        atRiskCartons: 0,
        overdueLoads: 0,
        originCounts: new Map(),
        cartonsPerPalletSamples: [],
      });
    }

    const entry = bySite.get(key);
    entry.shipmentCount += 1;
    entry.confirmedCartons += summary.confirmedCartons;

    if (summary.status !== "DELIVERED") {
      if (summary.overdue) {
        entry.atRiskCartons += summary.openCartons;
        entry.overdueLoads += 1;
      } else {
        entry.inboundCartons += summary.openCartons;
      }
    }

    if (typeof shipment.origin === "string" && shipment.origin.trim()) {
      const orig = shipment.origin.trim();
      entry.originCounts.set(orig, (entry.originCounts.get(orig) ?? 0) + 1);
    }
    if (Number.isInteger(shipment.cartonsPerPallet) && shipment.cartonsPerPallet >= 1) {
      entry.cartonsPerPalletSamples.push(shipment.cartonsPerPallet);
    }
  }

  const forecasts = [];
  for (const entry of bySite.values()) {
    const rawCfg = siteConfigs?.[entry.key] ?? {};
    const dailyDemandCartons = clampDemand(rawCfg.dailyDemandCartons);
    const targetDays = clampTargetDays(rawCfg.targetDays);
    const onHandAdjustment = clampAdjustment(rawCfg.onHandAdjustment);

    const onHandCartons = Math.max(0, entry.confirmedCartons + onHandAdjustment);
    const projectedCartons = onHandCartons + entry.inboundCartons;
    const targetCartons = dailyDemandCartons * targetDays;
    const shortfallCartons = Math.max(0, targetCartons - projectedCartons);

    const daysOfCover =
      dailyDemandCartons > 0 ? Number((onHandCartons / dailyDemandCartons).toFixed(1)) : null;
    const projectedDaysOfCover =
      dailyDemandCartons > 0 ? Number((projectedCartons / dailyDemandCartons).toFixed(1)) : null;

    let risk = "HEALTHY";
    if (
      (dailyDemandCartons > 0 && daysOfCover !== null && daysOfCover < 1) ||
      (shortfallCartons > 0 && entry.atRiskCartons > 0) ||
      (onHandCartons === 0 && entry.inboundCartons === 0 && dailyDemandCartons > 0)
    ) {
      risk = "CRITICAL";
    } else if (shortfallCartons > 0 || entry.atRiskCartons > 0) {
      risk = "LOW";
    }

    const avgCartonsPerPallet =
      entry.cartonsPerPalletSamples.length > 0
        ? Math.round(
            entry.cartonsPerPalletSamples.reduce((sum, v) => sum + v, 0) /
              entry.cartonsPerPalletSamples.length,
          )
        : 100;
    const cartonsPerPallet = Math.max(1, Math.min(10000, avgCartonsPerPallet));

    const neededCartons = Math.max(shortfallCartons, entry.atRiskCartons);
    let recommendation = null;
    if (neededCartons > 0) {
      const origin = pickBestOrigin(entry.site, entry.originCounts);
      const palletCount = Math.min(20, Math.max(1, Math.ceil(neededCartons / cartonsPerPallet)));
      const totalCartons = palletCount * cartonsPerPallet;
      const reason =
        shortfallCartons > 0 && entry.atRiskCartons > 0
          ? `${shortfallCartons} cartons below ${targetDays}-day buffer and ${entry.atRiskCartons} cartons delayed.`
          : shortfallCartons > 0
            ? `${shortfallCartons} cartons below ${targetDays}-day target buffer (${targetCartons} cartons).`
            : `${entry.atRiskCartons} inbound cartons are overdue and at risk.`;

      recommendation = {
        origin,
        destination: entry.site,
        palletCount,
        cartonsPerPallet,
        totalCartons,
        reason,
      };
    }

    forecasts.push({
      key: entry.key,
      site: entry.site,
      shipmentCount: entry.shipmentCount,
      confirmedCartons: entry.confirmedCartons,
      onHandCartons,
      inboundCartons: entry.inboundCartons,
      atRiskCartons: entry.atRiskCartons,
      overdueLoads: entry.overdueLoads,
      projectedCartons,
      dailyDemandCartons,
      targetDays,
      onHandAdjustment,
      targetCartons,
      shortfallCartons,
      daysOfCover,
      projectedDaysOfCover,
      risk,
      recommendation,
    });
  }

  const rank = { CRITICAL: 0, LOW: 1, HEALTHY: 2 };
  forecasts.sort((a, b) => {
    if (rank[a.risk] !== rank[b.risk]) return rank[a.risk] - rank[b.risk];
    if (b.shortfallCartons !== a.shortfallCartons) return b.shortfallCartons - a.shortfallCartons;
    return a.site.localeCompare(b.site);
  });

  return forecasts;
}
