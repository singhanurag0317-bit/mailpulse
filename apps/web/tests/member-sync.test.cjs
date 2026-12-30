const test=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {seal,unseal,config,subscription,token,Revoked,latest,scope}=require('../.test-build/member-server.js');
test('encrypted grant cannot be reused for another user',()=>{
  const key=randomBytes(32),data={refresh:'fixture-credential'};
  const sealed=seal(key,'a',data);
  assert.notEqual(sealed,seal(key,'a',data));
  assert.deepEqual(unseal(key,'a',sealed),data);
  assert.throws(()=>unseal(key,'b',sealed));
  assert.throws(()=>unseal(randomBytes(32),'a',sealed));
});
test('disabled and production environments stay closed',()=>{
  assert.equal(config(),null);
  process.env.VERCEL_ENV='production';
  process.env.MAILPULSE_MEMBER_BETA='enabled';
  assert.equal(config(),null);
});
test('only browser push endpoints are accepted',()=>{
  const keys={auth:'a'.repeat(22),p256dh:'b'.repeat(87)};
  for(const endpoint of ['https://localhost/test','https://fcm.googleapis.com.attacker.invalid/fcm/send/x','http://fcm.googleapis.com/fcm/send/x','https://fcm.googleapis.com/fcm/send/../x'])
    assert.equal(subscription.safeParse({keys,endpoint}).success,false);
  assert.ok(subscription.safeParse({keys,endpoint:'https://fcm.googleapis.com/fcm/send/abc:123'}).success);
});
test('worker checks only the newest ID and rejects revoked or excessive grants',async t=>{
  const mock=t.mock.method(global,'fetch',async(url,options)=>{
    assert.equal(options.redirect,'error');
    assert.equal(options.cache,'no-store');
    if(url.includes('/token'))return Response.json({error:'invalid_grant'},{status:400});
    assert.equal(options.headers.Authorization,'Bearer sample');
    assert.match(url,/maxResults=1/);
    return Response.json({messages:[{id:'new'}]});
  });
  assert.equal(await latest('sample'),'new');
  await assert.rejects(token('fixture',{}),Revoked);
  mock.mock.mockImplementation(async()=>Response.json({access_token:'fixture',scope:scope+' other'}));
  await assert.rejects(token('fixture',{}));
});
