from playwright.sync_api import sync_playwright,expect
import json,time
with sync_playwright() as pw:
 b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True)
 for width in [360,1366]:
  p=b.new_page(viewport=dict(width=width,height=780))
  p.set_default_timeout(9000)
  p.on('pageerror',lambda e: print('ERR',str(e)[:130],flush=True))
  bad=[]
  base='http://127.0.0.1:3491/beta'
  def route(r):
   url=r.request.url
   if '/api/' in url: bad.append(url);r.abort();return
   if 'sandbox-member.supabase.co' not in url: r.continue_();return
   if '/authorize?' in url: r.fulfill(body='Mock Google sign in');return
   if '/user' in url:r.fulfill(json=user);return
   if '/logout' in url:r.fulfill(status=204);return
   if '/rest/v1/' in url:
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
   p.get_by_role('button',name='Reminders',exact=True).click()
   expect(p.get_by_text('Call '+name,exact=True)).to_be_visible()
   p.get_by_role('button',name='Sign out').click()
   expect(p.get_by_role('button',name='Continue with Google')).to_be_enabled()
   assert 'Company '+name not in p.locator('body').inner_text()
  assert not bad,bad
  print('PASS',width,flush=True)
  p.close()
 b.close()
