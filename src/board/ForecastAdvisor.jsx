import { useEffect, useMemo, useState } from "react";
import { DEFAULT_SITE_CONFIG, forecastInventory } from "../logic/forecast.js";

const STORAGE_KEY = "cargosync:forecast:v1";

function loadConfigs() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return {};
    const raw = window.localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
}

export function ForecastAdvisor({ rows, nowMs, userRole, onPrefillRestock }) {
  const [siteConfigs, setSiteConfigs] = useState(() => loadConfigs());
  const [open, setOpen] = useState(true);

  useEffect(() => {
    try {
      if (typeof window !== "undefined" && window.localStorage) {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(siteConfigs));
      }
    } catch {
      // Ignore storage errors.
    }
  }, [siteConfigs]);

  const forecasts = useMemo(
    () => forecastInventory(rows, siteConfigs, nowMs),
    [rows, siteConfigs, nowMs],
  );

  const counts = useMemo(() => {
    const c = { CRITICAL: 0, LOW: 0, HEALTHY: 0 };
    for (const item of forecasts) c[item.risk] = (c[item.risk] ?? 0) + 1;
    return c;
  }, [forecasts]);

  function updateSiteField(siteKey, field, rawValue) {
    const num = Number(rawValue);
    setSiteConfigs((prev) => ({
      ...prev,
      [siteKey]: {
        ...DEFAULT_SITE_CONFIG,
        ...(prev[siteKey] ?? {}),
        [field]: Number.isFinite(num) ? num : 0,
      },
    }));
  }

  return (
    <section className="panel forecast-panel" aria-labelledby="forecast-title">
      <div className="forecast-head">
        <div className="forecast-title-wrap">
          <h2 id="forecast-title">Shortage &amp; restock advisor</h2>
          <span className="cp-badge">CP2</span>
        </div>
        <div className="forecast-head-right">
          <div className="forecast-pills">
            {counts.CRITICAL > 0 ? (
              <span className="risk-pill risk-CRITICAL">{counts.CRITICAL} critical</span>
            ) : null}
            {counts.LOW > 0 ? (
              <span className="risk-pill risk-LOW">{counts.LOW} low</span>
            ) : null}
            {counts.HEALTHY > 0 ? (
              <span className="risk-pill risk-HEALTHY">{counts.HEALTHY} healthy</span>
            ) : null}
          </div>
          <button
            type="button"
            className="map-tab"
            aria-expanded={open}
            onClick={() => setOpen((prev) => !prev)}
          >
            {open ? "Collapse" : "Expand"}
          </button>
        </div>
      </div>

      {open ? (
        forecasts.length === 0 ? (
          <p className="empty-note">
            Create or load shipments to forecast destination stock coverage and restock needs.
          </p>
        ) : (
          <div className="forecast-grid">
            {forecasts.map((item) => (
              <article key={item.key} className={`forecast-card risk-border-${item.risk}`}>
                <div className="forecast-card-top">
                  <div>
                    <h3 className="forecast-site">{item.site}</h3>
                    <span className="forecast-meta">
                      {item.shipmentCount} {item.shipmentCount === 1 ? "load" : "loads"}
                    </span>
                  </div>
                  <span className={`risk-pill risk-${item.risk}`}>{item.risk}</span>
                </div>

                <dl className="forecast-metrics">
                  <div>
                    <dt>Confirmed</dt>
                    <dd>{item.onHandCartons}</dd>
                  </div>
                  <div>
                    <dt>Inbound</dt>
                    <dd>{item.inboundCartons}</dd>
                  </div>
                  <div>
                    <dt>At risk</dt>
                    <dd className={item.atRiskCartons > 0 ? "is-danger" : ""}>{item.atRiskCartons}</dd>
                  </div>
                  <div>
                    <dt>Cover</dt>
                    <dd>
                      {item.daysOfCover !== null ? `${item.daysOfCover}d` : "—"}
                    </dd>
                  </div>
                </dl>

                <div className="forecast-inputs">
                  <label>
                    Burn / day
                    <input
                      type="number"
                      min="0"
                      max="100000"
                      step="10"
                      value={item.dailyDemandCartons}
                      onChange={(e) => updateSiteField(item.key, "dailyDemandCartons", e.target.value)}
                    />
                  </label>
                  <label>
                    Target days
                    <input
                      type="number"
                      min="1"
                      max="30"
                      step="1"
                      value={item.targetDays}
                      onChange={(e) => updateSiteField(item.key, "targetDays", e.target.value)}
                    />
                  </label>
                </div>

                {item.recommendation ? (
                  <div className="forecast-rec">
                    <p className="forecast-rec-reason">{item.recommendation.reason}</p>
                    <p className="forecast-rec-action">
                      Recommend <strong>{item.recommendation.palletCount} pallets</strong> ×{" "}
                      <strong>{item.recommendation.cartonsPerPallet} cartons</strong> ({item.recommendation.totalCartons} cartons) from{" "}
                      <strong>{item.recommendation.origin}</strong> → <strong>{item.recommendation.destination}</strong>
                    </p>
                    {userRole === "ops" && typeof onPrefillRestock === "function" ? (
                      <button
                        type="button"
                        className="btn-prefill"
                        onClick={() => onPrefillRestock(item.recommendation)}
                      >
                        Pre-fill restock load
                      </button>
                    ) : null}
                  </div>
                ) : (
                  <p className="forecast-ok">
                    Projected {item.projectedCartons} cartons meets {item.targetDays}-day target ({item.targetCartons}).
                  </p>
                )}
              </article>
            ))}
          </div>
        )
      ) : null}
    </section>
  );
}
