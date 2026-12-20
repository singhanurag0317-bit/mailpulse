const assert = require('node:assert/strict');
const { test } = require('node:test');
const db = require('../.test-build/supabase.js');
const gmail = require('../.test-build/gmail.js');
const crypto = require('../.test-build/crypto.js');
const push = require('../.test-build/push.js');
const { processScheduledDelivery } = require('../.test-build/scheduled-delivery.js');

const id='123e4567-e89b-42d3-a456-426614174001';
const time=new Date('2026-12-20T03:00:00Z');
const config={pushEnabled:true,digestEnabled:true,digestAccountId:id,digestZone:'Asia/Kolkata',digestHour:8};

// In-memory adapter contract only, no real database or provider calls.
function setup({ invalidEmail=false, failClaim=false } = {}) {
  const runs=new Map(), sent=[], counted=[], reminders=new Map([
    ['a',{id:'a',completed:false,due_at:'2026-12-20T02:00:00Z'}],
    ['b',{id:'b',completed:true,due_at:'2026-12-20T02:00:00Z'}],
  ]);
  db.getSupabaseAdmin=()=>({
    rpc:async(name,args)=>{assert.equal(name,'mailpulse_due_reminder_jobs');assert.equal(args.batch_size,5);return {data:[{id:'a'},{id:'b'}],error:null};},
    from(table) {
      let filter={}, mode='read', value, head=false, range=[];
      const q={
        select:(_columns,opts)=>{head=!!opts?.head;return q;},
        eq:(k,v)=>{filter[k]=v;return q;},
        in:(k,v)=>{filter[k]=v;return q;},
        or:v=>{range.push(['or',v]);return q;},
        lte:(k,v)=>{range.push(['lte',k,v]);return q;},
        gt:(k,v)=>{range.push(['gt',k,v]);return q;},
        insert:v=>{mode='insert';value=v;return q;},
        update:v=>{mode='update';value=v;return q;},
        maybeSingle:()=>q,
        then:(resolve,reject)=>Promise.resolve().then(()=>{
          if(head) {counted.push({table,filter,range}); return {count:table==='email_threads'?7:2,error:null};}
          if(table==='email_accounts') {
            assert.equal(filter.id,id);
            return {data:{email:invalidEmail?'bad\naddress':'owner@example.invalid',encrypted_refresh_token:'fixture'},error:null};
          }
          if(table==='reminders') return {data:reminders.get(filter.id),error:null};
          if(table==='mailpulse_job_runs') {
            if(mode==='insert') {
              if(failClaim) return {data:null,error:{code:'offline'}};
              if(runs.has(value.job_key)) return {data:null,error:{code:'23505'}};
              runs.set(value.job_key,value);return {error:null};
            }
            if(mode==='update') {
              assert.equal(filter.status,'claimed');
              const job=runs.get(filter.job_key);
              Object.assign(job,value);return {data:{job_key:filter.job_key},error:null};
            }
          }
          throw new Error('Unexpected DB query '+table+' '+mode);
        }).then(resolve,reject),
      };
      return q;
    },
  });
  crypto.decryptSecret=()=>'synthetic';
  gmail.refreshAccessToken=async()=>'synthetic';
  gmail.gmailSendMessage=async(token,opts)=>{assert.equal(token,'synthetic');sent.push(opts);return {id:'fake',threadId:'fake'};};
  push.sendReminderPushNotification=async(...args)=>{assert.deepEqual(args,[]);sent.push('generic reminder');return {sent:1};};
  return {runs,sent,counted};
}

test('adapter rechecks completed reminders, sends generic push and self-addressed count-only digest', async () => {
  const f=setup();
  const result=await processScheduledDelivery(config,time);
  assert.equal(result.sent,2); assert.equal(result.skipped,1); assert.equal(result.ok,true);
  assert.equal(f.sent[0],'generic reminder');
  assert.equal(f.sent[1].fromEmail,'owner@example.invalid');assert.equal(f.sent[1].to,'owner@example.invalid');
  assert.equal(f.sent[1].cc,undefined);assert.match(f.sent[1].body,/Unread important inbox threads: 7/);
  assert.deepEqual(f.counted[0].filter.priority_tier,['P1','P2']);assert.equal(f.counted[0].filter.is_unread,true);
  assert.equal(f.runs.get('reminder:b').status,'skipped');
  const repeat=await processScheduledDelivery(config,time);
  assert.equal(repeat.sent,0);assert.equal(f.sent.length,2);
});
test('malformed stored recipient never reaches Gmail send',async()=>{
  const f=setup({invalidEmail:true});
  const result=await processScheduledDelivery({...config,pushEnabled:false},time);
  assert.equal(result.skipped,1);assert.deepEqual(f.sent,[]);
});
test('DB claim failure prevents every provider call',async()=>{
  const f=setup({failClaim:true});const result=await processScheduledDelivery(config,time);
  assert.equal(result.ok,false);assert.deepEqual(f.sent,[]);
});
