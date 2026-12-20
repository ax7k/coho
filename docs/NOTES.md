# Browser editor

Serve the docs directory over HTTPS or localhost. For local testing, run `python -m http.server 8080 --bind 127.0.0.1 --directory docs` from the repository root and open http://127.0.0.1:8080/. The classic page works directly from disk.

- [stream.js](stream.js) loads the [ONNX Community Nano conversion](https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX/tree/772ddbc4c50b683b944afd58dc48e1bbc9040797). Weights are separate. The [original model](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano) is by Cohere. The worker receives a mono 16 kHz copy and returns words and timestamps. Browser support is experimental.
- [details.js](details.js) suggests details with local rules. Numbers and codes follow a spoken cue such as "employee ID" or "phone number". Names come from a list of common given names and from cues such as "my colleague", "Dr." or "ask". A capitalised word beside "University" or "Road" is treated as a place. An unusual name with no cue is missed. Swear words come from a fixed English list, plus forms a transcriber has already masked such as "f***". They are blurred in the transcript and the live draft until hovered or focused, and are bleeped even when spoken aliases are selected. [37 test sentences](../evaluation/check_names.mjs) cover the rules.
- [audio.js](audio.js) removes selected intervals with 65 ms of leading and 95 ms of trailing padding, fades the remaining edges and inserts fresh audio. Spoken aliases and beeps have their own lengths. Silence keeps the sample count unchanged. One person keeps one alias, so "Omar Hassan" and a later "Omar" are both Person A.
- [record.js](record.js) runs on the main thread. All rendering is local. No analytics or upload endpoint is used. Each recording has one card. Replaced details stay visible, struck through beside their replacement, and are marked on the waveform. A switch plays the original or the processed audio through the same player.
- [backdrop.js](backdrop.js) draws the backdrop: a few pale violet trails, like water run across a floor, that drift from the upper left down to the lower right. Each trail is one connected shape, a thin rivulet that swells into rounded pools. Trails keep one size on every screen, so a wider window shows more of them. It is computed on a coarse grid about fifteen times a second and stretched to the window, with a fine grain on top. It reads no audio. It flows a little faster while something plays and parts gently around the mouse pointer. It holds still while the model is loading, recording or transcribing, because a moving backdrop measurably slowed the live draft, and when the system asks for reduced motion. The purple recorder panel paints its colour both under and over the backdrop, so the trails pass beneath it and stay visible.
- The type is Google Sans, loaded from Google Fonts, which is the page's only third-party request besides the model download. Controls are flat pills. The two dropdowns use the browser's styleable select where it exists (Chrome and Edge 135 or later) and fall back to the native list elsewhere.
- The redacted text is built from the same edit as the audio, with a placeholder such as `[Person A]` for each replaced detail and `[bleep]` for a swear word. The processed WAV can be downloaded for your own recording. Examples have no download.
- Full recordings and transcripts are available to the page while editing. Close the tab when finished. Check all boundaries by ear and read the text before pasting it anywhere.
- Three fictional examples load on demand: a request dictated to an AI assistant, a podcast clip to clean up before publishing and a call kept as a training example. Their speakers use Kokoro af_heart, am_michael and af_bella. Spoken aliases use af_heart. The default beep is a single 1 kHz tone lasting 320 ms. Generated offline with [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) 0.6.1 and [Kokoro v1.0](https://huggingface.co/hexgrad/Kokoro-82M). No voice cloning. The saved transcript was generated with Nano in Edge.
- The local JS bundle uses [Transformers.js PR 1995](https://github.com/huggingface/transformers.js/pull/1995) at [6ba6832](https://github.com/huggingface/transformers.js/tree/6ba6832863ce831e0b0fd357ff93e8f92232efc8) for Cohere v2 support, bundled as minified ESM with esbuild 0.27.2. ONNX Runtime Web 1.31.1 supplies the asyncify module and WebAssembly. [Third-party notices and licenses](vendor/).

## Recording

The microphone uses [an AudioWorklet](capture.js) for mono PCM. The first press of Record my voice loads Nano and then opens the microphone. The microphone stays off while the model loads.

While recording, the page transcribes the trailing eight seconds again each time the previous pass returns, at most once every 0.9 seconds, and merges the result into the live draft. Requests are never queued, so a slow device updates less often instead of falling behind. Draft text can change as more audio arrives.

There is no short cutoff. Capture ends on stop, cancellation, leaving the page or a ten-minute ceiling. After stop the full recording is transcribed again in sections of about 21 seconds, cut at quiet points with one second of context on each side. That final pass, not the draft, sets the word timings used for edits. A failed inference can be retried in the same tab.

## Smoke test

1. Choose Process audio on the AI prompt example. Verify three beeps and check that the request to draft the email remains audible. Switch to Original and back and check that each version plays from the same player.
2. Check that Redacted text shows `[Person A]`, `[Person B]` and `[Number A]` and none of the original details. Copy it and paste it somewhere.
3. Restore all and confirm the switch and the redacted text disappear. Examples show no download button.
4. Switch to Podcast clip. Three swear words should be blurred before and after processing, and bleeped in every replacement mode except silence. Switch to Training call and check that the name and phone number are replaced.
5. Choose Record my voice and grant microphone permission. Speak for more than 30 seconds, including a made-up name and employee ID. Check that the draft follows your speech, then stop. Check the final transcript, automatic edits and redacted text. Test cancellation and blocked permissions separately.
6. Download the WAV for your recording and check it against processed playback. Switch the replacement to spoken aliases or silence. Check that silence preserves the original sample count.

[check_microphone.py](../evaluation/check_microphone.py) runs these steps in Edge with a simulated microphone.

The bundled build omits the unused Mistral 3 export and registry entry. All model weights are fetched separately on demand.
