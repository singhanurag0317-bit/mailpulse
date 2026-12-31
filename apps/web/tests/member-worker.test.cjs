const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes}=require('node:crypto');
const {NextRequest}=require('next/server');
const {POST,GET}=require('../.worker-test/app/api/member/sync/route.js');
const {origin}=require('../.worker-test/lib/member-server.js');

test('preview readiness, scheduled job authentication and identity boundaries',async t=>{
  const secret=randomBytes(32).toString('hex');
  Object.assign(process.env,{VERCEL_ENV:'preview',MAILPULSE_MEMBER_BETA:'enabled',
    MAILPULSE_MEMBER_URL:'https://quiozhzhcbfniisuegfv.supabase.co',
    MEMBER_CRON_KEY:secret,MEMBER_DATABASE_SECRET:'sb_secret_fixture',MEMBER_GOOGLE_SECRET:'',
    MEMBER_SYNC_KEY:randomBytes(32).toString('hex'),MEMBER_VAPID_PRIVATE:require('web-push').generateVAPIDKeys().privateKey});
  const calls=[];
  t.mock.method(global,'fetch',async(input,options)=>{
    const url=new URL(input.url||input);
    calls.push([url.hostname,url.pathname,options?.method]);
    if(url.hostname!=='quiozhzhcbfniisuegfv.supabase.co')throw Error('Unexpected service');
    if(url.pathname==='/rest/v1/member_sync' && options.method==='HEAD')return new Response(null,{status:200});
    if(url.pathname==='/rest/v1/rpc/claim_member_sync')return Response.json([]);
    return Response.json({message:'denied'},{status:401});
  });
  const req=(credential,host=origin,action='preflight')=>new NextRequest(host+'/api/member/sync?action='+action,{
    method:'POST',headers:{Authorization:'Bearer '+credential,Origin:host}});
  assert.equal((await POST(req(secret,'https://example.com'))).status,503);
  assert.equal((await POST(req('wrong'))).status,503);
  assert.equal((await POST(req(secret,origin,'tick'))).status,503);
  assert.equal(calls.length,0);
  const result=await POST(req(secret));
  assert.deepEqual(await result.json(),{database:true,notifications:true,google:false});
  assert.equal(calls.length,1);
  process.env.MEMBER_GOOGLE_SECRET='fixture';
  assert.equal((await POST(req('wrong'))).status,401);
  assert.deepEqual(await (await POST(req(secret,origin,'tick'))).json(),{checked:0,failed:0});
  const invalid=await GET(new NextRequest(origin+'/api/member/sync?code=invalid&state=bad'));
  assert.equal(invalid.headers.get('location'),origin+'/beta?sync=session');
  assert.equal(calls.filter(([,p])=>p.endsWith('claim_member_sync')).length,1);
  assert.equal(calls.filter(([h])=>h.includes('google')).length,0);
});

test('callback reports a rejected client safely and stores only a matching grant', async t=>{
  const {seal,scope}=require('../.worker-test/lib/member-server.js');
  const key=randomBytes(32);
  Object.assign(process.env,{VERCEL_ENV:'preview',MAILPULSE_MEMBER_BETA:'enabled',MAILPULSE_MEMBER_URL:'https://quiozhzhcbfniisuegfv.supabase.co',MEMBER_DATABASE_SECRET:'sb_secret_fixture',MEMBER_GOOGLE_SECRET:' fixture  ',MEMBER_SYNC_KEY:key.toString('hex'),MEMBER_CRON_KEY:randomBytes(32).toString('hex')});
  const state=seal(key,'__Host-mp-sync',{state:'test',id:'usr',email:'beta@example.org',verifier:'fixture',until:Date.now()+60000});
  let reject=true,writes=0;
  t.mock.method(global,'fetch',async(input,options)=>{
    const url=new URL(input.url||input);
    if(url.hostname==='oauth2.googleapis.com'){
      assert.equal(options.body.get('client_secret'),'fixture');
      return reject?Response.json({error:'invalid_client',error_description:'private'},{status:401}):Response.json({access_token:'stub',refresh_token:'sensitive-refresh',scope});
    }
    if(url.hostname==='gmail.googleapis.com')return Response.json({emailAddress:'beta@example.org',historyId:'42'});
    assert.equal(url.pathname,'/rest/v1/member_sync');
    assert.equal(options.body.includes('sensitive-refresh'),false);
    writes++;
    return new Response(null,{status:201});
  });
  const run=async()=> (await GET(new NextRequest(origin+'/api/member/sync?code=fixture&state=test',{headers:{cookie:'__Host-mp-sync='+state}}))).headers.get('location');
  assert.equal(await run(),origin+'/beta?sync=client');
  assert.equal(writes,0);
  reject=false;
  assert.equal(await run(),origin+'/beta?sync=connected');
  assert.equal(writes,1);
});

test('missing history number sets a quiet baseline, then detects only new messages',async t=>{
  const {baseline,changes}=require('../.worker-test/lib/member-server.js');
  let ids=['old1','old2'];
  t.mock.method(global,'fetch',async()=>Response.json({messages:ids.map(id=>({id}))}));
  const start=await baseline('fixture');
  assert.ok(!start.includes('old1'));
  assert.deepEqual((await changes('fixture',start)).ids,[]);
  ids=['new','old2'];
  assert.deepEqual((await changes('fixture',start)).ids,['new']);
});

test('Gmail 403 classifies documented errors and never echoes remote data',async t=>{
  const {gmail,GmailFailure}=require('../.worker-test/lib/member-server.js');
  let response;
  t.mock.method(global,'fetch',async()=>new Response(response,{status:403}));
  for(const [reason,category] of [
    ['domainPolicy','policy'],['rateLimitExceeded','quota'],['userRateLimitExceeded','accountRate'],
    ['dailyLimitExceeded','limit'],['SERVICE_DISABLED','service'],
    ['ACCESS_TOKEN_SCOPE_INSUFFICIENT','scope'],['CONSUMER_INVALID','project'],
    ['untrusted-private-data','forbidden'],[null,'forbidden']
  ]){
    response=reason?JSON.stringify({error:{message:'private-data',[reason.includes('_')?'details':'errors']:[{reason}]}}):'<html>private-data</html>';
    await assert.rejects(gmail('fixture','profile'),e=>e instanceof GmailFailure &&
      e.status===403 && e.category===category && !JSON.stringify(e).includes('private-data'));
  }
});

test('profile recovery waits for Google and bounds retries without touching a mailbox',async t=>{
  const {connectProfile}=require('../.worker-test/lib/member-server.js');
  const waits=[];
  const wait=async ms=>{waits.push(ms)};
  const mock=t.mock.method(global,'fetch',async()=>Response.json({error:{errors:[{reason:'userRateLimitExceeded'}]}},{status:403}));
  await assert.rejects(connectProfile('fixture',wait),e=>e.category==='accountRate');
  assert.equal(mock.mock.callCount(),3);
  assert.equal(waits.length,2);
  assert.ok(waits[0]>=1000 && waits[1]>=2000);
  mock.mock.mockImplementation(async()=>new Response(null,{status:429,headers:{'Retry-After':'90'}}));
  await assert.rejects(connectProfile('fixture',wait),e=>e.retryAfterMs===90000);
  assert.equal(mock.mock.callCount(),4);
  mock.mock.mockImplementation(async()=>Response.json({error:{errors:[{reason:'domainPolicy'}]}},{status:403}));
  await assert.rejects(connectProfile('fixture',wait),e=>e.category==='policy');
  assert.equal(mock.mock.callCount(),5);
  let calls=0;
  mock.mock.mockImplementation(async()=>++calls===1?new Response(null,{status:429,headers:{'Retry-After':'3'}}):Response.json({historyId:'test'}));
  assert.equal((await connectProfile('fixture',wait)).historyId,'test');
  assert.ok(waits.at(-1)>=3000);
});

test('turning off previews keeps the mailbox and protects a replacement device',async t=>{
  const {seal,unseal,digest}=require('../.worker-test/lib/member-server.js');
  const key=randomBytes(32);
  Object.assign(process.env,{VERCEL_ENV:'preview',MAILPULSE_MEMBER_BETA:'enabled',
    MAILPULSE_MEMBER_URL:'https://quiozhzhcbfniisuegfv.supabase.co',MEMBER_DATABASE_SECRET:'sb_secret_fixture',
    MEMBER_GOOGLE_SECRET:'fixture',MEMBER_SYNC_KEY:key.toString('hex'),MEMBER_CRON_KEY:randomBytes(32).toString('hex')});
  const device={endpoint:'https://fcm.googleapis.com/fcm/send/fixture'};
  const mailbox={email:'beta@example.org',refresh:'fixture'};
  const row={version:'v1',paused:false,sealed:seal(key,'usr',{...mailbox,device}),endpoint_hash:digest(device.endpoint)};
  let writes=0;
  t.mock.method(global,'fetch',async(input,options)=>{
    const url=new URL(input.url||input);
    if(url.pathname==='/auth/v1/user')return Response.json({id:'usr',email:mailbox.email,email_confirmed_at:'yes'});
    assert.equal(url.pathname,'/rest/v1/member_sync');
    assert.equal(url.searchParams.get('owner_id'),'eq.usr');
    if(options.method==='GET')return Response.json([row]);
    assert.equal(options.method,'PATCH');
    assert.equal(url.searchParams.get('version'),'eq.v1');
    assert.equal(url.searchParams.get('endpoint_hash'),'eq.'+row.endpoint_hash);
    const patch=JSON.parse(options.body);
    assert.deepEqual(unseal(key,'usr',patch.sealed),mailbox);
    assert.equal(patch.endpoint_hash,null);
    assert.notEqual(patch.version,row.version);
    writes++;
    return Response.json({version:patch.version});
  });
  const call=(action,deviceHash)=>POST(new NextRequest(origin+'/api/member/sync?action='+action,{
    method:'POST',headers:{Authorization:'Bearer fixture',Origin:origin},body:JSON.stringify({deviceHash})}));
  const status=await (await call('status')).json();
  assert.equal(status.deviceHash,row.endpoint_hash);
  assert.equal(JSON.stringify(status).includes(device.endpoint),false);
  assert.equal((await call('unsubscribe','old')).status,409);
  assert.equal(writes,0);
  assert.equal((await call('unsubscribe',status.deviceHash)).status,200);
  assert.equal(writes,1);
});

test('scheduled checks recover once from short throttles and defer long waits',async t=>{
  const {changes}=require('../.worker-test/lib/member-server.js');
  const waits=[],wait=async ms=>{waits.push(ms)};
  let calls=0;
  const mock=t.mock.method(global,'fetch',async()=>++calls===1?new Response(null,{status:429}):Response.json({historyId:'22'}));
  assert.deepEqual(await changes('fixture','21',wait),{next:'22',ids:[]});
  assert.equal(waits.length,1);
  mock.mock.mockImplementation(async()=>new Response(null,{status:429,headers:{'Retry-After':'120'}}));
  await assert.rejects(changes('fixture','21',wait),e=>e.retryAfterMs===120000);
  assert.equal(mock.mock.callCount(),3);
  mock.mock.mockImplementation(async()=>new Response(null,{status:429}));
  await assert.rejects(changes('fixture','list:stub',wait),e=>e.status===429);
  assert.equal(mock.mock.callCount(),5);
  assert.equal(waits.length,2);
});

test('scheduled backoff distinguishes account limits and respects longer Google delays',()=>{
  const {nextDelay,GmailFailure}=require('../.worker-test/lib/member-server.js');
  const limit=new GmailFailure(403,'accountRate');
  assert.deepEqual(nextDelay(limit),{delay:60000,state:{reason:'accountRate',count:1}});
  assert.equal(nextDelay(limit,1).delay,120000);
  assert.equal(nextDelay(limit,5).delay,900000);
  assert.equal(nextDelay(new GmailFailure(429,'quota',1800000)).delay,1800000);
});

test('previews read sequentially and stop after confirming multiple messages',async t=>{
  const {previews}=require('../.worker-test/lib/member-server.js');
  let active=0,calls=0;
  t.mock.method(global,'fetch',async()=>{
    assert.equal(++active,1);
    await Promise.resolve();
    active--;
    return Response.json({labelIds:['INBOX','UNREAD'],internalDate:Date.now(),snippet:String(++calls)});
  });
  assert.deepEqual(await previews('fixture',['a','b','c']),['1','2']);
  assert.equal(calls,2);
});

test('specific user quota details take precedence without retaining private metadata',async t=>{
  const {gmail,nextDelay}=require('../.worker-test/lib/member-server.js');
  let status=403,metadata={quota_limit:'UnitsPerMinutePerUser',consumer:'private'};
  t.mock.method(global,'fetch',async()=>Response.json({error:{errors:[{reason:'rateLimitExceeded'}],
    details:[{reason:'RATE_LIMIT_EXCEEDED',metadata}]}},{status}));
  const check=async expected=>assert.rejects(gmail('fixture','history'),err=>
    nextDelay(err).state.reason===expected && !JSON.stringify(err).includes('private'));
  await check('accountRate');
  metadata={quota_limit:'UnitsPerMinute'};
  await check('quota');
  status=429;
  metadata={quota_unit:'1/min/{project}/{user}'};
  await check('accountRate');
  metadata={};
  await check('busy');
});

test('test push only uses the registered device and never reads Gmail or sends caller content', async t=>{
  const {seal,digest}=require('../.worker-test/lib/member-server.js');
  const webpush=require('web-push'),key=randomBytes(32);
  Object.assign(process.env,{VERCEL_ENV:'preview',MAILPULSE_MEMBER_BETA:'enabled',
    MAILPULSE_MEMBER_URL:'https://quiozhzhcbfniisuegfv.supabase.co',MEMBER_DATABASE_SECRET:'sb_secret_fixture',
    MEMBER_GOOGLE_SECRET:'fixture',MEMBER_VAPID_PRIVATE:webpush.generateVAPIDKeys().privateKey,
    MEMBER_SYNC_KEY:key.toString('hex'),MEMBER_CRON_KEY:randomBytes(32).toString('hex')});
  const device={endpoint:'https://fcm.googleapis.com/fcm/send/fixture',keys:{auth:'a'.repeat(22),p256dh:'b'.repeat(87)}};
  const row={paused:false,sealed:seal(key,'usr',{device,refresh:'private'}),endpoint_hash:digest(device.endpoint)};
  t.mock.method(global,'fetch',async(input,options)=>{
    const url=new URL(input.url||input);
    assert.equal(url.hostname,'quiozhzhcbfniisuegfv.supabase.co');
    if(url.pathname==='/auth/v1/user')return Response.json({id:'usr',email:'beta@example.org',email_confirmed_at:'yes'});
    assert.equal(url.searchParams.get('owner_id'),'eq.usr');
    assert.equal(options.method,'GET');
    return Response.json([row]);
  });
  const send=t.mock.method(webpush,'sendNotification',async(saved,payload)=>{
    assert.deepEqual(saved,device);
    assert.equal(JSON.parse(payload).test,true);
    assert.ok(!payload.includes('private'));
  });
  const call=body=>POST(new NextRequest(origin+'/api/member/sync?action=test',{
    method:'POST',headers:{Authorization:'Bearer fixture',Origin:origin},body:JSON.stringify(body)}));
  assert.equal((await call({...device,endpoint:device.endpoint+'other'})).status,409);
  assert.equal((await call({...device,keys:{...device.keys,auth:'c'.repeat(22)}})).status,409);
  assert.equal(send.mock.callCount(),0);
  assert.deepEqual(await (await call({...device,body:'private'})).json(),{accepted:true});
  assert.equal(send.mock.callCount(),1);
  send.mock.mockImplementation(async()=>{throw {statusCode:410}});
  assert.equal((await call(device)).status,410);
  row.paused=true;
  assert.equal((await call(device)).status,400);
  assert.equal(send.mock.callCount(),2);
});
