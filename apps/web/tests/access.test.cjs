// Unit tests run against the compiled auth helper using synthetic credentials only.
const assert = require('node:assert/strict');
const { test, beforeEach, afterEach } = require('node:test');
const { createHmac, createHash } = require('node:crypto');
const { NextRequest } = require('next/server');
const auth = require('../.test-build/auth.js');
const configuredVars = ['MAILPULSE_ACCESS_KEY', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_REDIRECT_URI', 'TOKEN_ENCRYPTION_KEY'];
const original = Object.fromEntries(configuredVars.map((name) => [name, process.env[name]]));
const key = 'synthetic-test-key-not-a-real-secret';
const request = (headers = {}) => new NextRequest('http://localhost/api/accounts', { headers });
function liveMode() {
  for (const name of configuredVars.slice(1)) process.env[name] = 'synthetic-test-value';
}
beforeEach(() => { for (const name of configuredVars) delete process.env[name]; });
afterEach(() => {
  for (const name of configuredVars) {
    if (original[name] === undefined) delete process.env[name];
    else process.env[name] = original[name];
  }
});
test('credential-free setup is public', () => {
  assert.equal(auth.requiresAccessKey(), false);
  assert.equal(auth.verifyRequestAccess(request()), true);
});
test('live mode without access key is fail-closed', () => {
  liveMode();
  assert.equal(auth.requiresAccessKey(), true);
  assert.equal(auth.verifyRequestAccess(request()), false);
  assert.throws(() => auth.createSessionCookieValue());
});
test('configured key rejects unauthenticated requests and wrong key', () => {
  process.env.MAILPULSE_ACCESS_KEY = key;
  assert.equal(auth.verifyRequestAccess(request()), false);
  assert.equal(auth.verifyRequestAccess(request({'x-mailpulse-key':'wrong'})), false);
  assert.equal(auth.verifyRequestAccess(request({'x-mailpulse-key':key})), true);
  assert.equal(auth.verifyRequestAccess(request({authorization:'Bearer '+key})), true);
});
test('session tokens are randomized, signed, and accepted', () => {
  process.env.MAILPULSE_ACCESS_KEY = key;
  const token = auth.createSessionCookieValue();
  assert.notEqual(token, auth.createSessionCookieValue());
  assert.equal(auth.verifyRequestAccess(request({cookie:'mp_session='+token})), true);
  assert.equal(auth.verifyRequestAccess(request({cookie:'mp_session='+token+'tampered'})), false);
});
test('expired correctly signed sessions are rejected', () => {
  process.env.MAILPULSE_ACCESS_KEY = key;
  const payload = (Math.floor(Date.now()/1000)-1)+'.'+'a'.repeat(32);
  const signature = createHmac('sha256',key).update('mailpulse-session-v1:'+payload).digest('base64url');
  assert.equal(auth.verifyRequestAccess(request({cookie:'mp_session='+payload+'.'+signature})), false);
});
test('legacy static session hashes and tokens signed with old keys are rejected', () => {
  process.env.MAILPULSE_ACCESS_KEY = key;
  const legacy = createHash('sha256').update(key).digest('hex');
  const token = auth.createSessionCookieValue();
  assert.equal(auth.verifyRequestAccess(request({cookie:'mp_session='+legacy})), false);
  process.env.MAILPULSE_ACCESS_KEY = 'rotated-synthetic-test-key';
  assert.equal(auth.verifyRequestAccess(request({cookie:'mp_session='+token})), false);
});
