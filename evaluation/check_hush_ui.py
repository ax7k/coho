"""Local Edge test for captions, receipts, long recordings, failure isolation, retries and cancellation.
Run with an output directory as argv[1] and the local apps already running.
"""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import hashlib,wave,json,sys,time,re
ROOT=Path(__file__).resolve().parents[1]
FIX=ROOT/'Hushere/v8/web/sample.wav'

def long_example(dest,length,offsets):
    with wave.open(str(FIX)) as f:
        assert f.getnchannels()==1 and f.getframerate()==16000 and f.getsampwidth()==2
        audio=f.readframes(f.getnframes())
    stream=bytearray(32000*length)
    for offset in offsets:stream[offset*32000:offset*32000+len(audio)]=audio
    with wave.open(str(dest),'wb') as f:
        f.setnchannels(1);f.setframerate(16000);f.setsampwidth(2);f.writeframes(stream)
    return dest

def download(page,control):
    with page.expect_download(timeout=60000) as e:page.locator(control).click()
    return e.value.path()

def check_audio(page,duration):
    out=download(page,'#export')
    sha=hashlib.file_digest(out.open("rb"),"sha256").hexdigest()
    receipt=json.loads(download(page,"#receipt").read_text("utf8"))
    assert receipt['export']['sha256']==sha
    with wave.open(str(out)) as f:
        hz=f.getframerate()
        assert abs(f.getnframes()/hz-duration)<.03
        for item in receipt['mutedIntervals']:
            a,b=[round(item[k]*hz) for k in ('startSeconds','endSeconds')]
            f.setpos(a)
            assert b>a and not any(f.readframes(b-a))
    return len(receipt["mutedIntervals"])

def short(p,output):
    l=p.locator
    l("#loadSample").click()
    l("#muteAll").click()
    assert check_audio(p,19.43)==3
    l("#captions").click()
    caption=download(p,"#saveCaptions").read_text("utf8")
    assert caption.startswith("WEBVTT\n\n") and "-->" in caption
    assert all(word not in caption for word in ("Maya","Collins","202-555","4829"))
    assert "reception" in caption and "package" in caption
    p.locator("#captionDialog").screenshot(path=output/'captions.png')
    l("#captionDialog button").first.click()
    l("#undo").click()
    assert not l("#captions").is_visible()
    print("PASS real WAV receipt, silent samples and WebVTT exclusions",flush=True)

def long(p,output):
    l=p.locator
    incoming=[]
    p.on("request",lambda r:incoming.append(len(r.post_data_buffer)) if '/api/transcribe' in r.url else None)
    offsets=[5,144,278,421,579,720,870]
    start=time.monotonic()
    l('#file').set_input_files(long_example(output/'long.wav',900,offsets))
    l('#transcriptWords .word').first.wait_for(timeout=480000)
    print("Real sections",incoming,"in seconds",round(time.monotonic()-start,1),"warnings",l("#sectionWarning").inner_text(),flush=True)
    assert not l("#sectionWarning").is_visible()
    assert 5<=len(incoming)<=9 and max(incoming)<=150*32000+44
    words=l('#transcriptWords .word').all_text_contents()
    print(len(words),"words",sum('reception' in w for w in words),"requests",sum('Maya' in w for w in words),"names",flush=True)
    assert any('reception' in w for w in words)
    l("#muteAll").click()
    l("#play").click()
    p.wait_for_timeout(300)
    l("#play").click()
    l("#export").click()
    l("#cancelExport").click(timeout=3500)
    expect(l("#notice")).to_contain_text("canceled")
    assert not l("#receipt").is_visible()
    n=check_audio(p,900)
    print("PASS 15-minute file,",n,"verified mute intervals,",len(incoming),"sections, playback and canceled WAV export",flush=True)
    p.screenshot(path=output/"long-audio.png")
    return dict(seconds=900,sections=len(incoming),max_request_bytes=max(incoming),timed_words=len(words),
                synthetic_voicemails=len(offsets),reception_count=sum('reception' in w for w in words),
                muted_intervals_checked=n,hash_matches=True,all_selected_pcm_silent=True)

def failures(p,output):
    l=p.locator
    attempts=[]
    def mock(route):
        attempts.append(1)
        if len(attempts)==2:return route.fulfill(status=503,json={"error":"Simulated failure"})
        route.fulfill(json={"words":[{"start":3.0,"end":3.4,"word":"Hello"}],"text":"Hello","language":"en"})
    p.route('**/api/transcribe*',mock)
    l('#file').set_input_files(long_example(output/'retry.wav',245,[6,188]))
    l("#sectionWarning").wait_for()
    assert l("#transcriptWords .word").count()==1
    l("#transcriptAction").click()
    expect(l("#transcriptWords .word")).to_have_count(2)
    assert len(attempts)==3 and not l("#sectionWarning").is_visible()
    print("PASS injected 503 and retry of missing section only",flush=True)

if __name__=='__main__':
    output=Path(sys.argv[1]);output.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as w:
        b=w.chromium.launch(channel="msedge",headless=True)
        for label,fn in [('short',short),('failures',failures),('long',long)]:
            if len(sys.argv)>2 and label not in sys.argv[2:]:continue
            p=b.new_page(viewport={'width':1440,'height':1000})
            errors=[]
            p.on("pageerror",lambda e:errors.append(str(e)))
            p.set_default_timeout(60000)
            try:
                p.goto('http://127.0.0.1:18748/')
                result=fn(p,output)
                assert not errors, errors
                if result:(output/"long-result.json").write_text(json.dumps(result,indent=2),"utf8")
            except Exception:
                print(errors,p.locator("body").inner_text()[:800],flush=True)
                p.screenshot(path=output/"hush-error.png")
                raise
            finally:p.close()
        b.close()
