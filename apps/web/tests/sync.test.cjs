const assert = require('node:assert/strict');
const { test } = require('node:test');
const { summarizeSync, settleSyncBatch } = require('../.test-build/sync-results.js');

const account = (overrides = {}) => ({ accountId:'synthetic', email:'synthetic@example.invalid', synced:0, notified:0, failedThreads:0, ...overrides });

test('successful accounts report totals; no connected accounts is not a sync', () => {
  assert.deepEqual(summarizeSync([]), { ok:false, accountsChecked:0, failedAccounts:0, synced:0, newThreads:0, failedThreads:0 });
  assert.deepEqual(summarizeSync([account({synced:2}),account({synced:3})]), { ok:true, accountsChecked:2, failedAccounts:0, synced:5, newThreads:0, failedThreads:0 });
});
test('partial sync counts only saved threads and marks the result incomplete', () => {
  assert.deepEqual(summarizeSync([account({synced:2}),account({synced:3,failedThreads:1,error:'thread failure'})]), { ok:false, accountsChecked:2, failedAccounts:1, synced:5, newThreads:0, failedThreads:1 });
});
test('account-level failure is reported even when no thread work began', () => {
  assert.equal(summarizeSync([account({error:'connection failed'})]).ok,false);
});
test('a rejected job does not interrupt its siblings or return before they finish', async () => {
  const completed = [];
  let release;
  const barrier = new Promise(resolve => { release = resolve; });
  let finished = false;
  const promise = settleSyncBatch(['fail','wait','ok'], async (item) => {
    if (item === 'fail') throw new Error('synthetic failure');
    if (item === 'wait') await barrier;
    completed.push(item);
  }).then(value => { finished = true; return value; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(finished,false);
  assert.deepEqual(completed,['ok']);
  release();
  assert.equal(await promise,1);
  assert.deepEqual(completed,['ok','wait']);
});
