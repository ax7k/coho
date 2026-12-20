export async function makeReceipt(blob, bytes, format, buffer, spans, transcript, aacThreshold) {
  const digest = await crypto.subtle.digest("SHA-256", bytes ?? await blob.arrayBuffer());
  const sha256 = [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  const rate = buffer.sampleRate;
  const receipt = {
    schema: "hushere.redaction-receipt",
    version: 1,
    export: { format, byteLength: blob.size, sha256 },
    audio: { sampleRateHz: rate, channels: buffer.numberOfChannels, durationSeconds: buffer.duration },
    mutedIntervals: spans.map(([first, last]) => ({
      startSeconds: first / rate,
      endSeconds: last / rate,
    })),
    verification: {
      audio: format === "mp4"
        ? { result: "passed", method: "decoded-aac", maxAbsoluteSampleExclusive: aacThreshold, audioTracks: 1 }
        : { result: "passed", method: "pcm16-zero" },
      protectedTranscript: { status: transcript.status },
    },
  };
  if (transcript.status === "completed") {
    Object.assign(receipt.verification.protectedTranscript, {
      timedWords: transcript.timedWords,
      repeatedWordWarnings: transcript.repeatedWordWarnings,
      overlapWarnings: transcript.overlapWarnings,
      hasUnalignedText: transcript.hasUnalignedText,
    });
  }
  return new Blob([JSON.stringify(receipt, null, 2) + "\n"], { type: "application/json" });
}
