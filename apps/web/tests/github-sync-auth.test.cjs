const assert = require('node:assert/strict');
const { test } = require('node:test');
const { generateKeyPairSync, sign } = require('node:crypto');
const { verifyGitHubSyncToken, SYNC_AUDIENCE } = require('../.test-build/github-sync-auth.js');

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const key = { ...publicKey.export({format:'jwk'}), kid:'test-key', alg:'RS256', use:'sig' };
const now = 1800000000;
const claims = {
  iss:'https://token.actions.githubusercontent.com', aud:SYNC_AUDIENCE,
  sub:'repo:singhanurag0317-bit@225351435/mailpulse@1502939835:ref:refs/heads/main',
  repository:'singhanurag0317-bit/mailpulse', repository_owner:'singhanurag0317-bit',
  repository_id:'1502939835', repository_owner_id:'225351435',
  workflow_ref:'singhanurag0317-bit/mailpulse/.github/workflows/background-sync.yml@refs/heads/main',
  ref:'refs/heads/main', ref_type:'branch', runner_environment:'github-hosted',
  event_name:'schedule', iat:now-2, nbf:now-2, exp:now+298,
};
const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
const token = (overrides={}, header={}) => {
  const input = encode({alg:'RS256',typ:'JWT',kid:'test-key',...header}) + '.' + encode({...claims,...overrides});
  return input+'.'+sign('RSA-SHA256',Buffer.from(input),privateKey).toString('base64url');
};
const check = value => verifyGitHubSyncToken(value,{now,loadKeys:async()=>[key]});

test('only signed tokens for the specific main-branch background workflow are accepted',async()=>{
  assert.equal(await check(token()),true);
  assert.equal(await check(token({event_name:'workflow_dispatch'})),true);
  assert.equal(await check(token({event_name:'push'})),true);
  assert.equal(await check(token({sub:'repo:singhanurag0317-bit/mailpulse:ref:refs/heads/main'})),true);
});
test('foreign repository, branch, workflow, runner, event, issuer and audience are denied before key fetch',async()=>{
  for(const overrides of [
    {iss:'https://evil.invalid'}, {aud:'other'}, {aud:[SYNC_AUDIENCE]}, {repository:'foreign/mailpulse'},
    {repository_owner:'foreign'}, {repository_id:'1'}, {repository_owner_id:'1'},
    {workflow_ref:'other.yml'}, {ref:'refs/heads/other'}, {ref_type:'tag'},
    {runner_environment:'self-hosted'}, {event_name:'pull_request'}, {sub:'repo:other/repo:ref:refs/heads/main'},
  ]) {
    let fetched=false;
    assert.equal(await verifyGitHubSyncToken(token(overrides),{now,loadKeys:async()=>{fetched=true;return [key];}}),false);
    assert.equal(fetched,false);
  }
});
test('expired, future, excessive-lifetime and missing time claims are rejected',async()=>{
  for(const overrides of [{exp:now},{iat:now+31},{nbf:now+31},{exp:now+999},{nbf:undefined}])
    assert.equal(await check(token(overrides)),false);
});
test('forged signatures, unexpected algorithms, untrusted key hints and malformed tokens are rejected',async()=>{
  const valid=token();
  for(const invalid of [
    valid.slice(0,valid.lastIndexOf('.')+1)+'AAAA', token({}, {alg:'none'}),
    token({}, {alg:'HS256'}), token({}, {jku:'https://evil.invalid/key'}), token({}, {jwk:key}),
    token({}, {crit:['bad']}), token({}, {kid:'unknown'}), 'x.y.z', 'x'.repeat(17000)
  ]) assert.equal(await check(invalid),false);
});
test('key lookup fails closed on errors, ambiguous keys and invalid key types',async()=>{
  for(const loadKeys of [async()=>{throw Error('unavailable');},async()=>[key,key],async()=>[{...key,kty:'EC'}]])
    assert.equal(await verifyGitHubSyncToken(token(),{now,loadKeys}),false);
});

test('Gmail events require Google signature, exact service identity, endpoint and subscription',async()=>{
  const {validEventIdentity,eventMailbox}=require('../.test-build/gmail-events.js');
  const email='sync@test.iam.gserviceaccount.com', aud=SYNC_AUDIENCE+'/gmail';
  const google={email,aud,iss:'https://accounts.google.com',email_verified:true};
  const valid = overrides => validEventIdentity('Bearer '+token({...google,...overrides}),email,aud,async()=>[key],now);
  assert.equal(await valid({}),true);
  for (const data of [{iss:'evil'},{email:'other'},{email_verified:false},{exp:now},{aud:'other'}]) {
    assert.equal(await valid(data),false);
  }
  assert.equal(await validEventIdentity('Bearer '+token(google)+'bad',email,aud,async()=>[key],now),false);
  const envelope={subscription:'sub',message:{data:encode({emailAddress:'mail@example.invalid',historyId:'9007199254740993'})}};
  assert.equal(eventMailbox(envelope,'sub'),'mail@example.invalid');
  assert.equal(eventMailbox(envelope,'other'),null);
  assert.equal(eventMailbox({},'sub'),null);
});
