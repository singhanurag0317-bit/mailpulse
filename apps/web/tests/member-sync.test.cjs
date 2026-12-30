const test=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {publicPushKey,seal,unseal,config,subscription,token,Revoked,changes,previews,scope}=require('../.test-build/member-server.js');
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
test('worker handles multiple arrivals and rejects revoked or excessive grants',async t=>{
  const mock=t.mock.method(global,'fetch',async(url,options)=>{
    assert.equal(options.redirect,'error');
    assert.equal(options.cache,'no-store');
    if(url.includes('/token'))return Response.json({error:'invalid_grant'},{status:400});
    assert.equal(options.headers.Authorization,'Bearer sample');
    if(url.includes('/messages/'))return Response.json({labelIds:url.includes('read?')?['INBOX']:['INBOX','UNREAD'],internalDate:Date.now(),snippet:'test'});
    if(url.includes('pageToken=second'))return Response.json({historyId:'14',history:[{id:'13',messagesAdded:[{message:{id:'new2'}},{message:{id:'read'}}]}]});
    assert.match(url,/startHistoryId=10/);
    return Response.json({history:[{id:'11',messagesAdded:[{message:{id:'new1'}},{message:{id:'new2'}}]}],nextPageToken:'second'});
  });
  const batch=await changes('sample','10');
  assert.deepEqual(batch,{next:'14',ids:['read','new2','new1']});
  assert.deepEqual(await previews('sample',batch.ids),['test','test']);
  await assert.rejects(token('fixture',{}),Revoked);
  mock.mock.mockImplementation(async()=>Response.json({access_token:'fixture',scope:scope+' other'}));
  await assert.rejects(token('fixture',{}));
});

test('server derives the exact VAPID public key accepted by web-push',()=>{
  const pair=require('web-push').generateVAPIDKeys();
  assert.equal(publicPushKey(pair.privateKey),pair.publicKey);
  assert.equal(publicPushKey('bad'),'');
  assert.equal(publicPushKey('A'.repeat(43)),'');
});
