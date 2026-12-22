"""Fast check of the page around the model, in Edge. A stand-in replaces Nano, so nothing is downloaded.

    python evaluation/check_page.py

It covers opening files, the dictionary, corrections, putting names back and subtitles. Screenshots go to scratch/.
check_microphone.py covers the real model and the microphone.
"""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import base64, functools, http.server, re, threading

root = Path(__file__).resolve().parents[1]
docs, out = root / 'docs', root / 'scratch'
out.mkdir(exist_ok=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(docs)))
threading.Thread(target=srv.serve_forever, daemon=True).start()

# Answers like Nano: words with timings, spread over the sound it was given.
STAND_IN = """
window.said='Um, ask Omar, sorry, Ahmed to call me on 050 123 4567. We ship project falcon on Monday, no wait, Tuesday. Tell sorvain about it.';
window.Worker=class{
 constructor(url){this.url=String(url)}
 terminate(){this.gone=true}
 postMessage({samples}){
  const words=samples.length>16000*4?window.said.split(' '):[],step=samples.length/16000/(words.length||1);
  setTimeout(()=>this.gone||this.onmessage({data:{result:{chunks:words.map((text,i)=>({text,timestamp:[i*step,(i+.85)*step]}))}}}),30);
 }
};
"""
# A two-second clip with a picture, recorded by the browser itself.
CLIP = """async()=>{
 const canvas=Object.assign(document.createElement('canvas'),{width:64,height:48}),g=canvas.getContext('2d'),ctx=new AudioContext(),tone=ctx.createOscillator(),to=ctx.createMediaStreamDestination();
 tone.connect(to);tone.start();const stream=canvas.captureStream(15);stream.addTrack(to.stream.getAudioTracks()[0]);
 const parts=[],rec=new MediaRecorder(stream,{mimeType:'video/webm'});rec.ondataavailable=e=>parts.push(e.data);
 const stopped=new Promise(r=>rec.onstop=r);rec.start();for(let i=0;i<75;i++){g.fillStyle=i%2?'red':'blue';g.fillRect(0,0,64,48);await new Promise(r=>setTimeout(r,66))}
 rec.stop();await stopped;const bytes=new Uint8Array(await new Blob(parts).arrayBuffer());let s='';for(const b of bytes)s+=String.fromCharCode(b);return btoa(s)}"""

with sync_playwright() as w:
    b = w.chromium.launch(channel='msedge', headless=True, args=['--disable-audio-output', '--autoplay-policy=no-user-gesture-required'])
    c = b.new_context(viewport={'width': 1280, 'height': 1250}, accept_downloads=True)
    c.grant_permissions(['clipboard-read', 'clipboard-write'])
    p = c.new_page()
    errors = []
    p.add_init_script(STAND_IN)
    p.on('pageerror', lambda m: errors.append(str(m)))
    p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    p.on('request', lambda r: errors.append(r.method + ' ' + r.url) if r.method != 'GET' else None)
    p.goto(f'http://127.0.0.1:{srv.server_port}/')
    l = p.locator
    expect(l('#open')).to_be_enabled(timeout=20000)
    text = lambda: re.sub(r'\s+', ' ', l('#my-text').inner_text()).strip()

    # The button offers a recording only when all of the model is here. The small files of a download arrive first.
    gpu = l('#device').input_value() == 'gpu'
    kind, whole, rest = ('q4f16', 405, 113) if gpu else ('q4', 580, 156)
    keep = """([names])=>caches.open('transformers-cache').then(k=>Promise.all(names.map(name=>k.put('https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX/resolve/x/onnx/'+name,new Response('x')))))"""
    expect(l('#micText')).to_have_text(f'Download model · {whole} MB')
    for names, says in [([f'encoder_model_{kind}.onnx', f'decoder_model_merged_{kind}.onnx'], f'Download model · {whole} MB'),
                        ([f'encoder_model_{kind}.onnx_data'], f'Finish download · {rest} MB'), ([f'decoder_model_merged_{kind}.onnx_data'], 'Load & record')]:
        p.evaluate(keep, [names])
        p.reload()
        expect(l('#open')).to_be_enabled(timeout=20000)
        expect(l('#micText')).to_have_text(says)
    p.evaluate("caches.delete('transformers-cache')")
    p.reload()
    expect(l('#micText')).to_have_text(f'Download model · {whole} MB', timeout=20000)

    # Your words, before anything is opened.
    l('#dictionaryToggle').click()
    l('#spellings').fill('Zorvane')
    l('#hides').fill('project falcon')
    expect(l('#dictionaryNote')).to_have_text('1 spelling · 1 always hidden')

    # A sound file goes straight to a finished card. The model loads on the way.
    with p.expect_file_chooser() as chooser:
        l('#open').click()
    chooser.value.set_files(str(docs / 'call.wav'))
    expect(l('#my-panel')).to_be_visible(timeout=20000)
    expect(l('#my-title')).to_have_text('call.wav')
    assert text() == 'Ask [Person A] to call me on [Number A]. We ship [Detail A] on Tuesday. Tell [Person B] about it.', text()
    assert 'Zorvane' in l('#my-words').inner_text()
    chips = l('#my-categories button').all_inner_texts()
    assert any(re.match(r'Corrections\s*2/2', chip) for chip in chips) and any(re.match(r'Your words\s*1/1', chip) for chip in chips), chips
    expect(l('#my-summary')).to_contain_text('1 filler word and 2 corrections cut')
    l('#my-panel').screenshot(path=str(out / 'page-card.png'))

    # Undoing a correction brings the whole of it back. The name inside stays private.
    l('#my-words .cut', has_text='sorry').click()
    assert text().startswith('Ask [Person C], sorry, [Person A] to call'), text()
    l('#my-words .cut', has_text='sorry').click()
    assert text().startswith('Ask [Person A] to call'), text()

    # Names go back into a reply.
    expect(l('#my-back')).to_be_visible()
    l('#my-reply').fill('Hi [person a],\n\nI will call Number A. Is [Person Q] coming?')
    expect(l('#my-restored')).to_have_text('Hi Ahmed,\n\nI will call 050 123 4567. Is [Person Q] coming?')
    expect(l('#my-backNote')).to_contain_text('No match for [Person Q]')
    l('#my-backCopy').click()
    assert p.evaluate('navigator.clipboard.readText()').replace('\r', '').startswith('Hi Ahmed,\n\nI will call 050 123 4567.')
    l('#my-back').screenshot(path=str(out / 'page-back.png'))

    # Subtitles match the text and the length of the processed audio.
    with p.expect_download() as d:
        l('#my-subtitles').click()
    srt = Path(d.value.path()).read_text('utf8')
    assert d.value.suggested_filename == 'coho-subtitles.srt'
    assert '[Person A]' in srt and 'Omar' not in srt and 'Um' not in srt and '4567' not in srt, srt
    last = re.findall(r'--> (\d+):(\d+):(\d+),(\d+)', srt)[-1]
    length = p.evaluate("document.querySelector('#my-sound').duration")
    assert int(last[0]) * 3600 + int(last[1]) * 60 + int(last[2]) + int(last[3]) / 1000 <= length + .01, (last, length)

    # A change to the lists applies to the recording on screen, and what was switched by hand stays switched.
    l('#my-words .tag', has_text='4567').click()
    l('#hides').fill('project falcon\ntuesday')
    l('#hides').blur()
    expect(l('#my-text')).to_contain_text('call me on 050 123 4567. We ship [Detail A] on [Detail')

    # A second recording keeps the same people, and discarding forgets them.
    p.evaluate("window.said='Omar and Lina met Ahmed about the new project plan today, and then they went home.'")
    l('#file').set_input_files(str(docs / 'podcast.wav'))
    expect(l('#my-title')).to_have_text('podcast.wav', timeout=20000)
    assert text().startswith('[Person C] and [Person D] met [Person A]'), text()
    l('#my-discard').click()
    expect(l('#my-panel')).to_be_hidden()
    assert l('#my-reply').input_value() == ''

    # A video: its captions keep the timing of the video, even though the audio got shorter.
    p.evaluate("window.said='Um, so this is, uh, the plan. Ask Omar, sorry, Ahmed about it.'")
    clip = base64.b64decode(p.evaluate(CLIP))
    p.evaluate("""data=>{const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0)),moved=new DataTransfer();moved.items.add(new File([bytes],'demo.webm',{type:'video/webm'}));
     document.body.dispatchEvent(new DragEvent('drop',{dataTransfer:moved,bubbles:true,cancelable:true}))}""", base64.b64encode(clip).decode())
    expect(l('#my-title')).to_have_text('demo.webm', timeout=20000)
    with p.expect_download() as d:
        l('#my-subtitles').click()
    srt = Path(d.value.path()).read_text('utf8')
    ends = [int(m[0]) + int(m[1]) / 1000 for m in re.findall(r'--> \d+:\d+:(\d+),(\d+)', srt)]
    assert ends[-1] > p.evaluate("document.querySelector('#my-sound').duration"), srt

    # Files it cannot use say so and leave the page ready.
    for name, body, message in [('notes.txt', b'not a recording', 'can’t read the sound'), ('empty.wav', None, 'no sound in it')]:
        if body is None:
            head = (docs / '4.wav').read_bytes()[:44]
            body = head + bytes(len((docs / '4.wav').read_bytes()) - 44)
        l('#file').set_input_files({'name': name, 'mimeType': 'audio/wav', 'buffer': body})
        expect(l('#status')).to_contain_text(message, timeout=20000)
        expect(l('#open')).to_be_enabled()

    # The lists are still there next time.
    p.reload()
    expect(l('#dictionaryNote')).to_have_text('1 spelling · 2 always hidden')
    expect(l('#open')).to_be_enabled(timeout=20000)
    l('#dictionaryToggle').click()
    expect(l('#dictionary')).to_be_visible()
    l('#toolsToggle').click()
    expect(l('#dictionary')).to_be_hidden()
    expect(l('#recorderTools')).to_be_visible()
    expect(l('#device')).to_be_visible()
    l('#toolsToggle').press('Escape')
    expect(l('#toolsToggle')).to_be_focused()
    expect(l('#recorderTools')).to_be_hidden()
    l('#savedToggle').click()
    expect(l('#saved')).to_be_visible()
    l('#savedOn').uncheck()
    expect(l('#storageStatus')).to_contain_text('Autosave off')
    l('#savedOn').check()
    l('#savedToggle').click()
    expect(l('#saved')).to_be_hidden()
    l('#studio').screenshot(path=str(out / 'page-studio.png'))
    p.set_viewport_size({'width': 360, 'height': 780})
    assert p.evaluate('document.documentElement.scrollWidth') <= 360
    l('#studio').screenshot(path=str(out / 'page-studio-mobile.png'))
    assert not errors, errors
    b.close()
print('PASS')
