import assert from "node:assert/strict";
import test from "node:test";
import { forecastInventory } from "./forecast.js";

const now = 10_000;

test("flags CRITICAL shortage and recommends restock when overdue and zero confirmed stock", () => {
  const rows = [
    {
      shipment: {
        id: "DF-1",
        origin: "Scranton",
        destination: "Albany",
        palletCount: 4,
        cartonsPerPallet: 100,
        dueAtMs: 5_000, // overdue vs now=10_000
        createdAtMs: 1_000,
      },
      events: [{ id: "dispatch", type: "DISPATCHED", palletNo: 0, atMs: 2_000 }],
    },
  ];

  const [albany] = forecastInventory(rows, { albany: { dailyDemandCartons: 150, targetDays: 3 } }, now);
  assert.equal(albany.site, "Albany");
  assert.equal(albany.risk, "CRITICAL");
  assert.equal(albany.onHandCartons, 0);
  assert.equal(albany.atRiskCartons, 400);
  assert.equal(albany.shortfallCartons, 450);
  assert.deepEqual(albany.recommendation, {
    origin: "Scranton",
    destination: "Albany",
    palletCount: 5,
    cartonsPerPallet: 100,
    totalCartons: 500,
    reason: "450 cartons below 3-day buffer and 400 cartons delayed.",
  });
});

test("counts on-time inbound supply and marks HEALTHY when buffer is met", () => {
  const rows = [
    {
      shipment: {
        id: "DF-2",
        origin: "Scranton",
        destination: "Utica",
        palletCount: 5,
        cartonsPerPallet: 100,
        dueAtMs: 20_000, // on time
        createdAtMs: 1_000,
      },
      events: [
        { id: "dispatch", type: "DISPATCHED", palletNo: 0, atMs: 2_000 },
        { id: "p1", type: "RECEIVED", palletNo: 1, atMs: 3_000 },
        { id: "p2", type: "RECEIVED", palletNo: 2, atMs: 4_000 },
      ],
    },
  ];

  const [utica] = forecastInventory(rows, { utica: { dailyDemandCartons: 150, targetDays: 3 } }, now);
  assert.equal(utica.risk, "HEALTHY");
  assert.equal(utica.confirmedCartons, 200);
  assert.equal(utica.inboundCartons, 300);
  assert.equal(utica.projectedCartons, 500);
  assert.equal(utica.shortfallCartons, 0);
  assert.equal(utica.recommendation, null);
});

test("caps recommended pallets at 20 to match shipment rules", () => {
  const rows = [
    {
      shipment: {
        id: "DF-3",
        origin: "Scranton",
        destination: "Buffalo",
        palletCount: 1,
        cartonsPerPallet: 50,
        dueAtMs: 5_000,
        createdAtMs: 1_000,
      },
      events: [],
    },
  ];

  const [buffalo] = forecastInventory(rows, { buffalo: { dailyDemandCartons: 1000, targetDays: 5 } }, now);
  assert.equal(buffalo.risk, "CRITICAL");
  assert.equal(buffalo.recommendation.palletCount, 20);
});
