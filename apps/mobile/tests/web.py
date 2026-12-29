from playwright.sync_api import sync_playwright,expect
import os
with sync_playwright() as pw:
    b=pw.chromium.launch(executable_path='/usr/bin/google-chrome',headless=True)
    for width,height in [(360,750),(1366,850),(320,700),(390,844)]:
        p=b.new_page(viewport=dict(width=width,height=height))
        p.set_default_timeout(5000)
        p.route('**/api/**',lambda route:route.fulfill(response=route.fetch(url='http://127.0.0.1:8777/api/data')))
        p.goto('http://127.0.0.1:3489/inbox')
        def exact(name):return p.get_by_text(name,exact=True).filter(visible=True).first
        def button(name):return p.get_by_role('button',name=name,exact=True).first
        expect(exact('Interview invitation')).to_be_visible()
        import base64
        if width in (320,360,1366): print("WebImage="+base64.b64encode(p.screenshot(type="jpeg",quality=67)).decode(),flush=True)
        for name in ['Compose','Refresh','Files','Unread','Star','Archive']:
            expect(button(name)).to_be_visible()
        button('Files').click()
        expect(exact('Review file')).to_be_visible()
        expect(exact('Interview invitation')).to_have_count(0)
        button('Unread').click()
        expect(exact('Interview invitation')).to_be_visible()
        expect(exact('Review file')).to_have_count(0)
        button('All').click()
        p.get_by_label('Switch mailbox').select_option('2')
        expect(exact('Review file')).to_be_visible()
        expect(exact('Interview invitation')).to_have_count(0)
        button('Dark mode').click()
        expect(button('Light mode')).to_be_visible()
        expect(p.locator('.mailbox-banner')).to_contain_text('second@example.org')
        expect(p.locator('.mail-action').first).to_be_in_viewport()
        if width == 360: print('NightImage='+base64.b64encode(p.screenshot(type='jpeg',quality=67)).decode(),flush=True)
        assert p.evaluate('document.documentElement.scrollWidth <= window.innerWidth')
        if width < 768:
            expect(button('Tracker')).to_be_visible()
            expect(button('Important')).to_be_visible()
            button('Inbox').click()
            expect(button('Refresh')).to_be_in_viewport()
            expect(button('Light mode')).to_be_in_viewport()
            expect(button('Archive')).to_be_in_viewport()
        exact('Review file').click()
        reader=p.frame_locator('iframe[title="Email content"]')
        apply=reader.get_by_role('link',name='Apply now')
        expect(apply).to_have_attribute('href','https://example.org/apply?role=1&source=mail')
        p.context.route("https://example.org/**",lambda r:r.fulfill(body="Application page"))
        with p.expect_popup(timeout=5000) as popup:
            apply.click()
        expect(popup.value).to_have_url('https://example.org/apply?role=1&source=mail')
        popup.value.close()
        button('Plain text').click()
        expect(exact('Plain fallback')).to_be_visible()
        print('Passed',width)
        p.close()
    b.close()
