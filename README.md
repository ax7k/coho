<p align="center"><img src="Hushcut/v8/web/mark.svg" width="56" alt=""></p>
<h1 align="center">Hushcut</h1>
<p align="center"><strong>Ask AI for help. Leave the names out.</strong></p>
<p align="center"><a href="https://ax7k.github.io/hushcut/"><b>Run in your browser</b></a> · <a href="setup/README.md">Install locally</a> · <a href="Hushcut/v8/README.md">Editor guide</a></p>

Hushcut is a local audio redaction editor for voice notes and screen recordings. Select words in a transcript, fine-tune the mute on a waveform, then check the exported audio before sharing it. In the browser you can dictate a prompt for an AI assistant, copy a version with names and phone numbers replaced by placeholders, then put the details back into the assistant’s reply on your own device.

[![A dictated email request with replaced details marked on one waveform, the prompt with placeholders and the reply with details put back](Examples/browser.png)](https://ax7k.github.io/hushcut/)

### Try it in 20 seconds

[Open Hushcut](https://ax7k.github.io/hushcut/) and choose **Process audio** on the fictional voice prompt. Someone is asking an AI assistant to draft an email. The email needs a colleague’s name, a second person to copy in and a phone number. The assistant doesn’t.

- **One recording card** shows the change in place. Each detail is struck through beside its replacement, and the same spans are marked on the waveform. Switch between **Original** and **Processed** to hear both.
- **Send this to your assistant** shows the request with `[Person A]`, `[Person B]` and `[Number A]`.
- **Put the details back** fills those placeholders into the reply, inside the page. The reply in the example is a written sample, not model output.

Try spoken aliases or silence, or download the processed WAV.

### Run Nano without installing Python

1. Choose **Record my voice**. The first press downloads Nano, then asks for the microphone. Dictate a request with made-up details, like “Draft an email to my colleague Ahmed and ask him to call me on 050 123 4567.”
2. Follow the live transcript while you speak. There is no 30-second cutoff. Recording ends when you choose **Stop & process**, or at ten minutes.
3. Hushcut releases the mic, checks the full recording again for word timings and applies your selected replacement to detected details. Copy the prompt, paste the assistant’s reply to put the details back, or download the WAV. Click any word to add or undo a replacement.

The example uses saved timings. Microphone recordings use live inference in a browser worker. Audio stays in the tab. The browser downloads public model files from Hugging Face on first use and may cache them. Use the desktop editor for existing files and recordings over ten minutes.

| Browser engine | Model format | Approximate first download, including runtime |
| --- | --- | --- |
| WebGPU with shader-f16 | Q4F16 | 405 MB |
| CPU via WebAssembly | Q4 | 580 MB |

Tested in desktop Edge. Memory requirements exceed the download size. On an RTX 4060 Laptop GPU with WebGPU, the live transcript updated about once a second in a 41-second simulated recording. CPU mode was not timed. Automatic suggestions use local rules and can miss details. Names are suggested from a list of common given names and from cues such as “my colleague”, “Dr.” or “ask”, so an unusual name with no cue is missed. [28 test sentences](evaluation/check_names.mjs) cover the rules. Click any other word to redact it. Spoken replacements are English. They and the beep shorten or extend the audio. The browser exports 24 kHz mono WAV.

[Browser implementation and credits](docs/NOTES.md) · [Original offline demo](https://ax7k.github.io/hushcut/classic.html) · [Desktop screenshot](Examples/editor.png)

### How the desktop editor works

1. **Transcribe locally.** [Cohere Transcribe 2 Nano](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano) (450M parameters) returns word timings. The editor splits longer recordings near quiet passages and can retry a failed section.
2. **Review the sound.** Search for repeated phrases, adjust individual boundaries and switch between original and protected playback. Suggestions can miss words. Listen on both sides of every cut.
3. **Keep editing.** Save a small JSON file containing timings and a fingerprint of the original. Reopen it with the matching recording. The edit file omits speech, transcript and filename.
4. **Verify the export.** Compare the file fingerprint with its receipt and check the listed mute intervals. Try the [example WAV and receipt](Examples/sample-wav) with the [offline verifier](Hushcut/v8/Verify%20offline.html) after downloading the repo.

> **Review before sharing.** Verification only covers the listed ranges. A receipt cannot establish that all private speech was found. MP4 pictures stay visible. Check captions and frames separately.

### Run Hushcut v8

Windows x64 · Python 3.12 · Edge · CPU or CUDA

```powershell
git clone https://github.com/ax7k/hushcut.git
cd hushcut
.\setup\Setup.cmd
.\setup\Doctor.cmd --probe
& '.\Start here.cmd'
```

[Setup options](setup/README.md) · [Open the local sample](http://127.0.0.1:18748/#sample)

The installer downloads about 920 MB of model files plus the Python environment. After setup, inference stays on the machine. The editor supports up to 15 minutes of audio or 3 minutes of H.264/AAC MP4.

### How I tested the desktop export

On an RTX 4060 Laptop GPU, I repeated one synthetic voicemail 45 times over 15 minutes. The test opened the resulting WAV, checked its SHA-256 against the receipt and read the PCM samples in every listed range. **All 135 selected intervals were silent.** This measures export behavior on repeated audio. It cannot predict recognition accuracy on unfamiliar voices.

[Measured result](evaluation/dense-v8.json) · [Export test](evaluation/check_dense.py) · [Restore tests](evaluation/check_resume.py)

With Hushcut running and Playwright installed in your test Python, run `python -B evaluation/check_dense.py scratch`. The test writes synthetic media under the ignored scratch folder.

### Inside the editor

[Python inference](runtime/engines.py) · [Waveform](Hushcut/v8/web/waveform.js) · [Edit restoration](Hushcut/v8/web/edits.js) · [Verification](Hushcut/v8/web/verify.js)

Independent portfolio project. The Nano model is distributed separately under Apache 2.0. Video handling uses [Mediabunny](Hushcut/v8/web/vendor/Mediabunny.md) under MPL 2.0.

Also built by [ax7k](https://github.com/ax7k) · [Crosscheck, a bilingual invoice investigation agent](https://github.com/ax7k/crosscheck)
