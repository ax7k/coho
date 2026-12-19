"""End-to-end check of the browser page in Edge with a simulated microphone.

Run from anywhere with Python Playwright and Edge installed:

    python evaluation/check_microphone.py            local docs folder
    python evaluation/check_microphone.py live       https://ax7k.github.io/hushcut/
    python evaluation/check_microphone.py profile=<folder>   reuse a browser profile that already cached Nano

A fresh profile downloads Nano (about 405 MB with WebGPU). The fake microphone replays docs/prompt.wav
in a loop, so a recording longer than the clip repeats the example. Screenshots go to scratch/.
"""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import http.server, threading, functools, sys, time, tempfile

root = Path(__file__).resolve().parents[1]
docs = root / 'docs'
out = root / 'scratch'
out.mkdir(exist_ok=True)
profile = next((a.split('=', 1)[1] for a in sys.argv if a.startswith('profile=')), None) or tempfile.mkdtemp(dir=out)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


srv = http.server.ThreadingHTTPServer(('127.0.0.1', 18831), functools.partial(Quiet, directory=str(docs)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = 'https://ax7k.github.io/hushcut/' if 'live' in sys.argv else 'http://127.0.0.1:18831/'
fake = (docs / 'prompt.wav').resolve()
with sync_playwright() as w:
    c = w.chromium.launch_persistent_context(
        profile, channel='msedge', headless=True, viewport={'width': 1280, 'height': 1250}, accept_downloads=True,
        args=['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture=' + str(fake)])
    c.grant_permissions(['clipboard-read', 'clipboard-write'])
    p = c.new_page()
    errors = []
    p.add_init_script("""const openMic=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
 navigator.mediaDevices.getUserMedia=async opts=>{window.testStream=await openMic(opts);return window.testStream}""")
    p.on('pageerror', lambda m: (print('PAGE ERROR', m, flush=True), errors.append(str(m))))
    # The page should only ever read: no uploads of audio or text.
    p.on('request', lambda r: errors.append(r.method + ' ' + r.url) if r.method != 'GET' else None)
    # Keep a reference: a collected session drops the setting and a reused profile then shows stale files.
    cdp = p.context.new_cdp_session(p)
    cdp.send('Network.setCacheDisabled', {'cacheDisabled': True})
    p.goto(url)
    l = p.locator

    # 1. The example sits above the recorder and starts untouched.
    expect(l('#panel')).to_be_visible(timeout=20000)
    assert p.evaluate("document.querySelector('#panel').getBoundingClientRect().top < document.querySelector('#studio').getBoundingClientRect().top")
    assert l('#mode').input_value() == 'tone'
    assert l('#examples button').all_text_contents() == ['AI prompt', 'Podcast clip', 'Training call']
    expect(l('#examples button').first).to_have_attribute('aria-pressed', 'true')
    expect(l('#title')).to_have_text('A request dictated to an AI assistant')
    found = l('#recording .tag').all_text_contents()
    print('example details:', found, flush=True)
    assert found == ['Omar Hassan.', 'Sarah Khan', '050-123-4567.'], found
    for part in ['#prompt', '#restore', '#hear']:
        expect(l(part)).to_be_hidden()
    assert l('#recording canvas').count() == 1, 'the example should have one waveform'
    l('#all').click()

    # One card shows the change in place: the original struck through beside its replacement.
    assert l('#recording .done').count() == 3
    assert l('#recording .done s').all_text_contents() == ['Omar Hassan', 'Sarah Khan', '050-123-4567']
    assert l('#recording .done b').all_text_contents() == ['Beep', 'Beep', 'Beep']
    expect(l('#hearProcessed')).to_have_attribute('aria-pressed', 'true')
    text = l('#text').inner_text()
    print('prompt to share:', text, flush=True)
    for private in ['Omar', 'Hassan', 'Sarah', 'Khan', '4567']:
        assert private not in text, private
    for placeholder in ['[Person A].', '[Person B]', '[Number A].']:
        assert placeholder in text, placeholder
    assert 'polite email' in text and 'data sharing form is approved' in text
    p.screenshot(path=str(out / 'example.png'), full_page=True)
    l('#copy').click()
    expect(l('#copy')).to_contain_text('Copied')
    assert p.evaluate('navigator.clipboard.readText()') == text.strip()

    # Putting details back is an optional extra: closed until asked for, then filled in on the page.
    expect(l('#restore')).to_be_visible()
    assert l('#restore').get_attribute('open') is None, 'the restore tool should start closed'
    expect(l('#reply')).to_be_hidden()
    l('#restore summary').click()
    restored = l('#restored').inner_text()
    print('details put back:', ' / '.join(line for line in restored.splitlines() if line.strip()), flush=True)
    for detail in ['Dear Omar Hassan,', 'Dr. Sarah Khan', 'call me on 050-123-4567.']:
        assert detail in restored, detail
    assert '[' not in restored
    l('#copyBack').click()
    expect(l('#copyBack')).to_contain_text('Copied')
    copied = p.evaluate('navigator.clipboard.readText()').replace('\r\n', '\n')  # Windows clipboards use CRLF
    assert copied == restored.strip(), repr(copied)
    l('#reply').fill('Hi [person a], nothing for [Person Z].')
    assert l('#restored').inner_text() == 'Hi Omar Hassan, nothing for [Person Z].'

    # Both versions play from the same player, one at a time.
    shorter = l('#clock').inner_text()
    l('#play').click()
    p.wait_for_timeout(600)
    assert l('#sound').evaluate('a=>a.currentTime') > 0
    l('#hearOriginal').click()
    assert l('#sound').evaluate('a=>a.paused') and l('#clock').inner_text() != shorter
    l('#play').click()
    p.wait_for_timeout(600)
    assert l('#sound').evaluate('a=>a.currentTime') > 0
    l('#hearProcessed').click()
    for mode in ['voice', 'silence', 'tone']:
        l('#mode').select_option(mode)
        with p.expect_download() as dl:
            l('#save').click()
        dl.value.save_as(str(out / ('prompt-' + mode + '.wav')))
    l('#mode').select_option('voice')
    assert '[Person A]' in l('#text').inner_text() and l('#recording .done b').first.inner_text() == 'Person A'
    l('#mode').select_option('tone')
    l('#clear').click()
    for part in ['#prompt', '#restore', '#hear']:
        expect(l(part)).to_be_hidden()

    # The other examples are different recordings with different details.
    blurred = "els => els.length && els.every(el => getComputedStyle(el).filter.includes('blur'))"
    for label, title, details, placeholders in [
        ('Podcast clip', 'A podcast clip before it is published', ['shit.', 'damn', 'crap.'], ['[bleep].', 'a [bleep] feature']),
        ('Training call', 'A call kept as a training example', ['Fatima Ali,', '050-765-4321.'], ['[Person A],', '[Number A].']),
    ]:
        swearing = label == 'Podcast clip'
        l('#examples button', has_text=label).click()
        expect(l('#title')).to_have_text(title)
        assert l('#recording .tag').all_text_contents() == details, l('#recording .tag').all_text_contents()
        expect(l('#prompt')).to_be_hidden()
        if swearing:
            # Swear words are blurred on screen before anything is processed.
            expect(l('#summary')).to_have_text('3 swear words detected')
            assert l('#recording .veil').count() == 3 and l('#recording .veil').evaluate_all(blurred)
        else:
            assert l('#recording .veil').count() == 0
        l('#all').click()
        text = l('#text').inner_text()
        print(label + ':', text, flush=True)
        for detail in details:
            assert detail.strip('.,') not in text, detail
        for placeholder in placeholders:
            assert placeholder in text, placeholder
        if swearing:
            # They stay blurred after processing, are bleeped in every mode, and have nothing to put back.
            assert l('#recording .done s.veil').count() == 3 and l('#recording .veil').evaluate_all(blurred)
            l('#mode').select_option('voice')
            assert l('#recording .done b').all_text_contents() == ['Beep', 'Beep', 'Beep']
            l('#mode').select_option('tone')
            expect(l('#restore')).to_be_hidden()
        else:
            expect(l('#restore')).to_be_visible()
        expect(l('#reply')).to_be_hidden()
        l('#play').click()
        p.wait_for_timeout(500)
        assert l('#sound').evaluate('a=>a.currentTime') > 0
        with p.expect_download() as dl:
            l('#save').click()
        dl.value.save_as(str(out / (label.split()[0].lower() + '-tone.wav')))
        p.screenshot(path=str(out / (label.split()[0].lower() + '.png')), full_page=True)
    l('#examples button', has_text='AI prompt').click()
    expect(l('#title')).to_have_text('A request dictated to an AI assistant')
    expect(l('#hear')).to_be_hidden()
    l('#all').click()
    p.set_viewport_size({'width': 360, 'height': 830})
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'page scrolls sideways on a phone'
    p.screenshot(path=str(out / 'example-mobile.png'), full_page=True)
    p.set_viewport_size({'width': 1280, 'height': 1250})
    print('PASS example, copy, details put back, playback and export', flush=True)
    if 'ui' in sys.argv:
        assert not errors, errors
        c.close()
        sys.exit()

    # 2. One press loads Nano, then starts recording. The mic stays off while the model loads.
    began = time.time()
    l('#mic').click()
    p.wait_for_timeout(300)
    assert p.evaluate('!window.testStream'), 'microphone opened before the model was ready'
    expect(l('#micText')).to_contain_text('Stop', timeout=600000)
    print('recording started %.1f s after the press' % (time.time() - began), flush=True)

    # 3. The draft changes while speaking, well past 30 seconds.
    seen, last, updates = time.time(), '', []
    while time.time() - seen < 41:
        p.wait_for_timeout(250)
        now = l('#draft').inner_text()
        if now != last:
            updates.append(time.time() - seen)
            last = now
        if 18 < time.time() - seen < 18.4:
            p.screenshot(path=str(out / 'live.png'), full_page=True)
    gaps = [b - a for a, b in zip(updates, updates[1:])]
    print('draft updates: %d in 41 s, median gap %.2f s, longest %.2f s' % (len(updates), sorted(gaps)[len(gaps) // 2], max(gaps)), flush=True)
    assert len(updates) > 12, updates
    assert l('#draft mark').count() >= 1, 'no detail highlighted in the live draft'
    minutes, secs = l('#time').inner_text().split(':')
    assert int(minutes) * 60 + int(secs) > 30

    # 4. Stop: mic released, full recording checked again, placeholders in the text.
    l('#mic').click()
    expect(l('#mic')).to_be_enabled(timeout=240000)
    print(l('#status').inner_text(), l('#my-recording .done s').all_text_contents(), flush=True)
    assert p.evaluate('testStream.getTracks().every(t=>t.readyState==="ended")'), 'microphone still open after stop'
    expect(l('#my-title')).to_have_text('Your recording')
    expect(l('#my-hearProcessed')).to_have_attribute('aria-pressed', 'true')
    mine = l('#my-text').inner_text()
    print('recorded prompt:', mine, flush=True)
    assert l('#my-recording .done').count() >= 4
    assert '[Person A]' in mine and '[Person B]' in mine and '[Number A]' in mine
    for private in ['Omar', 'Hassan', 'Khan', '4567']:
        assert private not in mine, private
    assert mine.count('[Person A]') >= 2 and '[Person C]' not in mine, 'the same name should keep one alias'
    p.screenshot(path=str(out / 'recording.png'), full_page=True)
    l('#my-copy').click()
    assert p.evaluate('navigator.clipboard.readText()') == mine.strip()
    l('#my-restore summary').click()
    l('#my-reply').fill('Dear [Person A], please call [Number A].')
    assert l('#my-restored').inner_text() == 'Dear Omar Hassan, please call 050-123-4567.'

    # 5. Discard, cancel and a blocked microphone all leave the page usable with nothing kept.
    l('#my-discard').click()
    expect(l('#my-panel')).to_be_hidden()
    expect(l('#panel')).to_be_visible()
    l('#mic').click()
    expect(l('#micText')).to_contain_text('Stop', timeout=60000)
    l('#cancel').click()
    expect(l('#mic')).to_be_enabled()
    assert p.evaluate('testStream.getTracks().every(t=>t.readyState==="ended")'), 'microphone still open after cancel'
    p.evaluate('Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:()=>Promise.reject(new DOMException("Blocked","NotAllowedError"))})')
    l('#mic').click()
    expect(l('#status')).to_contain_text('blocked', timeout=600000)
    expect(l('#mic')).to_be_enabled()
    assert not errors, errors
    print('PASS recording, live draft, final transcript, discard, cancel and blocked microphone', flush=True)
    c.close()
