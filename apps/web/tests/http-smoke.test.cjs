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
  ['/api/send', 'POST'], ['/api/sync', 'POST'], ['/api/rules', 'GET'],
  ['/api/reminders', 'GET'], ['/api/push/register', 'POST'], ['/api/auth/google/start', 'GET'],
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
    assert.equal((await (await request('/api/auth/unlock',{headers:{cookie:cookie+'tampered'}})).json()).unlocked, false);
    const callback = await request('/api/auth/google/callback?code=fake&state='+Buffer.from(JSON.stringify({nonce:'fake'})).toString('base64url'), { headers: { cookie } });
    assert.match(callback.headers.get('location'), /oauth=state_mismatch/);
    assert.equal((await request('/api/threads/fake/attachments/fake',{headers:{cookie}})).status, 400);
    const locked = await request('/api/auth/unlock',{method:'DELETE',headers:{cookie}});
    assert.equal(locked.status, 200);
    assert.match(locked.headers.get('set-cookie'), /mp_session=;/);
    assert.equal((await (await request('/api/auth/unlock')).json()).unlocked, false);
  });
});
