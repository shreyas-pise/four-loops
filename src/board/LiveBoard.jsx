import { useEffect, useState } from "react";
import { ShipmentActions, getSummary } from "./contracts.js";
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

export function LiveBoard({ user, useShipments, logout, sessionError }) {
  const snapshot = useShipments();
  const rows = snapshot?.rows;
  const loading = Boolean(snapshot?.loading);
  const stale = Boolean(snapshot?.stale);
  const feedError = errorText(snapshot?.error);
  const [selectedId, setSelectedId] = useState(null);
  const [selectNote, setSelectNote] = useState(null);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (typeof getSummary !== "function") return undefined;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const parsed = visibleRows(rows);
  const selectedRow = parsed.visible.find((row) => row.shipment.id === selectedId) ?? null;
  const selectedShipment = selectedRow?.shipment ?? null;
  const selectedEvents = Array.isArray(selectedRow?.events) ? selectedRow.events : [];
  const selectedSummary = summaryOf(getSummary, selectedShipment, selectedEvents, nowMs);
  const connection = liveLabel({ loading, stale, error: feedError });
  const isLive = connection === "Live";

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
        <div>
          <p className="eyebrow">DunderFlow</p>
          <h1>Live board</h1>
        </div>
        <div className="top-actions">
          <p>
            <span className="role">{user.role}</span>
            {user.uid ? <span className="uid">{user.uid}</span> : null}
          </p>
          <button type="button" onClick={() => logout()}>Log out</button>
        </div>
      </header>

      <p className={isLive ? "banner live" : "banner stale"} role="status">{connection}</p>
      {sessionError ? <p role="alert">{sessionError}</p> : null}
      {feedError ? <p role="alert">{feedError}</p> : null}
      {selectNote ? <p role="status">{selectNote}</p> : null}
      {typeof getSummary !== "function" ? (
        <p role="status">Prakash's getSummary is not in this tree, so counts, pending pallets, and overdue are unavailable.</p>
      ) : null}

      <div className="layout">
        <section aria-labelledby="shipment-list-title">
          <h2 id="shipment-list-title">Shipments</h2>
          {loading && parsed.visible.length === 0 ? <p role="status">Loading shipments.</p> : null}
          {!loading && parsed.invalid ? (
            <p role="alert">The shipment feed did not return a list.</p>
          ) : null}
          {!parsed.invalid && !loading && parsed.visible.length === 0 ? (
            <p>No shipments in this snapshot.</p>
          ) : null}
          {parsed.hidden.length > 0 ? (
            <p role="status">{parsed.hidden.length} row{parsed.hidden.length === 1 ? "" : "s"} hidden because the id was not a string.</p>
          ) : null}
          <ul className="shipment-list">
            {parsed.visible.map((row) => {
              const shipment = row.shipment;
              const derived = summaryOf(getSummary, shipment, row.events, nowMs);
              const status = typeof derived.summary?.status === "string" ? derived.summary.status : "Status unavailable";
              const selected = shipment.id === selectedId;
              return (
                <li key={shipment.id}>
                  <button
                    type="button"
                    className={selected ? "row selected" : "row"}
                    aria-pressed={selected}
                    onClick={() => {
                      setSelectNote(null);
                      setSelectedId(shipment.id);
                    }}
                  >
                    <span className="ship-id">{shipment.id}</span>
                    <span>{shipment.origin} to {shipment.destination}</span>
                    <span className={`status status-${status}`}>{status}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="detail" aria-labelledby="selection-title">
          <h2 id="selection-title">Selected shipment</h2>
          <SelectionBody
            selectedId={selectedId}
            shipment={selectedShipment}
            events={selectedEvents}
            summary={selectedSummary.summary}
            summaryError={selectedSummary.error}
            nowMs={nowMs}
          />
          {ShipmentActions ? (
            <ShipmentActions
              user={user}
              shipment={selectedShipment}
              summary={selectedSummary.summary}
              onCreated={onCreated}
            />
          ) : (
            <p role="status">
              Shipment actions are not on this tree. Expected Shreyas's src/shipments/ShipmentActions.jsx. No second form is shown here.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}

function SelectionBody({ selectedId, shipment, events, summary, summaryError }) {
  if (!selectedId) {
    return <p>Select a shipment. A newly created id stays selected when its snapshot appears.</p>;
  }
  if (!shipment) {
    return <p role="status">Waiting for {selectedId} to appear in the snapshot.</p>;
  }

  const numbers = palletNumbers(shipment.palletCount);
  const shown = numbers.slice(0, TILE_CAP);
  const timeline = buildTimeline(shipment, events);
  const pending = Array.isArray(summary?.pendingNos) ? summary.pendingNos : null;

  return (
    <div className="stack">
      <p className="ship-id">{shipment.id}</p>
      <p className="route">{shipment.origin} to {shipment.destination}</p>
      <p className={`hero ${summary?.overdue ? "overdue" : ""}`}>
        {confirmedLine(summary, shipment.palletCount)}
      </p>
      {typeof summary?.status === "string" ? (
        <p className={`status status-${summary.status}`}>{summary.status}</p>
      ) : (
        <p>Status unavailable</p>
      )}
      {summary?.overdue ? <p className="overdue" role="status">Overdue</p> : null}
      <p>Due {formatWhen(shipment.dueAtMs) ?? "time unavailable"}</p>
      {summaryError ? <p role="alert">{summaryError}</p> : null}

      <h3>Pending</h3>
      {pending ? (
        <p>{pending.length ? pending.map((palletNo) => palletLabel(palletNo)).join(", ") : "No pending pallets"}</p>
      ) : (
        <p>Pending pallets unavailable</p>
      )}

      <h3>Pallets</h3>
      {shown.length === 0 ? <p>Pallet count is missing, so tiles are not shown.</p> : null}
      {numbers.length > TILE_CAP ? <p>Showing {TILE_CAP} of {numbers.length} tiles.</p> : null}
      <ul className="tiles">
        {shown.map((palletNo) => {
          const state = tileState(palletNo, summary?.pendingNos);
          const label = state === "unconfirmed" ? "Unconfirmed" : state === "confirmed" ? "Confirmed" : "Not labeled";
          return (
            <li key={palletNo} className={`tile ${state}`}>
              <strong>{palletLabel(palletNo)}</strong>
              <span>{label}</span>
            </li>
          );
        })}
      </ul>

      <h3>Manifest</h3>
      <p>Confirmed cartons count labels that were confirmed, not a physical carton count.</p>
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

      <h3>Last report</h3>
      {summary ? (
        <>
          <p>Site: {summary.lastSite ? summary.lastSite : "No site reported"}</p>
          <p>Time: {formatWhen(summary.lastAtMs) ?? "No time reported"}</p>
        </>
      ) : (
        <p>Last report unavailable until summary is connected.</p>
      )}

      <h3>Timeline</h3>
      {timeline.length === 0 ? <p>No creation time or events on this shipment.</p> : null}
      <ol className="timeline">
        {timeline.map((item) => (
          <li key={item.key} className={item.kind}>
            <p>
              <strong>{item.label}</strong>
              {formatWhen(item.atMs) ? <span> · {formatWhen(item.atMs)}</span> : null}
            </p>
            {item.detail ? <p>{item.detail}</p> : null}
          </li>
        ))}
      </ol>
    </div>
  );
}
