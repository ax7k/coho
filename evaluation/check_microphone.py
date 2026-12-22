"""End-to-end check of the browser page in Edge with a simulated microphone.

Run from anywhere with Python Playwright and Edge installed:

    python evaluation/check_microphone.py            local docs folder
    python evaluation/check_microphone.py live       https://ax7k.github.io/hushere/
    python evaluation/check_microphone.py profile=<folder> port=18996   reuse a browser profile that already cached Nano

The browser keeps the model per address, so reusing it takes the same port as well as the same profile.

A fresh profile downloads Nano (about 405 MB with WebGPU). The fake microphone replays docs/prompt.wav
in a loop, so a recording longer than the clip repeats the example. Screenshots go to scratch/.
"""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import http.server, threading, functools, sys, time, tempfile, re

root = Path(__file__).resolve().parents[1]
docs = root / 'docs'
out = root / 'scratch'
out.mkdir(exist_ok=True)
profile = next((a.split('=', 1)[1] for a in sys.argv if a.startswith('profile=')), None) or tempfile.mkdtemp(dir=out)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


port = int(next((a.split('=', 1)[1] for a in sys.argv if a.startswith('port=')), 0))
srv = http.server.ThreadingHTTPServer(('127.0.0.1', port), functools.partial(Quiet, directory=str(docs)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
url = 'https://ax7k.github.io/hushere/' if 'live' in sys.argv else f'http://127.0.0.1:{srv.server_port}/'
fake = (docs / 'prompt.wav').resolve()
with sync_playwright() as w:
    c = w.chromium.launch_persistent_context(
        profile, channel='msedge', headless=True, viewport={'width': 1280, 'height': 1250}, accept_downloads=True,
        args=['--disable-audio-output', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--use-file-for-fake-audio-capture=' + str(fake)])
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
    expect(l('header a')).to_have_attribute('href', 'https://github.com/ax7k/hushere')
    expect(l('footer a')).to_have_attribute('href', 'https://github.com/ax7k/hushere#run-the-desktop-editor')
    assert p.evaluate("document.querySelector('#panel').getBoundingClientRect().top < document.querySelector('#studio').getBoundingClientRect().top")
    assert l('#mode').input_value() == 'tone'
    assert l('#examples button').all_text_contents() == ['Training call', 'AI prompt', 'Podcast clip']
    expect(l('#examples button').first).to_have_attribute('aria-pressed', 'true')
    expect(l('#title')).to_have_text('A call kept as a training example')
    expect(l('#categories')).to_be_hidden()
    l('#all').click()
    assert l('#categories button').all_text_contents() == ['Name1/1', 'Phone number1/1']
    before = l('#sound').get_attribute('src')
    l('#categories button').first.click()
    assert 'Fatima Ali' in l('#text').inner_text() and '4321' not in l('#text').inner_text()
    assert l('#sound').get_attribute('src') != before
    l('#categories button').last.click()
    assert '4321' in l('#text').inner_text()
    expect(l('#hear')).to_be_hidden()
    l('#clear').click()
    assert 'Fatima' not in l('#text').inner_text()
    l('#examples button', has_text='AI prompt').click()
    expect(l('#title')).to_have_text('A request dictated to an AI assistant')
    found = l('#recording .tag').all_text_contents()
    print('example details:', found, flush=True)
    assert found == ['Omar Hassan.', 'Sarah Khan', '050-123-4567.'], found
    for part in ['#prompt', '#hear', '#save']:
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
    l('#words .done').first.click()
    expect(l('#categories button').first).to_have_attribute('aria-pressed', 'mixed')
    assert 'Omar' in l('#text').inner_text() and 'Sarah' not in l('#text').inner_text()
    l('#categories button').first.click()
    assert l('#text').inner_text() == text
    l('#copy').click()
    expect(l('#copy')).to_contain_text('Copied')
    assert p.evaluate('navigator.clipboard.readText()') == text.strip()

    # An example offers no download. That is for your own recording.
    expect(l('#save')).to_be_hidden()

    # Both versions play from the same player, one at a time.
    def assert_playing():
        # Audio output may initialize asynchronously on a cold browser.
        deadline = time.monotonic() + 8
        while time.monotonic() < deadline:
            if l('#sound').evaluate('a => !a.paused && a.currentTime > 0'):
                return
            p.wait_for_timeout(100)
        raise AssertionError(l('#sound').evaluate('a => [a.readyState, a.paused, a.error?.message]'))

    shorter = l('#clock').inner_text()
    l('#play').click()
    assert_playing()
    l('#hearOriginal').click()
    assert l('#sound').evaluate('a=>a.paused') and l('#clock').inner_text() != shorter
    l('#play').click()
    assert_playing()
    l('#hearProcessed').click()
    l('#mode').select_option('voice')
    assert '[Person A]' in l('#text').inner_text() and l('#recording .done b').first.inner_text() == 'Person A'
    l('#mode').select_option('silence')
    assert l('#recording .done b').first.inner_text() == 'Silence'
    l('#mode').select_option('tone')
    l('#clear').click()
    for part in ['#prompt', '#hear']:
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
            # They stay blurred after processing and are bleeped even when spoken aliases are chosen.
            assert l('#recording .done s.veil').count() == 3 and l('#recording .veil').evaluate_all(blurred)
            l('#mode').select_option('voice')
            assert l('#recording .done b').all_text_contents() == ['Beep', 'Beep', 'Beep']
            l('#mode').select_option('tone')
        expect(l('#save')).to_be_hidden()
        l('#play').click()
        assert_playing()
        p.screenshot(path=str(out / (label.split()[0].lower() + '.png')), full_page=True)
    l('#examples button', has_text='AI prompt').click()
    expect(l('#title')).to_have_text('A request dictated to an AI assistant')
    expect(l('#hear')).to_be_hidden()
    l('#all').click()
    p.set_viewport_size({'width': 360, 'height': 830})
    assert p.evaluate('document.documentElement.scrollWidth<=innerWidth'), 'page scrolls sideways on a phone'
    p.screenshot(path=str(out / 'example-mobile.png'), full_page=True)
    p.set_viewport_size({'width': 1280, 'height': 1250})
    print('PASS examples, copy and playback', flush=True)
    if 'ui' in sys.argv:
        assert not errors, errors
        c.close()
        sys.exit()

    # 2. The button names what a press will do. Without the model in this browser it says Download model,
    #    and that press only downloads. With the model stored, Record my voice loads it and starts recording.
    #    Either way the mic stays off while the model loads.
    expect(l('#mic')).to_be_enabled(timeout=30000)
    first = l('#micText').inner_text()
    assert first.startswith('Download model') or first == 'Record my voice', first
    began = time.time()
    l('#mic').click()
    p.wait_for_timeout(300)
    assert p.evaluate('!window.testStream'), 'microphone opened before the model was ready'
    if first.startswith('Download'):
        expect(l('#micText')).to_have_text('Record my voice', timeout=600000)
        expect(l('#mic')).to_be_enabled()
        assert p.evaluate('!window.testStream'), 'microphone opened without a press on Record my voice'
        print('model ready %.1f s after pressing "%s"' % (time.time() - began, first), flush=True)
        began = time.time()
        l('#mic').click()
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
    # Details are redacted while speaking: the draft shows placeholders, never the detail itself.
    marks = l('#draft mark').all_text_contents()
    assert marks and all(m.startswith('[') and m.endswith(']') for m in marks), marks
    assert 'Omar' not in last, last
    minutes, secs = l('#time').inner_text().split(':')
    assert int(minutes) * 60 + int(secs) > 30

    # 4. Stop: mic released, full recording checked again, placeholders in the text.
    stopped = time.time()
    l('#mic').click()
    expect(l('#mic')).to_be_enabled(timeout=240000)
    print('final check took %.1f s for a %s recording' % (time.time() - stopped, l('#time').inner_text()), flush=True)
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
    # Your own recording can be downloaded in every replacement mode.
    for mode in ['voice', 'silence', 'tone']:
        l('#my-mode').select_option(mode)
        with p.expect_download() as dl:
            l('#my-save').click()
        dl.value.save_as(str(out / ('recording-' + mode + '.wav')))

    # Restoring names leaves numbers protected in both the transcript and export.
    # The chip reads "Name" followed by its count. An "Other name" chip must not match.
    names = l('#my-categories button', has_text=re.compile(r'^Name\s*\d'))
    names.click()
    kept = l('#my-text').inner_text()
    assert 'Omar' in kept and 'Sarah' in kept and '4567' not in kept
    with p.expect_download() as dl:
        l('#my-save').click()
    full = (out / 'recording-tone.wav').read_bytes()
    assert dl.value.path().stat().st_size > len(full)
    names.click()
    assert l('#my-text').inner_text() == mine
    with p.expect_download() as dl:
        l('#my-save').click()
    assert dl.value.path().read_bytes() == full

    # 5. Discard, cancel and a blocked microphone all leave the page usable with nothing kept.
    l('#my-discard').click()
    expect(l('#my-panel')).to_be_hidden()
    print('discard lengths',l('#my-text').evaluate('a=>a.textContent.length'),l('#my-words').evaluate('a=>a.textContent.length'),flush=True)
    expect(l('#my-text')).to_be_empty()
    expect(l('#my-words')).to_be_empty()
    assert not l('#my-sound').get_attribute('src')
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
