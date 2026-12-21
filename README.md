<p align="center"><img src="docs/mark.svg" width="56" alt=""></p>
<h1 align="center">hushere.</h1>
<p align="center">Made with <a href="https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano"><strong>Cohere Transcribe 2 Nano</strong></a> · 450M parameters · WebGPU / WebAssembly</p>
<p align="center"><strong>Share the recording. Leave the private details out.</strong></p>
<p align="center"><a href="https://ax7k.github.io/hushere/"><b>Run in your browser</b></a> · <a href="setup/README.md">Install locally</a> · <a href="Hushere/v8/README.md">Editor guide</a></p>

Say you recorded a support call and want to use it to train new agents. The refund part is useful, but the caller’s name and phone number shouldn’t go along with it. Hushere takes those out of the audio and the transcript, lets you listen to the before and after, and lets you put back anything it got wrong.

**How it works.** It runs in your browser. Cohere’s Transcribe 2 Nano turns the speech into text and says when each word starts and ends. Local rules then suggest which details to redact. You have the final say: click any word to redact it or bring it back. The three examples come with their timings saved, so you can try them straight away without downloading the model.

[![One recording card with replaced details struck through and marked on the waveform, and the redacted text below it](Examples/browser.png)](https://ax7k.github.io/hushere/)

### Try it in 20 seconds

[Open Hushere](https://ax7k.github.io/hushere/), pick an example and press **Process audio**.

| Example | Who gets it | What is replaced |
| --- | --- | --- |
| **Training call** | New agents learning how a refund is handled | The caller’s name and phone number, which she gave to verify her identity. Trainees can still hear how the agent handled the refund. |
| **AI prompt** | An assistant drafting an email | Two names and a phone number. They belong in the email, but the assistant can draft it with placeholders and you fill them in afterwards. |
| **Podcast clip** | Listeners, once it is published | Three swear words, blurred in the transcript and bleeped in the audio. |

The examples are fictional. The support agent and male podcast speaker use [Phonon’s Russell voice](https://huggingface.co/gradium/phonon-31m-en). The other voices and spoken aliases use Kokoro. [Audio credits](docs/NOTES.md)

The card shows exactly what changed. Each redacted detail is crossed out next to what replaced it, and the same spots are highlighted on the waveform. Use **Original** and **Processed** to hear both versions. **Redacted text** below gives you the transcript with placeholders like `[Person A]`, ready to copy. To bring something back, click it in the transcript, or use the **Redact** chips to switch a whole category on or off.

### Run Nano without installing Python

1. Press **Download model** the first time. When it finishes, the button changes to **Record my voice**. Press that, allow the microphone, and say something with made-up details, for example “Ask my colleague Ahmed to call me on 050 123 4567.”
2. A draft transcript appears while you talk, with placeholders for details the rules pick up. Keep going for as long as you need, up to ten minutes, then press **Stop & process**.
3. Hushere turns the microphone off, finishes checking any remaining audio for word timings, and cuts the same details out of the audio. Copy the text, download the processed WAV, or click any word to change what is redacted.

Hushere processes microphone audio in the tab and doesn’t upload it. Your browser downloads the model from Hugging Face on first use and may cache it for later. For existing files, the desktop editor accepts audio up to 15 minutes and H.264/AAC MP4 video up to 3 minutes.

| Browser engine | Model format | Approximate first download, including runtime |
| --- | --- | --- |
| WebGPU with shader-f16 | Q4F16 | 405 MB |
| CPU via WebAssembly | Q4 | 580 MB |

**What I measured.** I tested in desktop Edge. On an RTX 4060 laptop GPU with WebGPU, a 41-second simulated recording produced 33 draft updates. The median gap was 1.05 seconds, and the final check took 3.4 seconds after I pressed stop. I haven’t timed CPU mode.

**What it catches.** It flags people’s names, including ones it has never seen, from how they are written and used. It also flags places and organisations, phone, card, account and ID numbers in several formats, including spoken digits, addresses, dates of birth, emails, links and handles. Flagged swear words get a beep even in spoken alias mode. Choose silence to mute them instead. Hushere also checks for repeated mentions. Review the result before sharing, since the rules can miss details or flag ordinary words. [189 test sentences](evaluation/check_names.mjs) check these rules. Spoken aliases are in English, and the export is a 24 kHz mono WAV.

[Browser implementation and credits](docs/NOTES.md) · [Original offline demo](https://ax7k.github.io/hushere/classic.html) · [Desktop screenshot](Examples/editor.png)

### How the desktop editor works

1. **Transcribe.** Nano times every word, on your machine.
2. **Listen.** Compare the original with the protected version and adjust any cut.
3. **Save.** Keep your edits in a small file and carry on later.
4. **Verify.** Every export comes with a receipt of what was muted.

Try the [example WAV and receipt](Examples/sample-wav) with the [offline verifier](Hushere/v8/Verify%20offline.html).

### Run the desktop editor

Windows x64 · Python 3.12 · Edge · CPU or CUDA

```powershell
git clone https://github.com/ax7k/hushere.git
cd hushere
.\setup\Setup.cmd
.\setup\Doctor.cmd --probe
& '.\Start here.cmd'
```

[Setup options](setup/README.md)

Once the desktop server starts, open `http://127.0.0.1:18748/#sample` in Edge.

Setup downloads about 920 MB of model files and a Python environment. After that everything runs on your machine. The desktop app also lets you save edits and reopen them against the original file.

### How I tested the desktop export

To test the export I made a 15-minute recording by repeating one synthetic voicemail 45 times, on an RTX 4060 laptop GPU. The test then opened the exported WAV, checked its SHA-256 against the receipt and read the samples in every range the receipt lists. **All 135 selected intervals were silent.** This checks that the export applied the edits. It doesn’t measure how often the app finds private details.

[Measured result](evaluation/dense-v8.json) · [Export test](evaluation/check_dense.py) · [Restore tests](evaluation/check_resume.py)

With Hushere running and Playwright installed in your test Python, run `python -B evaluation/check_dense.py scratch`. The test writes synthetic media under the ignored scratch folder.

### Inside the editor

[Python inference](runtime/engines.py) · [Waveform](Hushere/v8/web/waveform.js) · [Edit restoration](Hushere/v8/web/edits.js) · [Verification](Hushere/v8/web/verify.js)

Independent portfolio project. The Nano model is distributed separately under Apache 2.0. Video handling uses [Mediabunny](Hushere/v8/web/vendor/Mediabunny.md) under MPL 2.0.

Built by [ax7k](https://github.com/ax7k).
