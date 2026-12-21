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
tap(items,'Files')
items=check('Review file','second@example.org')
assert not any('Interview invitation' in l for l,b in items)
tap(items,'Unread')
items=check('Interview invitation')
tap(items,'Dark')
items=check('Light','Compose','Star','Archive')
tap(items,'All accounts')
check('first@example.org','second@example.org','Manage accounts')
