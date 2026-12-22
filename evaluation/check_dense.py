from pathlib import Path
import sys,json,time

from check_coho_ui import sync_playwright,long_example,check_audio
out=Path(sys.argv[1]);out.mkdir(exist_ok=True,parents=True)
with sync_playwright() as w:
    b=w.chromium.launch(channel="msedge",headless=True)
    p=b.new_page(viewport={"width":1430,"height":1000})
    p.set_default_timeout(400000)
    p.on("pageerror",lambda e:print("ERROR",e,flush=True))
    timings=[]
    def timing(response):
        if "/api/transcribe" in response.url:
            print(response.status,len(timings)+1,time.time(),flush=True)
            timings.append(response.status)
    p.on("response", timing)
    l=p.locator
    p.goto("http://127.0.0.1:18748/")
    f=long_example(out/'dense.wav',900,list(range(0,900,20)))
    t=time.perf_counter()
    l('#file').set_input_files(f)
    l("#transcriptWords .word").first.wait_for()
    elapsed=time.perf_counter()-t
    missing=l("#sectionWarning").inner_text()
    words=l("#transcriptWords .word").all_text_contents()
    terms={key:sum(key in word.lower() for word in words) for key in ("maya","reception","4829","0147")}
    print("elapsed",elapsed,"warning",missing,"words",len(words),terms,flush=True)
    l("#muteAll").click(timeout=5000)
    verified=check_audio(p,900)
    print("Verified",verified, "intervals",flush=True)
    p.screenshot(path=out/"dense.png")
    (out/"dense-result.json").write_text(json.dumps(dict(length_seconds=900,recordings=45,period_seconds=20,request_status=timings,seconds=round(elapsed,2),words=len(words),terms=terms,section_warning=missing,verified_export_intervals=verified),indent=2),"utf8")
    b.close()

