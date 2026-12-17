export function isAllowedRole(role) {
  return role === "ops" || role === "receiver";
}

export function errorText(error) {
  if (typeof error === "string") {
    const text = error.trim();
    return text || null;
  }
  if (error == null) return null;
  return "The data layer returned an unexpected error.";
}

export function palletLabel(palletNo) {
  return `P${palletNo}`;
}

export function palletNumbers(palletCount) {
  if (!Number.isInteger(palletCount) || palletCount < 1) return [];
  return Array.from({ length: palletCount }, (_, index) => index + 1);
}

export function formatWhen(ms) {
  if (typeof ms !== "number" || !Number.isFinite(ms)) return null;
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(ms));
}

export function tileState(palletNo, pendingNos) {
  if (!Array.isArray(pendingNos)) return "unknown";
  return pendingNos.includes(palletNo) ? "unconfirmed" : "confirmed";
}

function describeEvent(event) {
  const type = String(event?.type || "").trim();
  const normalized = type.toLowerCase().replace(/[\s-]+/g, "_");
  if (!type) return { kind: "unknown", label: "Update", raw: "" };
  if (normalized.includes("duplicate")) return { kind: "duplicate", label: "Duplicate", raw: type };
  if (normalized.includes("unconfirmed")) return { kind: "unconfirmed", label: "Unconfirmed", raw: type };
  return { kind: "event", label: type.replace(/_/g, " "), raw: type };
}

export function buildTimeline(shipment, events) {
  const items = [];
  if (typeof shipment?.createdAtMs === "number") {
    items.push({
      key: "created",
      atMs: shipment.createdAtMs,
      label: "Created",
      detail: shipment.createdBy ? `By ${shipment.createdBy}` : "Shipment record created",
      kind: "created",
    });
  }

  for (const event of Array.isArray(events) ? events : []) {
    const described = describeEvent(event);
    const bits = [];
    if (described.raw && described.label !== described.raw) bits.push(`Reported as ${described.raw}`);
    if (Number.isInteger(event?.palletNo)) bits.push(palletLabel(event.palletNo));
    if (event?.actorUid) bits.push(`Actor ${event.actorUid}`);
    items.push({
      key: event?.id ?? `${event?.atMs}-${described.raw}-${event?.palletNo}`,
      atMs: typeof event?.atMs === "number" ? event.atMs : null,
      label: described.label,
      detail: bits.join(" · "),
      kind: described.kind,
    });
  }

  items.sort((left, right) => {
    const leftMs = typeof left.atMs === "number" ? left.atMs : Number.POSITIVE_INFINITY;
    const rightMs = typeof right.atMs === "number" ? right.atMs : Number.POSITIVE_INFINITY;
    return leftMs - rightMs;
  });
  return items;
}

export function visibleRows(rows) {
  const hidden = [];
  const visible = [];
  if (!Array.isArray(rows)) return { visible, hidden, invalid: true };
  rows.forEach((row, index) => {
    const id = row?.shipment?.id;
    if (typeof id !== "string" || id.trim() === "") {
      hidden.push(index);
      return;
    }
    visible.push(row);
  });
  return { visible, hidden, invalid: false };
}

export function summaryOf(getSummary, shipment, events, nowMs) {
  if (!shipment || typeof getSummary !== "function") {
    return { summary: null, error: null };
  }
  try {
    const summary = getSummary(shipment, Array.isArray(events) ? events : [], nowMs);
    if (!summary || typeof summary !== "object") {
      return { summary: null, error: "Summary did not return the expected fields." };
    }
    return { summary, error: null };
  } catch {
    return { summary: null, error: "Summary could not be calculated." };
  }
}

export function confirmedLine(summary, palletCount) {
  if (!summary || typeof summary.confirmedPallets !== "number") return "Confirmed count unavailable";
  const total = Number.isInteger(palletCount) ? palletCount : "—";
  return `${summary.confirmedPallets}/${total} confirmed`;
}

export function quantityText(value) {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "Unavailable";
}
