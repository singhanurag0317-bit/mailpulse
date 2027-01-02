from playwright.sync_api import sync_playwright, expect
from urllib.parse import urlparse, parse_qs
base='http://127.0.0.1:3590'
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True)
    for width in (360,1366):
        page=browser.new_page(viewport={'width':width,'height':780})
        if width==360:
            page.add_init_script("Object.defineProperty(navigator,'userAgent',{value:'Mozilla/5.0 (Linux; Android 14) Chrome/130 Mobile'})")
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
        setup=page.locator('#mobile')
        if width==360:
            page.get_by_role('link',name='Set up mobile app').click()
            page.wait_for_url(base+'/#mobile')
            expect(setup.get_by_text('Android',exact=True)).to_be_visible()
            expect(setup.get_by_text('iPhone',exact=True)).to_be_visible()
            expect(setup.locator('figure img')).to_have_count(0)
            expect(setup.get_by_role('button',name='Copy phone link')).to_have_count(0)
            setup.get_by_role('link',name='Open workspace on this phone').click()
        else:
            page.get_by_role('link',name='Mobile app',exact=True).click()
            page.wait_for_url(base+'/#mobile')
            code=setup.get_by_role('img',name='Scan to set up MailPulse on your phone')
            expect(code).to_be_in_viewport()
            assert code.evaluate('(e)=>e.complete && e.naturalWidth===410')
            expect(setup.get_by_role('link')).to_have_count(0)
            page.context.grant_permissions(['clipboard-read','clipboard-write'])
            setup.get_by_role('button',name='Copy phone link').click()
            expect(setup.get_by_text('Link copied')).to_be_visible()
            assert page.evaluate('navigator.clipboard.readText()')=='https://mailpulse-preview.onrender.com/#mobile'
            page.get_by_role('link',name='Get started').first.click()
        expect(page.get_by_role('heading',name='Welcome to MailPulse')).to_be_visible()
        for w,h in ([(320,568),(360,640),(390,844),(568,320),(844,390)] if width==360 else [(1024,600),(1280,720),(1366,768),(1440,900)]):
            page.set_viewport_size({'width':w,'height':h})
            assert page.locator('main').evaluate('(e)=>e.scrollHeight<=e.clientHeight && e.scrollWidth<=e.clientWidth'),(w,h)
            expect(page.get_by_role('link',name='Terms of service')).to_be_in_viewport()
            home=page.get_by_role('link',name='Home',exact=True)
            if w<1024:
                expect(home).to_have_count(0)
            else:
                expect(home).to_be_visible()
                expect(home).to_have_attribute('href','/')
        expect(page.get_by_role('link',name='Continue as guest')).to_have_attribute('href','/device/')
        page.get_by_role('button',name='Continue with Google').click(timeout=7000)
        page.wait_for_url('**/auth/v1/authorize**',timeout=7000)
        query=parse_qs(urlparse(page.url).query)
        assert query['redirect_to']==[base+'/workspace/']
        assert query['provider']==['google'] and 'code_challenge' in query
        assert 'gmail' not in page.url
        page.close()
    browser.close()
