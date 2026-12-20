const { test } = require('node:test');
const assert = require('node:assert/strict');
const { scheduledConfig, digestSlot, digestMessage, reminderPeriod } = require('../.test-build/reminder-schedule.js');
const { runScheduledJobs } = require('../.test-build/scheduled-runner.js');

const id = '123e4567-e89b-42d3-a456-426614174001';
const config = { pushEnabled: true, digestEnabled: true, digestAccountId: id, digestZone:'Asia/Kolkata', digestHour:8 };
const now = new Date('2026-12-20T03:00:00Z');
const fixture = () => {
  const jobs = new Map();
  const deliveries = [];
  const deps = {
    dueReminders: async () => ['r1', 'r2'],
    claim: async (key, kind) => {
      if (jobs.has(key)) return false;
      jobs.set(key, {kind, status:'claimed'});
      return true;
    },
    finish: async (key, status) => { jobs.get(key).status = status; },
    deliverReminder: async id => { deliveries.push('reminder:'+id); return 'sent'; },
    deliverDigest: async (day, account) => { deliveries.push('digest:'+day+':'+account); return 'sent'; },
  };
  return {jobs, deliveries, deps};
};

test('scheduled delivery defaults off, even if other credentials exist', () => {
  assert.deepEqual(scheduledConfig({GOOGLE_CLIENT_ID:'configured',FCM_PROJECT_ID:'configured'}),{pushEnabled:false,digestEnabled:false});
});
test('opt-in push requires FCM and digest requires a valid account, timezone, and hour', () => {
  assert.throws(() => scheduledConfig({MAILPULSE_REMINDER_PUSH_ENABLED:'true'}), /FCM/);
  const env={MAILPULSE_DIGEST_ENABLED:'true', MAILPULSE_DIGEST_ACCOUNT_ID:id, MAILPULSE_DIGEST_TIME_ZONE:'Asia/Kolkata',MAILPULSE_DIGEST_HOUR:'8'};
  assert.equal(scheduledConfig(env).digestHour,8);
  assert.throws(() => scheduledConfig({...env,MAILPULSE_DIGEST_ACCOUNT_ID:'not-an-account'}));
  assert.throws(() => scheduledConfig({...env,MAILPULSE_DIGEST_TIME_ZONE:'Invalid/Zone'}));
  assert.throws(() => scheduledConfig({...env,MAILPULSE_DIGEST_HOUR:'24'}));
});
test('local time daily slot handles midnight, end of day, and repeated DST hour', () => {
  assert.equal(digestSlot(new Date('2026-12-19T23:30:00Z'),'Asia/Kolkata',8),null);
  assert.equal(digestSlot(new Date('2026-12-20T02:30:00Z'),'Asia/Kolkata',8),'2026-12-20');
  assert.equal(digestSlot(new Date('2026-12-20T17:00:00Z'),'Asia/Kolkata',8),'2026-12-20');
  assert.equal(digestSlot(new Date('2026-12-20T19:30:00Z'),'Asia/Kolkata',8),null);
  assert.equal(digestSlot(new Date('2026-11-01T05:30:00Z'),'America/New_York',1),'2026-11-01');
  assert.equal(digestSlot(new Date('2026-11-01T06:30:00Z'),'America/New_York',1),'2026-11-01');
});
test('count-only digest has no private email/message fields and labels cache scope', () => {
  const m=digestMessage('2026-12-20',{unreadImportant:5,openReminders:10,dueReminders:2,next24Hours:3},'https://example.invalid');
  assert.match(m.subject,/2026-12-20/);
  assert.match(m.body,/Unread important inbox threads: 5/);
  assert.match(m.body,/Due or overdue reminders: 2/);
  assert.match(m.body,/cached records/);
  assert.match(m.body,/contains no email subjects, message bodies, or reminder titles/);
});
test('open reminders classify at precise now and 24-hour boundaries', () => {
  const date = now.getTime();
  const at = ms => ({dueAt:new Date(date+ms).toISOString(),completed:false});
  assert.equal(reminderPeriod(at(0),date),'due');
  assert.equal(reminderPeriod(at(-1),date),'due');
  assert.equal(reminderPeriod(at(1),date),'upcoming');
  assert.equal(reminderPeriod(at(24*3600_000),date),'upcoming');
  assert.equal(reminderPeriod(at(24*3600_000+1),date),'later');
  assert.equal(reminderPeriod({...at(-1),completed:true},date),'completed');
});
test('no queries or deliveries if both automation modes are disabled', async () => {
  const f = fixture();
  const result=await runScheduledJobs({pushEnabled:false,digestEnabled:false},{
    ...f.deps,dueReminders:async()=>assert.fail('Should not query disabled jobs'),claim:async()=>assert.fail('Should not claim'),
  },now);
  assert.equal(result.ok,true);
  assert.equal(f.jobs.size,0);
});
test('overlapping scheduled runs claim each reminder and daily digest exactly once', async () => {
  const f=fixture();
  const results=await Promise.all([runScheduledJobs(config,f.deps,now),runScheduledJobs(config,f.deps,now)]);
  assert.equal(f.deliveries.length,3);
  assert.equal(results.reduce((s,r)=>s+r.sent,0),3);
  assert.equal(results.reduce((s,r)=>s+r.busy,0),3);
  assert.equal(f.jobs.get('digest:2026-12-20').status,'sent');
  assert.ok(f.deliveries.includes('digest:2026-12-20:'+id));
  const again=await runScheduledJobs(config,f.deps,now);
  assert.equal(again.sent,0);
  assert.equal(f.deliveries.length,3);
});
test('provider error and unconfirmed final write never re-send; other jobs continue', async () => {
  const f=fixture();
  f.deps.deliverReminder=async id=>{f.deliveries.push(id); if(id==='r1') throw new Error('ambiguous provider timeout'); return 'sent';};
  const finish=f.deps.finish;
  f.deps.finish=async(key,outcome)=>{if(key==='reminder:r2') throw new Error('DB failure'); return finish(key,outcome);};
  const result=await runScheduledJobs(config,f.deps,now);
  assert.equal(result.ok,false);
  assert.equal(result.uncertain,1);
  assert.equal(result.failed,1);
  assert.equal(result.sent,1);
  assert.equal(f.jobs.get('reminder:r1').status,'uncertain');
  assert.equal(f.jobs.get('reminder:r2').status,'claimed');
  await runScheduledJobs(config,f.deps,now);
  assert.equal(f.deliveries.length,3);
});
test('before local digest hour no digest claim or sending; next day has new key', async () => {
  const f=fixture(); const cfg={...config,pushEnabled:false};
  await runScheduledJobs(cfg,f.deps,new Date('2026-12-20T01:00:00Z'));
  assert.equal(f.jobs.size,0);
  await runScheduledJobs(cfg,f.deps,now);
  await runScheduledJobs(cfg,f.deps,new Date('2026-12-21T03:00:00Z'));
  assert.equal(f.jobs.size,2);
});
test('claim failure prevents provider delivery', async () => {
  const f=fixture(); f.deps.claim=async()=>{throw new Error('DB offline');};
  const result=await runScheduledJobs(config,f.deps,now);
  assert.equal(result.failed,3); assert.equal(f.deliveries.length,0); assert.equal(result.ok,false);
});
