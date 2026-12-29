// Starts a production build locally with synthetic configuration only.
// No actual mailbox, Supabase, or Google API is contacted.
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { test } = require('node:test');
const { setTimeout: delay } = require('node:timers/promises');
const key = 'synthetic-smoke-key-not-a-real-secret';
const fakeLive = {
  SUPABASE_URL: 'https://database.example.invalid',
  SUPABASE_SERVICE_ROLE_KEY: 'synthetic',
  GOOGLE_CLIENT_ID: 'synthetic',
  GOOGLE_CLIENT_SECRET: 'synthetic',
  GOOGLE_REDIRECT_URI: 'http://localhost:3000/api/auth/google/callback',
  TOKEN_ENCRYPTION_KEY: 'synthetic',
  SYNC_CRON_SECRET: '',
  MAILPULSE_REMINDER_PUSH_ENABLED:'false',
  MAILPULSE_DIGEST_ENABLED:'false',
};

async function withServer(port, overrides, work) {
  const env = { ...process.env, ...fakeLive, ...overrides, NODE_ENV: 'production', NEXT_TELEMETRY_DISABLED: '1' };
  const server = spawn(process.execPath, [require.resolve('next/dist/bin/next'), 'start', '-H', '127.0.0.1', '-p', String(port)], {
    cwd: require('node:path').resolve(__dirname, '..'), env, stdio: 'pipe',
  });
  let logs = '';
  server.stdout.on('data', (data) => { logs += data; });
  server.stderr.on('data', (data) => { logs += data; });
  const base = 'http://127.0.0.1:' + port;
  const request = (path, opts) => fetch(base + path, { redirect: 'manual', ...opts });
  try {
    let ready = false;
    for (let i = 0; i < 60; i++) {
      if (server.exitCode !== null) throw new Error('Server exited: ' + logs);
      try {
        if ((await request('/api/health')).ok) { ready = true; break; }
      } catch {}
      await delay(250);
    }
    assert.ok(ready, 'Next.js must start: ' + logs);
    await work(request);
  } finally {
    server.kill('SIGTERM');
    if (server.exitCode === null && server.signalCode === null) await new Promise((resolve) => server.once('exit', resolve));
  }
}
const privateRoutes = [
  ['/api/accounts', 'GET'], ['/api/accounts?id=synthetic', 'DELETE'],
  ['/api/threads', 'GET'], ['/api/threads/fake', 'GET'],
  ['/api/threads/fake', 'PATCH'], ['/api/threads/fake/attachments/fake', 'GET'],
  ['/api/send', 'POST'], ['/api/sync', 'POST'], ['/api/sync/tick','POST'], ['/api/sync/gmail','POST'], ['/api/rules', 'GET'],
  ['/api/reminders', 'GET'], ['/api/jobs','GET'], ['/api/jobs','POST'], ['/api/applications', 'GET'], ['/api/applications', 'POST'], ['/api/applications', 'PATCH'], ['/api/applications', 'DELETE'], ['/api/push/register', 'POST'], ['/api/push/register', 'PATCH'], ['/api/push/register', 'DELETE'], ['/api/auth/google/start', 'GET'],
];

test('misconfigured live installation denies all protected routes but preserves demo', async () => {
  await withServer(31300, { MAILPULSE_ACCESS_KEY: '' }, async (request) => {
    assert.equal((await (await request('/api/health')).json()).accessKeyRequired, true);
    for (const [path, method] of privateRoutes) {
      assert.equal((await request(path, { method })).status, 401, method + ' ' + path);
    }
    const unlock = await request('/api/auth/unlock', {method:'POST', body:JSON.stringify({key})});
    assert.equal(unlock.status, 503);
    const callback = await request('/api/auth/google/callback?code=fake&state=fake');
    assert.match(callback.headers.get('location'), /oauth=locked/);
    const demo = await request('/demo');
    assert.equal(demo.status, 200);
    assert.match(await demo.text(), /Harbour Labs/);
  });
});
test('keyed installation rejects anonymous callers and invalid sessions; local lock clears cookie', async () => {
  await withServer(31301, { MAILPULSE_ACCESS_KEY: key }, async (request) => {
    assert.equal((await request('/api/accounts')).status, 401);
    assert.equal((await request('/api/auth/unlock', {method:'POST',body:JSON.stringify({key:'wrong'})})).status, 401);
    const unlock = await request('/api/auth/unlock', {method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({key})});
    assert.equal(unlock.status, 200);
    const setCookie = unlock.headers.get('set-cookie');
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /Secure/i);
    assert.match(setCookie, /SameSite=lax/i);
    const cookie = setCookie.split(';')[0];
    assert.equal((await (await request('/api/auth/unlock',{headers:{cookie}})).json()).unlocked, true);
    assert.equal((await request('/api/jobs',{method:'POST',headers:{cookie}})).status, 401);
    const delivery = await request('/api/jobs',{headers:{cookie}});
    assert.equal(delivery.status,200);
    assert.equal((await delivery.json()).state,'disabled');
    assert.equal((await (await request('/api/auth/unlock',{headers:{cookie:cookie+'tampered'}})).json()).unlocked, false);
    const callback = await request('/api/auth/google/callback?code=fake&state='+Buffer.from(JSON.stringify({nonce:'fake'})).toString('base64url'), { headers: { cookie } });
    assert.match(callback.headers.get('location'), /oauth=state_mismatch/);
    assert.equal((await request('/api/threads/fake/attachments/fake',{headers:{cookie}})).status, 400);
    for (const [path, method, body] of [
      ['/api/applications','POST',{}], ['/api/applications','PATCH',{}], ['/api/applications','DELETE',undefined],
      ['/api/send','POST',{accountId:'fake',to:'a@example.com',subject:'hi',body:'text'}],
      ['/api/threads/fake','PATCH',{action:'unsupported'}],
      ['/api/reminders','PATCH',{id:'123e4567-e89b-42d3-a456-426614174001', completed:'false'}],
      ['/api/reminders?id=not-a-uuid','DELETE',undefined],
      ['/api/reminders','POST',{title:'Ambiguous date',dueAt:'2026-12-23T14:30:00'}],
      ['/api/reminders','POST',{title:'Unsafe link',dueAt:'2026-12-23T14:30:00Z',calendarUrl:'not-a-url'}],
    ]) {
      const res = await request(path,{method,headers:{cookie,'Content-Type':'application/json'},...(body ? {body:JSON.stringify(body)} : {})});
      assert.equal(res.status,400,method+' '+path);
    }
    const locked = await request('/api/auth/unlock',{method:'DELETE',headers:{cookie}});
    assert.equal(locked.status, 200);
    assert.match(locked.headers.get('set-cookie'), /mp_session=;/);
    assert.equal((await (await request('/api/auth/unlock')).json()).unlocked, false);
  });
});

// Contract test with an in-memory PostgREST fixture. It does not exercise SQL,
// Supabase RLS, or any live provider; a real staging DB is still required.
test('tracker verifies source evidence and handles duplicates, updates and stale versions', async () => {
  const { createServer } = require('node:http');
  const sourceId = '123e4567-e89b-42d3-a456-426614174000';
  const recordId = '123e4567-e89b-42d3-a456-426614174001';
  let record = null;
  let dbRequests = 0;
  let timestamp = 0;
  const stamp = () => new Date(Date.UTC(2026, 11, 19, 0, 0, timestamp++)).toISOString();
  const db = createServer(async (req, res) => {
    dbRequests++;
    const url = new URL(req.url, 'http://localhost');
    const json = (status, content) => { res.writeHead(status, {'Content-Type':'application/json'}); res.end(JSON.stringify(content)); };
    const path = url.pathname;
    let raw = ''; for await (const chunk of req) raw += chunk;
    const input = raw ? JSON.parse(raw) : {};
    if (req.headers.authorization !== 'Bearer synthetic') return json(401, {message:'fixture auth failure'});
    if (path === '/rest/v1/email_threads') {
      return json(200, url.searchParams.get('id') === 'eq.' + sourceId ?
        [{id:sourceId,subject:'Application received',snippet:'Thank you for applying'}] : []);
    }
    if (path !== '/rest/v1/applications') return json(404, {code:'PGRST205'});
    if (req.method === 'GET') return json(200, record ? [record] : []);
    if (req.method === 'POST') {
      if (record) return json(409,{code:'23505',message:'duplicate'});
      if (input.evidence !== 'Application received' || input.history || input.updated_at) return json(400,{message:'Invalid fixture payload'});
      const at = stamp();
      record = {...input,id:recordId,updated_at:at,history:[{status:input.status,at}]};
      return json(201, record);
    }
    const current = record && url.searchParams.get('id') === 'eq.' + recordId &&
      url.searchParams.get('updated_at') === 'eq.' + record.updated_at;
    if (!current) {
      // Current PostgREST client uses JSON arrays for maybeSingle, including mutations.
      return json(200,[]);
    }
    if (req.method === 'PATCH') {
      const at = stamp();
      const history = record.status === input.status ? record.history : [...record.history,{status:input.status,at}];
      record = {...record,...input,history,updated_at:at};
      return json(200,[record]);
    }
    if (req.method === 'DELETE') { record = null; return json(200,[{id:recordId}]); }
    return json(405,{message:'Unsupported fixture method'});
  });
  await new Promise((resolve,reject) => { db.once('error',reject); db.listen(0,'127.0.0.1',resolve); });
  try {
    await withServer(31302, { MAILPULSE_ACCESS_KEY:key, SUPABASE_URL:'http://127.0.0.1:' + db.address().port }, async request => {
      const headers = {'x-mailpulse-key':key,'Content-Type':'application/json'};
      const call = (method, body, path='/api/applications') => request(path,{method,headers,...(body ? {body:JSON.stringify(body)} : {})});
      assert.equal((await request('/api/applications')).status,401);
      assert.equal(dbRequests,0);
      assert.deepEqual((await (await call('GET')).json()).applications,[]);
      const data = {company:'Fixture Labs',role:'Intern',status:'Applied',notes:'Explicit confirmation',sourceThreadId:sourceId,evidence:'forged',history:[{status:'Offer'}]};
      const created = await call('POST',data);
      assert.equal(created.status,201,await created.clone().text());
      const first = (await created.json()).application;
      assert.equal(first.evidence,'Application received');
      assert.equal(first.status,'Applied');
      assert.equal(first.history.length,1);
      assert.equal((await call('POST',data)).status,409);
      const updated = await call('PATCH',{...data,id:first.id,updatedAt:first.updatedAt,status:'Interview'});
      assert.equal(updated.status,200,await updated.clone().text());
      const current = (await updated.json()).application;
      assert.deepEqual(current.history.map(h=>h.status),['Applied','Interview']);
      assert.equal((await call('PATCH',{...data,id:first.id,updatedAt:first.updatedAt,status:'Offer'})).status,409);
      assert.equal((await call('GET')).headers.get('cache-control'),'no-store');
      assert.equal((await call('DELETE',null,'/api/applications?' + new URLSearchParams({id:first.id,updatedAt:current.updatedAt}))).status,200);
      assert.deepEqual((await (await call('GET')).json()).applications,[]);
    });
  } finally { await new Promise(resolve => db.close(resolve)); }
});

test('scheduled delivery is cron-only, disabled by default, and rejects invalid configuration', async () => {
  const secret = 'fixture-cron-secret';
  await withServer(31303, { MAILPULSE_ACCESS_KEY: key, SYNC_CRON_SECRET: secret }, async request => {
    assert.equal((await request('/api/jobs',{method:'POST',headers:{'x-sync-secret':'wrong'}})).status,401);
    const run = await request('/api/jobs',{method:'POST',headers:{'x-sync-secret':secret}});
    assert.equal(run.status,200);
    assert.equal((await run.json()).disabled,true);
    assert.equal((await request('/api/jobs',{headers:{'x-sync-secret':secret}})).status,401);
  });
  await withServer(31304, { MAILPULSE_ACCESS_KEY: key, SYNC_CRON_SECRET: secret, MAILPULSE_DIGEST_ENABLED:'true', MAILPULSE_DIGEST_ACCOUNT_ID:'' }, async request => {
    assert.equal((await request('/api/jobs',{method:'POST',headers:{'x-sync-secret':secret}})).status,503);
  });
});

test('missing or invalid Firebase settings cannot report device registration success', async () => {
  await withServer(31309, {MAILPULSE_ACCESS_KEY:key, FCM_PROJECT_ID:'fake', FCM_SERVICE_ACCOUNT_JSON:'{}'}, async request => {
    const health = await request('/api/health');
    assert.match(health.headers.get('cache-control'), /no-store/);
    assert.equal((await health.json()).pushConfigured, false);
    const result=await request('/api/push/register',{method:'POST',headers:{'x-mailpulse-key':key,'Content-Type':'application/json'},body:JSON.stringify({token:'synthetic-device'})});
    assert.equal(result.status,503);
    assert.equal((await result.json()).ok,false);
  });
});

test('OAuth information pages are readable before unlock and link back to the privacy policy', async () => {
  await withServer(31312, { MAILPULSE_ACCESS_KEY: key }, async request => {
    for (const [path, heading] of [['/about','One inbox for your Gmail accounts'], ['/privacy','Privacy policy'], ['/terms','Terms of service']]) {
      const response = await request(path);
      assert.equal(response.status, 200);
      const html = await response.text();
      assert.ok(html.includes(heading));
      assert.match(html, /href="\/privacy"/);
      assert.match(html, /href="\/terms"/);
      assert.ok(!html.includes(key));
    }
    assert.equal((await request('/api/threads')).status, 401);
  });
});

test('public landing page keeps the live inbox behind the owner gate', async () => {
  await withServer(31313, { MAILPULSE_ACCESS_KEY: key }, async request => {
    const page = await request('/');
    assert.equal(page.status, 200);
    const html = await page.text();
    for (const target of ['/inbox', '/demo', '#mobile', '/privacy']) {
      assert.ok(html.includes('href="' + target + '"'));
    }
    assert.ok(!html.includes(key));
    assert.doesNotMatch(html, /\.apk\b|expo\.dev\/accounts/);
    assert.equal((await request('/mobile-qr.svg')).status, 200);
    assert.equal((await request('/inbox')).status, 200);
    assert.equal((await request('/api/threads')).status, 401);
  });
});
