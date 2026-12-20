# Hushcut v8

Hushcut mutes speech in audio files up to 15 minutes long and H.264/AAC MP4 recordings up to three minutes long. Double-click `Run.cmd` to open this version with the local transcription engine. Use **Try sample** or **Try video** to work through an example.

## Reopen saved edits

Choose **Save / reopen edits** above the waveform and select **Save edits**. Keep the original recording. To continue later, open that recording, select the saved JSON, review the timings and apply them together. **Undo** reverses the replacement. Any prior export receipt is cleared.

The file stores the duration, SHA-256 of the original media and up to 3,000 edit times with padding. It omits filenames, speech, transcript, search terms and previous verification status. A renamed copy with identical bytes can be used. Conversion or even a one-byte change prevents restoration. A fingerprint checks the source file, not the trustworthiness of an edit. Listen again, especially around the start and end of each mute. Edit files are distinct from receipts, which describe the exported media.

## Send an offline listening page

After exporting, choose **Review captions**. Check the text, listen to the protected recording and inspect the picture if you are sharing an MP4. Confirm your review and choose **Save listening page**. Open the resulting HTML file in Edge. Clicking a caption seeks to that line. **Follow playback** keeps the current line in view.

The page embeds the exported media, filtered captions and mute timings. Anyone who opens it can extract that content. Keep it private until checked. For protected files over 48 MiB, use the separate media and WebVTT downloads.

## Verify someone else’s export

Choose **Verify export**. Pick a WAV or MP4 and its matching JSON receipt from **Examples/sample-wav** or **Examples/sample-mp4**. Hushcut checks the file size and SHA-256 fingerprint, validates the time ranges, then checks every listed audio interval. An MP4 also needs a single AAC audio stream and one H.264 picture stream.

Open **Verify offline.html** directly in Edge to check WAV files and compare WAV or MP4 fingerprints without a model, server or network connection. Its MP4 result explicitly covers only the file fingerprint. Use the full app for decoded AAC checks. A receipt needs a trusted source. These checks cannot establish who created it or whether any other words or visual details should have been removed.

## Longer recordings and captions

Hushcut splits long files near quieter moments, adds context on both sides, and combines the timed words. A failed section is marked with its time range. **Retry missing** reuses the successful sections. Listen across section boundaries to catch dropped or repeated words. The browser needs enough memory for the decoded audio. Input is limited to 192 MiB and decoded audio to 360 MiB.

After a successful media export, **Review captions** shows a WebVTT preview when the original transcript is fully timed and some caption text remains. Hushcut removes every timed word that touches a muted span or its 80 ms margin. Untimed engine text never enters the captions. Verify what remains before sharing. Captions and receipts are separate downloads. Changing a mute clears both.

## Redact a recording

1. Open a file and review the timed transcript. Choose **Auto language**, **English**, or **العربية** to rerun transcription in that mode. You can still select waveform ranges if the engine is unavailable.
2. Use **Private phrases** to search for up to 30 phrases at once. Enter one phrase or spelling per line. Search folds case, punctuation separators, Arabic vowel marks, and Arabic and Persian numeral forms. Enter additional lines for different spellings or words. The results show nearby transcript words and jump to a selected occurrence. Select individual matches or **Select all unmuted matches** before muting them. The list clears when you open a new file.
3. Open **Review boundaries** on any muted range. Listen around the start and end in Protected or Original. Set padding independently on both sides in milliseconds and apply it. **Undo** reverses a change, including a batch mute.
4. Use **Review protected audio** to listen and rerun transcription on the muted result. The review can flag timed repeats and words timed inside muted intervals. Listen for speech the engine missed or timed incorrectly. For MP4, check the visible recording independently.
5. Export WAV or MP4. Choose **Download receipt** after a successful export to save a JSON record of the verified mute times and the SHA-256 of the exact exported file.

## Receipt

The receipt records the format, size, hash, audio format, verified intervals, and verification results. It omits filenames, transcript text, phrases, suggestion labels, and engine error details. WAV export verifies zero samples in every muted interval. MP4 export checks the decoded replacement track against the recorded threshold. MP4 uses a short extra mute around each selected interval to accommodate AAC encoding. The receipt lists the intervals checked in the exported file. Transcript review contributes a status and warning counts when available. A receipt confirms the checks performed on that export. Listen to assess whether all sensitive speech has been covered.

Recompute the exported file’s hash in PowerShell with `Get-FileHash -Algorithm SHA256 -LiteralPath 'path-to-export'`. Compare it to `export.sha256` in the receipt. Editing the muted ranges or opening a new file clears the current receipt.

## Verification

From the folder containing **Start here.cmd**, run `python evaluation/check_listening.py scratch` with the server running, Playwright and Microsoft Edge installed. This exercises the listening pages for WAV and MP4. The separate long recording tests use synthetic repetitions of one voicemail. They do not estimate accuracy on new speakers.
