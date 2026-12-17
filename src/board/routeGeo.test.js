import assert from "node:assert/strict";
import test from "node:test";
import {
  buildArcPoints,
  cargoProgress,
  haversineKm,
  interpolatePoint,
  lookupKnownSite,
} from "./routeGeo.js";

test("resolves known logistics cities immediately", () => {
  const scranton = lookupKnownSite(" Scranton ");
  const albany = lookupKnownSite("ALBANY");
  assert.ok(scranton && typeof scranton.lat === "number");
  assert.ok(albany && typeof albany.lng === "number");
  assert.equal(lookupKnownSite("Unknown Dock 99"), null);
});

test("computes realistic distance and curved arc points", () => {
  const scranton = lookupKnownSite("Scranton");
  const albany = lookupKnownSite("Albany");
  const km = haversineKm(scranton, albany);
  assert.ok(km > 180 && km < 240);

  const arc = buildArcPoints(scranton, albany, 20);
  assert.equal(arc.length, 21);
  assert.deepEqual(arc[0], [scranton.lat, scranton.lng]);
  assert.deepEqual(arc[20], [albany.lat, albany.lng]);
});

test("positions cargo marker by shipment status and elapsed time", () => {
  assert.equal(cargoProgress({ status: "CREATED" }), 0);
  assert.equal(cargoProgress({ status: "PARTIAL" }), 1);
  assert.equal(cargoProgress({ status: "DELIVERED" }), 1);
  assert.equal(
    cargoProgress({ status: "IN_TRANSIT", dispatchAtMs: 1000, dueAtMs: 2000, nowMs: 1500 }),
    0.5,
  );
  assert.equal(
    cargoProgress({ status: "IN_TRANSIT", dispatchAtMs: 1000, dueAtMs: 2000, nowMs: 1010 }),
    0.14,
  );
});

test("interpolates smoothly along route points", () => {
  const pts = [
    [0, 0],
    [10, 20],
  ];
  assert.deepEqual(interpolatePoint(pts, 0), [0, 0]);
  assert.deepEqual(interpolatePoint(pts, 0.5), [5, 10]);
  assert.deepEqual(interpolatePoint(pts, 1), [10, 20]);
});
