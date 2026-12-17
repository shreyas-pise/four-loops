# four-loops

## DunderFlow Firebase Setup & Data Contract (CP1)

### Files
- `src/data/firebase.js` — Modular Firebase Web SDK initialization (`app`, `auth`, `db`, `REQUIRED_FIREBASE_ENV_VARS`, `missingEnvVars`)
- `src/data/index.js` — Live auth/session and shipment hooks (`useSession`, `login`, `logout`, `useShipments`)
- `firestore.rules` — Default-deny Firestore security rules
- `.env.example` — Public Firebase Web SDK environment variable template

---

### Environment Variables
Copy `.env.example` to a local gitignored `.env` and fill in your Firebase Web App public config:

- `VITE_FIREBASE_API_KEY`
- `VITE_FIREBASE_AUTH_DOMAIN`
- `VITE_FIREBASE_PROJECT_ID`
- `VITE_FIREBASE_STORAGE_BUCKET`
- `VITE_FIREBASE_MESSAGING_SENDER_ID`
- `VITE_FIREBASE_APP_ID`

(`process.env` fallbacks for `NEXT_PUBLIC_FIREBASE_*` and `REACT_APP_FIREBASE_*` are also supported in `src/data/firebase.js`.)

---

### Teammate Exports

#### `src/data/firebase.js` (for `src/logic/actions.js`)
- `auth` — Firebase Auth instance
- `db` — Firestore instance
- `app`, `REQUIRED_FIREBASE_ENV_VARS`, `missingEnvVars`

#### `src/data/index.js` (for UI)
- `useSession()` → `{ user, loading, error }`
  - `user`: `null` or `{ uid, role }` where `role` is `'ops'` or `'receiver'`
  - `loading`: `boolean`
  - `error`: `string | null`
- `login(email, password)` → `Promise<{ uid, role }>`
- `logout()` → `Promise<void>`
- `useShipments()` → `{ rows, loading, error, stale }`
  - `rows`: `[{ shipment, events }]`
  - `shipment`: `{ id, origin, destination, palletCount, cartonsPerPallet, dueAtMs, createdAtMs, createdBy }`
  - `event`: `{ id, type, palletNo, atMs, actorUid }`
  - `stale`: `boolean` (`fromCache`, `hasPendingWrites`, or pending server timestamp)
  - `error`: `string | null`

---

### Firestore Database Structure

1. **`staff/{uid}`** *(manually provisioned; client `get` own doc only, `list` and all writes denied)*
   ```json
   {
     "role": "ops"
   }
   ```
   Allowed `role` values: `"ops"` or `"receiver"`.

2. **`shipments/{shipmentId}`** *(ops-only `create`; immutable; `shipmentId` matches `^[A-Za-z0-9_-]{1,128}$`)*
   ```json
   {
     "origin": "Scranton",
     "destination": "Utica",
     "palletCount": 4,
     "cartonsPerPallet": 20,
     "dueAtMs": 1766000000000,
     "createdAt": "<serverTimestamp>",
     "createdBy": "<opsUid>"
   }
   ```
   - No `id` field stored inside the document.
   - Origin and destination are non-empty strings (`1..120` chars) and differ case-insensitively after trimming.
   - `palletCount` int `1..20`, `cartonsPerPallet` int `1..10000`, and `dueAtMs` is a future epoch-milliseconds integer.

3. **`shipments/{shipmentId}/events/{eventId}`** *(parent shipment must exist; immutable)*
   - **Dispatch** (`ops` only, document ID must be `dispatch`):
     ```json
     {
       "type": "DISPATCHED",
       "palletNo": 0,
       "at": "<serverTimestamp>",
       "actorUid": "<opsUid>"
     }
     ```
   - **Pallet receipt** (`receiver` only, requires existing `events/dispatch`, document ID must be `p{palletNo}` e.g. `p1`..`pN`):
     ```json
     {
       "type": "RECEIVED",
       "palletNo": 1,
       "at": "<serverTimestamp>",
       "actorUid": "<receiverUid>"
     }
     ```
   - `palletNo` must be an integer in `1..shipment.palletCount`.

---

### Firebase Console Setup & Rules Publish Checklist
1. **Firestore:** Create one Firestore database in **Production mode** (locked; no test-mode rules).
2. **Authentication:** Enable **Email/Password** sign-in only (no public self-signup).
3. **Demo accounts & staff docs:**
   - Create two Email/Password users in Firebase Authentication (one ops, one receiver).
   - In Firestore, create `staff/<ops-uid>` with `{ role: "ops" }` and `staff/<receiver-uid>` with `{ role: "receiver" }`.
4. **Publish Rules:** Copy `firestore.rules` into Firestore → Rules and click **Publish**.
5. **Verify Rules (Rules Playground / authenticated app):**
   - Unauthenticated read/write is denied.
   - Signed-in user can `get` only their own `staff/{uid}` document; `list` and writes are denied.
   - Both staff roles can read shipments and events. `ops` can create a valid shipment and `events/dispatch`, but is denied on receipt events and any update/delete.
   - `receiver` cannot create/update/delete shipments or dispatch events; receipt creation is denied before dispatch, allowed for `p1..pN` after dispatch, and denied on duplicate writes or out-of-range keys (`p{N+1}`).
