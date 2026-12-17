const SHIPMENT_ID_RE = /^[A-Za-z0-9_-]{1,128}$/;

/**
 * Formats a canonical QR payload string for a shipment pallet label.
 */
export function formatPalletQrPayload(shipmentId, palletNo) {
  const id = typeof shipmentId === "string" ? shipmentId.trim() : "";
  if (!SHIPMENT_ID_RE.test(id)) {
    throw new Error("Invalid shipment ID for QR payload.");
  }
  if (!Number.isInteger(palletNo) || palletNo < 1) {
    throw new Error("Pallet number must be a positive integer.");
  }
  return `CARGOSYNC:${id}:P${palletNo}`;
}

/**
 * Parses a scanned QR label string into { shipmentId, palletNo }, or null if unrecognized.
 * Supports:
 * - "CARGOSYNC:<shipmentId>:P<n>"
 * - "<shipmentId>:P<n>" or "<shipmentId>:<n>"
 * - JSON '{"shipmentId":"...","palletNo":n}'
 */
export function parsePalletQrPayload(rawText) {
  if (typeof rawText !== "string") return null;
  const text = rawText.trim();
  if (!text) return null;

  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text);
      const id = typeof parsed?.shipmentId === "string" ? parsed.shipmentId.trim() : "";
      const palletNo = parsed?.palletNo;
      if (SHIPMENT_ID_RE.test(id) && Number.isInteger(palletNo) && palletNo >= 1) {
        return { shipmentId: id, palletNo };
      }
      return null;
    } catch {
      return null;
    }
  }

  const canonical = text.match(/^CARGOSYNC:([A-Za-z0-9_-]{1,128}):P(\d+)$/i);
  if (canonical) {
    const palletNo = Number(canonical[2]);
    if (Number.isInteger(palletNo) && palletNo >= 1) {
      return { shipmentId: canonical[1], palletNo };
    }
    return null;
  }

  const short = text.match(/^([A-Za-z0-9_-]{1,128}):P?(\d+)$/i);
  if (short) {
    const palletNo = Number(short[2]);
    if (Number.isInteger(palletNo) && palletNo >= 1) {
      return { shipmentId: short[1], palletNo };
    }
  }

  return null;
}
