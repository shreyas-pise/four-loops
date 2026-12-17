import test from 'node:test';
import assert from 'node:assert/strict';
import { makeActions } from './commands.js';
import { getSummary } from './derive.js';

const load = { origin: 'Scranton', destination: 'Albany', palletCount: 5, cartonsPerPallet: 100, dueAtMs: 5000 };
const dispatch = { type: 'DISPATCHED', palletNo: 0, atMs: 20 };
const receipt = n => ({ type: 'RECEIVED', palletNo: n, atMs: 30 + n });

function setup(ids = ['DF-A', 'DF-B', 'DF-C', 'DF-D']) {
  const docs = new Map([['staff/sam', { role:'ops' }], ['staff/sue', { role:'receiver' }]]);
  let clock = 10;
  const as = uid => makeActions({
    userId: () => uid, nextId: () => ids.shift(), timestamp: () => ++clock, now: () => clock,
    async transaction(work) {
      // Test double for sequential commands only. This does not emulate network or permissions.
      const pending = new Map();
      const result = await work({
        async get(path) { assert.equal(pending.size, 0, 'Reads must occur before writes'); return docs.get(path); },
        set(path, value) { assert.ok(!docs.has(path), 'Existing records are immutable'); pending.set(path, value); }
      });
      for (const [k,v] of pending) docs.set(k,v);
      return result;
    }
  });
  function summary(id) {
    const s = docs.get('shipments/' + id);
    const prefix = 'shipments/' + id + '/events/';
    const events = [...docs].filter(([k])=>k.startsWith(prefix))
      .map(([k,e])=>({...e, id:k.slice(prefix.length), atMs:e.at}));
    return getSummary({...s, id, createdAtMs:s.createdAt}, events, clock);
  }
  return { as, ops:as('sam'), receiver:as('sue'), docs, summary };
}

test('Create a unique manifest and trim the two site names', async () => {
  const {ops, summary, docs} = setup();
  const id = await ops.createShipment({...load, origin:' Scranton '});
  assert.deepEqual(docs.get('shipments/'+id), {...load, createdAt:11, createdBy:'sam'});
  assert.equal(summary(id).status,'CREATED');
  assert.equal(summary(id).lastSite,null);
});
test('Reject invalid quantities, sites and due time', async () => {
  const {ops} = setup();
  for (const patch of [{origin:' '},{destination:' scranton '},{palletCount:0},{palletCount:21},
    {palletCount:1.2},{cartonsPerPallet:0},{cartonsPerPallet:10001},{dueAtMs:1}]) {
    await assert.rejects(ops.createShipment({...load,...patch}));
  }
});
test('Dispatch twice keeps one event', async () => {
  const {ops,summary} = setup();
  const id = await ops.createShipment(load);
  assert.equal(await ops.dispatchShipment(id),'saved');
  assert.equal(await ops.dispatchShipment(id),'duplicate');
  assert.equal(summary(id).status,'IN_TRANSIT');
  assert.equal(summary(id).lastSite,'Scranton');
});
test('Reject unknown IDs and a receipt before dispatch', async () => {
  const {ops,receiver} = setup();
  await assert.rejects(ops.dispatchShipment('DF-404'),/Unknown/);
  await assert.rejects(receiver.receivePallet('DF-404',1),/Unknown/);
  await assert.rejects(ops.dispatchShipment('a/b'),/valid shipment ID/);
  await assert.rejects(receiver.receivePallet(await ops.createShipment(load),1),/Dispatch/);
});
test('Reject wrong roles and signed-out requests in command layer', async () => {
  const {ops,receiver,as} = setup();
  await assert.rejects(as(null).createShipment(load), /Sign in/);
  await assert.rejects(receiver.createShipment(load),/account/);
  const id = await ops.createShipment(load);
  await assert.rejects(receiver.dispatchShipment(id),/account/);
  await assert.rejects(ops.receivePallet(id,1),/account/);
});
test('Reject out-of-range, fractional and nonnumeric pallet input', async () => {
  const {ops,receiver} = setup();
  const id = await ops.createShipment(load);
  await ops.dispatchShipment(id);
  for (const n of [0,6,1.5,'1',NaN]) await assert.rejects(receiver.receivePallet(id,n));
});
test('Five scans 1,2,4,5,5 leave P3 open; receiving 3 completes the shipment', async () => {
  const {ops,receiver,summary,docs} = setup();
  const id=await ops.createShipment(load);
  await ops.dispatchShipment(id);
  for (const n of [1,2,4,5]) assert.equal(await receiver.receivePallet(id,n),'saved');
  assert.equal(await receiver.receivePallet(id,5),'duplicate');
  assert.deepEqual(summary(id),{status:'PARTIAL',confirmedPallets:4,expectedCartons:500,
    confirmedCartons:400,openCartons:100,pendingNos:[3],overdue:false,lastAtMs:16,lastSite:'Albany'});
  assert.equal(await receiver.receivePallet(id,3),'saved');
  assert.equal(summary(id).status,'DELIVERED');
  assert.equal(summary(id).confirmedCartons,500);
  assert.equal([...docs.keys()].filter(k=>k.includes('/events/')).length,6);
});
test('Unordered, repeated, out-of-range and pre-dispatch events cannot inflate counts',()=>{
  const result=getSummary(load,[receipt(5),receipt(1),dispatch,receipt(1),receipt(6),{...receipt(3),atMs:10}],45);
  assert.deepEqual(result.pendingNos,[2,3,4]);
  assert.equal(result.lastAtMs,35);
  assert.equal(getSummary(load,[receipt(1)],45).confirmedPallets,0);
});
test('Overdue is separate, and one pallet can complete a load',()=>{
  const single={...load,palletCount:1};
  assert.equal(getSummary(single,[dispatch],5001).overdue,true);
  const done=getSummary(single,[dispatch,receipt(1)],5001);
  assert.equal(done.status,'DELIVERED');
  assert.equal(done.overdue,false);
});
test('A second 3 x 40 shipment stays independent even after an ID collision',async()=>{
  const {ops,summary}=setup(['DF-A','DF-A','DF-B']);
  const first=await ops.createShipment(load);
  const second=await ops.createShipment({...load,palletCount:3,cartonsPerPallet:40});
  assert.notEqual(first,second);
  assert.equal(summary(second).expectedCartons,120);
  assert.equal(summary(first).expectedCartons,500);
});
test('Failed transaction is not reported as a saved event', async()=>{
  const actions=makeActions({transaction:async()=>{throw new Error('Offline');}});
  await assert.rejects(actions.receivePallet('DF-A',1), /Offline/);
});
