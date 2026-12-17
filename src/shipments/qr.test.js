import assert from "node:assert/strict";
import test from "node:test";
import { formatPalletQrPayload, parsePalletQrPayload } from "./qr.js";

test("formats canonical CargoSync pallet QR payload", () => {
  assert.equal(formatPalletQrPayload("DF-ABC12345", 3), "CARGOSYNC:DF-ABC12345:P3");
  assert.throws(() => formatPalletQrPayload("", 1));
  assert.throws(() => formatPalletQrPayload("DF-1", 0));
});

test("parses canonical, shorthand, and JSON QR payloads", () => {
  assert.deepEqual(parsePalletQrPayload("CARGOSYNC:DF-ABC12345:P3"), {
    shipmentId: "DF-ABC12345",
    palletNo: 3,
  });
  assert.deepEqual(parsePalletQrPayload("  cargosync:DF-ABC12345:p12  "), {
    shipmentId: "DF-ABC12345",
    palletNo: 12,
  });
  assert.deepEqual(parsePalletQrPayload("DF-ABC12345:P4"), {
    shipmentId: "DF-ABC12345",
    palletNo: 4,
  });
  assert.deepEqual(parsePalletQrPayload("DF-ABC12345:4"), {
    shipmentId: "DF-ABC12345",
    palletNo: 4,
  });
  assert.deepEqual(parsePalletQrPayload('{"shipmentId":"DF-ABC12345","palletNo":2}'), {
    shipmentId: "DF-ABC12345",
    palletNo: 2,
  });
});

test("rejects malformed QR payloads", () => {
  assert.equal(parsePalletQrPayload(""), null);
  assert.equal(parsePalletQrPayload("https://example.com"), null);
  assert.equal(parsePalletQrPayload("CARGOSYNC:DF-1:P0"), null);
  assert.equal(parsePalletQrPayload("CARGOSYNC:bad/id:P1"), null);
  assert.equal(parsePalletQrPayload(null), null);
});
