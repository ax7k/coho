"""End-to-end tests for v8. Start the local apps, then pass a scratch directory."""
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
import hashlib,sys,json
from check_hush_ui import download
ROOT=Path(__file__).resolve().parents[1]

def check_hush(page,out,fmt):
    p=page.locator
    page.goto("http://127.0.0.1:18748/")
    p("#loadSample" if fmt=="wav" else "#loadVideoSample").click()
    p("#muteAll").click()
    expect(p("#editMeta")).to_contain_text("3 ranges")
    p("#editFileOpen").click()
    edit=download(page,"#saveEdits")
    data=json.loads(edit.read_text("utf8"))
    source=ROOT/("Hushere/v8/web/sample."+fmt)
    original=source.read_bytes()
    assert set(data)=={"format","edits","seconds","sha256"}
    assert data["sha256"]==hashlib.sha256(original).hexdigest()
    assert len(data["edits"])==3
    (out/f"edit-{fmt}.json").write_bytes(edit.read_bytes())
    page.keyboard.press("Escape")
    media=download(page,"#export")
    baseline=json.loads(download(page,"#receipt").read_text("utf8"))
    page.reload()
    p("#file").set_input_files(source)
    p("#muteAll").wait_for()
    p("#editFileOpen").click()
    assert p("#saveEdits").is_disabled()
    def upload(obj):
        p("#pickEdits").set_input_files(dict(name="project.json",mimeType="application/json",buffer=json.dumps(obj).encode()))
    for obj,msg in [(baseline,"receipts"),({**data,"edits":[[0,800000,.2,.2]]},"outside"),
                    ({**data,"sha256":"b"*64},"different recording")]:
        upload(obj)
        expect(p("#editsStatus")).to_contain_text(msg)
        assert p("#applyEdits").is_hidden()
    p("#pickEdits").set_input_files(dict(name="Hushere-edits.json",mimeType="application/json",buffer=edit.read_bytes()))
    p("#applyEdits").wait_for()
    assert p("#editPreview li").count()==3
    p("#editFileDialog").screenshot(path=out/("edit-"+fmt+".png"))
    page.set_viewport_size({"width":390,"height":850})
    assert page.evaluate("document.querySelector('#editFileDialog').scrollWidth<=document.querySelector('#editFileDialog').clientWidth+1")
    p("#applyEdits").click()
    expect(p("#editMeta")).to_contain_text("3 ranges")
    assert page.evaluate("document.documentElement.scrollWidth<=innerWidth+1")
    page.screenshot(path=out/("editor-mobile-"+fmt+".png"))
    page.set_viewport_size({"width":1440,"height":1000})
    restored=download(page,"#export")
    after=json.loads(download(page,"#receipt").read_text("utf8"))
    assert baseline["mutedIntervals"]==after["mutedIntervals"]
    if fmt=="wav":assert baseline["export"]["sha256"]==after["export"]["sha256"]
    p("#undo").click()
    expect(p("#editMeta")).to_contain_text("0 ranges")
    assert p("#receipt").is_hidden()
    if fmt=="wav":
        different=original[:-2]+bytes([original[-2]^1,original[-1]])
        p("#file").set_input_files(dict(name=source.name,mimeType="audio/wav",buffer=different))
        expect(p("#undo")).to_be_disabled()
        p("#editFileOpen").click()
        p("#pickEdits").set_input_files(edit)
        expect(p("#editsStatus")).to_contain_text("different recording")
        assert p("#applyEdits").is_hidden()
    print("PASS",fmt,"edits, invalid inputs, restore, export and undo",flush=True)

if __name__=="__main__":
    out=Path(sys.argv[1]);out.mkdir(exist_ok=True,parents=True)
    with sync_playwright() as w:
        b=w.chromium.launch(channel="msedge",headless=True)
        for name in sys.argv[2:] or ["wav","mp4"]:
            p=b.new_page(viewport={"width":1440,"height":1000},device_scale_factor=1.35)
            p.set_default_timeout(80000)
            errors=[]
            p.on("pageerror",lambda e:errors.append(str(e)))
            try:
                check_hush(p,out,name)
                
                assert not errors, errors
            except Exception:
                print(errors,p.locator("body").inner_text()[:700],flush=True)
                p.screenshot(path=out/(name+"-error.png"))
                raise
            finally:p.close()
        b.close()

