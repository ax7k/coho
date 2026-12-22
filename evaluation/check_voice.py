"""Voice commands in the page and in the floating recorder, in Edge. Stand-ins replace Nano and the microphone.

    python evaluation/check_voice.py [words|rest|float|call]

Without a part, the command checks run together, followed by the call test. check_commands.mjs has the phrases themselves. This covers what happens after one is heard. The floating window is a frame
in the page here, because a hidden browser has no windows of its own. Screenshots go to scratch/.
"""
from playwright.sync_api import sync_playwright, expect
from pathlib import Path
import functools, http.server, re, subprocess, sys, threading

PARTS = ['words', 'rest', 'float']
if len(sys.argv) < 2:
    runs = [subprocess.Popen([sys.executable, '-B', __file__, part]) for part in PARTS]
    result = max(run.wait() for run in runs)
    raise SystemExit(result or subprocess.call([sys.executable, '-B', __file__, 'call']))
part = sys.argv[1]

root = Path(__file__).resolve().parents[1]
docs, out = root / 'docs', root / 'scratch'
out.mkdir(exist_ok=True)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


http.server.ThreadingHTTPServer.request_queue_size = 64
srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(docs)))
threading.Thread(target=srv.serve_forever, daemon=True).start()

STAND_IN = """
window.said='';
window.Worker=class{
 constructor(url){this.url=String(url)}
 terminate(){this.gone=true}
 postMessage({samples,chat,id}){
  // The rewriting model takes its time, so that something else can be picked meanwhile.
  if(chat)return void setTimeout(()=>this.gone||this.onmessage({data:{id,done:'- Ask [Person A] to call [Person B] on [Number A]\\n- We ship on Wednesday'}}),700);
  if(!samples)return;
  const words=samples.some(v=>Math.abs(v)>.02)&&window.said?window.said.split(' '):[],step=.25;
  setTimeout(()=>this.gone||this.onmessage({data:{result:{chunks:words.map((text,i)=>({text,timestamp:[i*step,(i+.85)*step]}))}}}),20);
 }
};
// Somebody who waits until it is listening, says a few words and stops. "loud" keeps it going.
window.loud=false;window.mute=false;
navigator.mediaDevices.getUserMedia=async()=>{
 const ctx=new AudioContext(),tone=ctx.createOscillator(),gain=ctx.createGain(),to=ctx.createMediaStreamDestination();
 gain.gain.value=0;tone.connect(gain).connect(to);await ctx.resume();tone.start();
 const wait=setInterval(()=>{if(document.documentElement.dataset.phase!=='recording')return;clearInterval(wait);
  if(!window.mute)gain.gain.setValueAtTime(.3,ctx.currentTime);if(window.loud)return;
  // A busy computer records late, so this goes on until a second of it has really been recorded.
  const enough=setInterval(()=>{if(document.documentElement.dataset.phase==='recording'&&document.querySelector('#time').textContent<'0:01')return;clearInterval(enough);gain.gain.value=0},20)},20);
 // Closed with the recording, or one more would keep running after every command.
 const [track]=to.stream.getTracks(),closing=setInterval(()=>{if(track.readyState==='ended'){clearInterval(closing);ctx.close()}},100);
 return to.stream};
if(navigator.mediaDevices.getDisplayMedia)navigator.mediaDevices.getDisplayMedia=async()=>{throw new DOMException('no','NotAllowedError')};
Object.defineProperty(window,'documentPictureInPicture',{value:{requestWindow:async({width,height})=>{
 const frame=document.createElement('iframe');frame.id='floating';frame.style.cssText='position:fixed;right:20px;bottom:20px;z-index:99;border:0;width:'+width+'px;height:'+height+'px';
 document.body.append(frame);return frame.contentWindow}}});
"""
FIRST = 'Um, ask Ahmed to call Sara on 050 123 4567. We ship on Monday, no wait, Tuesday.'
problems = []


def check(name, got, wanted):
    if got != wanted:
        problems.append(name)
        print(f'FAIL {part}: {name}\n     got    {got!r}\n     wanted {wanted!r}')


with sync_playwright() as w:
    b = w.chromium.launch(channel='msedge', headless=True, args=['--disable-audio-output', '--autoplay-policy=no-user-gesture-required'])
    c = b.new_context(viewport={'width': 1280, 'height': 1250}, accept_downloads=True)
    c.grant_permissions(['clipboard-read', 'clipboard-write'])
    p = c.new_page()
    errors = []
    p.add_init_script(f'if(window===top){{{STAND_IN}}}')
    p.on('pageerror', lambda m: errors.append(str(m)))
    p.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    p.goto(f'http://127.0.0.1:{srv.server_port}/')
    l = p.locator
    expect(l('#open')).to_be_enabled(timeout=20000)
    # Nano counts as downloaded.
    p.evaluate("""async()=>{for(const name of ['encoder_model_q4f16','decoder_model_merged_q4f16','encoder_model_q4','decoder_model_merged_q4'])for(const end of ['.onnx','.onnx_data'])
     await (await caches.open('transformers-cache')).put('https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX/resolve/main/onnx/'+name+end,new Response('x'))}""")
    p.evaluate("localStorage.setItem('hushere-dictation',JSON.stringify({keys:true}))")
    p.reload()
    expect(l('#micText')).to_have_text('Load & record', timeout=20000)
    clean = lambda text: re.sub(r'\s+', ' ', text).strip()
    text = lambda: clean(l('#my-text').inner_text())
    board = lambda: clean(p.evaluate('navigator.clipboard.readText()'))
    idle = lambda: p.wait_for_selector('html[data-phase=idle]:not([data-command])', state='attached', timeout=15000)

    l('#toolsToggle').click()
    expect(l('#command')).to_be_visible()

    def dictate(said, press=lambda: l('#mic').click()):
        p.evaluate('t=>{window.said=t;window.loud=true}', said)
        press()
        p.wait_for_selector('html[data-phase=recording]', state='attached', timeout=15000)
        enough = '0:05' if len(said.split()) > 9 else '0:02'
        for _ in range(300):
            p.wait_for_timeout(50)
            if l('#time').inner_text() >= enough or p.evaluate("document.documentElement.dataset.phase") != 'recording':
                break
        if p.evaluate("document.documentElement.dataset.phase") == 'recording':
            press()
        idle()

    def say(said, button=lambda: l('#command').click()):
        p.evaluate('t=>{window.said=t;window.loud=false}', said)
        button()
        p.wait_for_selector('html[data-phase=recording]', state='attached', timeout=15000)
        p.wait_for_selector('html[data-phase=idle]', state='attached', timeout=15000)
        idle()
        p.wait_for_timeout(120)
        return clean(l('#status').inner_text())

    HIDDEN = 'Ask [Person A] to call [Person B] on [Number A]. We ship on Tuesday.'

    if part == 'call':
        # Real audio graph, synthetic PC sound and speech. Sharing alone must not start the microphone.
        l('#system').click()
        expect(l('#status')).to_contain_text('still off')
        expect(l('#sharing')).to_be_hidden()
        p.evaluate("""() => {
          window.said='Everybody on the call is ready to discuss the new plan.';
          const mic=navigator.mediaDevices.getUserMedia;
          window.micCount=0;
          navigator.mediaDevices.getUserMedia=async()=>{micCount++;return mic()};
          navigator.mediaDevices.getDisplayMedia=async()=>{
            const a=new AudioContext(), osc=a.createOscillator(), to=a.createMediaStreamDestination();
            await a.resume();osc.connect(to);osc.start();
            window.pcTrack=to.stream.getAudioTracks()[0];
            const canvas=document.createElement('canvas');
            window.videoTrack=canvas.captureStream().getVideoTracks()[0];
            return new MediaStream([pcTrack,videoTrack]);
          };
        }""")
        l('#system').click()
        expect(l('#sharing')).to_be_visible()
        expect(l('#autoCall')).to_be_enabled(timeout=20000)
        check('video released', p.evaluate('videoTrack.readyState'), 'ended')
        check('automatic start defaults off', l('#autoCall').is_checked(), False)
        check('no mic just for sharing', p.evaluate('micCount'), 0)
        l('#autoCall').check()
        l('#toolsToggle').click()
        p.wait_for_selector('html[data-phase=recording]',state='attached',timeout=30000)
        check('automatic start',p.evaluate('micCount'),1)
        l('#soundOff').click()
        idle()
        expect(l('#sharing')).to_be_hidden()
        check('stop also releases audio',p.evaluate('pcTrack.readyState'),'ended')
        check('automatic mode resets',l('#autoCall').is_checked(),False)
        expect(l('#my-panel')).to_be_visible()
        # A manual recording continues on the mic after PC sharing ends.
        l('#toolsToggle').click()
        l('#system').click()
        expect(l('#sharing')).to_be_visible()
        l('#mic').click()
        p.wait_for_selector('html[data-phase=recording]',state='attached')
        l('#soundOff').click()
        expect(l('#micText')).to_contain_text('Stop')
        l('#cancel').click()
        idle()

    if part == 'words':
        # The model is loaded by the first command, and without a recording there is nothing to copy.
        check('nothing to copy yet', say('Copy that.'), 'There is no recording to do that with yet.')
        dictate(FIRST)
        check('dictated', text(), HIDDEN)
        check('copy', (say('Copy the tidied one.'), board()), ('Copied the tidied text · paste it anywhere', HIDDEN))
        check('copy as said', (say('Copy the normal transcript.'), board()),
              ('Copied the word for word text · paste it anywhere', 'Um, ask [Person A] to call [Person B] on [Number A]. We ship on Monday, no wait, Tuesday.'))
        check('copy with names', (say('Copy it with the real names.'), board()[:44]), ('Copied it with the real details · paste it anywhere', 'Um, ask Ahmed to call Sara on 050 123 4567. '))
        say('Tidy it up.')
        check('tidy', text(), HIDDEN)
        check('show the first', (say('Unblock the first one.'), text()), ('Showing Ahmed.', HIDDEN.replace('[Person A]', 'Ahmed')))
        check('copy redacted', (say('Copy the redacted text.'), board()), ('Copied it with the details hidden · paste it anywhere', HIDDEN))
        check('undo', (say('Undo that.'), text()), ('Undone.', HIDDEN))
        check('show the second name', (say('Show the second name.'), text()), ('Showing Sara.', HIDDEN.replace('[Person B]', 'Sara')))
        check('show by name, misspelt', (say('Show Ahmad.'), text()), ('Showing Ahmed.', HIDDEN.replace('[Person B]', 'Sara').replace('[Person A]', 'Ahmed')))
        check('hide names', (say('Hide all the names.'), text()), ('2 words hidden.', HIDDEN))
        check('show everything', (say('Show everything.'), '[' in text()), ('All details are showing.', False))
        check('hide everything', (say('Hide everything.'), text()), ('All details are hidden.', HIDDEN))
        say('Keep the ums.')
        check('keep the ums', text(), 'Um, ask' + HIDDEN[3:])
        say('Remove the ums.')
        check('a word that is not there', say('Hide Barcelona.'), 'I couldn’t find “barcelona” in this recording.')

    if part == 'rest':
        dictate(FIRST)
        check('mode', (say('Replace them with silence.'), l('#my-mode').input_value()), ('Details are replaced with silence now.', 'silence'))
        check('play', (say('Play the original.'), p.evaluate("[document.querySelector('#my-sound').paused,document.querySelector('#my-hearOriginal').getAttribute('aria-pressed')]")), ('Playing.', [False, 'true']))
        with p.expect_download() as got:
            check('download', say('Download the text.'), 'Downloading.')
        check('downloaded', Path(got.value.path()).read_text(encoding='utf-8').strip(), HIDDEN)
        check('rewriting model first', say('Make it an email.'), 'That needs the rewriting model. Press Download under the text, only once.')
        say('Tidy it up.')
        check('PC sound, not shared', say('Turn on the PC sound.') not in ('', 'PC sound is on.', 'PC sound is off.'), True)
        p.evaluate("Object.defineProperty(navigator,'userActivation',{value:{isActive:false}})")
        check('PC sound needs a click', say('Turn on the PC sound.'), 'A browser only lets a click share the computer’s sound. Press Add PC sound under Tools.')
        check('not a command', say('The weather is nice today.').startswith('I heard “The weather is nice today.” and don’t know that one.'), True)
        check('always hide', (say('Always hide Tuesday.'), text()), ('“Tuesday” is on your list now.', HIDDEN.replace('Tuesday', '[Detail A]')))
        p.evaluate('window.mute=true')
        check('silence', say('Copy that.').startswith('I didn’t hear anything.'), True)
        p.evaluate('window.mute=false')

        # Cancelling while it listens leaves nothing behind, and the next command works.
        p.evaluate("window.loud=true;window.said='Copy that.'")
        l('#command').click()
        p.wait_for_selector('html[data-phase=recording]', state='attached')
        p.screenshot(path=str(out / 'voice-listening.png'))
        l('#cancel').click()
        idle()
        check('after a cancel', say('Copy that.').startswith('Copied it'), True)

        # The wake word in a normal recording is a command. A sentence for somebody with a name like it is not.
        before = text()
        dictate('Coho. Copy that.')
        check('wake word', (clean(l('#status').inner_text()), text() == before), ('Copied it · paste it anywhere', True))
        dictate('We meet at noon. Coho. Stop.')
        check('stop by voice', text(), 'We meet at noon.')
        dictate('Coho, show me the report.')
        check('a real sentence stays', 'show me the report' in text(), True)

        # Discarding takes a yes.
        say('Discard the recording.')
        check('asks first', l('#my-panel').is_visible(), True)
        check('discarded', (say('Yes.'), l('#my-panel').is_visible()), ('Recording discarded.', False))
        check('a late yes', say('Yes.'), 'There is nothing to confirm.')

    if part == 'float':
        # The same from the floating recorder.
        # An old default-on headphone preference should not capture the media keys.
        l('#float').click()
        f = p.frame_locator('#floating')
        f.locator('#cmd').wait_for()
        go = lambda: f.locator('#go').click()
        order = lambda said: (say(said, lambda: f.locator('#cmd').click()), clean(f.locator('#say').inner_text()))[1]
        words = lambda: clean(f.locator('#out').inner_text())
        dictate(FIRST.replace('Tuesday', 'Wednesday'), go)
        F = HIDDEN.replace('Tuesday', 'Wednesday')
        expect(f.locator('#say')).to_have_text('Tidied · copied')
        f.locator('#settings').click()
        expect(f.locator('#keys')).not_to_be_checked()
        f.locator('#mainText').wait_for(state='hidden')
        l('#floating').screenshot(path=str(out / 'float-options.png'))
        f.locator('#settings').press('Escape')
        expect(f.locator('#out')).to_be_visible()
        f.locator('#copy').click()
        expect(f.locator('#say')).to_have_text('Visible text copied')
        check('copy visible',board(),F)
        check('float text', words(), F)
        check('float show', (order('Show the first one.'), words()), ('Showing Ahmed.', F.replace('[Person A]', 'Ahmed')))
        p.screenshot(path=str(out / 'voice-float.png'), clip={'x': 860, 'y': 914, 'width': 410, 'height': 326})
        check('float copy', (order('Copy it.'), board()), ('Copied it · paste it anywhere', F.replace('[Person A]', 'Ahmed')))
        check('float word for word', (order('Copy the normal transcript.'), board().startswith('Um, ask Ahmed')), ('Copied the word for word text · paste it anywhere', True))
        order('Hide the first one.')
        order('What can I say?')
        p.screenshot(path=str(out / 'voice-help.png'), clip={'x': 860, 'y': 914, 'width': 410, 'height': 326})
        check('float text is still there', '[Person A]' in words(), True)
        # The menu changes the text that is already there and copies it. A word shown by hand stays shown.
        pick = lambda style: (f.locator('#style').select_option(style), p.wait_for_timeout(400), words(), board() == words())[2:]
        SAID = 'Um, ask [Person A] to call [Person B] on [Number A]. We ship on Monday, no wait, Wednesday.'
        order('Copy the tidied one.')
        order('Show the second name.')
        check('menu, word for word', pick('exact'), (SAID.replace('[Person B]', 'Sara'), True))
        expect(f.locator('#say')).to_have_text('Word for word · copied')
        l('#floating').screenshot(path=str(out / 'float-result.png'))
        p.screenshot(path=str(out / 'voice-menu.png'), clip={'x': 860, 'y': 914, 'width': 410, 'height': 326})
        check('menu, tidied', pick('spoken'), (F.replace('[Person B]', 'Sara'), True))
        check('menu, without its model', (pick('email')[0], f.locator('#clock').inner_text(), f.locator('#get').is_visible()),
              (F.replace('[Person B]', 'Sara'), 'Kept as spoken until you get the rewriting model', True))
        check('menu, back again', (pick('spoken'), f.locator('#get').is_visible()), ((F.replace('[Person B]', 'Sara'), True), False))
        p.evaluate("""async()=>{for(const name of ['model_q4f16','model_q4'])for(const end of ['.onnx','.onnx_data'])
         await (await caches.open('transformers-cache')).put('https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX-OPT/resolve/4799e655597b49210adb5c1ebe5b9d3bd04005a0/onnx/'+name+end,new Response('x'))}""")
        pick('notes')
        expect(f.locator('#say')).to_have_text('Notes · copied', timeout=9000)
        check('menu, notes', words(), '- Ask [Person A] to call Sara on [Number A] - We ship on Wednesday')
        # The last choice counts, at once and in the middle of a rewrite.
        for name, pause in [('at once', 0), ('during the rewrite', 350)]:
            f.locator('#style').select_option('notes')
            p.wait_for_timeout(pause)
            f.locator('#style').select_option('exact')
            p.wait_for_timeout(1500)
            check('menu, last choice counts ' + name, (words(), board() == words(), f.locator('#style').input_value()), (SAID.replace('[Person B]', 'Sara'), True, 'exact'))
        pick('spoken')
        check('menu follows a command', (order('Copy the normal transcript.'), f.locator('#style').input_value()), ('Copied the word for word text · paste it anywhere', 'exact'))
        order('Tidy it up.')
        order('Start by yourself.')
        check('starts by itself, switched on by voice', f.locator('#auto').is_checked(), True)
        order('Stop starting by yourself.')
        check('and off again', f.locator('#auto').is_checked(), False)
        order('Turn off hide details.')
        check('float switch', (f.locator('#hide').is_checked(), '[' in words()), (False, False))
        order('Turn on hide details.')
        p.evaluate("window.said='Take notes.';window.loud=false")
        f.locator('#cmd').click()
        for _ in range(60):
            p.wait_for_timeout(100)
            if 'for notes' in f.locator('#clock').inner_text():
                break
        check('take notes by voice', 'for notes' in f.locator('#clock').inner_text(), True)
        p.screenshot(path=str(out / 'voice-notes.png'), clip={'x': 860, 'y': 914, 'width': 410, 'height': 326})
        go()
        idle()

    check('errors', errors, [])
    b.close()

print(f'{part}: PASS' if not problems else f'{part}: {len(problems)} problems')
raise SystemExit(bool(problems))
