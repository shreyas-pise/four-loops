# DunderFlow / Prakash / CP1
This folder belongs inside the app's source directory as src/logic/. If the team puts the app in app/, the final location is app/src/logic/. Keep a single copy. package.json inside logic only tells Node to read ES modules. No install or second application is needed here.

## Quick checks
Run node --test backend.test.mjs inside this folder with Node 20 or 24. The tests use in-memory data, not a live Firebase project.

## Teammate interfaces
- Godwin supplies named auth and db exports in the adjacent data/firebase.js, a shared Firebase project and role rules. Install firebase in the React app, not here. Each user can read their own staff/{uid} and their allowed shipment and event documents, including checking whether an event exists. The Firestore rules must independently enforce roles, field validation, matching identity and server time, no duplicate updates/deletes, a valid pallet range and dispatch first. Do not open public write access.
- Shreyas imports createShipment, dispatchShipment and receivePallet from logic/actions.js. Send origin and destination strings, numeric palletCount (1–20), cartonsPerPallet (1–10000) and future dueAtMs (integer milliseconds). createShipment returns the new id. dispatchShipment(id) and receivePallet(id, number) return 'saved' or 'duplicate'. Await each call and handle errors. Convert form numbers before calling. All three functions return promises.
- Viswa imports getSummary from logic/derive.js. Call getSummary(shipment, events) with the single selected shipment's events. Map Firestore createdAt and at to createdAtMs and atMs with toMillis() when available. Do not show cached or pending snapshots as live confirmations.
- These are Firebase Web SDK commands, not a separate Express server. No credentials belong in these files. The UI still needs Godwin's listeners and a role-checked login.

## Two-user test after integration
Sign in as ops. Create 5 pallets of 100 cartons and dispatch the load. A receiver in a second profile submits 1,2,4,5,5. Expect PARTIAL, pendingNos [3], 400 accounted for by manifest. Confirm 3 and expect DELIVERED. Refresh and verify one dispatch and five receipt records. Test racing duplicate scans, permission denial, disconnect and reconnect against the team project before declaring success.
