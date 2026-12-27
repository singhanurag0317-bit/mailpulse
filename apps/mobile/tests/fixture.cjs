const http=require('node:http');
const now=new Date().toISOString();
const accounts=['first@example.org','second@example.org'].map((email,id)=>({id:String(id+1),email,label:email,lastSyncedAt:now,syncStatus:'ok'}));
const threads=accounts.map((a,i)=>({id:a.id,accountId:a.id,accountEmail:a.email,accountLabel:a.email,gmailThreadId:a.id,subject:i?'Review file':'Interview invitation',snippet:'Fictional inbox test',fromName:'Team',fromEmail:'team@example.org',lastMessageAt:now,isUnread:!i,isStarred:false,priorityTier:'NORMAL',priorityScore:0,category:'GENERAL',hasAttachments:!!i,extractedEvents:[],priorityReasons:[],messages:[],attachments:[],to:[]}));
const message = { id:'m1',fromName:'Team',fromEmail:'team@example.org',to:[accounts[1].email],date:now,
 bodyText:'Plain fallback',attachments:[], readerHtml:`<!doctype html><meta name="viewport" content="width=device-width"><p>Interview details</p><a href="https://example.org/apply?role=1&amp;source=mail" target="_blank" rel="noopener noreferrer" style="background:#5141cd;color:white;padding:8px">Apply now</a>` };
const thread = {...threads[1],messages:[message]};
http.createServer((req,res)=>{
 const p=new URL(req.url,'http://localhost').searchParams;
 const filter=p.get('filter');
 res.writeHead(200,{'Content-Type':'application/json'});
 res.end(JSON.stringify({thread,mode:'live',accessKeyRequired:true,unlocked:true,accounts,rules:[],reminders:[],threads:threads.filter(t=>(!p.get('accountId')||p.get('accountId')===t.accountId)&&(filter==='Files'?t.hasAttachments:filter==='Unread'?t.isUnread:true))}));
}).listen(8777,'127.0.0.1');
