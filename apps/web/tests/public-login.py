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
        page.wait_for_url(base+'/')
        page.get_by_role('link',name='Get started' if width>759 else 'Open mobile app').first.click()
        expect(page.get_by_role('heading',name='Welcome to MailPulse')).to_be_visible()
        for w,h in ([(320,568),(360,640),(390,844),(568,320),(844,390)] if width==360 else [(1024,600),(1280,720),(1366,768),(1440,900)]):
            page.set_viewport_size({'width':w,'height':h})
            assert page.locator('main').evaluate('(e)=>e.scrollHeight<=e.clientHeight && e.scrollWidth<=e.clientWidth'),(w,h)
            expect(page.get_by_role('link',name='Terms of service')).to_be_in_viewport()
        expect(page.get_by_role('link',name='Home')).to_have_attribute('href','/')
        expect(page.get_by_role('link',name='Continue as guest')).to_have_attribute('href','/device/')
        page.get_by_role('button',name='Continue with Google').click(timeout=7000)
        page.wait_for_url('**/auth/v1/authorize**',timeout=7000)
        query=parse_qs(urlparse(page.url).query)
        assert query['redirect_to']==[base+'/workspace/']
        assert query['provider']==['google'] and 'code_challenge' in query
        assert 'gmail' not in page.url
        page.close()
    browser.close()
