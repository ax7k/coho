<p align="center"><img src="docs/mark.svg" width="56" alt=""></p>
<h1 align="center">hushere.</h1>
<p align="center">Made with <a href="https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano"><strong>Cohere Transcribe 2 Nano</strong></a> · 450M parameters · WebGPU / WebAssembly</p>
<p align="center"><strong>Share the recording. Leave the private details out.</strong></p>
<p align="center"><a href="https://ax7k.github.io/hushcut/"><b>Run in your browser</b></a> · <a href="setup/README.md">Install locally</a> · <a href="Hushcut/v8/README.md">Editor guide</a></p>

Say you recorded a support call and want to use it to train new agents. The refund part is useful, but the caller’s name and phone number shouldn’t go along with it. Hushere takes those out of the audio and the transcript, lets you listen to the before and after, and lets you put back anything it got wrong.

**How it works.** It runs in your browser. Cohere’s Transcribe 2 Nano turns the speech into text and says when each word starts and ends. A set of rules I wrote then flags names, numbers and swearing for redaction. You have the final say: click any word to redact it or bring it back. The three examples come with their timings saved, so you can try them straight away without downloading the model.

[![One recording card with replaced details struck through and marked on the waveform, and the redacted text below it](Examples/browser.png)](https://ax7k.github.io/hushcut/)

### Try it in 20 seconds

[Open Hushere](https://ax7k.github.io/hushcut/), pick an example and press **Process audio**.

| Example | Who gets it | What is replaced |
| --- | --- | --- |
| **Training call** | New agents learning how a refund is handled | The caller’s name and phone number, which she gave to verify her identity. With them redacted, the call is safe to use for training. |
| **AI prompt** | An assistant drafting an email | Two names and a phone number. They belong in the email, but the assistant can draft it with placeholders and you fill them in afterwards. |
| **Podcast clip** | Listeners, once it is published | Three swear words, blurred in the transcript and bleeped in the audio. |

One recording card shows the change in place. Each detail is struck through beside its replacement, and the same spans are marked on the waveform. Switch between **Original** and **Processed** to hear both. **Redacted text** has the transcript with placeholders such as `[Person A]`. Under **Redact**, toggle a category to keep or replace all its matches in this clip. Select one highlighted detail in the recording to change only that occurrence. Counts show how many matches are redacted. Restored details return to both audio and copied text. Each new recording starts fresh.

### Run Nano without installing Python

1. Choose **Record my voice**. The first press downloads Nano, then asks for the microphone. Say something with made-up details, like “Ask my colleague Ahmed to call me on 050 123 4567.”
2. Follow the live transcript while you speak. There is no 30-second cutoff. Recording ends when you choose **Stop & process**, or at ten minutes.
3. Hushere releases the mic, checks the full recording again for word timings and applies your selected replacement to detected details. Copy the redacted text or download the processed WAV. Click any word to add or undo a replacement.

The examples use saved timings. Microphone recordings use live inference in a browser worker. Audio stays in the tab. The browser downloads public model files from Hugging Face on first use and may cache them. Use the Hushcut v8 desktop editor for existing files and recordings over ten minutes.

| Browser engine | Model format | Approximate first download, including runtime |
| --- | --- | --- |
| WebGPU with shader-f16 | Q4F16 | 405 MB |
| CPU via WebAssembly | Q4 | 580 MB |

Tested in desktop Edge. Memory requirements exceed the download size. On an RTX 4060 Laptop GPU with WebGPU, the live transcript updated about once a second in a 41-second simulated recording. CPU mode was not timed. Automatic suggestions use local rules and can miss details. Names are suggested from a list of common given names and from cues such as “my colleague”, “Dr.” or “ask”, so an unusual name with no cue is missed. Swear words come from a fixed English list and are always bleeped, never voiced. [37 test sentences](evaluation/check_names.mjs) cover the rules. Click any other word to redact it. Spoken replacements are English. They and the beep shorten or extend the audio. The browser exports 24 kHz mono WAV.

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
