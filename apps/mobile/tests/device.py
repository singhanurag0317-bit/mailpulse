import re, subprocess, time, xml.etree.ElementTree as ET
def shell(*args):
    return subprocess.check_output(['adb','shell',*args])
def read():
    time.sleep(1)
    shell('uiautomator','dump','/sdcard/view.xml')
    items = list(ET.fromstring(shell('cat','/sdcard/view.xml')).iter('node'))
    return [(n.get('text')+' '+n.get('content-desc'),list(map(int,re.findall(r'\d+',n.get('bounds'))))) for n in items]
def check(*names):
    items = read()
    print(items,flush=True)
    if any("example.org" in label for label,b in items):
        import io, base64
        from PIL import Image
        img=Image.open(io.BytesIO(subprocess.check_output(["adb","exec-out","screencap","-p"]))).convert("RGB")
        img.thumbnail((360,750))
        out=io.BytesIO()
        img.save(out,format="JPEG",quality=68)
        print("FixtureImage="+base64.b64encode(out.getvalue()).decode(),flush=True)
    for name in names:
        assert any(name.lower() in label.lower() and x2>x1 and y2>y1 for label,(x1,y1,x2,y2) in items), name
    return items
def tap(items,name):
    x,y,w,h = next(b for l,b in items if name.lower() in l.lower())
    shell('input','tap',str((x+w)//2),str((y+h)//2))
items=check('Inbox','Compose','Refresh','Dark','All accounts','first@example.org','Star','Archive','Unread','Files')
assert any('Interview invitation' in label for label,_ in items), 'First inbox card must be readable'
tap(items,'Files')
items=check('Review file','second@example.org')
assert not any('Interview invitation' in l for l,b in items)
tap(items,'Review file')
items=check('Plain text','Back','Reply','Forward','More','Details')
tap(items,'More')
items=check('Close','Archive','Star','Snooze','Trash')
tap(items,'Close')
items=check('Details')
tap(items,'Details')
items=check('To second@example.org','Hide')
tap(items,'Hide')
items=check('Plain text')
tap(items,'Plain text')
items=check('Plain fallback','Formatted email')
tap(items,'Back')
items=check('Unread')
tap(items,'Unread')
items=check('Interview invitation')
tap(items,'Dark')
items=check('Light','Compose','Star','Archive')
tap(items,'All accounts')
check('first@example.org','second@example.org','Manage accounts')

# Hold the first access check open, then return the same 401 as a locked workspace.
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Event, Thread
started, release = Event(), Event()
class Locked(BaseHTTPRequestHandler):
    def do_GET(self):
        started.set()
        release.wait(14)
        self.send_response(401)
        self.end_headers()
        self.wfile.write(b'{}')
with ThreadingHTTPServer(('127.0.0.1',8778),Locked) as server:
    Thread(target=server.serve_forever, daemon=True).start()
    shell('am','force-stop','com.mailpulse.app')
    subprocess.check_call(['adb','reverse','tcp:8777','tcp:8778'])
    shell('am','start','-W','com.mailpulse.app/.MainActivity')
    assert started.wait(15)
    try:
        opening=check('Opening MailPulse')
        assert not any('Connect your Gmail' in l or 'Retry connection' in l for l,b in opening)
    finally:
        release.set()
    check('Unlock MailPulse','Access key')
    server.shutdown()
