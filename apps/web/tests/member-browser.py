from playwright.sync_api import sync_playwright,expect
import base64,time,struct,json,email as mime
from email import policy
from urllib.parse import urlparse,parse_qs
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True)
 for width in [360,1366]:
  p=b.new_page(viewport=dict(width=width,height=780))
  p.set_default_timeout(9000)
  p.on('pageerror',lambda e: print('ERR',str(e)[:130],flush=True))
  if width==360:
   p.add_init_script("Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile'})")
  bad=[]
  saved={}
  linked={}
  exchanges=[]
  reads=[]
  writes=[]
  base='http://127.0.0.1:3491/beta'
  def route(r):
   url=r.request.url
   if url.startswith('https://accounts.google.com/gsi/client'):
    r.fulfill(content_type='application/javascript',body="""
      window.google={accounts:{oauth2:{initCodeClient:opts=>({requestCode:()=>opts.callback({code:'sample'})}),initTokenClient:opts=>({requestAccessToken:()=>{
        if(!['https://www.googleapis.com/auth/gmail.readonly','https://www.googleapis.com/auth/gmail.modify'].includes(opts.scope)||opts.include_granted_scopes!==false)
          throw Error('Incorrect permission');
        if(!window.editAllowed && opts.scope.endsWith('.modify'))
          throw Error('Incorrect permission');
        opts.callback({access_token:'fixture-gmail',scope:opts.scope,expires_in:3600});
      }})}}};
    """);return
   if '/functions/v1/mailpulse-gmail' in url:
    data=r.request.post_data_json
    links=linked.setdefault(user['id'],[])
    op=data['op']
    if op=='list':r.fulfill(json=dict(accounts=links,enabled=True));return
    if op=='remove':
     links.remove(data['address']);r.fulfill(json=dict(removed=True));return
    who=address.lower() if op=='link' else data['address']
    if op=='link':
     exchanges.append(who)
     if who not in links:links.append(who)
    assert who in links
    r.fulfill(json=dict(email=who,access_token='fixture-gmail-'+who,expires_in=3600,scope='https://www.googleapis.com/auth/gmail.modify'));return
   if url.startswith('https://gmail.googleapis.com/gmail/v1/users/me/'):
    auth=r.request.headers.get('authorization','')
    who=auth.removeprefix('Bearer fixture-gmail-') if auth.startswith('Bearer fixture-gmail-') else address
    if auth.startswith('Bearer fixture-gmail-'):assert who in linked[user['id']]
    if r.request.method=='POST' and auth.startswith('Bearer fixture-gmail'):
     if '/send' in url:assert who==address.lower()
     writes.append((url.split('/users/me/')[-1],r.request.post_data_json))
     r.fulfill(json={'id':'m1'});return
    if r.request.method!='GET' or not auth.startswith('Bearer fixture-gmail'):
     bad.append(url);r.abort();return
    reads.append(url)
    if url.endswith('/profile'): r.fulfill(json={'emailAddress':who})
    elif '/messages?' in url: r.fulfill(json=dict(messages=[dict(id='m1')]))
    elif 'format=full&fields=' in url:
     r.fulfill(json=dict(id='m1',internalDate='1798588800000',labelIds=['UNREAD'],snippet='Interview shortlist',
      payload=dict(headers=[dict(name='Subject',value='Mail for '+name),dict(name='From',value='Fictional sender <sender@example.org>')])))
    elif 'format=full' in url:
     html=b'<p>Hello from the test inbox</p><script>window.alert(1)</script><a href="https://example.org/">Details</a>'
     r.fulfill(json=dict(threadId='t1',payload=dict(headers=[dict(name='From',value='Example <example@example.org>'),dict(name='Message-ID',value='<ref@example.org>')],parts=[
      dict(mimeType='text/html',body=dict(data=base64.urlsafe_b64encode(html).decode())),
      dict(parts=[dict(filename='notes.txt',body=dict(attachmentId='part1',size=5)),
                  dict(filename='small.txt',body=dict(data='aGk=',size=2)),
                  dict(filename='large.bin',body=dict(attachmentId='large',size=11000000))])])))
    elif url.endswith('/messages/m1/attachments/part1'): r.fulfill(json=dict(data='aGVsbG8='))
    else:bad.append(url);r.abort()
    return
   if '/api/' in url: bad.append(url);r.abort();return
   if 'sandbox-member.supabase.co' not in url: r.continue_();return
   if '/authorize?' in url: r.fulfill(body='Mock Google sign in');return
   if '/user' in url:r.fulfill(json=user);return
   if '/logout' in url:r.fulfill(status=204);return
   if '/rest/v1/' in url:
    if 'member_snoozes' in url:
     if r.request.method=='POST':
      assert r.request.post_data_json['owner_id']==user['id']
      r.fulfill(status=201);return
     assert 'owner_id=eq.'+user['id'] in url
     r.fulfill(json=[]);return
    if 'member_priority_rules' in url:
     if r.request.method=='POST':
      body=r.request.post_data_json
      assert body['owner_id']==user['id']
      saved[user['id']]=body['rules']
      r.fulfill(status=201);return
     assert 'owner_id=eq.'+user['id'] in url
     r.fulfill(json=[dict(rules=saved[user['id']])] if user['id'] in saved else []);return
    if 'owner_id=eq.'+user['id'] not in url:bad.append(url)
    if 'member_applications' in url:
     r.fulfill(json=[dict(id='7',company='Company '+name,role='Developer',status='Interview',notes='',history=[],updated_at='2026-12-30T10:00:00Z')])
    elif 'member_reminders' in url:
     r.fulfill(json=[dict(id='9',title='Call '+name,due_at='2026-12-31T10:00:00Z',completed=False,created_at='2026-12-29T11:00:00Z')])
    else:bad.append(url);r.abort()
    return
   bad.append(url);r.abort()
  p.route('**/*',route)
  p.goto(base)
  if width==360:
   expect(p.get_by_text('Install MailPulse on your phone',exact=True)).to_be_visible()
  else:
   expect(p.get_by_text('The app is available on mobile.',exact=False)).to_be_visible()
   expect(p.get_by_text('Install MailPulse on your phone',exact=True)).to_have_count(0)
  for title,path in [('Privacy policy','/privacy'),('Terms of service','/terms')]:
   expect(p.get_by_role('link',name=title,exact=True)).to_have_attribute('href',path)
  manifest=p.locator('link[rel="manifest"]').get_attribute('href')
  assert manifest=='/member.webmanifest',manifest
  app=p.request.get('http://127.0.0.1:3491'+manifest).json()
  assert app['start_url']=='/beta' and app['scope']=='/beta' and app['display']=='standalone'
  for icon in app['icons']:
   png=p.request.get('http://127.0.0.1:3491'+icon['src'])
   assert png.ok and png.headers['content-type'].startswith('image/png'),png.status
   assert '%dx%d'%struct.unpack('>II',png.body()[16:24])==icon['sizes']
  assert p.request.post('http://127.0.0.1:3491/api/member/sync?action=status').status==503
  p.get_by_role('button',name='Continue with Google').click()
  p.wait_for_url('**/auth/v1/authorize**')
  assert 'code_challenge=' in p.url and 'provider=google' in p.url and 'gmail' not in p.url
  for name in ['A','B']:
   user=dict(id='00000000-0000-4000-8000-00000000000'+str(ord(name)-64),email=name+'@example.org',email_confirmed_at='2025-01-01T00:00:00Z')
   session=dict(user=user,access_token='fixture',refresh_token='test',expires_at=int(time.time())+3600,token_type='bearer')
   p.goto(base)
   p.evaluate('(s)=>localStorage.setItem("mailpulse-member-sandbox-member.supabase.co", JSON.stringify(s))',session)
   p.reload()
   expect(p.get_by_text('Company '+name,exact=True)).to_be_visible()
   menu=p.get_by_role('button',name='Menu',exact=True)
   drawer=p.get_by_role('dialog',name='Workspace menu')
   if width==360:
    expect(p.get_by_role('link',name='Home')).to_have_count(0)
    menu.click()
    expect(drawer).to_be_visible()
    expect(drawer.get_by_text(user['email'],exact=True)).to_be_visible()
    drawer.get_by_role('button',name='Close menu').click()
    expect(drawer).to_be_hidden()
    menu.click()
    drawer.get_by_role('button',name='Reminders',exact=True).click()
    expect(drawer).to_be_hidden()
   else:
    expect(menu).to_have_count(0)
    p.get_by_role('button',name='Reminders',exact=True).click()
   expect(p.get_by_text('Call '+name,exact=True)).to_be_visible()
   p.get_by_role('button',name='Inbox',exact=True).click()
   connect=p.get_by_role('button',name='Read only for this tab')
   expect(connect).to_be_enabled()
   address='wrong@example.org'
   reads.clear();writes.clear()
   connect.click()
   expect(p.get_by_text('Choose the same Gmail address',exact=False)).to_be_visible()
   assert len(reads)==1 and reads[0].endswith('/profile')
   address=user['email']
   connect.click()
   expect(p.get_by_text('Mail for '+name,exact=True)).to_be_visible()
   def navigate(label):
    if width==360:menu.click()
    (drawer if width==360 else p).get_by_role('button',name=label,exact=True).click()
   expect(p.get_by_text('Important · P2',exact=True)).to_be_visible()
   p.get_by_role('button',name='Important',exact=True).click()
   expect(p.get_by_role('heading',name='Important',exact=True)).to_be_visible()
   navigate('Jobs & Interviews')
   expect(p.get_by_text('Mail for '+name,exact=True)).to_be_visible()
   navigate('Priority Rules')
   rules=p.get_by_role('dialog',name='Priority Rules')
   rules.get_by_placeholder('Rule name',exact=False).fill('VIP '+name)
   rules.get_by_placeholder('name@company.com').fill('sender@example.org')
   rules.get_by_role('button',name='Save rule').click()
   expect(rules.get_by_text('VIP '+name,exact=True)).to_be_visible()
   rules.get_by_role('button',name='Close priority rules').click()
   expect(p.get_by_text('Important · P1',exact=True)).to_be_visible()
   navigate('Inbox')
   for label,term in [('Unread','is:unread'),('Starred','is:starred'),('Files','has:attachment'),('All','')]:
    control=p.get_by_role('button',name=label,exact=True)
    control.click()
    expect(control).to_have_attribute('aria-pressed','true')
    last=next(url for url in reversed(reads) if '/messages?' in url and 'maxResults=15' in url)
    assert parse_qs(urlparse(last).query).get('q',[''])[0]==term
   assert p.get_by_role('group',name='Inbox filters').evaluate('(e)=>e.scrollWidth<=e.clientWidth')
   p.get_by_text('Mail for '+name,exact=True).click()
   p.get_by_text('Snooze in MailPulse',exact=True).click()
   p.get_by_role('button',name='In 3 hours').click()
   expect(p.get_by_text('Snoozed in MailPulse.',exact=True)).to_be_visible()
   navigate('Snoozed')
   p.get_by_text('Mail for '+name,exact=True).click()
   p.get_by_role('button',name='Unsnooze',exact=True).click()
   expect(p.get_by_text('Returned to your MailPulse inbox.',exact=True)).to_be_visible()
   navigate('Inbox')
   p.get_by_text('Mail for '+name,exact=True).click()
   frame=p.frame_locator('iframe[title="Email content"]')
   expect(frame.get_by_role('link',name='Details')).to_have_attribute('href','https://example.org/')
   expect(frame.locator('script')).to_have_count(0)
   assert not any('/attachments/' in u for u in reads)
   expect(p.get_by_text('Over 10 MB · Use Gmail')).to_be_visible()
   for filename,expected in [('small.txt',b'hi'),('notes.txt',b'hello')]:
    with p.expect_download() as pending:
     p.get_by_role('button',name='Download '+filename).click()
    assert pending.value.suggested_filename==filename
    assert pending.value.path().read_bytes()==expected
   assert sum('/attachments/' in u for u in reads)==1
   def button(label):return p.get_by_role('button',name=label,exact=True)
   expect(button('Compose')).to_have_count(0)
   assert not writes
   p.evaluate("window.editAllowed=true")
   button('Enable sending and organizing').click()
   button('Star').click()
   expect(button('Unstar')).to_be_visible()
   assert writes[-1]==('messages/m1/modify',{'addLabelIds':['STARRED']})
   button('Mark read').click()
   expect(button('Mark unread')).to_be_visible()
   assert writes[-1][1]=={'removeLabelIds':['UNREAD']}
   button('Reply').click()
   expect(p.get_by_label('To',exact=True)).to_have_value('example@example.org')
   p.get_by_label('Message',exact=True).fill('Hello ✓')
   p.once('dialog',lambda d:d.dismiss())
   button('Send').click()
   assert len(writes)==2
   p.once('dialog',lambda d:d.accept())
   button('Send').click()
   expect(p.get_by_text('Sent via Gmail.')).to_be_visible()
   path,data=writes[-1]
   assert path=='messages/send' and data['threadId']=='t1'
   msg=mime.message_from_bytes(base64.urlsafe_b64decode(data['raw']+'==='),policy=policy.default)
   assert msg['From']==address.lower() and msg['To']=='example@example.org' and msg['In-Reply-To']=='<ref@example.org>'
   assert msg.get_content()=='Hello ✓'
   button('Forward text').click()
   assert 'Hello from the test inbox' in p.get_by_label('Message',exact=True).input_value()
   p.once('dialog',lambda d:d.accept())
   button('Discard').click()
   button('Compose').click()
   expect(p.get_by_label('To',exact=True)).to_have_value('')
   p.once('dialog',lambda d:d.accept())
   button('Discard').click()
   p.once('dialog',lambda d:d.dismiss())
   button('Trash').click()
   assert len(writes)==3
   button('Archive').click()
   expect(p.get_by_text('Archived in Gmail.')).to_be_visible()
   assert writes[-1]==('messages/m1/modify',{'removeLabelIds':['INBOX']})
   assert not p.evaluate("JSON.stringify([localStorage, sessionStorage]).includes('fixture-gmail')")
   for number in range(2,7):
    address=f'mail{number}@example.org'
    button('+ Add account').click()
    expect(p.locator('.mail-card')).to_have_count(number)
   expect(button('6 accounts linked')).to_be_disabled()
   assert len(linked[user['id']])==6
   before=len(exchanges)
   p.reload()
   button('Inbox').click()
   expect(p.locator('.mail-card')).to_have_count(6)
   assert len(exchanges)==before
   p.locator('summary.mailbox-banner').click()
   p.get_by_role('button',name='mail3@example.org Connected',exact=False).click()
   expect(p.locator('.mail-card')).to_have_count(1)
   expect(p.locator('.mail-card')).to_contain_text('mail3@example.org')
   button('Compose').click()
   expect(p.get_by_text('From · mail3@example.org',exact=True)).to_be_visible()
   p.once('dialog',lambda d:d.accept())
   button('Discard').click()
   p.locator('summary.mailbox-banner').click()
   p.once('dialog',lambda d:d.accept())
   button('Disconnect mail3@example.org').click()
   expect(p.locator('.mail-card')).to_have_count(5)
   assert len(linked[user['id']])==5
   if width==360:menu.click()
   p.get_by_role('button',name='Sign out').click()
   expect(p.get_by_role('button',name='Continue with Google')).to_be_enabled()
   assert 'Company '+name not in p.locator('body').inner_text()
  assert not bad,bad
  print('PASS',width,flush=True)
  p.close()
 b.close()
