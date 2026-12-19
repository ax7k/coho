"""Verify standalone audio and MP4 listening pages contain only the checked media and filtered cues."""
import base64,hashlib,sys,re,json
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from check_hush_ui import download

def run(out):
    out.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as w:
        b=w.chromium.launch(channel="msedge",headless=True)
        for fmt in ("wav","mp4"):
            p=b.new_page(viewport={"width":1400,"height":1000})
            p.set_default_timeout(100000)
            errors=[]
            p.on("pageerror",lambda e:errors.append(str(e)))
            l=p.locator
            p.goto("http://127.0.0.1:18748/"+("#sample" if fmt=="wav" else ""))
            if fmt=="mp4":l("#loadVideoSample").click()
            l("#muteAll").click()
            media=download(p,'#export')
            receipt=json.loads(download(p,"#receipt").read_text("utf8"))
            l("#captions").click()
            assert not l("#savePage").is_enabled()
            l("#pageChecked").check()
            with p.expect_download(timeout=9000) as page_event:l("#savePage").click()
            offline=out/("listen-"+fmt+".html")
            page_event.value.save_as(offline)
            src=offline.read_text('utf8')
            found=re.findall(r'src="data:(?:audio/wav|video/mp4);base64,([^"]+)"',src)
            assert len(found)==1
            raw=base64.b64decode(found[0],validate=True)
            assert hashlib.sha256(raw).hexdigest()==receipt['export']['sha256']
            assert media.read_bytes()==raw
            plain=src.replace(found[0],"")
            assert all(t not in plain for t in ["Maya","Collins","202-555","4829","voicemail.wav","Delivery screen recording","Delivery voicemail"])
            assert 'reception' in plain and "package" in plain
            p.keyboard.press("Escape");l("#undo").click()
            assert l("#captions").is_hidden()
            p.close()
            p=b.new_page(viewport={"width":1160,"height":960},device_scale_factor=1.2)
            requests=[]
            p.on("pageerror",lambda e:errors.append(str(e)))
            p.on("request",lambda r:requests.append(r.url) if r.url.startswith('http') else None)
            p.goto(offline.resolve().as_uri())
            l=p.locator
            assert l(".mute").count()==3
            l(".cue").filter(has_text="reception").click(timeout=5000)
            p.wait_for_timeout(250)
            tag='audio' if fmt=="wav" else 'video'
            state=l(tag).evaluate("el=>[el.paused,el.currentTime,el.duration]")
            assert not state[0] and state[1]>10 and state[2]>19,state
            l(tag).evaluate("el=>el.pause()")
            expect(l('[aria-current="true"]')).to_contain_text("reception")
            p.screenshot(path=out/("playing-"+fmt+".png"),full_page=True)
            p.set_viewport_size({"width":380,"height":860})
            assert p.evaluate("document.documentElement.scrollWidth<=innerWidth")
            assert not requests and not errors,(requests,errors)
            print("PASS",fmt,offline.stat().st_size,"bytes, hash matches, 3 mutes, offline playback, safe captions, mobile",flush=True)
            p.close()
        b.close()
if __name__=="__main__":run(Path(sys.argv[1]))
