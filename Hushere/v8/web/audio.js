export const MAX_AUDIO_SECONDS = 900;
export const MAX_VIDEO_SECONDS = 180;
export const MAX_DECODED_BYTES = 360 * 1024 * 1024;
const FADE_SECONDS = .006;

export function toFrameRanges(ranges, buffer) {
  const spans = ranges.map(({ start, end }) => [
    Math.max(0, Math.floor(start * buffer.sampleRate)),
    Math.min(buffer.length, Math.ceil(end * buffer.sampleRate)),
  ]).filter(([start, end]) => end > start).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const span of spans) {
    const previous = merged.at(-1);
    if (previous && previous[1] >= span[0]) {
      previous[1] = Math.max(previous[1], span[1]);
    } else {
      merged.push(span);
    }
  }
  return merged;
}

export function makeProtectedBuffer(context, source, spans, from = 0, to = source.length) {
  const output = context.createBuffer(source.numberOfChannels, to - from, source.sampleRate);
  const fadeFrames = Math.round(FADE_SECONDS * source.sampleRate);
  for (let channel = 0; channel < output.numberOfChannels; channel++) {
    const samples = output.getChannelData(channel);
    samples.set(source.getChannelData(channel).subarray(from, to));
    for (const [first, last] of spans) {
      if (last + fadeFrames <= from) continue;
      if (first - fadeFrames >= to) break;
      const start = first - from;
      const end = last - from;
      samples.fill(0, Math.max(0, start), Math.max(0, end));
      for (let step = 1; step <= fadeFrames; step++) {
        const gain = step / (fadeFrames + 1);
        const before = start - step;
        const after = end + step - 1;
        if (before >= 0 && before < samples.length) samples[before] *= gain;
        if (after >= 0 && after < samples.length) samples[after] *= gain;
      }
    }
  }
  return output;
}

function waveHeader(buffer) {
  const channels = buffer.numberOfChannels;
  const bytesPerFrame = channels * 2;
  const dataSize = buffer.length * bytesPerFrame;
  const bytes = new ArrayBuffer(44);
  const view = new DataView(bytes);
  const write = (offset, word) => {
    for (let index = 0; index < word.length; index++) view.setUint8(offset + index, word.charCodeAt(index));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * bytesPerFrame, true);
  view.setUint16(32, bytesPerFrame, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, dataSize, true);
  return bytes;
}

function writePcm(buffer, view, offset = 0) {
  const channels = buffer.numberOfChannels;
  const source = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel));
  let peak = 0;
  for (let frame = 0; frame < buffer.length; frame++) {
    for (let channel = 0; channel < channels; channel++) {
      const sample = Math.max(-1, Math.min(1, source[channel][frame]));
      const pcm = Math.round(sample * (sample < 0 ? 32768 : 32767));
      view.setInt16(offset, pcm, true);
      peak = Math.max(peak, Math.abs(pcm));
      offset += 2;
    }
  }
  return peak;
}

function encodeWithPeak(buffer) {
  const bytes = new ArrayBuffer(44 + buffer.length * buffer.numberOfChannels * 2);
  new Uint8Array(bytes).set(new Uint8Array(waveHeader(buffer)));
  return { wave: bytes, peak: writePcm(buffer, new DataView(bytes), 44) };
}

export function encodeWave(buffer) {
  return encodeWithPeak(buffer).wave;
}

function verifySamples(view, spans, frameBytes, offset, from, to) {
  for (const [start, end] of spans) {
    if (end <= from) continue;
    if (start >= to) break;
    const first = offset + (Math.max(from, start) - from) * frameBytes;
    const last = offset + (Math.min(to, end) - from) * frameBytes;
    for (let byte = first; byte < last; byte += 2) {
      if (view.getInt16(byte, true) !== 0) throw new Error("A muted range contains nonzero audio samples.");
    }
  }
}

export function verifySilence(wave, spans, buffer) {
  const view = new DataView(wave);
  const frameBytes = buffer.numberOfChannels * 2;
  if (!spans.length || wave.byteLength !== 44 + frameBytes * buffer.length
    || view.getUint16(20, true) !== 1 || view.getUint16(22, true) !== buffer.numberOfChannels
    || view.getUint32(24, true) !== buffer.sampleRate || view.getUint16(34, true) !== 16) {
    throw new Error("The WAV format could not be verified.");
  }
  verifySamples(view, spans, frameBytes, 44, 0, buffer.length);
}

export async function encodeVerifiedWave(context, buffer, spans, signal, onProgress) {
  if (!spans.length) throw new Error("Choose at least one range to mute.");
  const parts = [waveHeader(buffer)];
  const frameBytes = buffer.numberOfChannels * 2;
  const block = buffer.sampleRate * 6;
  for (let from = 0; from < buffer.length; from += block) {
    signal.throwIfAborted();
    const to = Math.min(from + block, buffer.length);
    const muted = makeProtectedBuffer(context, buffer, spans, from, to);
    const bytes = new ArrayBuffer((to - from) * frameBytes);
    const view = new DataView(bytes);
    writePcm(muted, view);
    verifySamples(view, spans, frameBytes, 0, from, to);
    parts.push(bytes);
    onProgress(to / buffer.length);
    if (to < buffer.length) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const blob = new Blob(parts, { type: "audio/wav" });
  if (blob.size !== 44 + buffer.length * frameBytes) throw new Error("The WAV size could not be verified.");
  return blob;
}

export function connectProtectedPlayback(context, source, spans, sampleRate, offset, started) {
  const gain = context.createGain();
  const envelope = gain.gain;
  const points = [];
  const fadeFrames = Math.round(FADE_SECONDS * sampleRate);
  for (const [index, [first, last]] of spans.entries()) {
    const previous = spans[index - 1]?.[1] ?? -Infinity;
    const next = spans[index + 1]?.[0] ?? Infinity;
    points.push([Math.max(0, first - fadeFrames, Math.ceil((previous + first) / 2)), 1], [first, 0], [last - 1, 0]);
    points.push([Math.min(last + fadeFrames, Math.ceil((next + last) / 2)), 1]);
  }
  const frame = offset * sampleRate;
  const firstFuture = points.findIndex(([position]) => position > frame);
  if (firstFuture < 0) {
    envelope.setValueAtTime(1, started);
  } else {
    const [to, toValue] = points[firstFuture];
    const [from, fromValue] = points[firstFuture - 1] ?? [frame, 1];
    envelope.setValueAtTime(fromValue + (toValue - fromValue) * (frame - from) / (to - from), started);
    for (let index = firstFuture; index < points.length; index++) {
      const [position, value] = points[index];
      envelope.linearRampToValueAtTime(value, started + (position - frame) / sampleRate);
    }
  }
  source.connect(gain).connect(context.destination);
  return gain;
}

export async function prepareTranscription(buffer, chunk, spans) {
  const sampleRate = 16000;
  const length = chunk.to - chunk.from;
  const frames = Math.max(1, Math.ceil(length * sampleRate / buffer.sampleRate));
  const context = new OfflineAudioContext(1, frames, sampleRate);
  const source = context.createBufferSource();
  source.buffer = spans.length ? makeProtectedBuffer(context, buffer, spans, chunk.from, chunk.to) : buffer;
  source.connect(context.destination);
  source.start(0, spans.length ? 0 : chunk.from / buffer.sampleRate, length / buffer.sampleRate);
  return encodeWithPeak(await context.startRendering());
}

export function buildPeaks(buffer) {
  const size = Math.min(buffer.length, 8192);
  const peaks = new Float32Array(size);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, index) => buffer.getChannelData(index));
  for (let bin = 0; bin < size; bin++) {
    const from = Math.floor(bin * buffer.length / size);
    const to = Math.floor((bin + 1) * buffer.length / size);
    let peak = 0;
    for (const channel of channels) {
      for (let index = from; index < to; index++) peak = Math.max(peak, Math.abs(channel[index]));
    }
    peaks[bin] = peak;
  }
  const sorted = peaks.slice().sort();
  const scale = Math.max(.05, sorted[Math.floor(size * .96)]);
  return { peaks, scale };
}
