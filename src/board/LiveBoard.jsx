import { useEffect, useState } from "react";
import { ShipmentActions, getSummary } from "./contracts.js";
import { ForecastAdvisor } from "./ForecastAdvisor.jsx";
import { RouteMap } from "./RouteMap.jsx";
import {
  buildTimeline,
  confirmedLine,
  errorText,
  formatWhen,
  palletLabel,
  palletNumbers,
  quantityText,
  summaryOf,
  tileState,
  visibleRows,
} from "./present.js";

const TILE_CAP = 200;

function liveLabel({ loading, stale, error }) {
  if (error) return "Not live — the shipment feed reported an error";
  if (stale) return "Not live — this snapshot is stale";
  if (loading) return "Not live — loading shipments";
  return "Live";
}

function StatusBadge({ status }) {
  return (
    <span className={`status status-${status}`}>
      <span className="status-dot" aria-hidden="true" />
      {status.replace(/_/g, " ")}
    </span>
  );
}

export function LiveBoard({ user, useShipments, logout, sessionError }) {
  const snapshot = useShipments();
  const rows = snapshot?.rows;
  const loading = Boolean(snapshot?.loading);
  const stale = Boolean(snapshot?.stale);
  const feedError = errorText(snapshot?.error);
  const [selectedId, setSelectedId] = useState(null);
  const [selectNote, setSelectNote] = useState(null);
  const [restockDraft, setRestockDraft] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (typeof getSummary !== "function") return undefined;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const parsed = visibleRows(rows);
  const rowsWithSummary = parsed.visible.map((row) => {
    const derived = summaryOf(getSummary, row.shipment, row.events, nowMs);
    return {
      shipment: row.shipment,
      events: Array.isArray(row.events) ? row.events : [],
      summary: derived.summary,
      summaryError: derived.error,
    };
  });
  const selectedRow = rowsWithSummary.find((row) => row.shipment.id === selectedId) ?? null;
  const selectedShipment = selectedRow?.shipment ?? null;
  const selectedEvents = selectedRow?.events ?? [];
  const selectedSummary = {
    summary: selectedRow?.summary ?? null,
    error: selectedRow?.summaryError ?? null,
  };
  const connection = liveLabel({ loading, stale, error: feedError });
  const isLive = connection === "Live";
  const bannerState = feedError ? "error" : isLive ? "live" : "stale";

  function onCreated(id) {
    if (typeof id !== "string" || id.trim() === "") {
      setSelectNote("A shipment was created without a string id, so nothing was selected.");
      return;
    }
    setSelectNote(null);
    setSelectedId(id);
  }

  return (
    <div className="shell">
      <header className="top">
        <div className="top-brand">
          <span className="brand-mark" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
              <path d="m3.3 7 8.7 5 8.7-5" />
              <path d="M12 22V12" />
            </svg>
          </span>
          <div>
            <p className="eyebrow">CargoSync</p>
            <h1>Live board</h1>
          </div>
        </div>
        <div className="top-actions">
          <div className="user-pill">
            <span className={`role role-${user.role}`}>{user.role}</span>
            {user.uid ? <span className="uid" title={user.uid}>{user.uid}</span> : null}
          </div>
          <button type="button" className="btn-secondary" onClick={() => logout()}>Log out</button>
        </div>
      </header>

      <p className={`banner ${bannerState}`} role="status">
        <span className="live-indicator" aria-hidden="true" />
        <span>{connection}</span>
        <span className="banner-count">
          {parsed.visible.length} {parsed.visible.length === 1 ? "load" : "loads"}
        </span>
      </p>
      {sessionError ? <p role="alert">{sessionError}</p> : null}
      {feedError ? <p role="alert">{feedError}</p> : null}
      {selectNote ? <p role="status">{selectNote}</p> : null}
      {typeof getSummary !== "function" ? (
        <p role="status">Prakash's getSummary is not in this tree, so counts, pending pallets, and overdue are unavailable.</p>
      ) : null}

      <div className="layout">
        <section className="panel panel-list" aria-labelledby="shipment-list-title">
          <div className="panel-head">
            <h2 id="shipment-list-title">Shipments</h2>
            <span className="count-pill">{parsed.visible.length}</span>
          </div>
          {loading && parsed.visible.length === 0 ? (
            <div className="empty-state" role="status">
              <span className="spinner-ring" aria-hidden="true" />
              <span>Loading shipments…</span>
            </div>
          ) : null}
          {!loading && parsed.invalid ? (
            <p role="alert">The shipment feed did not return a list.</p>
          ) : null}
          {!parsed.invalid && !loading && parsed.visible.length === 0 ? (
            <p className="empty-note">No shipments in this snapshot yet.</p>
          ) : null}
          {parsed.hidden.length > 0 ? (
            <p role="status">{parsed.hidden.length} row{parsed.hidden.length === 1 ? "" : "s"} hidden because the id was not a string.</p>
          ) : null}
          <ul className="shipment-list">
            {rowsWithSummary.map((row, index) => {
              const shipment = row.shipment;
              const status = typeof row.summary?.status === "string" ? row.summary.status : null;
              const confirmed = row.summary?.confirmedPallets;
              const selected = shipment.id === selectedId;
              const isOverdue = Boolean(row.summary?.overdue);
              return (
                <li key={shipment.id} style={{ "--stagger": `${Math.min(index, 12) * 35}ms` }}>
                  <button
                    type="button"
                    className={selected ? "row selected" : "row"}
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectNote(null);
                      setSelectedId(shipment.id);
                    }}
                  >
                    <div className="row-top">
                      <span className="ship-id">{shipment.id}</span>
                      {status ? <StatusBadge status={status} /> : <span className="status">Status unavailable</span>}
                    </div>
                    <span className="row-route">
                      <span>{shipment.origin}</span>
                      <span className="route-arrow" aria-hidden="true">→</span>
                      <span>{shipment.destination}</span>
                    </span>
                    <div className="row-meta">
                      <span>
                        {typeof confirmed === "number" && Number.isInteger(shipment.palletCount)
                          ? `${confirmed}/${shipment.palletCount} pallets`
                          : `${quantityText(shipment.palletCount)} pallets`}
                      </span>
                      {isOverdue ? <span className="row-overdue">Overdue</span> : null}
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <div className="workspace-main">
          <ForecastAdvisor
            rows={parsed.visible}
            nowMs={nowMs}
            userRole={user.role}
            onPrefillRestock={(rec) =>
              setRestockDraft({
                key: Date.now(),
                origin: rec.origin,
                destination: rec.destination,
                palletCount: rec.palletCount,
                cartonsPerPallet: rec.cartonsPerPallet,
              })
            }
          />

          <RouteMap
            shipments={rowsWithSummary}
            selectedId={selectedId}
            nowMs={nowMs}
            onSelectShipment={(id) => {
              setSelectNote(null);
              setSelectedId(id);
            }}
          />

          <section className="detail" aria-labelledby="selection-title">
            <h2 id="selection-title">Selected shipment</h2>
            <SelectionBody
              selectedId={selectedId}
              shipment={selectedShipment}
              events={selectedEvents}
              summary={selectedSummary.summary}
              summaryError={selectedSummary.error}
            />
            {ShipmentActions ? (
              <ShipmentActions
                user={user}
                shipment={selectedShipment}
                summary={selectedSummary.summary}
                onCreated={onCreated}
                onSelectShipment={onCreated}
                restockDraft={restockDraft}
              />
            ) : (
              <p role="status">
                Shipment actions are not on this tree. Expected Shreyas's src/shipments/ShipmentActions.jsx. No second form is shown here.
              </p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function SelectionBody({ selectedId, shipment, events, summary, summaryError }) {
  if (!selectedId) {
    return (
      <div className="empty-selection">
        <p>Select a shipment from the list to inspect pallet receipts and timeline events. A newly created load stays selected as soon as its snapshot arrives.</p>
      </div>
    );
  }
  if (!shipment) {
    return (
      <div className="empty-state" role="status">
        <span className="spinner-ring" aria-hidden="true" />
        <span>Waiting for {selectedId} to appear in the snapshot…</span>
      </div>
    );
  }

  const numbers = palletNumbers(shipment.palletCount);
  const shown = numbers.slice(0, TILE_CAP);
  const timeline = buildTimeline(shipment, events);
  const pending = Array.isArray(summary?.pendingNos) ? summary.pendingNos : null;
  const pct =
    summary && typeof summary.confirmedPallets === "number" && Number.isInteger(shipment.palletCount) && shipment.palletCount > 0
      ? Math.min(100, Math.round((summary.confirmedPallets / shipment.palletCount) * 100))
      : 0;

  return (
    <div key={shipment.id} className="stack detail-body">
      <div className="detail-hero">
        <div className="detail-hero-top">
          <span className="ship-id ship-id-lg">{shipment.id}</span>
          <div className="detail-badges">
            {typeof summary?.status === "string" ? (
              <StatusBadge status={summary.status} />
            ) : (
              <span className="status">Status unavailable</span>
            )}
            {summary?.overdue ? <span className="overdue-pill" role="status">Overdue</span> : null}
          </div>
        </div>
        <p className="route">
          <span>{shipment.origin}</span>
          <span className="route-arrow" aria-hidden="true">→</span>
          <span>{shipment.destination}</span>
        </p>
        <div className="progress-block">
          <div className="progress-head">
            <p className={`hero ${summary?.overdue ? "overdue" : ""}`}>
              {confirmedLine(summary, shipment.palletCount)}
            </p>
            <span className="progress-pct">{pct}%</span>
          </div>
          <div className="progress-track" aria-hidden="true">
            <div
              className={`progress-fill ${summary?.status === "DELIVERED" ? "is-complete" : summary?.overdue ? "is-overdue" : ""}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
        <p className="due-line">Due {formatWhen(shipment.dueAtMs) ?? "time unavailable"}</p>
      </div>

      {summaryError ? <p role="alert">{summaryError}</p> : null}

      <div className="subcard">
        <h3>Pending</h3>
        {pending ? (
          pending.length ? (
            <div className="pending-chips">
              {pending.map((palletNo) => (
                <span key={palletNo} className="pending-chip">{palletLabel(palletNo)}</span>
              ))}
            </div>
          ) : (
            <p className="muted-ok">No pending pallets</p>
          )
        ) : (
          <p className="muted">Pending pallets unavailable</p>
        )}
      </div>

      <div className="subcard">
        <h3>Pallets</h3>
        {shown.length === 0 ? <p className="muted">Pallet count is missing, so tiles are not shown.</p> : null}
        {numbers.length > TILE_CAP ? <p className="muted">Showing {TILE_CAP} of {numbers.length} tiles.</p> : null}
        <ul className="tiles">
          {shown.map((palletNo, index) => {
            const state = tileState(palletNo, summary?.pendingNos);
            const label = state === "unconfirmed" ? "Unconfirmed" : state === "confirmed" ? "Confirmed" : "Not labeled";
            return (
              <li
                key={palletNo}
                className={`tile ${state}`}
                style={{ "--stagger": `${Math.min(index, 20) * 20}ms` }}
              >
                <div className="tile-head">
                  <strong>{palletLabel(palletNo)}</strong>
                  <span className="tile-dot" aria-hidden="true" />
                </div>
                <span>{label}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="subcard">
        <h3>Manifest</h3>
        <p className="muted-note">Confirmed cartons count labels that were confirmed, not a physical carton count.</p>
        <dl className="facts">
          <div>
            <dt>Pallets</dt>
            <dd>{quantityText(shipment.palletCount)}</dd>
          </div>
          <div>
            <dt>Cartons per pallet</dt>
            <dd>{quantityText(shipment.cartonsPerPallet)}</dd>
          </div>
          <div>
            <dt>Expected cartons</dt>
            <dd>{quantityText(summary?.expectedCartons)}</dd>
          </div>
          <div>
            <dt>Confirmed cartons</dt>
            <dd>{quantityText(summary?.confirmedCartons)}</dd>
          </div>
          <div>
            <dt>Open cartons</dt>
            <dd>{quantityText(summary?.openCartons)}</dd>
          </div>
        </dl>
      </div>

      <div className="subcard">
        <h3>Last report</h3>
        {summary ? (
          <div className="report-grid">
            <div>
              <span className="report-label">Site</span>
              <span className="report-val">{summary.lastSite ? summary.lastSite : "No site reported"}</span>
            </div>
            <div>
              <span className="report-label">Time</span>
              <span className="report-val">{formatWhen(summary.lastAtMs) ?? "No time reported"}</span>
            </div>
          </div>
        ) : (
          <p className="muted">Last report unavailable until summary is connected.</p>
        )}
      </div>

      <div className="subcard">
        <h3>Timeline</h3>
        {timeline.length === 0 ? <p className="muted">No creation time or events on this shipment.</p> : null}
        <ol className="timeline">
          {timeline.map((item) => (
            <li key={item.key} className={item.kind}>
              <p className="timeline-title">
                <strong>{item.label}</strong>
                {formatWhen(item.atMs) ? <span className="timeline-time"> · {formatWhen(item.atMs)}</span> : null}
              </p>
              {item.detail ? <p className="timeline-detail">{item.detail}</p> : null}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
