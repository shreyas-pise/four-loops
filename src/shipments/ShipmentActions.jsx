import { useEffect, useRef, useState } from "react";
import { createShipment, dispatchShipment, receivePallet } from "../logic/actions.js";
import "./shipmentActions.css";

function errorMessage(error, fallback) {
  return typeof error?.message === "string" && error.message.trim()
    ? error.message.trim()
    : fallback;
}

function localDateTimeValue(timestamp) {
  const date = new Date(timestamp);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
}

export default function ShipmentActions({ user, shipment, summary, onCreated }) {
  const [origin, setOrigin] = useState("");
  const [destination, setDestination] = useState("");
  const [palletCount, setPalletCount] = useState("");
  const [cartonsPerPallet, setCartonsPerPallet] = useState("");
  const [dueAt, setDueAt] = useState("");
  const [createPending, setCreatePending] = useState(false);
  const [createFeedback, setCreateFeedback] = useState(null);
  const [palletNo, setPalletNo] = useState("");
  const [pendingAction, setPendingAction] = useState(null);
  const [actionFeedback, setActionFeedback] = useState(null);
  const actionInFlight = useRef(false);
  const selectedId = typeof shipment?.id === "string" && shipment.id.trim()
    ? shipment.id
    : null;
  const selectedIdRef = useRef(selectedId);
  selectedIdRef.current = selectedId;

  useEffect(() => {
    setPalletNo("");
    setActionFeedback(null);
  }, [selectedId]);

  async function submitCreate(event) {
    event.preventDefault();
    setCreateFeedback(null);

    const trimmedOrigin = origin.trim();
    const trimmedDestination = destination.trim();
    const palletTotal = Number(palletCount);
    const cartonsTotal = Number(cartonsPerPallet);
    const dueAtMs = new Date(dueAt).getTime();

    if (!trimmedOrigin || !trimmedDestination ||
        trimmedOrigin.toLowerCase() === trimmedDestination.toLowerCase()) {
      setCreateFeedback({ type: "error", text: "Enter different origin and destination sites." });
      return;
    }
    if (!Number.isInteger(palletTotal) || palletTotal < 1 || palletTotal > 20) {
      setCreateFeedback({ type: "error", text: "Pallet count must be an integer from 1 to 20." });
      return;
    }
    if (!Number.isInteger(cartonsTotal) || cartonsTotal < 1 || cartonsTotal > 10000) {
      setCreateFeedback({ type: "error", text: "Cartons per pallet must be an integer from 1 to 10000." });
      return;
    }
    if (!Number.isSafeInteger(dueAtMs) || dueAtMs <= Date.now()) {
      setCreateFeedback({ type: "error", text: "Choose a future due time." });
      return;
    }

    setCreatePending(true);
    let id;
    try {
      id = await createShipment({
        origin: trimmedOrigin,
        destination: trimmedDestination,
        palletCount: palletTotal,
        cartonsPerPallet: cartonsTotal,
        dueAtMs,
      });
    } catch (error) {
      setCreateFeedback({ type: "error", text: errorMessage(error, "Could not create the load.") });
      return;
    } finally {
      setCreatePending(false);
    }

    setCreateFeedback({ type: "success", text: `Load ${id} created.` });
    if (typeof onCreated === "function") onCreated(id);
  }

  async function runAction(kind, shipmentId, operation, palletNumber) {
    if (actionInFlight.current) return null;
    actionInFlight.current = true;
    setActionFeedback(null);
    setPendingAction({ kind, shipmentId });
    try {
      const result = await operation();
      if (result === "saved") {
        setActionFeedback({
          shipmentId,
          type: "success",
          text: kind === "dispatch" ? "Dispatch confirmed." : `P${palletNumber} receipt confirmed.`,
        });
      } else if (result === "duplicate") {
        setActionFeedback({
          shipmentId,
          type: "info",
          text: kind === "dispatch" ? "Already dispatched." : "Already counted.",
        });
      } else {
        setActionFeedback({
          shipmentId,
          type: "error",
          text: "The action returned an unexpected result; confirmation was not recorded.",
        });
      }
      if (kind === "receive" && selectedIdRef.current === shipmentId) setPalletNo("");
      return result;
    } catch (error) {
      setActionFeedback({
        shipmentId,
        type: "error",
        text: errorMessage(error, "The action was not confirmed."),
      });
      return null;
    } finally {
      actionInFlight.current = false;
      setPendingAction(null);
    }
  }

  const canCreate = user?.role === "ops";
  const isKnownShipment = Boolean(
    selectedId &&
    typeof shipment?.origin === "string" &&
    typeof shipment?.destination === "string" &&
    Number.isInteger(shipment?.palletCount) &&
    shipment.palletCount > 0
  );
  const status = summary?.status;
  const isCreated = status === "CREATED";
  const isDispatched = status === "IN_TRANSIT" || status === "PARTIAL" || status === "DELIVERED";
  const isOps = user?.role === "ops";
  const isReceiver = user?.role === "receiver";
  const actionIsPending = Boolean(pendingAction);
  const currentFeedback = actionFeedback?.shipmentId === selectedId ? actionFeedback : null;

  return (
    <section className="shipment-actions" aria-label="Shipment actions">
      {canCreate ? (
        <div className="shipment-actions__section">
          <h3>Create a load</h3>
          <form className="shipment-actions__form" onSubmit={submitCreate}>
            <label>
              Origin
              <input
                autoComplete="off"
                required
                value={origin}
                onChange={(event) => setOrigin(event.target.value)}
              />
            </label>
            <label>
              Destination
              <input
                autoComplete="off"
                required
                value={destination}
                onChange={(event) => setDestination(event.target.value)}
              />
            </label>
            <label>
              Pallets
              <input
                type="number"
                min="1"
                max="20"
                step="1"
                required
                value={palletCount}
                onChange={(event) => setPalletCount(event.target.value)}
              />
            </label>
            <label>
              Cartons per pallet
              <input
                type="number"
                min="1"
                max="10000"
                step="1"
                required
                value={cartonsPerPallet}
                onChange={(event) => setCartonsPerPallet(event.target.value)}
              />
            </label>
            <label className="shipment-actions__wide">
              Due time
              <input
                type="datetime-local"
                min={localDateTimeValue(Date.now())}
                required
                value={dueAt}
                onChange={(event) => setDueAt(event.target.value)}
              />
            </label>
            <button type="submit" disabled={createPending}>
              {createPending ? "Creating load…" : "Create load"}
            </button>
          </form>
          {createFeedback ? (
            <p className={`shipment-actions__feedback shipment-actions__feedback--${createFeedback.type}`}
              role={createFeedback.type === "error" ? "alert" : "status"}>
              {createFeedback.text}
            </p>
          ) : null}
        </div>
      ) : null}

      {isOps && isKnownShipment ? (
        <div className="shipment-actions__section">
          <h3>Dispatch</h3>
          {isCreated ? (
            <button
              type="button"
              disabled={actionIsPending}
              onClick={() => runAction("dispatch", selectedId, () => dispatchShipment(selectedId))}
            >
              {pendingAction?.shipmentId === selectedId && pendingAction?.kind === "dispatch"
                ? "Dispatching…"
                : "Dispatch load"}
            </button>
          ) : (
            <p role="status">
              {status ? `Dispatch is unavailable while shipment status is ${status}.` : "Dispatch is unavailable until shipment status is known."}
            </p>
          )}
          {currentFeedback ? (
            <p className={`shipment-actions__feedback shipment-actions__feedback--${currentFeedback.type}`}
              role={currentFeedback.type === "error" ? "alert" : "status"}>
              {currentFeedback.text}
            </p>
          ) : null}
        </div>
      ) : null}

      {isReceiver ? (
        <div className="shipment-actions__section">
          <h3>Confirm receipt</h3>
          {isKnownShipment ? (
            <>
              <p><strong>Shipment:</strong> {shipment.id}</p>
              <p><strong>Route:</strong> {shipment.origin} to {shipment.destination}</p>
              <p><strong>Pallets:</strong> {shipment.palletCount}</p>
              {isDispatched ? (
                <form
                  className="shipment-actions__form shipment-actions__receive"
                  onSubmit={(event) => {
                    event.preventDefault();
                    const number = Number(palletNo);
                    if (!Number.isInteger(number) || number < 1 || number > shipment.palletCount) {
                      setActionFeedback({
                        shipmentId: selectedId,
                        type: "error",
                        text: `Enter a whole pallet number from 1 to ${shipment.palletCount}.`,
                      });
                      return;
                    }
                    runAction("receive", selectedId, () => receivePallet(selectedId, number), number);
                  }}
                >
                  <label>
                    Pallet number
                    <input
                      type="number"
                      min="1"
                      max={shipment.palletCount}
                      step="1"
                      required
                      value={palletNo}
                      onChange={(event) => setPalletNo(event.target.value)}
                      aria-describedby="shipment-pallet-help"
                    />
                  </label>
                  <p id="shipment-pallet-help">Enter a number from 1 to {shipment.palletCount}; for example, 1 means P1.</p>
                  <button type="submit" disabled={actionIsPending}>
                    {pendingAction?.shipmentId === selectedId && pendingAction?.kind === "receive"
                      ? "Saving receipt…"
                      : "Confirm receipt"}
                  </button>
                </form>
              ) : (
                <p role="status">
                  {isCreated
                    ? "Receipt is unavailable before dispatch."
                    : "Receipt is unavailable until shipment status is known."}
                </p>
              )}
            </>
          ) : (
            <p role="status">Select a known shipment to confirm a pallet receipt.</p>
          )}
          {currentFeedback ? (
            <p className={`shipment-actions__feedback shipment-actions__feedback--${currentFeedback.type}`}
              role={currentFeedback.type === "error" ? "alert" : "status"}>
              {currentFeedback.text}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
