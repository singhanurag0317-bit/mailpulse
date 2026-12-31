const assert = require('node:assert/strict');
const { test } = require('node:test');
const db = require('../.test-build/supabase.js');
const gmail = require('../.test-build/gmail.js');
const crypto = require('../.test-build/crypto.js');
const push = require('../.test-build/push.js');
const { GmailReadError } = require('../.test-build/gmail-sync.js');
const { syncAllGmailAccounts } = require('../.test-build/sync-engine.js');

// A small in-memory query adapter, deliberately not a Postgres/RLS test.
// No network or real OAuth tokens are used.
function fixture({ account = {}, threads = [], inbox = ['new'], delta, getThread, failSave = false } = {}) {
  const rows = {
    email_accounts: [{ id:'acct', email:'mail@example.invalid', label:'Test', encrypted_refresh_token:'synthetic', sync_status:'ok', sync_history_id:'100', updated_at:'2020-01-01T00:00:00Z', ...account }],
    email_threads: threads.map(t=>({ id:t.gmail_thread_id, account_id:'acct', is_trashed:false, updated_at:'2020-01-01T00:00:00Z', ...t })),
    priority_rules: [],
  };
  const calls = [];
  let version = 0;
  db.getSupabaseAdmin = () => ({ from: table => {
    let mode = 'read', payload, count = Infinity, filters = [], single = false;
    const builder = {
      select: () => builder,
      eq: (key,val) => { filters.push(row=>row[key]===val); return builder; },
      in: (key,vals) => { filters.push(row=>vals.includes(row[key])); return builder; },
      lt: (key,val) => { filters.push(row=>row[key]<val); return builder; },
      order: () => builder,
      limit: n => {count=n; return builder;},
      update: val => {mode='update';payload=val;return builder;},
      upsert: val => {mode='upsert';payload=val;return builder;},
      maybeSingle: () => {single=true; return builder;},
      single: () => {single=true;return builder;},
      then: (resolve,reject) => Promise.resolve().then(() => {
        let selected = rows[table].filter(row=>filters.every(f=>f(row))).slice(0,count);
        if (mode==='update') {
          for (const row of selected) Object.assign(row,payload,{updated_at:new Date(Date.now()+ ++version).toISOString()});
        }
        if (mode==='upsert') {
          if (failSave) return {data:null,error:{message:'mock failure',code:'23514'}};
          let row=rows[table].find(r=>r.account_id===payload.account_id && r.gmail_thread_id===payload.gmail_thread_id);
          if (!row) {row={id:payload.gmail_thread_id};rows[table].push(row);}
          Object.assign(row,payload,{updated_at:new Date(Date.now()+ ++version).toISOString()});
          selected=[row];
        }
        return {data:single ? (selected[0] ? {...selected[0]} : null) : selected.map(r=>({...r})),error:null};
      }).then(resolve,reject),
    };
    return builder;
  } });
  crypto.decryptSecret = () => 'synthetic';
  gmail.refreshAccessToken = async () => 'synthetic';
  gmail.gmailGetHistoryId = async () => { calls.push('profile'); return '150'; };
  gmail.gmailListThreadIds = async () => { calls.push('inbox'); return inbox; };
  gmail.gmailGetHistoryDelta = async (_, cursor) => { calls.push('history:'+cursor); return delta ? delta() : {threadIds:['new'],checkpoint:'120',morePending:false}; };
  gmail.gmailGetThread = async (_,id) => {
    calls.push('thread:'+id);
    if (getThread) return getThread(id);
    return rawThread(id,['INBOX','UNREAD']);
  };
  push.sendNewMailNotification = async () => ({sent:0});
  delete process.env.GMAIL_PUBSUB_TOPIC;
  return {rows,calls};
}
function rawThread(id, labels) {
  return {id,messages:[{id:'m-'+id,threadId:id,labelIds:labels,snippet:'Synthetic message',internalDate:'1797724800000',payload:{headers:[{name:'From',value:'Synthetic <mail@example.invalid>'},{name:'Subject',value:'Synthetic message'}]}}]};
}
test('incremental sync advances checkpoint only after all saves; reconciles confirmed missing rows', async () => {
  const f=fixture({threads:[{gmail_thread_id:'old'}],delta:()=>({threadIds:['new','old','sent'],checkpoint:'120',morePending:false}),getThread:id=>{
    if(id==='old') throw new GmailReadError(404);
    return rawThread(id,id==='sent'?['SENT']:['INBOX','UNREAD']);
  }});
  const result = await syncAllGmailAccounts();
  assert.equal(result[0].synced,2);
  assert.equal(result[0].error,undefined);
  assert.equal(f.rows.email_accounts[0].sync_history_id,'120');
  assert.equal(f.rows.email_threads.find(t=>t.gmail_thread_id==='old').is_trashed,true);
  assert.equal(f.rows.email_threads.some(t=>t.gmail_thread_id==='sent'),false);
  assert.deepEqual(f.calls.sort(),['history:100','inbox','thread:new','thread:old','thread:sent'].sort());
});
test('failed save never advances cursor or successful sync timestamp', async () => {
  const f=fixture({failSave:true,account:{last_synced_at:'2020-01-01T00:00:00Z'}});
  const result=await syncAllGmailAccounts();
  assert.equal(result[0].failedThreads,1);
  assert.match(result[0].error,/database constraint/);
  assert.equal(f.rows.email_accounts[0].sync_history_id,'100');
  assert.equal(f.rows.email_accounts[0].last_synced_at,'2020-01-01T00:00:00Z');
  assert.equal(f.rows.email_accounts[0].sync_status,'error');
});
test('expired Gmail cursor captures profile before bounded bootstrap; old schema remains usable', async () => {
  const f=fixture({delta:()=>{throw new GmailReadError(404);}});
  await syncAllGmailAccounts();
  assert.deepEqual(f.calls.slice(0,3),['history:100','profile','inbox']);
  assert.equal(f.rows.email_accounts[0].sync_history_id,'150');
  const old=fixture();
  delete old.rows.email_accounts[0].sync_history_id;
  const result=await syncAllGmailAccounts();
  assert.equal(result[0].error,undefined);
  assert.deepEqual(old.calls,['inbox','thread:new']);
  assert.equal('sync_history_id' in old.rows.email_accounts[0],false);
});
test('another running sync is not overwritten; partial history progress is reported as incomplete', async () => {
  const busy=fixture({account:{sync_status:'syncing',updated_at:new Date().toISOString()}});
  const result=await syncAllGmailAccounts();
  assert.match(result[0].error,/already in progress/);
  assert.deepEqual(busy.calls,[]);
  assert.equal(busy.rows.email_accounts[0].sync_status,'syncing');
  const backlog=fixture({delta:()=>({threadIds:['new'],checkpoint:'105',morePending:true})});
  const partial=await syncAllGmailAccounts();
  assert.match(partial[0].error,/pending/);
  assert.equal(backlog.rows.email_accounts[0].sync_history_id,'105');
  assert.equal(backlog.rows.email_accounts[0].last_synced_at,undefined);
});

test('recent Gmail inbox repairs missing cache entries even with an empty history delta', async () => {
  const f = fixture({inbox:['new','existing'], threads:[{gmail_thread_id:'existing'}], delta:()=>({threadIds:[],checkpoint:'120',morePending:false})});
  const [result] = await syncAllGmailAccounts({fullRefresh:true});
  assert.equal(result.error,undefined);
  assert.equal(result.newThreads,1);
  assert.equal(result.synced,2);
  assert.ok(f.rows.email_threads.some(t=>t.gmail_thread_id==='new' && !t.is_archived));
  assert.equal(f.rows.email_accounts[0].sync_history_id,'120');
});
test('a revoked Gmail grant is reported safely and does not advance the cursor', async () => {
  const f = fixture();
  gmail.refreshAccessToken = async () => { throw new gmail.GmailTokenError(true); };
  const [result] = await syncAllGmailAccounts();
  assert.match(result.error,/Reconnect Gmail/);
  assert.equal(f.rows.email_accounts[0].sync_history_id,'100');
  assert.equal(f.rows.email_accounts[0].sync_status,'error');
});

test('thread errors identify Gmail response status without exposing response contents', async () => {
  const f=fixture({inbox:['new','unavailable'],getThread:id=>{
    if(id==='unavailable') throw new GmailReadError(429);
    return rawThread(id,['INBOX','UNREAD']);
  }});
  const [result]=await syncAllGmailAccounts();
  assert.equal(result.newThreads,1);
  assert.equal(result.failedThreads,1);
  assert.match(result.error,/1 Gmail read \(HTTP 429\)/);
  assert.equal(f.rows.email_accounts[0].sync_history_id,'100');
});
test('metadata with a NUL or malformed surrogate is normalized for Postgres without dropping mail', async () => {
  const f=fixture({getThread:id=>{
    const raw=rawThread(id,['INBOX','UNREAD']);
    raw.messages[0].payload.headers[1].value='Example'+String.fromCharCode(0,0xd800)+'😀';
    return raw;
  }});
  const [result]=await syncAllGmailAccounts();
  assert.equal(result.newThreads,1);
  assert.equal(result.error,undefined);
  assert.equal(f.rows.email_threads[0].subject,'Example��😀');
});

test('manual refresh prioritizes unseen mail and history without re-reading all 100 cached conversations',async()=>{
  const inbox=Array.from({length:100},(_,i)=>String(i));
  const f=fixture({inbox,threads:inbox.slice(0,99).map(gmail_thread_id=>({gmail_thread_id})),delta:()=>({threadIds:['87'],checkpoint:'125',morePending:false})});
  const [result]=await syncAllGmailAccounts({fullRefresh:true});
  const reads=f.calls.filter(c=>c.startsWith('thread:'));
  assert.equal(reads[0],'thread:99');
  assert.ok(reads.includes('thread:87'));
  assert.ok(reads.length<=14);
  assert.equal(result.newThreads,1);
  assert.equal(f.rows.email_accounts[0].sync_history_id,'125');
});
test('large initial import resumes missing mail before reporting completion',async()=>{
  const f=fixture({inbox:Array.from({length:30},(_,i)=>String(i)),account:{sync_history_id:null}});
  const [partial]=await syncAllGmailAccounts();
  assert.equal(partial.newThreads,24);
  assert.match(partial.error,/pending/);
  assert.equal(f.rows.email_accounts[0].sync_history_id,null);
  const [done]=await syncAllGmailAccounts();
  assert.equal(done.newThreads,6);
  assert.equal(done.error,undefined);
  assert.equal(f.rows.email_accounts[0].sync_history_id,'150');
});

test('ordinary inbox arrivals and replies notify once with the matching message preview', async () => {
  const now = Date.now();
  const thread = rawThread('new',['INBOX','UNREAD']);
  const add = (age, labels = ['INBOX','UNREAD']) => thread.messages.push({
    ...thread.messages[0], id:String(age), internalDate:String(now-age), labelIds:labels,
  });
  thread.messages[0].internalDate = String(now-90000000);
  add(6000);
  thread.messages.at(-1).snippet = 'Interview &amp; meeting &#128197;';
  add(5000,['INBOX','SENT','UNREAD']);
  add(4000,['INBOX','UNREAD','DRAFT']);
  add(3000,['INBOX']);
  fixture({getThread:()=>thread});
  const sent = [];
  push.sendNewMailNotification = async data => {sent.push(data); return {sent:1};};
  await syncAllGmailAccounts();
  await syncAllGmailAccounts();
  assert.deepEqual(sent,[{threadId:'new',receivedAt:new Date(now-6000).toISOString(),
    title:'Synthetic · Test',body:'Synthetic message\nInterview & meeting 📅'}]);
  add(2000);
  add(1000);
  await syncAllGmailAccounts();
  await syncAllGmailAccounts();
  assert.equal(sent.length,3);
});

test('mail previews bound long text, normalize whitespace and keep emoji intact', () => {
  const preview = push.mailPreview('A\nB', 'Work', 'A'.repeat(90), 'x'.repeat(108)+'😀rest');
  assert.equal(preview.title, 'A B · Work');
  assert.ok(preview.body.length <= 180);
  assert.equal(preview.body.split('\n').length, 2);
  assert.ok(preview.body.isWellFormed());
  assert.deepEqual(push.mailPreview('', '', '', ''), {title:'New email',body:'(No subject)'});
});

test('minute checks skip unchanged inboxes and process changed conversations only',async()=>{
  const f = fixture({delta:()=>({threadIds:[],checkpoint:'121',morePending:false})});
  assert.equal((await syncAllGmailAccounts({incrementalOnly:true}))[0].synced,0);
  assert.deepEqual(f.calls,['history:100']);
  assert.equal(f.rows.email_accounts[0].sync_history_id,'121');
  const next = fixture();
  assert.deepEqual(await syncAllGmailAccounts({mailbox:'unknown@example.invalid',incrementalOnly:true}),[]);
  const [r] = await syncAllGmailAccounts({mailbox:'mail@example.invalid',incrementalOnly:true});
  assert.equal(r.synced,1);
  assert.deepEqual(next.calls,['history:100','thread:new']);
});

test('backup checks healthy account freshness without writes or duplicate Gmail calls',async()=>{
  const last_synced_at = new Date(Date.now()-30000).toISOString();
  const f=fixture({account:{last_synced_at}});
  const before=JSON.stringify(f.rows);
  const [result]=await syncAllGmailAccounts({backup:true});
  assert.equal(result.alreadyCurrent,true);
  assert.deepEqual(f.calls,[]);
  assert.equal(JSON.stringify(f.rows),before);
  await syncAllGmailAccounts();
  assert.ok(f.calls.length);
});
test('backup handles stale, missing, invalid and failed checkpoints and reports busy accounts',async()=>{
  for(const account of [{last_synced_at:new Date(Date.now()-121000).toISOString()},{},{last_synced_at:'bad'},{sync_status:'error',last_synced_at:new Date().toISOString()}]){
    const f=fixture({account});
    const [result]=await syncAllGmailAccounts({backup:true});
    assert.ok(f.calls.length);
    assert.equal(result.alreadyCurrent,undefined);
  }
  fixture({account:{sync_status:'syncing',updated_at:new Date().toISOString()}});
  assert.match((await syncAllGmailAccounts({backup:true}))[0].error,/in progress/);
});

test('incremental checks overlap across mailboxes with a four-account cap and stable order', async () => {
  const {rows}=fixture({delta:()=>({threadIds:[],checkpoint:'130',morePending:false})});
  for(let i=1;i<6;i++) rows.email_accounts.push({...rows.email_accounts[0],id:'a'+i,email:i+'@example.invalid'});
  let active=0, peak=0;
  gmail.refreshAccessToken=async()=>{
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setImmediate(resolve));
    active--;
    return 'synthetic';
  };
  const results=await syncAllGmailAccounts({incrementalOnly:true});
  assert.equal(peak,4);
  assert.deepEqual(results.map(r=>r.accountId),rows.email_accounts.map(a=>a.id));
  assert.ok(results.every(r=>!r.error));
});
test('push waits for a concurrent check then reads the updated cursor once',async()=>{
  const {syncGmailEvent}=require('../.test-build/sync-engine.js');
  const {rows,calls}=fixture({account:{sync_status:'syncing',updated_at:new Date().toISOString()}});
  const account=rows.email_accounts[0], delays=[];
  assert.equal(await syncGmailEvent(account.email,async ms=>{
    delays.push(ms);
    account.sync_status='ok';
    account.sync_history_id='110';
  }),true);
  assert.deepEqual(delays,[300]);
  assert.deepEqual(calls,['history:110','thread:new']);
});
test('persistent contention requests redelivery without taking over a lease',async()=>{
  const {syncGmailEvent}=require('../.test-build/sync-engine.js');
  const {rows,calls}=fixture({account:{sync_status:'syncing',updated_at:new Date().toISOString()}});
  const delays=[];
  assert.equal(await syncGmailEvent(rows.email_accounts[0].email,async ms=>delays.push(ms)),false);
  assert.deepEqual(delays,[300,700,1500,2500]);
  assert.deepEqual(calls,[]);
});
test('revoked accounts trigger one generic warning per batch and no repeated minute alerts',async()=>{
  const {rows}=fixture();
  rows.email_accounts.push({...rows.email_accounts[0],id:'second',email:'second@example.invalid'});
  let alerts=0;
  push.sendReconnectNotification=async()=>{alerts++;throw Error('offline')};
  gmail.refreshAccessToken=async()=>{throw new gmail.GmailTokenError(false)};
  await syncAllGmailAccounts();
  assert.equal(alerts,0);
  gmail.refreshAccessToken=async()=>{throw new gmail.GmailTokenError(true)};
  await syncAllGmailAccounts();
  await syncAllGmailAccounts();
  assert.equal(alerts,1);
  assert.ok(rows.email_accounts.every(a=>a.sync_status==='error' && a.sync_history_id==='100'));
});

const { readerDocument, previewText } = require('../.test-build/mail-reader.js');
test('newsletter preheader padding is invisible for new and already cached messages', () => {
  const padding = '&#8199; &#65279; &#847;'.repeat(80);
  const html = '<p>Eligible!'+padding+'</p><p>Apply &amp; interview</p>';
  const parsed = gmail.parseGmailMessage({id:'n',payload:{mimeType:'text/html',body:{data:Buffer.from(html).toString('base64url')}}});
  assert.equal(parsed.bodyText, 'Eligible!\nApply & interview');
  assert.equal(previewText('Eligible!'+padding+' &#65'), 'Eligible!');
  assert.doesNotMatch(readerDocument(parsed.bodyHtml,parsed.bodyText), /&#8199;|\u034f|\ufeff|\u2007/);
});
test('newsletter buttons keep their URL and inline design without active sender content', () => {
  const html = readerDocument('<table><tr><td><a style="background-color:#5141cd;padding:12px" href="https://example.org/apply?a=1&amp;b=2">Apply now</a></td></tr></table><script>bad()</script><img src="https://example.org/logo" onerror="bad()"><a href="javascript:bad()">x</a><form action="https://example.org"><input></form>', '');
  assert.match(html,/href="https:\/\/example.org\/apply\?a=1&amp;b=2"/);
  assert.match(html,/background-color:#5141cd/);
  assert.match(html,/target="_blank" rel="noopener noreferrer"/);
  assert.match(html,/img-src 'none'/);
  assert.doesNotMatch(html,/bad\(|<script|onerror|<form|<input|javascript:/i);
});
test('plain mail links are clickable, markup stays inert',()=>{
  const html = readerDocument(undefined,'<script>x</script> Visit https://example.org/apply. Email me@example.org');
  assert.match(html,/href="https:\/\/example.org\/apply"/);
  assert.match(html,/href="mailto:me@example.org"/);
  assert.doesNotMatch(html,/<script>/);
});
test('sender title tags outside the document head do not leak hidden preview text',()=>{
  const html='<div>Visible</div><title><!--hidden content--></title>';
  assert.equal(gmail.parseGmailMessage({id:'m',payload:{mimeType:'text/html',body:{data:Buffer.from(html).toString('base64url')}}}).bodyText,'Visible');
  assert.doesNotMatch(readerDocument(html,''), /hidden content/);
});
test('private image mode keeps useful links and strips one-pixel trackers',()=>{
  const html = readerDocument('<a href="https://example.org/jobs"><img width="24" src="https://example.org/icon" alt="Notifications, 9+ new notifications"></a><img src="https://example.org/track" width="1"><img alt="&lt;script&gt;bad&lt;/script&gt;" src="cid:no">','');
  assert.match(html, /class="email-image"/);
  assert.match(html, />Notifications<\/span><\/a>/);
  assert.match(html, /img-src 'none'/);
  assert.doesNotMatch(html,/example.org\/track|<script>|src="cid:/);
  assert.match(html,/&lt;script&gt;/);
});
test('data tables preserve links and stack with safe labels without changing layout tables',()=>{
  const doc=readerDocument('<table><thead><tr><th>Project</th><th>Actions</th></tr></thead><tbody><tr><td><a href="https://example.org"><sup><img src="https://example.org/icon"></sup></a> <a href="https://example.org">Example</a></td><td><a href="https://example.org/open">Preview</a></td></tr></tbody></table><table><tr><td>Layout</td></tr></table>', '');
  assert.match(doc, /data-label="Actions"/);
  assert.match(doc, /<td>Layout<\/td>/);
  assert.equal(doc.match(/href="/g).length, 2);
  assert.doesNotMatch(doc, /View link/);
});

test('a throttled mailbox stops after the current batch and preserves the cursor during cooldown', async()=>{
  let reads=0;
  const f=fixture({inbox:Array.from({length:20},(_,i)=>'t'+i),getThread:()=>{
    reads++;
    throw new GmailReadError(403,'rate limit');
  }});
  const [first]=await syncAllGmailAccounts();
  assert.equal(reads,4);
  assert.match(first.error,/^Gmail cooldown until /);
  assert.equal(f.rows.email_accounts[0].sync_history_id,'100');
  const [again]=await syncAllGmailAccounts({fullRefresh:true});
  assert.equal(again.error,first.error);
  assert.equal(reads,4);
  f.rows.email_accounts[0].sync_error='Gmail cooldown until 2020-01-01T00:00:00.000Z UTC.';
  await syncAllGmailAccounts();
  assert.equal(reads,8);
});
