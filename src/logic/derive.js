// Each call receives the manifest and events for ONE shipment from the data adapter.
// No database calls or writes here. This module also runs independently in Node.
export function getSummary(shipment, events = [], nowMs = Date.now()) {
  const { palletCount, cartonsPerPallet, dueAtMs, createdAtMs } = shipment;
  if (!Number.isInteger(palletCount) || palletCount < 1 || palletCount > 20 ||
      !Number.isInteger(cartonsPerPallet) || cartonsPerPallet < 1 || cartonsPerPallet > 10000) {
    throw new Error('Invalid shipment quantities.');
  }
  const timeline = Array.isArray(events) ? events : [];
  const dispatch = timeline.find(e => e?.type === 'DISPATCHED');
  const received = new Set();
  let lastAtMs = Number.isFinite(createdAtMs) ? createdAtMs : null;

  function updateTime(value) {
    if (Number.isFinite(value) && (lastAtMs === null || value > lastAtMs)) lastAtMs = value;
  }
  if (dispatch) {
    updateTime(dispatch.atMs);
    for (const event of timeline) {
      if (event?.type !== 'RECEIVED') continue;
      const n = event.palletNo;
      if (!Number.isInteger(n) || n < 1 || n > palletCount) continue;
      // Snapshots may be in the wrong array order. Ignore events actually dated before dispatch.
      if (Number.isFinite(event.atMs) && Number.isFinite(dispatch.atMs) &&
          event.atMs < dispatch.atMs) continue;
      received.add(n);
      updateTime(event.atMs);
    }
  }

  const pendingNos = [];
  for (let n = 1; n <= palletCount; n++) {
    if (!received.has(n)) pendingNos.push(n);
  }
  let status = 'CREATED';
  if (dispatch) status = 'IN_TRANSIT';
  if (received.size > 0) status = 'PARTIAL';
  if (received.size === palletCount) status = 'DELIVERED';
  const expectedCartons = palletCount * cartonsPerPallet;
  const confirmedCartons = received.size * cartonsPerPallet;
  return {
    status,
    confirmedPallets: received.size,
    expectedCartons,
    confirmedCartons, // From the manifest. A label scan does not inspect the contents.
    openCartons: expectedCartons - confirmedCartons,
    pendingNos,
    overdue: status !== 'DELIVERED' && Number.isFinite(dueAtMs) && nowMs > dueAtMs,
    lastAtMs,
    lastSite: received.size ? shipment.destination : dispatch ? shipment.origin : null
  };
}
