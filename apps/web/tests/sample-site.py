from playwright.sync_api import sync_playwright, expect

base = 'http://127.0.0.1:3590'
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path='/usr/bin/google-chrome', headless=True)
    for width in (360, 1366):
        page = browser.new_page(viewport={'width': width, 'height': 780})
        page.set_default_timeout(6500)
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base+'/') else route.abort())
        for private in ('inbox','beta','api/member/sync','api/accounts','.env'):
            assert page.request.get(base+'/'+private).status == 404
        page.goto(base)
        expect(page.get_by_text('Gmail sign-in is off', exact=False)).to_be_visible()
        page.goto(base+'/demo/')
        expect(page.get_by_role('heading',name='Sample inbox')).to_be_visible()
        page.get_by_role('button',name='Next steps',exact=True).click()
        expect(page.get_by_role('button',name='Next steps',exact=True)).to_have_attribute('aria-pressed','true')
        page.close()
    browser.close()
