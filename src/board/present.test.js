import assert from "node:assert/strict";
import test from "node:test";
import {
  buildTimeline,
  confirmedLine,
  errorText,
  isAllowedRole,
  palletLabel,
  palletNumbers,
  tileState,
  visibleRows,
} from "./present.js";

test("allows only ops and receiver", () => {
  assert.equal(isAllowedRole("ops"), true);
  assert.equal(isAllowedRole("receiver"), true);
  assert.equal(isAllowedRole("admin"), false);
  assert.equal(isAllowedRole(null), false);
});

test("formats pallet labels and counts", () => {
  assert.equal(palletLabel(1), "P1");
  assert.deepEqual(palletNumbers(3), [1, 2, 3]);
  assert.deepEqual(palletNumbers(0), []);
  assert.equal(confirmedLine({ confirmedPallets: 4 }, 5), "4/5 confirmed");
  assert.equal(confirmedLine(null, 5), "Confirmed count unavailable");
});

test("marks only listed pallets unconfirmed", () => {
  assert.equal(tileState(2, [2, 4]), "unconfirmed");
  assert.equal(tileState(1, [2, 4]), "confirmed");
  assert.equal(tileState(1, null), "unknown");
});

test("orders creation and names duplicates without adding a confirmation", () => {
  const items = buildTimeline(
    { createdAtMs: 10, createdBy: "ops-1" },
    [
      { id: "b", type: "DUPLICATE_SCAN", palletNo: 2, atMs: 30, actorUid: "rec-1" },
      { id: "a", type: "CONFIRMED", palletNo: 1, atMs: 20, actorUid: "rec-1" },
    ],
  );
  assert.deepEqual(
    items.map((item) => item.label),
    ["Created", "CONFIRMED", "Duplicate"],
  );
  assert.equal(items[0].detail, "By ops-1");
  assert.match(items[2].detail, /DUPLICATE_SCAN/);
  assert.match(items[2].detail, /P2/);
});

test("hides rows whose id is not a string", () => {
  const result = visibleRows([
    { shipment: { id: "s-1" }, events: [] },
    { shipment: { id: 12 }, events: [] },
  ]);
  assert.equal(result.invalid, false);
  assert.equal(result.visible.length, 1);
  assert.deepEqual(result.hidden, [1]);
});

test("keeps hook errors as text", () => {
  assert.equal(errorText(null), null);
  assert.equal(errorText("  denied  "), "denied");
  assert.equal(errorText(new Error("secret-stack")), "The data layer returned an unexpected error.");
});
