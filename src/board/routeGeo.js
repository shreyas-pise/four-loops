const KNOWN_SITES = {
  scranton: { lat: 41.409, lng: -75.6624, label: "Scranton, PA" },
  albany: { lat: 42.6526, lng: -73.7562, label: "Albany, NY" },
  utica: { lat: 43.1009, lng: -75.2327, label: "Utica, NY" },
  syracuse: { lat: 43.0481, lng: -76.1474, label: "Syracuse, NY" },
  buffalo: { lat: 42.8864, lng: -78.8784, label: "Buffalo, NY" },
  "new york": { lat: 40.7128, lng: -74.006, label: "New York, NY" },
  newark: { lat: 40.7357, lng: -74.1724, label: "Newark, NJ" },
  philadelphia: { lat: 39.9526, lng: -75.1652, label: "Philadelphia, PA" },
  boston: { lat: 42.3601, lng: -71.0589, label: "Boston, MA" },
  chicago: { lat: 41.8781, lng: -87.6298, label: "Chicago, IL" },
  mumbai: { lat: 19.076, lng: 72.8777, label: "Mumbai, IN" },
  pune: { lat: 18.5204, lng: 73.8567, label: "Pune, IN" },
  delhi: { lat: 28.6139, lng: 77.209, label: "Delhi, IN" },
  bengaluru: { lat: 12.9716, lng: 77.5946, label: "Bengaluru, IN" },
  bangalore: { lat: 12.9716, lng: 77.5946, label: "Bengaluru, IN" },
  hyderabad: { lat: 17.385, lng: 78.4867, label: "Hyderabad, IN" },
  chennai: { lat: 13.0827, lng: 80.2707, label: "Chennai, IN" },
  london: { lat: 51.5072, lng: -0.1276, label: "London, UK" },
  rotterdam: { lat: 51.9244, lng: 4.4777, label: "Rotterdam, NL" },
};

const memCache = new Map();
const inflight = new Map();

export function normalizeSiteKey(siteName) {
  return typeof siteName === "string" ? siteName.trim().toLowerCase().replace(/\s+/g, " ") : "";
}

export function lookupKnownSite(siteName) {
  const key = normalizeSiteKey(siteName);
  if (!key) return null;
  return KNOWN_SITES[key] ?? null;
}

export function haversineKm(a, b) {
  if (!a || !b) return 0;
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function buildArcPoints(a, b, steps = 28) {
  if (!a || !b) return [];
  const dLat = b.lat - a.lat;
  const dLng = b.lng - a.lng;
  const dist = Math.hypot(dLat, dLng);
  if (dist === 0) return [[a.lat, a.lng], [b.lat, b.lng]];

  const offset = Math.min(2.2, dist * 0.14);
  const midLat = (a.lat + b.lat) / 2 + (-dLng / dist) * offset;
  const midLng = (a.lng + b.lng) / 2 + (dLat / dist) * offset;

  const points = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const lat = inv * inv * a.lat + 2 * inv * t * midLat + t * t * b.lat;
    const lng = inv * inv * a.lng + 2 * inv * t * midLng + t * t * b.lng;
    points.push([lat, lng]);
  }
  return points;
}

export function cargoProgress({ status, createdAtMs, dispatchAtMs, dueAtMs, nowMs }) {
  if (status === "PARTIAL" || status === "DELIVERED") return 1;
  if (status !== "IN_TRANSIT") return 0;

  const start = Number.isFinite(dispatchAtMs)
    ? dispatchAtMs
    : Number.isFinite(createdAtMs)
      ? createdAtMs
      : null;
  if (start !== null && Number.isFinite(dueAtMs) && Number.isFinite(nowMs) && dueAtMs > start) {
    const ratio = (nowMs - start) / (dueAtMs - start);
    return Math.max(0.14, Math.min(0.88, ratio));
  }
  return 0.5;
}

export function interpolatePoint(points, progress) {
  if (!Array.isArray(points) || points.length === 0) return null;
  if (points.length === 1 || progress <= 0) return points[0];
  if (progress >= 1) return points[points.length - 1];
  const scaled = progress * (points.length - 1);
  const idx = Math.floor(scaled);
  const frac = scaled - idx;
  const p0 = points[idx];
  const p1 = points[Math.min(points.length - 1, idx + 1)];
  return [p0[0] + (p1[0] - p0[0]) * frac, p0[1] + (p1[1] - p0[1]) * frac];
}

function readStorage(key) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return undefined;
    const raw = window.localStorage.getItem(`cargosync:geo:v1:${key}`);
    return raw ? JSON.parse(raw) : undefined;
  } catch {
    return undefined;
  }
}

function writeStorage(key, value) {
  try {
    if (typeof window === "undefined" || !window.localStorage) return;
    window.localStorage.setItem(`cargosync:geo:v1:${key}`, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors.
  }
}

export async function geocodeSite(siteName) {
  const key = normalizeSiteKey(siteName);
  if (!key) return null;

  const known = lookupKnownSite(key);
  if (known) return known;

  if (memCache.has(key)) return memCache.get(key);

  const stored = readStorage(key);
  if (stored !== undefined) {
    memCache.set(key, stored);
    return stored;
  }

  if (inflight.has(key)) return inflight.get(key);

  const promise = (async () => {
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(siteName.trim())}`;
      const res = await fetch(url, {
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return null;
      const results = await res.json();
      const hit = Array.isArray(results) ? results[0] : null;
      const lat = Number(hit?.lat);
      const lng = Number(hit?.lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        memCache.set(key, null);
        writeStorage(key, null);
        return null;
      }
      const value = {
        lat,
        lng,
        label: typeof hit.display_name === "string" ? hit.display_name.split(",").slice(0, 2).join(", ") : siteName.trim(),
      };
      memCache.set(key, value);
      writeStorage(key, value);
      return value;
    } catch {
      return null;
    } finally {
      inflight.delete(key);
    }
  })();

  inflight.set(key, promise);
  return promise;
}
