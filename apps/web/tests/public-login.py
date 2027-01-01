from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlparse, parse_qs
base='http://127.0.0.1:3590'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True)
    for width in (360,1366):
        page=browser.new_page(viewport={'width':width,'height':780})
        def route(r):
            if r.request.url.startswith(base+'/'):
                r.continue_()
            elif r.request.url.startswith('https://quiozhzhcbfniisuegfv.supabase.co/auth/v1/authorize?'):
                r.fulfill(body='Mock sign-in')
            else:
                r.abort()
        page.route('**/*',route)
        page.goto(base+'/workspace/')
        expect(page.get_by_role('link',name='Use this browser without signing in')).to_have_attribute('href','/device/')
        page.get_by_role('button',name='Continue with Google').click(timeout=7000)
        page.wait_for_url('**/auth/v1/authorize**',timeout=7000)
        query=parse_qs(urlparse(page.url).query)
        assert query['redirect_to']==[base+'/workspace/']
        assert query['provider']==['google'] and 'code_challenge' in query
        assert 'gmail' not in page.url
        page.close()
    browser.close()
