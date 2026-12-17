import { useEffect, useMemo, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  buildArcPoints,
  cargoProgress,
  geocodeSite,
  haversineKm,
  interpolatePoint,
  normalizeSiteKey,
} from "./routeGeo.js";

function statusColor(status, overdue) {
  if (overdue && status !== "DELIVERED") return "#e11d48";
  if (status === "DELIVERED") return "#059669";
  if (status === "PARTIAL") return "#d97706";
  if (status === "IN_TRANSIT") return "#2563eb";
  return "#475569";
}

function makeEndpointIcon(kind, label) {
  return L.divIcon({
    className: "map-pin-wrap",
    html: `<div class="map-pin map-pin--${kind}" title="${label}"><span></span></div>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function makeCargoIcon(color, isTransit) {
  return L.divIcon({
    className: "map-cargo-wrap",
    html: `
      <div class="map-cargo ${isTransit ? "is-transit" : ""}" style="--cargo-color:${color}">
        <span class="map-cargo-pulse"></span>
        <span class="map-cargo-dot">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/>
            <path d="M15 18H9"/>
            <path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/>
            <circle cx="17" cy="18" r="2"/>
            <circle cx="7" cy="18" r="2"/>
          </svg>
        </span>
      </div>
    `,
    iconSize: [34, 34],
    iconAnchor: [17, 17],
  });
}

export function RouteMap({
  shipments,
  selectedId,
  nowMs,
  onSelectShipment,
}) {
  const [mode, setMode] = useState("auto"); // 'auto' | 'selected' | 'fleet'
  const [coordsBySite, setCoordsBySite] = useState({});
  const [resolving, setResolving] = useState(false);

  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerGroupRef = useRef(null);
  const lastFitKeyRef = useRef("");
  const onSelectRef = useRef(onSelectShipment);
  onSelectRef.current = onSelectShipment;

  const activeMode = mode === "auto" ? (selectedId ? "selected" : "fleet") : mode;

  const targetShipments = useMemo(() => {
    if (activeMode === "selected" && selectedId) {
      return shipments.filter((item) => item.shipment.id === selectedId);
    }
    return shipments;
  }, [activeMode, selectedId, shipments]);

  const uniqueSites = useMemo(() => {
    const names = new Map();
    for (const item of targetShipments) {
      for (const raw of [item.shipment.origin, item.shipment.destination]) {
        const key = normalizeSiteKey(raw);
        if (key && !names.has(key)) names.set(key, raw.trim());
      }
    }
    return Array.from(names.entries());
  }, [targetShipments]);

  useEffect(() => {
    let active = true;
    const missing = uniqueSites.filter(([key]) => !(key in coordsBySite));
    if (missing.length === 0) return undefined;

    setResolving(true);
    Promise.all(
      missing.map(async ([key, rawName]) => [key, await geocodeSite(rawName)]),
    ).then((entries) => {
      if (!active) return;
      setCoordsBySite((prev) => {
        const next = { ...prev };
        for (const [key, value] of entries) next[key] = value;
        return next;
      });
      setResolving(false);
    });

    return () => {
      active = false;
    };
  }, [uniqueSites, coordsBySite]);

  const mappedRoutes = useMemo(() => {
    const list = [];
    for (const item of targetShipments) {
      const originKey = normalizeSiteKey(item.shipment.origin);
      const destKey = normalizeSiteKey(item.shipment.destination);
      const originPt = coordsBySite[originKey] ?? null;
      const destPt = coordsBySite[destKey] ?? null;
      if (!originPt || !destPt) continue;

      const dispatchEvt = Array.isArray(item.events)
        ? item.events.find((e) => e?.type === "DISPATCHED")
        : null;
      const status = item.summary?.status ?? "CREATED";
      const overdue = Boolean(item.summary?.overdue);
      const arc = buildArcPoints(originPt, destPt, 28);
      const progress = cargoProgress({
        status,
        createdAtMs: item.shipment.createdAtMs,
        dispatchAtMs: dispatchEvt?.atMs,
        dueAtMs: item.shipment.dueAtMs,
        nowMs,
      });
      const cargoPt = interpolatePoint(arc, progress);
      const distanceKm = Math.round(haversineKm(originPt, destPt));
      list.push({
        ...item,
        originPt,
        destPt,
        arc,
        cargoPt,
        distanceKm,
        status,
        overdue,
      });
    }
    return list;
  }, [targetShipments, coordsBySite, nowMs]);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const map = L.map(containerRef.current, {
      zoomControl: true,
      attributionControl: true,
      scrollWheelZoom: false,
    }).setView([39.5, -77.5], 5);

    L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}",
      {
        attribution: "Tiles &copy; Esri",
        maxZoom: 18,
      },
    ).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    const raf = window.requestAnimationFrame(() => map.invalidateSize());
    const observer =
      typeof ResizeObserver === "function"
        ? new ResizeObserver(() => map.invalidateSize())
        : null;
    observer?.observe(containerRef.current);

    return () => {
      window.cancelAnimationFrame(raf);
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints = [];

    for (const route of mappedRoutes) {
      const color = statusColor(route.status, route.overdue);
      const isSelected = route.shipment.id === selectedId;
      const weight = activeMode === "fleet" && !isSelected ? 2.5 : 3.5;

      const line = L.polyline(route.arc, {
        color,
        weight,
        opacity: activeMode === "fleet" && !isSelected ? 0.55 : 0.9,
        dashArray: route.status === "DELIVERED" ? undefined : "7 6",
        className: route.status === "IN_TRANSIT" ? "map-route-animated" : undefined,
      }).addTo(group);

      line.on("click", () => onSelectRef.current?.(route.shipment.id));

      const originMarker = L.marker([route.originPt.lat, route.originPt.lng], {
        icon: makeEndpointIcon("origin", route.shipment.origin),
      })
        .bindTooltip(`Origin: ${route.shipment.origin}`, { direction: "top", offset: [0, -8] })
        .addTo(group);

      const destMarker = L.marker([route.destPt.lat, route.destPt.lng], {
        icon: makeEndpointIcon(route.status === "DELIVERED" ? "done" : "dest", route.shipment.destination),
      })
        .bindTooltip(`Destination: ${route.shipment.destination}`, { direction: "top", offset: [0, -8] })
        .addTo(group);

      originMarker.on("click", () => onSelectRef.current?.(route.shipment.id));
      destMarker.on("click", () => onSelectRef.current?.(route.shipment.id));

      if (route.cargoPt) {
        const cargoMarker = L.marker(route.cargoPt, {
          icon: makeCargoIcon(color, route.status === "IN_TRANSIT"),
          zIndexOffset: isSelected ? 400 : 100,
        })
          .bindTooltip(
            `${route.shipment.id} · ${route.status.replace(/_/g, " ")} (${route.distanceKm} km)`,
            { direction: "top", offset: [0, -14] },
          )
          .addTo(group);
        cargoMarker.on("click", () => onSelectRef.current?.(route.shipment.id));
      }

      boundsPoints.push([route.originPt.lat, route.originPt.lng]);
      boundsPoints.push([route.destPt.lat, route.destPt.lng]);
    }

    const fitKey = `${activeMode}:${mappedRoutes.map((r) => r.shipment.id).join(",")}`;
    if (boundsPoints.length > 0 && fitKey !== lastFitKeyRef.current) {
      lastFitKeyRef.current = fitKey;
      map.fitBounds(boundsPoints, { padding: [36, 36], maxZoom: 10, animate: true });
    }
  }, [mappedRoutes, activeMode, selectedId]);

  const selectedRoute = activeMode === "selected" ? mappedRoutes[0] ?? null : null;
  const unmappedCount = targetShipments.length - mappedRoutes.length;

  return (
    <section className="panel map-panel" aria-labelledby="route-map-title">
      <div className="map-head">
        <div className="map-title-group">
          <h2 id="route-map-title">Route map</h2>
          {selectedRoute ? (
            <span className="count-pill">~{selectedRoute.distanceKm} km</span>
          ) : (
            <span className="count-pill">
              {mappedRoutes.length} {mappedRoutes.length === 1 ? "route" : "routes"}
            </span>
          )}
        </div>
        <div className="map-controls">
          <button
            type="button"
            className={`map-tab ${activeMode === "selected" ? "is-active" : ""}`}
            disabled={!selectedId}
            onClick={() => setMode("selected")}
          >
            Selected route
          </button>
          <button
            type="button"
            className={`map-tab ${activeMode === "fleet" ? "is-active" : ""}`}
            onClick={() => setMode("fleet")}
          >
            All loads ({shipments.length})
          </button>
        </div>
      </div>

      <div className="map-frame">
        <div ref={containerRef} className="map-canvas" />
        {resolving ? (
          <div className="map-overlay-note" role="status">Locating sites…</div>
        ) : null}
        {!resolving && targetShipments.length > 0 && mappedRoutes.length === 0 ? (
          <div className="map-overlay-note" role="status">
            Could not geocode site names for this route (use city names like Scranton or Albany).
          </div>
        ) : null}
      </div>

      <div className="map-footer">
        <div className="map-legend">
          <span><i className="legend-dot legend-origin" />Origin</span>
          <span><i className="legend-dot legend-cargo" />Cargo position</span>
          <span><i className="legend-dot legend-dest" />Destination</span>
        </div>
        {unmappedCount > 0 && mappedRoutes.length > 0 ? (
          <span className="map-unmapped">{unmappedCount} load{unmappedCount === 1 ? "" : "s"} without map coordinates</span>
        ) : null}
      </div>
    </section>
  );
}
