// Firestore is supplied by actions.js. The same commands can be unit-tested in memory.
function check(condition, message) {
  if (!condition) throw new Error(message);
}

function validateId(rawId) {
  const id = typeof rawId === 'string' ? rawId.trim() : '';
  check(id && !id.includes('/') && id !== '.' && id !== '..', 'Enter a valid shipment ID.');
  return id;
}

function manifest(input, now) {
  const { palletCount, cartonsPerPallet, dueAtMs } = input ?? {};
  const origin = typeof input?.origin === 'string' ? input.origin.trim() : '';
  const destination = typeof input?.destination === 'string' ? input.destination.trim() : '';
  check(origin && destination && origin.toLowerCase() !== destination.toLowerCase(),
    'Enter different origin and destination sites.');
  check(Number.isInteger(palletCount) && palletCount >= 1 && palletCount <= 20,
    'Pallet count must be an integer from 1 to 20.');
  check(Number.isInteger(cartonsPerPallet) && cartonsPerPallet >= 1 && cartonsPerPallet <= 10000,
    'Cartons per pallet must be an integer from 1 to 10000.');
  check(Number.isSafeInteger(dueAtMs) && dueAtMs > now, 'Choose a future due time.');
  return { origin, destination, palletCount, cartonsPerPallet, dueAtMs };
}

export function makeActions({ userId, nextId, transaction, timestamp, now = Date.now }) {
  // These checks improve feedback. Godwin's deployed Firestore rules must enforce access.
  async function authorize(tx, requiredRole) {
    const uid = userId();
    check(uid, 'Sign in before changing a shipment.');
    const staff = await tx.get('staff/' + uid);
    check(staff?.role === requiredRole, 'Your account cannot perform this action.');
    return uid;
  }

  async function createShipment(input) {
    const data = manifest(input, now());
    for (let attempt = 0; attempt < 4; attempt++) {
      const id = validateId(nextId());
      const path = 'shipments/' + id;
      const created = await transaction(async tx => {
        const uid = await authorize(tx, 'ops');
        if (await tx.get(path)) return false;
        tx.set(path, { ...data, createdAt: timestamp(), createdBy: uid });
        return true;
      });
      if (created) return id;
    }
    throw new Error('Could not allocate a new shipment ID. Please retry.');
  }

  async function dispatchShipment(id) {
    const path = 'shipments/' + validateId(id);
    return transaction(async tx => {
      const uid = await authorize(tx, 'ops');
      check(await tx.get(path), 'Unknown shipment.');
      const eventPath = path + '/events/dispatch';
      if (await tx.get(eventPath)) return 'duplicate';
      tx.set(eventPath, { type: 'DISPATCHED', palletNo: 0, at: timestamp(), actorUid: uid });
      return 'saved';
    });
  }

  async function receivePallet(id, palletNo) {
    const path = 'shipments/' + validateId(id);
    check(Number.isInteger(palletNo) && palletNo >= 1, 'Enter a positive integer pallet number.');
    return transaction(async tx => {
      const uid = await authorize(tx, 'receiver');
      const shipment = await tx.get(path);
      check(shipment, 'Unknown shipment.');
      check(palletNo <= shipment.palletCount, 'Pallet number is outside this shipment.');
      const dispatch = await tx.get(path + '/events/dispatch');
      check(dispatch?.type === 'DISPATCHED', 'Dispatch this shipment before receiving pallets.');
      // A second confirmation of P3 addresses the same document, even after a retry.
      const eventPath = path + '/events/p' + palletNo;
      if (await tx.get(eventPath)) return 'duplicate';
      tx.set(eventPath, { type: 'RECEIVED', palletNo, at: timestamp(), actorUid: uid });
      return 'saved';
    });
  }
  return { createShipment, dispatchShipment, receivePallet };
}
