"""Run from the repo with Python Playwright and Edge. Uses a fake microphone and downloads Nano."""
from playwright.sync_api import sync_playwright,expect
import http.server,threading,functools,sys,time
from pathlib import Path
import os,tempfile
os.chdir(Path(__file__).resolve().parents[1])
Path('scratch').mkdir(exist_ok=True)
srv=http.server.ThreadingHTTPServer(('127.0.0.1',18831),functools.partial(http.server.SimpleHTTPRequestHandler,directory='docs'))
threading.Thread(target=srv.serve_forever,daemon=True).start()
url='https://ax7k.github.io/hushcut/' if 'live' in sys.argv else 'http://127.0.0.1:18831/'
fake=Path('docs/policy.wav').resolve()
with sync_playwright() as w:
 c=w.chromium.launch_persistent_context(tempfile.mkdtemp(dir='scratch'),channel='msedge',headless=True,viewport={'width':1280,'height':1100},args=['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+str(fake)+'%noloop'])
 p=c.new_page()
 errors=[]
 p.add_init_script('''const openMic=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
 navigator.mediaDevices.getUserMedia=async opts=>{window.testStream=await openMic(opts);return window.testStream}''')
 p.on('pageerror',lambda m:errors.append(str(m)))
 p.on('console',lambda m:print(m.text[:160],flush=True))
 p.on('request',lambda r:errors.append(r.method) if r.method!='GET' else None)
 p.context.new_cdp_session(p).send('Network.setCacheDisabled',{'cacheDisabled':True})
 p.goto(url);l=p.locator
 expect(l('#panel')).to_be_visible(timeout=16000)
 print(l('body').inner_text()[:1050],flush=True)
 assert l('#mode').input_value()=='tone'
 assert l('#original .tag').count()==3
 l('#all').click()
 assert l('#processed .tag').count()==3
 p.screenshot(path='scratch/compare.png',full_page=True)
 for name in ['original','processed']:
  l('#'+name+' .play').click();p.wait_for_timeout(800)
  assert l('#'+name+' audio').evaluate('a=>a.currentTime')>0
 assert l('#original audio').evaluate('a=>a.paused')
 l('#processed .play').click()
 for mode in ['voice','silence','tone']:
  l('#mode').select_option(mode)
  with p.expect_download() as dl:l('#save').click()
  dl.value.save_as('scratch/policy-'+mode+'.wav')
 assert '4829' not in l('#processed').inner_text()
 p.set_viewport_size({'width':360,'height':830})
 p.screenshot(path='scratch/compare-mobile.png',full_page=True)
 assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
 p.set_viewport_size({'width':1280,'height':1100})
 print('PASS comparison and export',errors,flush=True)
 if 'ui' not in sys.argv:
  l('#mic').click()
  expect(l('#micText')).to_contain_text('Stop',timeout=15000)
  p.wait_for_timeout(19600)
  print('recorded',l('#time').inner_text(),flush=True)
  l('#mic').click()
  expect(l('#mic')).to_be_enabled(timeout=230000)
  assert p.evaluate('testStream.getTracks().every(t=>t.readyState==="ended")')
  print(l('#status').inner_text(),l('#original').inner_text(),l('#processed').inner_text(),errors,flush=True)
  expect(l('#title')).to_have_text('Your recording')
  assert l('#processed .tag').count()>=2
  l('#mic').click();expect(l('#micText')).to_contain_text('Stop')
  l('#cancel').click();expect(l('#mic')).to_be_enabled()
  assert p.evaluate('testStream.getTracks().every(t=>t.readyState==="ended")')
  l('#discard').click()
  expect(l('#title')).to_have_text('Workplace confidentiality')
  expect(l('#processed')).to_be_hidden()
  expect(l('#discard')).to_be_hidden()
  p.evaluate('Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:()=>Promise.reject(new DOMException("Blocked","NotAllowedError"))})')
  l('#mic').click()
  expect(l('#status')).to_contain_text('blocked')
  expect(l('#mic')).to_be_enabled()
  print('PASS discard and denied mic permission')
  print('PASS recording, inference, automatic edits, cancel',flush=True)
 assert not errors,errors
 c.close()
