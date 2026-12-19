import { prepareTranscription } from "./audio.js";
import { readWords, wordKey } from "./details.js";

const CONTEXT_SECONDS = 2;
const MAX_CORE_SECONDS = 144;
const QUIET_SEARCH_SECONDS = 6;
const SEAM_SECONDS = .8;
const SEAM_JITTER_SECONDS = .4;

function quietCut(track, target, earliest, latest) {
  const { peaks, scale } = track.wave;
  const secondsPerBin = track.buffer.duration / peaks.length;
  const radius = Math.max(1, Math.ceil(.12 / secondsPerBin));
  let best = target;
  let bestScore = Infinity;
  for (let bin = Math.ceil(earliest / secondsPerBin); bin <= Math.floor(latest / secondsPerBin); bin++) {
    let peak = 0;
    for (let i = Math.max(0, bin - radius); i <= Math.min(peaks.length - 1, bin + radius); i++) {
      peak = Math.max(peak, peaks[i]);
    }
    const time = bin * secondsPerBin;
    const score = peak / scale + .045 * Math.abs(time - target) / QUIET_SEARCH_SECONDS;
    if (score < bestScore) {
      best = time;
      bestScore = score;
    }
  }
  return best;
}

export function planTranscription(track) {
  const { sampleRate, length, duration } = track.buffer;
  const sections = [];
  let coreStart = 0;
  while (coreStart < length) {
    const startTime = coreStart / sampleRate;
    const remaining = duration - startTime;
    let coreEnd = length;
    if (remaining > MAX_CORE_SECONDS) {
      const target = startTime + Math.min(138, remaining < 164 ? remaining / 2 : 138);
      const seconds = quietCut(track, target, target - QUIET_SEARCH_SECONDS, target + QUIET_SEARCH_SECONDS);
      coreEnd = Math.round(seconds * sampleRate);
    }
    const contextFrames = Math.round(CONTEXT_SECONDS * sampleRate);
    sections.push({
      from: Math.max(0, coreStart - contextFrames),
      to: Math.min(length, coreEnd + contextFrames),
      start: coreStart / sampleRate,
      end: coreEnd / sampleRate,
    });
    coreStart = coreEnd;
  }
  return sections;
}

export function newTranscription(track, language) {
  return {
    language,
    plan: planTranscription(track),
    results: [],
    failures: new Map(),
  };
}

export async function transcribeSections(job, track, spans, signal, progress) {
  const { plan, language, results, failures } = job;
  const { buffer } = track;
  const rate = buffer.sampleRate;
  const path = language ? "/api/transcribe?language=" + encodeURIComponent(language) : "/api/transcribe";
  for (let index = 0; index < plan.length; index++) {
    signal.throwIfAborted();
    if (results[index]) continue;
    const chunk = plan[index];
    progress(index, plan.length, chunk);
    try {
      const { wave, peak } = await prepareTranscription(buffer, chunk, spans);
      signal.throwIfAborted();
      let result = { words: [], language, text: "", unaligned: false };
      if (peak > 0) {
        const response = await fetch(path, {
          method: "POST", headers: { "Content-Type": "audio/wav" }, body: wave, signal, cache: "no-store",
        });
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error || "Local transcription failed.");
        signal.throwIfAborted();
        const words = readWords(payload, (chunk.to - chunk.from) / rate);
        const offset = chunk.from / rate;
        result = {
          words: words.map(({ word, start, end }) => ({ word, start: start + offset, end: Math.min(buffer.duration, end + offset) })),
          language: typeof payload.language === "string" && payload.language !== "auto" ? payload.language : language,
          text: typeof payload.text === "string" ? payload.text.trim() : "",
          unaligned: Boolean(payload.unaligned?.length || words.length < payload.words.length || (!words.length && payload.text)),
        };
      }
      results[index] = result;
      failures.delete(index);
    } catch (error) {
      signal.throwIfAborted();
      failures.set(index, error.message || "Local transcription failed.");
    }
  }
}

function mergeSeam(left, right, split) {
  const near = (words) => words.filter((word) => Math.abs(word.mid - split) <= SEAM_SECONDS);
  const leftWords = near(left);
  const rightWords = near(right);
  const used = new Set();
  for (const a of leftWords) {
    const key = wordKey(a.word);
    let closest;
    let distance = SEAM_JITTER_SECONDS;
    for (const b of rightWords) {
      const difference = Math.abs(a.mid - b.mid);
      if (!used.has(b) && difference < distance && key && key === wordKey(b.word)) {
        distance = difference;
        closest = b;
      }
    }
    if (!closest) continue;
    used.add(closest);
    const keep = a.core && !closest.core ? a : closest;
    const drop = keep === a ? closest : a;
    keep.start = Math.min(a.start, closest.start);
    keep.end = Math.max(a.end, closest.end);
    keep.keep = true;
    drop.keep = false;
    a.matched = closest.matched = true;
  }
  for (const [words, others] of [[leftWords, rightWords], [rightWords, leftWords]]) {
    for (const word of words) {
      if (word.core || word.matched) continue;
      const conflict = others.some((other) => other.core && Math.min(word.end, other.end) - Math.max(word.start, other.start) > .08);
      if (!conflict) word.keep = true;
    }
  }
}

export function collectTranscription({ language, plan, results }) {
  const records = plan.map(({ start, end }, index) => results[index]?.words.map((word) => {
    const mid = (word.start + word.end) / 2;
    const core = mid >= start && mid < end;
    return { ...word, mid, core, keep: core };
  }));
  for (let index = 1; index < records.length; index++) {
    if (records[index - 1] && records[index]) mergeSeam(records[index - 1], records[index], plan[index].start);
  }
  const completeCount = results.filter(Boolean).length;
  return {
    words: records.flatMap((record) => (record ?? []).filter(({ keep }) => keep).map(({ word, start, end }) => ({ word, start, end })))
      .sort((a, b) => a.start - b.start),
    text: results.filter(Boolean).map(({ text }) => text).filter(Boolean).join("\n\n"),
    language: language || results.find((result) => result?.language)?.language || "",
    hasUnalignedText: results.some((result) => result?.unaligned),
    completeCount,
    total: plan.length,
    missing: plan.filter((_, index) => !results[index]),
  };
}
