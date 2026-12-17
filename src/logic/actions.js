// Integration point. Godwin supplies the shared Firebase Web SDK instances.
import { collection, doc, runTransaction, serverTimestamp } from 'firebase/firestore';
import { auth, db } from '../data/firebase.js';
import { makeActions } from '../commands.js';

const actions = makeActions({
  userId: () => auth.currentUser?.uid,
  nextId: () => 'DF-' + doc(collection(db, 'shipments')).id.slice(0, 8).toUpperCase(),
  timestamp: serverTimestamp,
  async transaction(work) {
    try {
      return await runTransaction(db, tx => work({
        async get(path) {
          const snapshot = await tx.get(doc(db, path));
          return snapshot.exists() ? snapshot.data() : null;
        },
        set(path, value) {
          tx.set(doc(db, path), value);
        }
      }));
    } catch (error) {
      if (error.code === 'unavailable' || error.code === 'deadline-exceeded') {
        throw new Error('Write not confirmed. Reconnect and check the timeline before retrying.');
      }
      if (error.code === 'permission-denied') {
        throw new Error('Permission denied. Check your staff role and the active Firestore rules.');
      }
      throw error;
    }
  }
});

export const { createShipment, dispatchShipment, receivePallet } = actions;
