import { useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithEmailAndPassword, signOut } from 'firebase/auth';
import { collection, doc, getDoc, onSnapshot } from 'firebase/firestore';
import { auth, db, missingEnvVars } from './firebase.js';

const VALID_ROLES = new Set(['ops', 'receiver']);

function toErrorMessage(err, fallback) {
  if (typeof err === 'string' && err.trim()) return err;
  if (err && typeof err.message === 'string' && err.message.trim()) return err.message;
  return fallback;
}

function assertFirebaseConfigured() {
  if (missingEnvVars.length > 0) {
    throw new Error(`Missing Firebase configuration: ${missingEnvVars.join(', ')}`);
  }
}

function toMillis(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (value instanceof Date) return value.getTime();
  if (typeof value.toMillis === 'function') return value.toMillis();
  if (typeof value.seconds === 'number') {
    const nanos = typeof value.nanoseconds === 'number' ? value.nanoseconds : 0;
    return value.seconds * 1000 + Math.floor(nanos / 1e6);
  }
  return null;
}

function mapShipmentDoc(docSnap) {
  const data = docSnap.data() || {};
  return {
    id: docSnap.id,
    origin: typeof data.origin === 'string' ? data.origin : '',
    destination: typeof data.destination === 'string' ? data.destination : '',
    palletCount: typeof data.palletCount === 'number' ? data.palletCount : 0,
    cartonsPerPallet: typeof data.cartonsPerPallet === 'number' ? data.cartonsPerPallet : 0,
    dueAtMs: toMillis(data.dueAtMs),
    createdAtMs: toMillis(data.createdAt),
    createdBy: typeof data.createdBy === 'string' ? data.createdBy : '',
  };
}

function mapEventDoc(docSnap) {
  const data = docSnap.data() || {};
  return {
    id: docSnap.id,
    type: typeof data.type === 'string' ? data.type : '',
    palletNo: typeof data.palletNo === 'number' ? data.palletNo : 0,
    atMs: toMillis(data.at),
    actorUid: typeof data.actorUid === 'string' ? data.actorUid : '',
  };
}

function compareShipments(a, b) {
  if (a.createdAtMs === null && b.createdAtMs !== null) return -1;
  if (a.createdAtMs !== null && b.createdAtMs === null) return 1;
  if (a.createdAtMs !== null && b.createdAtMs !== null && a.createdAtMs !== b.createdAtMs) {
    return b.createdAtMs - a.createdAtMs;
  }
  return a.id.localeCompare(b.id);
}

function compareEvents(a, b) {
  if (a.palletNo !== b.palletNo) return a.palletNo - b.palletNo;
  if (a.atMs === null && b.atMs !== null) return 1;
  if (a.atMs !== null && b.atMs === null) return -1;
  if (a.atMs !== null && b.atMs !== null && a.atMs !== b.atMs) {
    return a.atMs - b.atMs;
  }
  return a.id.localeCompare(b.id);
}

/**
 * Authenticates a staff member with email and password and verifies staff/{uid}.
 */
export async function login(email, password) {
  assertFirebaseConfigured();
  const normalizedEmail = typeof email === 'string' ? email.trim() : '';
  if (!normalizedEmail || typeof password !== 'string' || password.length === 0) {
    throw new Error('Email and password are required.');
  }

  const credential = await signInWithEmailAndPassword(auth, normalizedEmail, password);
  const uid = credential.user.uid;

  let staffSnap;
  try {
    staffSnap = await getDoc(doc(db, 'staff', uid));
  } catch (err) {
    await signOut(auth).catch(() => {});
    throw new Error(toErrorMessage(err, 'Failed to read staff access profile.'));
  }

  const role = staffSnap.exists() ? staffSnap.data()?.role : null;
  if (!VALID_ROLES.has(role)) {
    await signOut(auth).catch(() => {});
    throw new Error('Access denied: account lacks a valid ops or receiver staff role.');
  }

  return { uid, role };
}

/**
 * Signs out the current Firebase Auth session.
 */
export async function logout() {
  assertFirebaseConfigured();
  await signOut(auth);
}

/**
 * Subscribes to Firebase Auth and staff/{uid} role verification.
 * Returns { user, loading, error } where user is null or { uid, role }.
 */
export function useSession() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const deniedMessageRef = useRef(null);

  useEffect(() => {
    if (missingEnvVars.length > 0) {
      setUser(null);
      setLoading(false);
      setError(`Missing Firebase configuration: ${missingEnvVars.join(', ')}`);
      return undefined;
    }

    let active = true;
    let unsubStaff = null;

    const clearStaffListener = () => {
      if (unsubStaff) {
        unsubStaff();
        unsubStaff = null;
      }
    };

    const unsubAuth = onAuthStateChanged(
      auth,
      (fbUser) => {
        if (!active) return;
        clearStaffListener();

        if (!fbUser) {
          setUser(null);
          setLoading(false);
          if (deniedMessageRef.current) {
            setError(deniedMessageRef.current);
            deniedMessageRef.current = null;
          } else {
            setError(null);
          }
          return;
        }

        setLoading(true);
        unsubStaff = onSnapshot(
          doc(db, 'staff', fbUser.uid),
          (snap) => {
            if (!active) return;
            const role = snap.exists() ? snap.data()?.role : null;
            if (VALID_ROLES.has(role)) {
              deniedMessageRef.current = null;
              setUser({ uid: fbUser.uid, role });
              setError(null);
              setLoading(false);
              return;
            }

            const message = 'Access denied: account lacks a valid ops or receiver staff role.';
            deniedMessageRef.current = message;
            setUser(null);
            setError(message);
            setLoading(false);
            signOut(auth).catch(() => {});
          },
          (err) => {
            if (!active) return;
            const message = toErrorMessage(err, 'Failed to verify staff role.');
            deniedMessageRef.current = message;
            setUser(null);
            setError(message);
            setLoading(false);
            signOut(auth).catch(() => {});
          }
        );
      },
      (err) => {
        if (!active) return;
        clearStaffListener();
        setUser(null);
        setError(toErrorMessage(err, 'Authentication listener failed.'));
        setLoading(false);
      }
    );

    return () => {
      active = false;
      clearStaffListener();
      unsubAuth();
    };
  }, []);

  return { user, loading, error };
}

/**
 * Listens live to shipments and each shipment's events subcollection while signed in.
 * Returns { rows, loading, error, stale } where rows is [{ shipment, events }].
 */
export function useShipments() {
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [stale, setStale] = useState(false);

  useEffect(() => {
    if (missingEnvVars.length > 0) {
      setRows([]);
      setLoading(false);
      setStale(false);
      setError(`Missing Firebase configuration: ${missingEnvVars.join(', ')}`);
      return undefined;
    }

    let active = true;
    let unsubShipments = null;
    const eventUnsubs = new Map();
    let shipmentsById = new Map();
    const eventsByShipment = new Map();
    let shipmentsMeta = { fromCache: false, hasPendingWrites: false };
    const eventMetaByShipment = new Map();
    let shipmentsError = null;
    const eventErrors = new Map();

    const recompute = () => {
      if (!active) return;

      const nextRows = Array.from(shipmentsById.values())
        .sort(compareShipments)
        .map((shipment) => ({
          shipment,
          events: [...(eventsByShipment.get(shipment.id) ?? [])].sort(compareEvents),
        }));

      const anyEventStale = Array.from(eventMetaByShipment.values()).some(
        (meta) => meta.fromCache || meta.hasPendingWrites
      );
      const anyPendingTimestamp = nextRows.some(
        (row) =>
          row.shipment.createdAtMs === null ||
          row.events.some((event) => event.atMs === null)
      );
      const firstEventError = eventErrors.values().next().value ?? null;

      setRows(nextRows);
      setStale(
        shipmentsMeta.fromCache ||
          shipmentsMeta.hasPendingWrites ||
          anyEventStale ||
          anyPendingTimestamp
      );
      setError(shipmentsError || firstEventError || null);
      setLoading(false);
    };

    const cleanupFirestoreListeners = () => {
      if (unsubShipments) {
        unsubShipments();
        unsubShipments = null;
      }
      for (const unsub of eventUnsubs.values()) {
        unsub();
      }
      eventUnsubs.clear();
      shipmentsById = new Map();
      eventsByShipment.clear();
      eventMetaByShipment.clear();
      eventErrors.clear();
      shipmentsError = null;
      shipmentsMeta = { fromCache: false, hasPendingWrites: false };
    };

    const subscribeToEvents = (shipmentId) => {
      const eventsRef = collection(db, 'shipments', shipmentId, 'events');
      const unsub = onSnapshot(
        eventsRef,
        { includeMetadataChanges: true },
        (snap) => {
          if (!active) return;
          eventErrors.delete(shipmentId);
          eventMetaByShipment.set(shipmentId, {
            fromCache: snap.metadata.fromCache,
            hasPendingWrites: snap.metadata.hasPendingWrites,
          });
          eventsByShipment.set(shipmentId, snap.docs.map(mapEventDoc));
          recompute();
        },
        (err) => {
          if (!active) return;
          eventErrors.set(
            shipmentId,
            toErrorMessage(err, `Failed to load events for shipment ${shipmentId}.`)
          );
          recompute();
        }
      );
      eventUnsubs.set(shipmentId, unsub);
    };

    const unsubAuth = onAuthStateChanged(
      auth,
      (fbUser) => {
        if (!active) return;
        cleanupFirestoreListeners();

        if (!fbUser) {
          setRows([]);
          setStale(false);
          setError(null);
          setLoading(false);
          return;
        }

        setLoading(true);
        setError(null);

        unsubShipments = onSnapshot(
          collection(db, 'shipments'),
          { includeMetadataChanges: true },
          (snap) => {
            if (!active) return;
            shipmentsError = null;
            shipmentsMeta = {
              fromCache: snap.metadata.fromCache,
              hasPendingWrites: snap.metadata.hasPendingWrites,
            };

            const nextShipments = new Map();
            for (const docSnap of snap.docs) {
              nextShipments.set(docSnap.id, mapShipmentDoc(docSnap));
            }

            for (const [existingId, unsub] of eventUnsubs.entries()) {
              if (!nextShipments.has(existingId)) {
                unsub();
                eventUnsubs.delete(existingId);
                eventsByShipment.delete(existingId);
                eventMetaByShipment.delete(existingId);
                eventErrors.delete(existingId);
              }
            }

            shipmentsById = nextShipments;

            for (const shipmentId of nextShipments.keys()) {
              if (!eventUnsubs.has(shipmentId)) {
                eventsByShipment.set(shipmentId, []);
                subscribeToEvents(shipmentId);
              }
            }

            recompute();
          },
          (err) => {
            if (!active) return;
            shipmentsError = toErrorMessage(err, 'Failed to load shipments.');
            setError(shipmentsError);
            setLoading(false);
          }
        );
      },
      (err) => {
        if (!active) return;
        cleanupFirestoreListeners();
        setRows([]);
        setStale(false);
        setError(toErrorMessage(err, 'Authentication listener failed.'));
        setLoading(false);
      }
    );

    return () => {
      active = false;
      cleanupFirestoreListeners();
      unsubAuth();
    };
  }, []);

  return { rows, loading, error, stale };
}
