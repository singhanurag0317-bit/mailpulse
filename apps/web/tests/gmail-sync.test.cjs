const assert = require('node:assert/strict');
const { test } = require('node:test');
const { GmailReadError, gmailRead, collectHistory, boundedRefreshIds, shouldCacheThread, eligibleForPush } = require('../.test-build/gmail-sync.js');

test('Gmail read retries temporary provider failures only, with bounded backoff', async () => {
  const calls = [];
  const delays = [];
  const statuses = [503, 429, 200];
  const result = await gmailRead('https://example.invalid', 'synthetic', async (url, opts) => {
    calls.push([url, opts.headers.Authorization]);
    const status = statuses.shift();
    return new Response(JSON.stringify({ ok: true }), { status });
  }, async ms => delays.push(ms));
  assert.deepEqual(result, { ok: true });
  assert.equal(calls.length, 3);
  assert.deepEqual(delays, [250, 500]);
});

test('Gmail 404 and long Retry-After are not retried', async () => {
  for (const status of [404, 401, 429]) {
    let attempts = 0;
    await assert.rejects(gmailRead('https://example.invalid', 'synthetic', async () => {
      attempts++;
      return new Response('', { status, headers: { 'retry-after': '60' } });
    }, async () => assert.fail('Unexpected retry')), err => err instanceof GmailReadError && err.status === status);
    assert.equal(attempts, 1);
  }
});

test('Gmail network failure has a finite retry budget', async () => {
  let attempts = 0;
  await assert.rejects(gmailRead('https://example.invalid', 'synthetic', async () => { attempts++; throw new Error('private provider data'); }, async () => {}), /Gmail read unavailable/);
  assert.equal(attempts, 3);
});

test('history follows page tokens; deduplicates adds, deletes, and label changes without numeric cursor conversion', async () => {
  const start = '90071992547409930';
  const calls = [];
  const delta = await collectHistory(start, async (cursor, page) => {
    calls.push([cursor, page]);
    return page ? {
      historyId: '90071992547409940',
      history: [{ id: '90071992547409939', labelsRemoved: [{message:{threadId:'a'}}], messagesDeleted: [{message:{threadId:'b'}}] }],
    } : {
      historyId: '90071992547409940', nextPageToken: 'page2',
      history: [{id:'90071992547409931', messagesAdded:[{message:{threadId:'a'}}], messages:[{threadId:'a'}]}],
    };
  });
  assert.deepEqual(calls, [[start,undefined],[start,'page2']]);
  assert.deepEqual(delta, {threadIds:['a','b'],checkpoint:'90071992547409940',morePending:false});
});

test('bounded history only saves through last processed record, not mailbox head', async () => {
  const delta = await collectHistory('100', async () => ({
    historyId: '200', nextPageToken:'other', history:[{id:'105',labelsAdded:[{message:{threadId:'c'}}]}],
  }), 1);
  assert.deepEqual(delta,{threadIds:['c'], checkpoint:'105', morePending:true});
  await assert.rejects(collectHistory('100', async () => ({ historyId:'200',nextPageToken:'other' }),1), /did not advance/);
});

test('malformed or failed history pages do not yield an advanceable cursor', async () => {
  await assert.rejects(collectHistory('100', async () => ({historyId:'abc'})), /Invalid Gmail history/);
  await assert.rejects(collectHistory('100', async (_, token) => {
    if (token) throw new GmailReadError(503);
    return {historyId:'200',nextPageToken:'next',history:[{id:'105',messages:[{threadId:'a'}]}]};
  }), err => err.status === 503);
  await assert.rejects(collectHistory('100', async () => ({historyId:'200', history:[{id:'105', messages:[{}]}]})), /Missing thread reference/);
});

test('bounded reconciliation preserves recent inbox and visits older cached rows without assuming absence means deletion', () => {
  assert.deepEqual(boundedRefreshIds(['a','a','b'], ['a','c','d','e'],2),['a','b','c','d']);
  assert.deepEqual(boundedRefreshIds([], ['archived','old'],1),['archived']);
});

test('history ignores unrelated new sent/spam/trash threads; keeps existing tracked rows for reconciliation', () => {
  assert.equal(shouldCacheThread(['SENT'],false),false);
  assert.equal(shouldCacheThread(['INBOX','SPAM'],false),false);
  assert.equal(shouldCacheThread(['INBOX','TRASH'],false),false);
  assert.equal(shouldCacheThread(['INBOX'],false),true);
  assert.equal(shouldCacheThread(['TRASH'],true),true);
});

test('only unsnoozed, unread live inbox mail may generate a new priority push', () => {
  const now = Date.parse('2026-12-20T00:00:00Z');
  const unread = ['UNREAD','INBOX'];
  assert.equal(eligibleForPush(unread,null,null,now),true);
  assert.equal(eligibleForPush(unread,'2026-12-19T00:00:00Z',null,now),false);
  assert.equal(eligibleForPush(unread,null,'2026-12-20T01:00:00Z',now),false);
  assert.equal(eligibleForPush(unread,null,'2026-12-19T01:00:00Z',now),true);
  assert.equal(eligibleForPush(['UNREAD'],null,null,now),false);
  assert.equal(eligibleForPush([...unread,'TRASH'],null,null,now),false);
  assert.equal(eligibleForPush([...unread,'SPAM'],null,null,now),false);
  assert.equal(eligibleForPush(['INBOX'],null,null,now),false);
});

test('403 retries only rate limits and omits private provider messages', async () => {
  for (const [reason, expected, attempts] of [['userRateLimitExceeded','rate limit',3],['insufficientPermissions','permissions',1],['domainPolicy','policy',1],['private content','',1]]) {
    let n=0;
    await assert.rejects(gmailRead('https://example.invalid','synthetic',async()=>{
      n++;
      return new Response(JSON.stringify({error:{errors:[{reason}],message:'private content'}}),{status:403});
    },async()=>{}),e=>e.reason===expected && !e.message.includes('private content'));
    assert.equal(n,attempts);
  }
});

test('structured Gmail throttles trigger the cooldown even alongside generic forbidden errors',async()=>{
  for(const [code,reason] of [['RATE_LIMIT_EXCEEDED','rate limit'],['QUOTA_EXCEEDED','quota']]){
    let calls=0;
    await assert.rejects(gmailRead('https://example.invalid','fixture',async()=>{
      calls++;
      return Response.json({error:{errors:[{reason:'forbidden'}],details:[{reason:code}]}},
        {status:403,headers:{'Retry-After':'180'}});
    }),err=>err instanceof GmailReadError && err.reason===reason);
    assert.equal(calls,1);
  }
});
