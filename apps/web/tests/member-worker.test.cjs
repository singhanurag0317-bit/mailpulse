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
  assert.equal(invalid.headers.get('location'),origin+'/beta?sync=failed');
  assert.equal(calls.filter(([,p])=>p.endsWith('claim_member_sync')).length,1);
  assert.equal(calls.filter(([h])=>h.includes('google')).length,0);
});
