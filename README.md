<p align="center"><img src="docs/mark.svg" width="56" alt=""></p>
<h1 align="center">coho.</h1>
<p align="center">Made with <a href="https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano"><strong>Cohere Transcribe 2 Nano</strong></a> · 450M parameters · WebGPU / WebAssembly</p>
<p align="center"><strong>Share the recording. Leave the private details out.</strong></p>
<p align="center"><a href="https://ax7k.github.io/coho/"><b>Run in your browser</b></a> · <a href="setup/README.md">Install locally</a> · <a href="Coho/v8/README.md">Editor guide</a></p>

Say you recorded a support call and want to use it to train new agents. The refund part is useful, but the caller’s name and phone number shouldn’t go along with it. Coho takes those out of the audio and the transcript, lets you listen to the before and after, and lets you put back anything it got wrong.

**How it works.** It runs in your browser. Cohere’s Transcribe 2 Nano turns the speech into text and says when each word starts and ends. Local rules then suggest which details to redact. You have the final say: click any word to redact it or bring it back. The three examples come with their timings saved, so you can try them straight away without downloading the model.

[![One recording card with replaced details struck through and marked on the waveform, and the redacted text below it](Examples/browser.png)](https://ax7k.github.io/coho/)

### Try it in 20 seconds

[Open Coho](https://ax7k.github.io/coho/), pick an example and press **Process audio**.

| Example | Who gets it | What is replaced |
| --- | --- | --- |
| **Training call** | New agents learning how a refund is handled | The caller’s name and phone number, which she gave to verify her identity. Trainees can still hear how the agent handled the refund. |
| **AI prompt** | An assistant drafting an email | Two names and a phone number. They belong in the email, but the assistant can draft it with placeholders and you fill them in afterwards. |
| **Podcast clip** | Listeners, once it is published | Three swear words, blurred in the transcript and bleeped in the audio. |

The examples are fictional. The support agent and male podcast speaker use [Phonon’s Russell voice](https://huggingface.co/gradium/phonon-31m-en). The other voices and spoken aliases use Kokoro. [Audio credits](docs/NOTES.md)

The card shows exactly what changed. Each redacted detail is crossed out next to what replaced it, and the same spots are highlighted on the waveform. Use **Original** and **Processed** to hear both versions. **Redacted text** below gives you the transcript with placeholders like `[Person A]`, ready to copy. To bring something back, click it in the transcript, or use the **Redact** chips to switch a whole category on or off.

### Run Nano without installing Python

1. Press **Download model** the first time. When it finishes, the button changes to **Record my voice**. On later visits, **Load & record** loads the cached model and starts recording in one click. Allow microphone access, wait for the waveform, and say something with made-up details, for example “Ask my colleague Ahmed to call me on 050 123 4567.”
2. A draft transcript appears while you talk, with placeholders for details the rules pick up and without the “um”s. Keep going for as long as you need, then press **Stop & process**.
3. Coho turns the microphone off, finishes checking any remaining audio for word timings, and cuts the same details out of the audio. Copy the text, download the processed WAV, or click any word to change what is redacted.

Coho processes the audio in your browser and doesn’t upload it. Your browser downloads the model from Hugging Face on first use and may cache it for later.

Already have a recording? Press **Open a file** or drop it on the page. It takes audio or video up to 15 minutes, as long as your browser can play it. You get back the sound and the subtitles. To export the video itself, use the desktop editor, which takes H.264/AAC MP4 up to 3 minutes.

### Dictate into any app

Open **Tools & settings** and choose **Float over other apps**. Press **Record**, talk, then press **Stop**. Look for **Tidied · copied** before pasting. Use **Copy** to copy the visible text again if you need it.

- **Hide details** copies `[Person A]` instead of the name. Paste a reply into the recorder and the real names go back in, ready to copy.
- **Headphone shortcut** is off by default. Enable it in the floating recorder settings to start or stop dictation with the play button on your headphones or keyboard.
- **Tidied** removes fillers and false starts. Choose **Word for word** to keep them. Changing the format after recording copies the new version with your current redactions. Wait for the confirmation above the text. **Polished**, **Email**, **Message** and **Notes** use the optional rewriting model.
- **Include PC sound** in the floating recorder settings adds the other side of a call. If Coho hears speech, it can offer to **Take notes** or **Transcribe**.
- Click any word in the text to hide or show it. The new version is copied for you.

The recorder needs Chrome or Edge on a computer. I tested it in Edge. A web page can’t type into other apps or listen for a shortcut, so pasting is up to you. If you want both inside the browser, there is an [optional extension](extension): open `chrome://extensions` or `edge://extensions`, turn on developer mode, choose **Load unpacked** and pick the folder. Ctrl+Shift+9 then starts and stops Coho from any tab and types the text where your cursor was when you started. If there is nowhere to type, it copies the text. The page works the same without it.

### Record a call

Open **Tools & settings** and select **Add PC sound**. Choose a tab or screen and turn on audio in the browser prompt. Share once and Coho includes that sound alongside your mic until you stop sharing. Tell everyone before recording.

For hands-free calls, turn on **Start recording when someone speaks**. Coho checks the shared audio locally for speech, then starts recording with your microphone. This works on the page or in the floating recorder. Automatic recordings stop after two minutes without speech or when sharing ends. Turn off the checkbox to prevent future starts. **Stop sharing** clears this preference. A recording you started manually continues on the mic when sharing ends.

### Tell it what to do

Press **Say a command** in the floating recorder or under **Tools & settings** on the page. Wait for the tone in the floating window, then speak. Try “What can I say?”, “Show the first name”, “Copy the tidied one” or “Make it an email”. Coho stops listening when you finish speaking. You can skip **Record** for commands.

With just your microphone, you can also press **Record**, say “Coho, copy that” and stop. Saying “Coho, stop” ends a dictation. When PC sound is included, use **Say a command** separately so other people on a call can’t trigger actions. Discarding a recording asks for a “yes” first.

### Long recordings and saving

There is no time limit on the text. Past 15 minutes Coho keeps the audio compressed, about 10 MB an hour, and carries on for up to two hours of sound. Near the end it asks if you want to start a new recording. If you don’t answer, it carries on with the text. If you never need the sound, open **Tools** and set **Keep** to **Text only**.

Recordings are saved in your browser every few seconds while you talk. If the tab closes or the browser crashes, open the page again and open **Recordings**. You can open, download or delete them there. They include the private details as you said them, so delete what you no longer need, or switch saving off.

### More you can do with a recording

- **Put the real names back.** Send the redacted text to an assistant, paste its reply, and the placeholders turn back into the real details.
- **Your words.** List names it should always spell right and words it should always hide. The lists stay in your browser.
- **Downloads.** Get the text, the audio, a small audio file or SRT subtitles, all with the same details left out. You can also get the original audio.
- **Rewriting.** A second, optional model turns the text into an email, a message or notes. It is [Qwen3 0.6B](https://huggingface.co/onnx-community/Qwen3-0.6B-ONNX-OPT), a 355 MB download with WebGPU or 403 MB on the CPU. It downloads only if you ask for it and also runs in the tab. It sees placeholders, never the details you hid. A model this small makes mistakes, so if a rewrite drops a name, a number, a day or a “not”, Coho keeps your own words. Read the rest before you send it.

| Browser engine | Nano format | Approximate first download, including runtime |
| --- | --- | --- |
| WebGPU with shader-f16 | Q4F16 | 405 MB |
| CPU via WebAssembly | Q4 | 580 MB |

**What I measured.** I tested in desktop Edge. On an RTX 4060 laptop GPU with WebGPU, a 41-second simulated recording produced 33 draft updates. The median gap was 1.05 seconds, and the final check took 3.4 seconds after I pressed stop. I haven’t timed CPU mode.

**What it catches.** It flags people’s names, including ones it has never seen, from how they are written and used. It also flags places and organisations, phone, card, account and ID numbers in several formats, including spoken digits, addresses, dates of birth, emails, links and handles. Flagged swear words get a beep even in spoken alias mode. Choose silence to mute them instead. Coho also checks for repeated mentions. Review the result before sharing, since the rules can miss details or flag ordinary words. [189 test sentences](evaluation/check_names.mjs) check these rules. Spoken aliases are in English, and the export is a 24 kHz mono WAV.

**What it tidies.** In your own recordings, Coho cuts “um” and “uh”, words said twice by accident, and empty phrases such as “you know”, from both the text and the audio. When you correct yourself, “at two, no wait, at three” becomes “at three”. Click a cut to put it back, or switch off **Filler words**, **Repeats** or **Corrections** for the whole recording. It leaves in anything that might carry meaning, so “very, very good” stays as you said it. Silence mode mutes fillers instead of cutting them, which keeps the timing. A pause in the wrong place doesn’t hide a detail either: “the code is, um, 4829” is still a code. Tidying and rewriting work in English for now. [150 checks](evaluation/check_tidy.mjs) cover the tidying and [another 57](evaluation/check_extras.mjs) cover your words, names, subtitles and rewriting. [197 more](evaluation/check_commands.mjs) cover the voice commands. I also played 84 commands in two synthetic voices to Nano, and it got 83 right. It heard one “polish it” as something ruder.

[Browser implementation and credits](docs/NOTES.md) · [Original offline demo](https://ax7k.github.io/coho/classic.html) · [Desktop screenshot](Examples/editor.png)

### How the desktop editor works

1. **Transcribe.** Nano times every word, on your machine.
2. **Listen.** Compare the original with the protected version and adjust any cut.
3. **Save.** Keep your edits in a small file and carry on later.
4. **Verify.** Every export comes with a receipt of what was muted.

Try the [example WAV and receipt](Examples/sample-wav) with the [offline verifier](Coho/v8/Verify%20offline.html).

### Run the desktop editor

Windows x64 · Python 3.12 · Edge · CPU or CUDA

```powershell
git clone https://github.com/ax7k/coho.git
cd coho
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

With Coho running and Playwright installed in your test Python, run `python -B evaluation/check_dense.py scratch`. The test writes synthetic media under the ignored scratch folder.

### Inside the editor

[Python inference](runtime/engines.py) · [Waveform](Coho/v8/web/waveform.js) · [Edit restoration](Coho/v8/web/edits.js) · [Verification](Coho/v8/web/verify.js)

Independent portfolio project. The Nano model is distributed separately under Apache 2.0. Video handling uses [Mediabunny](Coho/v8/web/vendor/Mediabunny.md) under MPL 2.0.

Built by [ax7k](https://github.com/ax7k).
