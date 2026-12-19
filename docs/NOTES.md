# Browser editor

Serve the docs directory over HTTPS or localhost. For local testing, run `python -m http.server 8080 --bind 127.0.0.1 --directory docs` from the repository root and open http://127.0.0.1:8080/. The classic page works directly from disk.

- [worker.js](worker.js) loads the [ONNX Community Nano conversion](https://huggingface.co/onnx-community/cohere-transcribe-2.0-nano-ONNX/tree/772ddbc4c50b683b944afd58dc48e1bbc9040797). Weights are separate. The [original model](https://huggingface.co/CohereLabs/cohere-transcribe-2.0-nano) is by Cohere. The worker receives a mono 16 kHz copy and returns words and timestamps. Browser support is experimental.
- [details.js](details.js) applies the desktop editor's suggestion rules. [audio.js](audio.js) removes selected intervals with 65 ms of leading and 95 ms of trailing padding, fades the remaining edges and inserts fresh audio. Spoken aliases and beeps have their own lengths. Silence keeps the sample count unchanged. The protected download uses the edited buffer even during original playback.
- [studio.js](studio.js) runs on the main thread. All rendering is local. No analytics or audio upload endpoint is used. Full recordings and transcripts are available to the page while editing. Close the tab when finished. Check all boundaries by ear.
- The fictional HR speaker and spoken aliases use Kokoro af_heart. The default beep is a single 1 kHz tone lasting 320 ms. Generated offline with [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) 0.6.1 and [Kokoro v1.0](https://huggingface.co/hexgrad/Kokoro-82M). No voice cloning. The saved transcript was generated with Nano in Edge.
- The local JS bundle uses [Transformers.js PR 1995](https://github.com/huggingface/transformers.js/pull/1995) at [6ba6832](https://github.com/huggingface/transformers.js/tree/6ba6832863ce831e0b0fd357ff93e8f92232efc8) for Cohere v2 support, bundled as minified ESM with esbuild 0.27.2. ONNX Runtime Web 1.31.1 supplies the asyncify module and WebAssembly. [Third-party notices and licenses](vendor/).

## Smoke test

1. Choose Process audio. Verify three beeps and check that the confidentiality policy remains audible. Play each track in turn and ensure only one plays at a time.
2. Check the downloaded WAV against processed playback. Restore all and confirm the processed track disappears.
3. Choose Record my voice and grant microphone permission. Speak a made-up access code and stop. Check the local transcript and automatic edits. Test cancellation and blocked permissions separately.
4. Switch the replacement to spoken aliases or silence. Check that silence preserves the original sample count.

The microphone uses [an AudioWorklet](capture.js) for mono PCM. Capture ends on stop, cancellation, leaving the page or the 30-second limit. Transcription runs after recording ends. A failed inference can be retried in the same tab.

The bundled build omits the unused Mistral 3 export and registry entry. All model weights are fetched separately on demand.
