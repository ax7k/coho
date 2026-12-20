import {
  MAX_AUDIO_SECONDS, MAX_VIDEO_SECONDS, MAX_DECODED_BYTES, buildPeaks, makeProtectedBuffer, toFrameRanges,
  encodeVerifiedWave, connectProtectedPlayback,
} from "./audio.js";
import { auditTranscript, findDetailSuggestions, findOccurrences, findPrivateMatches, groupWords, readPrivatePhrases } from "./details.js";
import { newTranscription, collectTranscription, transcribeSections } from "./transcription.js";
import { captionTrack } from "./captions.js";
import { listeningPage, pageLimit } from "./listening.js";
import { makeReceipt } from "./receipt.js";
import { loadEdits, saveEdits } from "./edits.js";
import { drawWave, readTime, timeLabel } from "./waveform.js";

const ui = Object.fromEntries([...document.querySelectorAll("[id]")].map((element) => [element.id, element]));
const audioPanel = document.querySelector(".audio-panel");
const state = {
  track: null,
  regions: [],
  spans: [],
  playbackSpans: [],
  history: [],
  selection: null,
  playTime: 0,
  mode: "original",
  zoom: 1,
  viewStart: 0,
  words: [],
  suggestions: [],
  wordButtons: [],
  language: "",
  untimedText: "",
};
let audioContext;
let protectedBuffer;
let playback;
let playToken = 0;
let importToken = 0;
let transcriptRequest;
let transcriptState = "empty";
let suppressWordIndex = -1;
let wordAnchor = -1;
let rangeEdited = false;
let pointerSelection;
let keyboardAnchor;
let exportPending = false;
let exportController;
let transcriptionJob;
let exportCaptions;
let listeningCopy;
let searchMatches = [];
let activeMatch = -1;
let reviewController;
let reviewResult;
let reviewVerification = { status: "not-run" };
let exportReceipt;
let privatePhrases = [];
let privateMatches = [];
let privateUnmatched = 0;
let privateSelection = new Set();
let boundaryEdit;
let boundarySource;
let boundaryToken = 0;
const boundaryButtons = new WeakMap();
let waveFrame = 0;

function context() {
  audioContext ??= new AudioContext();
  return audioContext;
}

const duration = () => state.track?.buffer.duration ?? 0;
const limitTime = (time) => Math.min(duration(), Math.max(0, time));
const viewLength = () => duration() / state.zoom;
const maxViewStart = () => duration() - viewLength();

function icon(type) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  const use = document.createElementNS("http://www.w3.org/2000/svg", "use");
  svg.classList.add("icon");
  svg.setAttribute("aria-hidden", "true");
  use.setAttribute("href", "#i-" + type);
  svg.append(use);
  return svg;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  if (tag === "button") node.type = "button";
  return node;
}

function setWordDirection(node, text) {
  if (/\p{N}/u.test(text) && !/\p{L}/u.test(text)) node.dir = "ltr";
}

function notify(message = "", kind = "info") {
  ui.noticeBar.hidden = !message && !exportReceipt && !exportCaptions;
  ui.noticeBar.dataset.kind = kind;
  ui.notice.hidden = !message;
  ui.notice.textContent = message;
}

async function checkEngine() {
  try {
    const response = await fetch("/api/status", { cache: "no-store", signal: AbortSignal.timeout(4000) });
    if (!response.ok) throw new Error();
    const status = await response.json();
    ui.engineStatus.dataset.status = status.ready ? "ready" : "pending";
    ui.engineText.textContent = status.ready ? "Local engine ready" : "Local engine starting";
    ui.engineStatus.title = [status.model, status.device].filter(Boolean).join(" · ") || "Local transcription engine";
  } catch {
    ui.engineStatus.dataset.status = "error";
    ui.engineText.textContent = "Local engine unavailable";
    ui.engineStatus.title = "Manual redaction remains available after importing audio";
  } finally {
    setTimeout(checkEngine, 12500);
  }
}

function renderWave() {
  if (waveFrame) return;
  waveFrame = requestAnimationFrame(() => {
    waveFrame = 0;
    const protectedMode = state.mode === "protected";
    drawWave(ui.waveCanvas, state.track, {
      viewStart: state.viewStart,
      viewLength: viewLength(),
      devicePixelRatio: window.devicePixelRatio || 1,
    }, protectedMode ? state.playbackSpans : state.spans, state.selection, protectedMode);
  });
}

function updatePlayhead() {
  if (!state.track) return;
  const fraction = (state.playTime - state.viewStart) / viewLength();
  ui.playhead.hidden = fraction < 0 || fraction > 1;
  ui.playhead.style.left = "calc(" + (fraction * 100) + "% - 1px)";
  const label = timeLabel(state.playTime);
  if (label !== ui.currentTime.textContent) {
    ui.currentTime.textContent = label;
    ui.waveform.setAttribute("aria-valuenow", state.playTime.toFixed(2));
    ui.waveform.setAttribute("aria-valuetext", label + " of " + timeLabel(duration()));
  }
  // Timed words are sorted. Locate the active word without walking a long transcript every frame.
  let lo = 0, hi = state.words.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (state.words[mid].start <= state.playTime) lo = mid + 1;
    else hi = mid;
  }
  const next = lo && state.playTime < state.words[lo-1].end ? lo - 1 : -1;
  if (next !== suppressWordIndex) {
    state.wordButtons[suppressWordIndex]?.classList.remove("current");
    state.wordButtons[next]?.classList.add("current");
    suppressWordIndex = next;
  }
}

function setViewStart(value) {
  state.viewStart = Math.max(0, Math.min(maxViewStart(), value));
  ui.pan.value = maxViewStart() ? Math.round(state.viewStart / maxViewStart() * 1000) : 0;
  ui.pan.setAttribute("aria-valuetext", timeLabel(state.viewStart) + " to " + timeLabel(state.viewStart + viewLength()));
  renderWave();
  updatePlayhead();
}

function moveViewToPlayhead() {
  if (state.playTime < state.viewStart || state.playTime > state.viewStart + viewLength()) {
    setViewStart(state.playTime - viewLength() * .15);
  }
}

function paintTransport() {
  const active = Boolean(playback);
  ui.playIcon.setAttribute("href", active ? "#i-pause" : "#i-play");
  ui.play.setAttribute("aria-label", active ? "Pause audio" : "Play audio");
  ui.original.setAttribute("aria-pressed", String(state.mode === "original"));
  ui.protected.setAttribute("aria-pressed", String(state.mode === "protected"));
}

function stopPlayback() {
  playToken++;
  ui.previewVideo.pause();
  if (!playback) return;
  state.playTime = limitTime(playback.offset + audioContext.currentTime - playback.started);
  playback.source.onended = null;
  playback.source.stop();
  playback.source.disconnect();
  playback.gain?.disconnect();
  cancelAnimationFrame(playback.frame);
  playback = null;
  seekPreview();
  paintTransport();
  updatePlayhead();
}

function getProtectedAudio() {
  protectedBuffer ??= makeProtectedBuffer(context(), state.track.buffer, state.playbackSpans);
  return protectedBuffer;
}

function seekPreview() {
  if (state.track?.video) ui.previewVideo.currentTime = Math.min(state.playTime, state.track.video.duration);
}

function syncPreview(track, position) {
  const preview = ui.previewVideo;
  if (!track.video || preview.paused || preview.seeking || preview.ended) return;
  const drift = position - preview.currentTime;
  if (Math.abs(drift) > .12) {
    seekPreview();
    return;
  }
  const speed = 1 + Math.max(-.045, Math.min(.045, drift * .5));
  if (Math.abs(preview.playbackRate - speed) > .01) preview.playbackRate = speed;
}

async function startPlayback() {
  const token = ++playToken;
  const track = state.track;
  if (!track || playback) return;
  try {
    await context().resume();
    if (token !== playToken || state.track !== track) return;
    if (state.playTime >= duration() - .005) state.playTime = 0;
    const automate = state.mode === "protected" && state.spans.length && !track.video && duration() > 145;
    const buffer = state.mode === "protected" && state.spans.length && !automate ? getProtectedAudio() : track.buffer;
    if (track.video) {
      const preview = ui.previewVideo;
      seekPreview();
      preview.playbackRate = 1;
      if (state.playTime < track.video.duration - .01) {
        await preview.play();
        if (token !== playToken || state.track !== track) return;
        state.playTime = limitTime(preview.currentTime);
      }
    }
    const source = context().createBufferSource();
    source.buffer = buffer;
    const started = context().currentTime + (automate ? .02 : 0);
    const offset = state.playTime;
    const gain = automate ? connectProtectedPlayback(context(), source, state.playbackSpans, buffer.sampleRate, offset, started) : null;
    if (!gain) source.connect(context().destination);
    source.start(started, offset);
    playback = { source, gain, started, offset, frame: 0 };
    source.onended = () => {
      if (playback?.source !== source) return;
      source.disconnect();
      gain?.disconnect();
      stopAnimation();
      state.playTime = duration();
      ui.previewVideo.pause();
      seekPreview();
      paintTransport();
      updatePlayhead();
    };
    function tick() {
      if (playback?.source !== source) return;
      state.playTime = limitTime(offset + context().currentTime - started);
      syncPreview(track, state.playTime);
      moveViewToPlayhead();
      updatePlayhead();
      playback.frame = requestAnimationFrame(tick);
    }
    moveViewToPlayhead();
    tick();
    paintTransport();
  } catch {
    if (token !== playToken) return;
    ui.previewVideo.pause();
    notify("Audio playback could not start. Try pressing Play again.", "error");
  }
}

function stopAnimation() {
  cancelAnimationFrame(playback.frame);
  playback = null;
}

function togglePlayback() {
  if (playback) stopPlayback();
  else void startPlayback();
}

function seek(time, resume = false) {
  const wasPlaying = Boolean(playback);
  stopPlayback();
  state.playTime = limitTime(time);
  seekPreview();
  moveViewToPlayhead();
  updatePlayhead();
  if (resume && wasPlaying && state.playTime < duration()) void startPlayback();
}

function setMode(mode) {
  if (state.mode === mode) return;
  const wasPlaying = Boolean(playback);
  stopPlayback();
  state.mode = mode;
  paintTransport();
  renderWave();
  if (wasPlaying) void startPlayback();
}

function readRangeFields() {
  const start = readTime(ui.rangeStart.value);
  const end = readTime(ui.rangeEnd.value);
  if (Number.isFinite(start) && Number.isFinite(end) && start >= 0 && end > start && end <= duration() + .005) {
    return { start, end: limitTime(end), label: "Manual range" };
  }
  return null;
}

function range(start, end, label, before = 0, after = before) {
  return {
    start: limitTime(start - before), end: limitTime(end + after), label,
    baseStart: start, baseEnd: end, before, after,
  };
}

function setSelection(value, syncFields = true) {
  state.selection = value;
  if (syncFields) {
    rangeEdited = false;
    ui.rangeStart.value = value ? timeLabel(value.start) : "";
    ui.rangeEnd.value = value ? timeLabel(value.end) : "";
  }
  ui.rangeHint.textContent = value
    ? timeLabel(value.end - value.start) + " selected"
    : "Drag across the waveform to select a range.";
  paintWordStates();
  renderWave();
}

function isCovered(start, end) {
  const rate = state.track.buffer.sampleRate;
  return state.spans.some(([first, last]) => first <= Math.floor(start * rate) && last >= Math.ceil(end * rate));
}

function paintWordStates() {
  if (!state.track) return;
  const found = new Set();
  if (!ui.findBar.hidden) {
    for (const { startIndex, endIndex } of searchMatches) {
      for (let index = startIndex; index <= endIndex; index++) found.add(index);
    }
  }
  for (let index = 0; index < state.words.length; index++) {
    const word = state.words[index];
    const button = state.wordButtons[index];
    if (!button) continue;
    const selected = state.selection && word.start < state.selection.end && word.end > state.selection.start;
    const muted = isCovered(word.start, word.end);
    button.classList.toggle("selected", Boolean(selected));
    button.classList.toggle("muted", muted);
    button.classList.toggle("found", found.has(index));
    button.classList.toggle("suggested", state.suggestions.some((item) => item.startIndex <= index && item.endIndex >= index));
    button.setAttribute("aria-pressed", String(Boolean(selected)));
    button.setAttribute("aria-label", word.word + (muted ? " (muted)" : ""));
  }
}

function guardedRanges(regions) {
  const guard = state.track.video?.exportReady ? state.track.video.module.VIDEO_GUARD_SECONDS : 0;
  return toFrameRanges(guard ? regions.map(({ start, end }) => ({ start: start - guard, end: end + guard })) : regions, state.track.buffer);
}

function setRegions(regions, record = true) {
  const firstMute = !state.regions.length && regions.length > 0 && record;
  const wasPlaying = Boolean(playback);
  stopPlayback();
  if (ui.boundaryDialog.open) {
    stopBoundaryPreview();
    ui.boundaryDialog.close();
  }
  if (record) state.history.push(state.regions);
  state.regions = regions.slice().sort((a, b) => a.start - b.start);
  state.spans = toFrameRanges(state.regions, state.track.buffer);
  state.playbackSpans = state.track.video?.exportReady ? guardedRanges(state.regions) : state.spans;
  protectedBuffer = null;
  exportController?.abort();
  clearReceipt();
  cancelReview();
  if (firstMute) state.mode = "protected";
  ui.export.disabled = !state.spans.length || exportPending;
  ui.reviewAudio.disabled = !state.spans.length;
  ui.undo.disabled = !state.history.length;
  ui.clearRanges.hidden = !state.regions.length;
  paintTransport();
  renderWave();
  paintWordStates();
  renderEdits();
  paintFindCount();
  paintPrivateMatches();
  if (wasPlaying) void startPlayback();
}

function addRegions(regions) {
  const newRegions = regions.filter(({ start, end }) => end > start && !isCovered(start, end));
  if (!newRegions.length) {
    notify("The selected audio is already muted.");
    return false;
  }
  setRegions([...state.regions, ...newRegions]);
  const count = newRegions.length;
  notify(count === 1 ? "Range muted. Listen in Protected to review it." : count + " ranges muted. Listen in Protected to review them.");
  return true;
}

function undoEdit() {
  if (!state.history.length) return;
  setRegions(state.history.pop(), false);
  notify("Last edit undone.");
}

function previewRange(item) {
  wordAnchor = -1;
  seek(item.start);
  setSelection(item);
}

function entryRow({ item, label, detail, iconName, actionName, actionIcon, onPreview, onAction, onBoundary }) {
  const row = element("li", "edit-row");
  const jump = element("button", "button edit-jump");
  const mark = element("span", "entry-mark");
  mark.append(icon(iconName));
  const labels = element("span", "edit-labels");
  const title = element("strong", "", label);
  if (detail) {
    const value = element("bdi", "", detail);
    setWordDirection(value, detail);
    title.append(" · ", value);
  }
  labels.append(
    title,
    element("small", "", timeLabel(item.start) + " – " + timeLabel(item.end)),
  );
  jump.append(mark, labels);
  jump.title = detail ? label + " · " + detail : label;
  jump.addEventListener("click", onPreview);
  const action = element("button", "button icon-button");
  action.title = actionName;
  action.setAttribute("aria-label", actionName);
  action.append(icon(actionIcon));
  action.addEventListener("click", onAction);
  row.append(jump);
  if (onBoundary) {
    const boundary = element("button", "button icon-button");
    boundary.title = "Review boundaries";
    boundary.setAttribute("aria-label", "Review boundaries at " + timeLabel(item.start));
    boundary.append(icon("boundaries"));
    boundary.addEventListener("click", onBoundary);
    boundaryButtons.set(item, boundary);
    row.append(boundary);
  }
  row.append(action);
  return row;
}

function pendingSuggestions() {
  return state.suggestions.filter((item) => !isCovered(item.start, item.end));
}

function suggestedRange(item) {
  return range(item.start, item.end, item.label, .12);
}

function renderEdits() {
  const suggestions = pendingSuggestions();
  const count = state.spans.length;
  ui.editMeta.textContent = count + (count === 1 ? " range muted" : " ranges muted");
  ui.editEmpty.hidden = Boolean(count || suggestions.length);
  ui.editBody.hidden = !ui.editEmpty.hidden;
  ui.mutedSection.hidden = !count;
  ui.suggestionSection.hidden = !suggestions.length;
  ui.muteAll.hidden = suggestions.length < 2;
  ui.editEmpty.textContent = state.track
    ? (transcriptState === "done" ? "No suggestions to review. Select words or a waveform range to mute audio." : "Select a waveform range to mute part of the recording.")
    : "Muted ranges and suggested private details will appear here.";
  ui.mutedRanges.replaceChildren(...state.regions.map((item) => entryRow({
    item, label: item.label, iconName: "mute",
    actionName: "Remove " + item.label.toLowerCase() + " redaction at " + timeLabel(item.start), actionIcon: "close",
    onPreview: () => previewRange(item),
    onBoundary: (button) => openBoundary(item, button),
    onAction: () => {
      setRegions(state.regions.filter((region) => region !== item));
      notify("Redaction removed.");
      ui.undo.focus();
    },
  })));
  ui.suggestionList.replaceChildren(...suggestions.map((item) => entryRow({
    item, label: item.label, detail: item.text, iconName: "spark",
    actionName: "Mute suggested " + item.label.toLowerCase(), actionIcon: "plus",
    onPreview: () => previewRange(suggestedRange(item)),
    onAction: () => {
      previewRange(suggestedRange(item));
      if (addRegions([suggestedRange(item)])) ui.muteRange.focus();
    },
  })));
}

function selectWord(index, extend) {
  if (!extend || wordAnchor < 0) wordAnchor = index;
  const selected = state.words.slice(Math.min(wordAnchor, index), Math.max(wordAnchor, index) + 1);
  const selection = range(selected[0].start, Math.max(...selected.map(({ end }) => end)), "Transcript selection", .1);
  seek(selection.start);
  setSelection(selection);
  state.wordButtons.forEach((button, position) => { button.tabIndex = position === index ? 0 : -1; });
}

function paintTranscript(meta = "", untimed = "") {
  const hasWords = state.words.length > 0;
  const visible = (transcriptState === "done" || transcriptState === "partial") && hasWords;
  ui.sectionWarning.hidden = transcriptState !== "partial";
  ui.transcriptWords.hidden = !visible;
  ui.transcriptState.hidden = visible;
  ui.transcriptMeta.textContent = visible ? "Click a word · Shift-click to extend" : "Word-timed local transcription";
  ui.transcriptAction.hidden = !state.track || (visible && transcriptState !== "partial");
  ui.transcriptTools.hidden = !state.track;
  ui.findToggle.hidden = !visible;
  ui.vocabToggle.hidden = !visible;
  ui.transcriptAction.textContent = transcriptState === "working" ? "Cancel" : transcriptState === "partial" ? "Retry missing" : "Transcribe";
  if (!visible) {
    setFindOpen(false);
    setVocabOpen(false);
    ui.transcriptState.replaceChildren(element("p", transcriptState === "working" ? "loading-cue" : "", meta));
    if (untimed) {
      const text = element("p", "untimed-text", untimed);
      text.dir = "auto";
      ui.transcriptState.append(text);
    }
    state.wordButtons = [];
    ui.transcriptWords.replaceChildren();
    return;
  }
  state.wordButtons = [];
  suppressWordIndex = -1;
  let index = 0;
  const rows = groupWords(state.words).map((group) => {
    const row = element("div", "transcript-line");
    const stamp = element("button", "button quiet stamp", timeLabel(group.start, 0));
    stamp.setAttribute("aria-label", "Seek to " + timeLabel(group.start));
    stamp.addEventListener("click", () => seek(group.start, true));
    const words = element("div", "word-list");
    words.dir = state.language.startsWith("ar") ? "rtl" : "auto";
    for (let position = 0; position < group.count; position++) {
      const wordIndex = index++;
      const word = state.words[wordIndex];
      const button = element("button", "word", word.word);
      setWordDirection(button, word.word);
      button.tabIndex = wordIndex === 0 ? 0 : -1;
      button.title = timeLabel(word.start) + " – " + timeLabel(word.end);
      button.addEventListener("click", (event) => selectWord(wordIndex, event.shiftKey));
      button.addEventListener("keydown", (event) => {
        const step = getComputedStyle(words).direction === "rtl" ? -1 : 1;
        const direction = event.key === "ArrowRight" ? step : event.key === "ArrowLeft" ? -step : 0;
        if (!direction) return;
        event.preventDefault();
        const next = Math.max(0, Math.min(state.words.length - 1, wordIndex + direction));
        selectWord(next, event.shiftKey);
        state.wordButtons[next].focus();
      });
      state.wordButtons.push(button);
      words.append(button);
    }
    row.append(stamp, words);
    return row;
  });
  ui.transcriptWords.replaceChildren(...rows);
  if (state.untimedText) {
    const disclosure = element("details", "raw-review");
    const guidance = element("p", "", "Use the waveform to select words without usable timestamps.");
    const text = element("p", "untimed-text", state.untimedText);
    text.dir = "auto";
    disclosure.append(element("summary", "", "Full text with untimed words"), guidance, text);
    ui.transcriptWords.append(disclosure);
  }
  updateFindMatches();
  updatePrivateMatches();
  updatePlayhead();
}

function setFindOpen(open) {
  ui.findBar.hidden = !open;
  ui.findToggle.setAttribute("aria-expanded", String(open));
  if (open) {
    setVocabOpen(false);
    ui.findTerm.focus();
  }
  paintWordStates();
}

function paintFindCount() {
  const total = searchMatches.length;
  ui.findCount.textContent = ui.findTerm.value ? total + (total === 1 ? " match" : " matches") : "";
  ui.findNext.disabled = !total;
  ui.findMute.disabled = !total || searchMatches.every(({ start, end }) => isCovered(start, end));
}

function updateFindMatches() {
  searchMatches = findOccurrences(state.words, ui.findTerm.value);
  activeMatch = -1;
  paintWordStates();
  paintFindCount();
}

function jumpToMatch() {
  if (!searchMatches.length) return;
  activeMatch = (activeMatch + 1) % searchMatches.length;
  const match = searchMatches[activeMatch];
  previewRange(range(match.start, match.end, "Transcript match", .1));
  state.wordButtons[match.startIndex]?.scrollIntoView({ block: "nearest" });
  ui.findCount.textContent = (activeMatch + 1) + " of " + searchMatches.length;
}

function setVocabOpen(open) {
  ui.vocabPanel.hidden = !open;
  ui.vocabToggle.setAttribute("aria-expanded", String(open));
  if (open) {
    setFindOpen(false);
    ui.vocabInput.focus();
  }
}

function privateStatus(message) {
  ui.vocabStatus.hidden = !message;
  ui.vocabStatus.textContent = message;
}

function updatePrivateMatches() {
  const { matches, unmatched } = findPrivateMatches(state.words, privatePhrases);
  privateMatches = matches;
  privateUnmatched = unmatched;
  privateSelection.clear();
  paintPrivateMatches();
}

function paintPrivateSelection() {
  const available = privateMatches.filter(({ start, end }) => !isCovered(start, end));
  const selected = available.filter((match) => privateSelection.has(match)).length;
  ui.vocabAll.checked = available.length > 0 && selected === available.length;
  ui.vocabAll.indeterminate = selected > 0 && selected < available.length;
  ui.vocabAll.disabled = !available.length;
  ui.vocabMute.disabled = !selected;
  ui.vocabMute.textContent = selected ? "Mute " + selected + (selected === 1 ? " match" : " matches") : "Mute selected";
}

function paintPrivateMatches() {
  const edited = ui.vocabInput.dataset.dirty === "true";
  ui.vocabResults.hidden = edited || !privateMatches.length;
  ui.vocabClear.disabled = !ui.vocabInput.value && !privatePhrases.length;
  if (edited || !privateMatches.length) ui.vocabMatches.replaceChildren();
  if (edited) {
    privateStatus("Find phrases to update the matches.");
    return;
  }
  if (!privatePhrases.length) {
    privateStatus("");
    return;
  }
  const count = privateMatches.length;
  privateStatus(count + (count === 1 ? " timed match." : " timed matches.")
    + (privateUnmatched ? " " + privateUnmatched + (privateUnmatched === 1 ? " phrase has" : " phrases have") + " no timed match." : ""));
  ui.vocabMatches.replaceChildren(...privateMatches.map((match, index) => {
    const row = element("li", "vocab-match");
    const checkbox = element("input");
    checkbox.type = "checkbox";
    checkbox.disabled = isCovered(match.start, match.end);
    checkbox.checked = !checkbox.disabled && privateSelection.has(match);
    checkbox.setAttribute("aria-label", "Select match " + (index + 1) + " at " + timeLabel(match.start));
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) privateSelection.add(match);
      else privateSelection.delete(match);
      paintPrivateSelection();
    });
    const inspect = element("button", "button vocab-inspect");
    const stamp = element("span", "vocab-stamp", timeLabel(match.start));
    const excerpt = element("span", "vocab-excerpt");
    excerpt.dir = "auto";
    const text = (start, end) => state.words.slice(start, end).map(({ word }) => word).join(" ");
    const { startIndex, endIndex } = match;
    const before = text(Math.max(0, startIndex - 3), startIndex);
    const after = text(endIndex + 1, endIndex + 4);
    excerpt.append(before ? before + " " : "", element("mark", "", text(startIndex, endIndex + 1)), after ? " " + after : "");
    inspect.append(stamp, excerpt);
    inspect.addEventListener("click", () => {
      previewRange(range(match.start, match.end, "Private phrase", .1));
      state.wordButtons[match.startIndex]?.scrollIntoView({ block: "nearest" });
    });
    row.append(checkbox, inspect);
    if (checkbox.disabled) row.append(element("span", "vocab-state", "Muted"));
    return row;
  }));
  paintPrivateSelection();
}

function clearVocabulary() {
  const hadPhrases = Boolean(privatePhrases.length);
  privatePhrases = [];
  ui.vocabInput.value = "";
  delete ui.vocabInput.dataset.dirty;
  updatePrivateMatches();
  if (hadPhrases) cancelReview();
}

function boundaryDraft() {
  if (!boundaryEdit || !ui.boundaryBefore.validity.valid || !ui.boundaryAfter.validity.valid) return null;
  const { baseStart, baseEnd, start, end, label } = boundaryEdit;
  return range(baseStart ?? start, baseEnd ?? end, label, ui.boundaryBefore.valueAsNumber / 1000, ui.boundaryAfter.valueAsNumber / 1000);
}

function paintBoundary() {
  const draft = boundaryDraft();
  ui.boundaryLabel.textContent = draft ? timeLabel(draft.start, 3) + " – " + timeLabel(draft.end, 3) : "Enter 0 to 2000 ms";
  ui.boundaryStart.disabled = ui.boundaryEnd.disabled = !draft;
  ui.boundarySave.disabled = !draft || (draft.before === (boundaryEdit.before ?? 0) && draft.after === (boundaryEdit.after ?? 0));
}

function openBoundary(item) {
  stopPlayback();
  stopBoundaryPreview();
  boundaryEdit = item;
  ui.boundaryBefore.value = Math.round((item.before ?? 0) * 1000);
  ui.boundaryAfter.value = Math.round((item.after ?? 0) * 1000);
  ui.boundaryForm.elements.boundaryMode.value = "protected";
  paintBoundary();
  ui.boundaryDialog.showModal();
}

function stopBoundaryPreview(message = "") {
  boundaryToken++;
  if (boundarySource) {
    boundarySource.onended = null;
    boundarySource.stop();
    boundarySource.disconnect();
    boundarySource = undefined;
  }
  ui.boundaryStop.disabled = true;
  ui.boundaryStatus.textContent = message;
}

async function playBoundary(side) {
  const draft = boundaryDraft();
  const track = state.track;
  if (!draft || !track) return;
  stopBoundaryPreview();
  const token = boundaryToken;
  try {
    const audio = context();
    await audio.resume();
    if (token !== boundaryToken || !ui.boundaryDialog.open || track !== state.track) return;
    const protectedMode = ui.boundaryForm.elements.boundaryMode.value === "protected";
    const spans = protectedMode ? guardedRanges(state.regions.map((item) => item === boundaryEdit ? draft : item)) : [];
    const { buffer } = track;
    const from = Math.floor(limitTime(draft[side] - .75) * buffer.sampleRate);
    const to = Math.min(buffer.length, Math.ceil(limitTime(draft[side] + .75) * buffer.sampleRate));
    const source = audio.createBufferSource();
    source.buffer = makeProtectedBuffer(audio, buffer, spans, from, to);
    source.connect(audio.destination);
    source.start();
    boundarySource = source;
    ui.boundaryStop.disabled = false;
    ui.boundaryStatus.textContent = (protectedMode ? "Protected" : "Original") + " · " + timeLabel(from / buffer.sampleRate) + " – " + timeLabel(to / buffer.sampleRate);
    source.onended = () => {
      source.disconnect();
      boundarySource = undefined;
      ui.boundaryStop.disabled = true;
    };
  } catch {
    if (token === boundaryToken) stopBoundaryPreview("Boundary playback could not start.");
  }
}

function sectionProgress(index,total,chunk) {
  return "Section " + (index+1) + " of " + total + " · " + timeLabel(chunk.start) + " – " + timeLabel(chunk.end);
}

function cancelTranscription(message) {
  transcriptRequest?.abort();
  transcriptRequest = undefined;
  transcriptState = "idle";
  if (message) paintTranscript(message);
}

async function transcribe() {
  const track = state.track;
  if (!track) return;
  cancelTranscription();
  cancelReview();
  clearReceipt();
  state.words = [];
  state.suggestions = [];
  state.untimedText = "";
  const controller = new AbortController();
  transcriptRequest = controller;
  transcriptState = "working";
  paintTranscript("The local engine is transcribing your audio…");
  renderEdits();
  try {
    const language = ui.languageChoice.value;
    if (!transcriptionJob || transcriptionJob.language !== language ||
        transcriptionJob.results.filter(Boolean).length === transcriptionJob.plan.length) {
      transcriptionJob = newTranscription(track,language);
    }
    const job = transcriptionJob;
    await transcribeSections(job,track,[],controller.signal,(i,n,part)=>{
      if (n > 1) ui.transcriptState.firstChild.textContent = "Transcribing locally · " + sectionProgress(i,n,part);
    });
    controller.signal.throwIfAborted();
    if (state.track !== track || transcriptionJob !== job) return;
    const result = collectTranscription(job);
    if (!result.completeCount) throw new Error(job.failures.values().next().value || "The local engine could not process this file.");
    state.words = result.words;
    state.suggestions = findDetailSuggestions(state.words);
    state.language = result.language;
    const text = result.text;
    state.untimedText = result.hasUnalignedText ? text : "";
    transcriptState = result.missing.length ? "partial" : "done";
    if (result.missing.length) {
      ui.sectionWarning.textContent = "Incomplete transcript. Check " +
        result.missing.map(part => timeLabel(part.start) + " – " + timeLabel(part.end)).join(", ") +
        ". Retry missing sections or use the waveform.";
    }
    wordAnchor = -1;
    paintTranscript(text ? "Speech was recognized without usable word times. Use the waveform to mute it." : "No timed speech detected. You can still mute waveform ranges.", text);
    renderEdits();
  } catch (error) {
    if (controller.signal.aborted || state.track !== track) return;
    transcriptState = "error";
    paintTranscript("Could not transcribe. " + (error.message || "Check the local engine and retry."));
  } finally {
    if (transcriptRequest === controller) transcriptRequest = undefined;
  }
}

async function loadAudio(read, name, isVideo = false) {
  if (ui.editFileDialog.open) ui.editFileDialog.close();
  const token = ++importToken;
  ui.chooseFile.disabled = true;
  ui.loadSample.disabled = true;
  ui.loadVideoSample.disabled = true;
  ui.importTitle.textContent = isVideo ? "Opening video…" : "Opening audio…";
  if (state.track) notify("Opening " + name + "…");
  else notify();
  try {
    const source = await read();
    if (token !== importToken) return;
    let buffer;
    let video;
    if (isVideo) {
      const module = await import("./video.js");
      const decoded = await module.decodeVideoFile(source);
      ({ buffer } = decoded);
      video = { ...decoded.video, module };
    } else {
      try {
          buffer = await context().decodeAudioData(await source.arrayBuffer());
      } catch {
        throw new Error("This file could not be decoded. Try a WAV, MP3, or M4A recording.");
      }
    }
    if (token !== importToken) return;
    if (buffer.duration > (isVideo ? MAX_VIDEO_SECONDS : MAX_AUDIO_SECONDS) + .001)
      throw new Error(isVideo ? "Choose a video up to 3 minutes long." : "Choose audio up to 15 minutes long.");
    if (buffer.numberOfChannels * buffer.length * 4 > MAX_DECODED_BYTES)
      throw new Error("This file needs too much memory. Use a shorter or mono recording.");
    transcriptionJob = undefined;
    const wave = buildPeaks(buffer);
    stopPlayback();
    cancelTranscription();
    replacePreview(video);
    protectedBuffer = null;
    Object.assign(state, {
        track: { name, buffer, wave, video, original: source }, regions: [], spans: [], playbackSpans: [], history: [], selection: null,
      playTime: 0, mode: "original", zoom: 1, viewStart: 0, words: [], suggestions: [], wordButtons: [], language: "", untimedText: "",
    });
    wordAnchor = -1;
    keyboardAnchor = undefined;
    suppressWordIndex = -1;
    ui.waveform.setAttribute("aria-valuemax", duration().toFixed(2));
    ui.fileMeta.textContent = name + " · " + (buffer.numberOfChannels === 1 ? "Mono" : buffer.numberOfChannels === 2 ? "Stereo" : buffer.numberOfChannels + " channels")
      + " · " + buffer.sampleRate / 1000 + " kHz" + (video ? " · " + video.width + "×" + video.height : "");
    ui.fileMeta.title = name;
    ui.duration.textContent = timeLabel(duration());
    ui.zoom.value = "1";
    ui.panControl.hidden = true;
    ui.findTerm.value = "";
    clearVocabulary();
    updateFindMatches();
    setFindOpen(false);
    ui.importSurface.hidden = true;
    ui.audioEditor.hidden = false;
    ui.replaceFile.hidden = false;
    ui.trackHistory.hidden = false;
    ui.exportLabel.textContent = video?.exportReady ? "Export MP4" : "Export WAV";
    notify(video && !video.exportReady ? "This browser can export the muted audio as WAV. AAC encoding is required to export MP4." : "");
    paintTransport();
    setSelection(null);
    setRegions([], false);
    setViewStart(0);
    ui.play.focus({ preventScroll: true });
    void transcribe();
  } catch (error) {
    if (token === importToken) notify(error.message || "Audio could not be opened.", "error");
  } finally {
    if (token === importToken) {
      ui.importTitle.textContent = "Drop audio or video here";
      ui.chooseFile.disabled = false;
      ui.loadSample.disabled = false;
      ui.loadVideoSample.disabled = false;
    }
  }
}

function replacePreview(video) {
  const preview = ui.previewVideo;
  const oldURL = preview.getAttribute("src");
  if (oldURL) {
    preview.removeAttribute("src");
    preview.load();
    URL.revokeObjectURL(oldURL);
  }
  if (video) {
    preview.muted = true;
    preview.src = URL.createObjectURL(video.picture);
    preview.load();
  }
  ui.videoPanel.hidden = !video;
  ui.audioEditor.classList.toggle("has-video", Boolean(video));
}

function loadFile(file) {
  if (!file || file.size === 0) {
    notify("Choose a readable recording.", "error");
    return;
  }
  if (file.size > 192 * 1024 * 1024) {
    notify("Choose a recording smaller than 192 MB.", "error");
    return;
  }
  const isMp4 = /\.mp4$/i.test(file.name) || file.type === "video/mp4";
  if (!isMp4 && file.type.startsWith("video/")) {
    notify("Choose an MP4 screen recording with H.264 video and AAC audio.", "error");
    return;
  }
  void loadAudio(() => file, file.name, isMp4);
}

function silenceLabel(spans, sampleRate) {
  const seconds = spans.reduce((sum, [start, end]) => sum + (end - start) / sampleRate, 0);
  return "Verified silence across " + spans.length + (spans.length === 1 ? " range (" : " ranges (") + seconds.toFixed(2) + " seconds).";
}

function cancelReview() {
  reviewController?.abort();
  reviewController = undefined;
  reviewResult = undefined;
  reviewVerification = { status: "not-run" };
  if (ui.reviewDialog.open) ui.reviewDialog.close();
}

function reviewSeek(start, end) {
  ui.reviewDialog.close();
  setMode("protected");
  if (end === undefined) {
    seek(start);
    ui.play.focus();
  } else {
    previewRange(range(start, end, "Review selection", .1));
    ui.muteRange.focus();
  }
}

function showReview(result) {
  const { words, text, language, repeats, overlaps } = result;
  ui.reviewStatus.hidden = true;
  ui.reviewResults.hidden = false;
  ui.reviewRetry.hidden = false;
  ui.reviewWords.hidden = !words.length && !text;
  ui.reviewWords.replaceChildren();
  const labels = [];
  if (repeats.size) labels.push("Possible repeated phrases are highlighted.");
  if (overlaps.size) labels.push("Dashed outlines mark words timed inside muted intervals.");
  ui.reviewSummary.textContent = labels.join(" ") || (words.length
    ? "This pass found no matches for the selected phrases among timed words."
    : text ? "The local engine returned text without usable word times." : "The local engine transcribed no speech on this pass.");
  let index = 0;
  for (const group of groupWords(words)) {
    const row = element("div", "transcript-line");
    const stamp = element("button", "button quiet stamp", timeLabel(group.start, 0));
    stamp.setAttribute("aria-label", "Seek to " + timeLabel(group.start));
    stamp.addEventListener("click", () => reviewSeek(group.start));
    const line = element("div", "word-list");
    line.dir = language.startsWith("ar") ? "rtl" : "auto";
    for (let position = 0; position < group.count; position++) {
      const word = words[index];
      const flagged = repeats.has(index) || overlaps.has(index);
      const term = element(flagged ? "button" : "span", flagged ? "word review-term" : "review-term", word.word);
      setWordDirection(term, word.word);
      term.classList.toggle("review-repeat", repeats.has(index));
      term.classList.toggle("review-overlap", overlaps.has(index));
      if (flagged) {
        const evidence = repeats.has(index) ? "possible repeated word" : "timed inside muted audio";
        term.setAttribute("aria-label", word.word + ", " + evidence + ", " + timeLabel(word.start));
        term.addEventListener("click", () => reviewSeek(word.start, word.end));
      }
      line.append(term);
      index++;
    }
    row.append(stamp, line);
    ui.reviewWords.append(row);
  }
  if (text && text.replace(/\s+/g, " ") !== words.map(({ word }) => word).join(" ")) {
    const raw = element("p", "untimed-text", text);
    raw.dir = "auto";
    if (words.length) {
      const disclosure = element("details", "raw-review");
      disclosure.append(element("summary", "", "Full engine text"), raw);
      ui.reviewWords.append(disclosure);
    } else ui.reviewWords.append(raw);
  }
}

async function runReview() {
  if (!state.spans.length) return;
  const { track, spans } = state;
  reviewController?.abort();
  const controller = new AbortController();
  reviewController = controller;
  reviewResult = undefined;
  reviewVerification = { status: "running" };
  ui.reviewSilence.hidden = true;
  ui.reviewResults.hidden = true;
  ui.reviewRetry.hidden = true;
  ui.reviewStatus.hidden = false;
  ui.reviewStatus.className = "review-status loading-cue";
  ui.reviewStatus.textContent = "Checking the muted audio samples…";
  await new Promise((resolve) => setTimeout(resolve, 25));
  try {
    controller.signal.throwIfAborted();
    await encodeVerifiedWave(context(),track.buffer,state.playbackSpans,controller.signal,ratio=>{
      if (track.buffer.duration > 145) ui.reviewStatus.textContent = "Checking mute intervals · " + Math.round(ratio*100)+"%";
    });
    controller.signal.throwIfAborted();
    ui.reviewSilence.querySelector("span").textContent = silenceLabel(spans, track.buffer.sampleRate);
    ui.reviewSilence.hidden = false;
    ui.reviewStatus.textContent = "Transcribing the protected audio locally…";
    const job = newTranscription(track,ui.languageChoice.value);
    await transcribeSections(job,track,state.playbackSpans,controller.signal,(i,n,part)=>{
      if (n > 1) ui.reviewStatus.textContent = "Reviewing · " + sectionProgress(i,n,part);
    });
    controller.signal.throwIfAborted();
    const payload = collectTranscription(job);
    if (payload.missing.length) throw new Error(job.failures.values().next().value || "The review has missing sections.");
    const words = payload.words;
    const evidence = auditTranscript(words, state.words, state.suggestions, spans, track.buffer.sampleRate, privatePhrases);
    reviewResult = {
      words,
      text: typeof payload.text === "string" ? payload.text.trim() : "",
      language: typeof payload.language === "string" ? payload.language : "",
      ...evidence,
    };
    reviewVerification = {
      status: "completed",
      timedWords: words.length,
      repeatedWordWarnings: evidence.repeats.size,
      overlapWarnings: evidence.overlaps.size,
      hasUnalignedText: payload.hasUnalignedText,
    };
    showReview(reviewResult);
  } catch (error) {
    if (controller.signal.aborted) return;
    reviewVerification = { status: "error" };
    ui.reviewStatus.className = "review-status failed";
    ui.reviewStatus.textContent = "Could not complete the review. " + error.message;
    ui.reviewRetry.hidden = false;
  } finally {
    if (reviewController === controller) reviewController = undefined;
  }
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const download = element("a");
  download.href = url;
  download.download = name;
  document.body.append(download);
  download.click();
  download.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function clearReceipt() {
  exportReceipt = undefined;
  exportCaptions = undefined;
  listeningCopy = undefined;
  ui.captions.hidden = true;
  ui.captionText.textContent = "";
  if (ui.captionDialog.open) ui.captionDialog.close();
  ui.receipt.hidden = true;
  if (ui.notice.hidden) ui.noticeBar.hidden = true;
}

async function exportAudio() {
  if (!state.spans.length || exportPending) return;
  const { track, spans } = state;
  const controller = new AbortController();
  exportController = controller;
  exportPending = true;
  ui.cancelExport.hidden = track.buffer.duration <= 145 || Boolean(track.video);
  ui.export.disabled = true;
  clearReceipt();
  const video = track.video?.exportReady ? track.video : null;
  notify(video ? "Replacing the MP4 audio and checking the muted intervals…" : "Rendering and checking the muted samples…");
  await new Promise((resolve) => setTimeout(resolve, 25));
  try {
    if (track !== state.track || spans !== state.spans) return;
    const blob = video
      ? await video.module.renderProtectedMp4(video, getProtectedAudio(), spans)
      : await encodeVerifiedWave(context(),track.buffer,spans,controller.signal,ratio=>{
          if (track.buffer.duration > 145) notify("Exporting and checking WAV · " + Math.round(ratio*100) + "%");
        });
    controller.signal.throwIfAborted();
    if (track !== state.track || spans !== state.spans) return;
    const transcript = reviewVerification.status === "running" ? { status: "not-run" } : reviewVerification;
    let receipt;
    try {
      receipt = await makeReceipt(blob, null, video ? "mp4" : "wav", track.buffer, spans, transcript, video?.module.AAC_SILENCE_THRESHOLD);
    } catch {
      // An unavailable hash does not prevent downloading already verified media.
    }
    if (track !== state.track || spans !== state.spans) return;
    controller.signal.throwIfAborted();
    const stem = track.name.replace(/\.[^.\\/]+$/, "").replace(/[<>:"/\\|?*\x00-\x1f]/g, "-");
    downloadBlob(blob, (stem || "recording") + (video ? "-redacted.mp4" : "-redacted.wav"));
    exportReceipt = receipt;
    ui.receipt.hidden = !receipt;
    exportCaptions = transcriptState === "done" && !state.untimedText && !transcriptionJob?.results.some(r=>r.unaligned)
      ? captionTrack(state.words,state.playbackSpans,track.buffer.sampleRate) : null;
    ui.captions.hidden = !exportCaptions;
    if (exportCaptions && blob.size <= pageLimit) {
      const rate=track.buffer.sampleRate;
      listeningCopy={blob,captions:exportCaptions,duration:track.buffer.duration,
        intervals:state.playbackSpans.map(([a,b])=>[a/rate,b/rate])};
    }
    const message = video
      ? "MP4 exported with one replacement audio track. Checked decoded audio in all muted intervals."
      : "WAV exported. " + silenceLabel(spans, track.buffer.sampleRate);
    notify(message + (receipt ? "" : " A receipt could not be created."), "success");
  } catch (error) {
    if (controller.signal.aborted) {
      if (track === state.track && spans === state.spans) notify("Export canceled.");
      return;
    }
    if (track === state.track && spans === state.spans) notify("Could not export the " + (video ? "MP4. " : "WAV. ") + error.message, "error");
  } finally {
    exportController = undefined;
    ui.cancelExport.hidden = true;
    exportPending = false;
    ui.export.disabled = !state.spans.length;
  }
}

ui.verifyOpen.addEventListener("click",()=>{
  stopPlayback();
  ui.verifyDialog.showModal();
});
ui.cancelExport.addEventListener("click",()=>exportController?.abort());
ui.captions.addEventListener("click",()=>{
  if (!exportCaptions) return;
  stopPlayback();
  ui.captionText.textContent = exportCaptions.vtt;
  ui.captionSummary.textContent = exportCaptions.count + " cues · " + exportCaptions.omitted +
    " timed words omitted near muted intervals. Check the remaining text before sharing.";
  ui.pageChecked.checked=false;
  ui.savePage.disabled=true;
  ui.pageConsent.hidden=ui.savePage.hidden=ui.pageDescription.hidden=!listeningCopy;
  ui.pageStatus.textContent=listeningCopy ? "" : "For exports over 48 MiB, use the separate media and WebVTT downloads.";
  ui.captionDialog.showModal();
});
ui.pageChecked.addEventListener("change",()=>{ui.savePage.disabled=!ui.pageChecked.checked;});
ui.savePage.addEventListener("click",async ()=>{
  const copy=listeningCopy;
  if(!copy || !ui.pageChecked.checked)return;
  ui.savePage.disabled=true;
  ui.pageStatus.textContent="Preparing the offline copy…";
  try {
    const file=await listeningPage(copy.blob,copy.captions,copy.intervals,copy.duration);
    if(copy!==listeningCopy || !ui.pageChecked.checked || !ui.captionDialog.open)return;
    downloadBlob(file,"Hushcut-listening-page.html");
    ui.pageStatus.textContent="Saved. Open the HTML file in your browser to check playback.";
  } catch (error) {
    if(copy===listeningCopy)ui.pageStatus.textContent=error.message || "Could not create this page.";
  } finally {
    if(copy===listeningCopy)ui.savePage.disabled=!ui.pageChecked.checked;
  }
});
ui.saveCaptions.addEventListener("click",()=>{
  if (exportCaptions) downloadBlob(new Blob([exportCaptions.vtt],{type:"text/vtt;charset=utf-8"}),"hushcut-protected.vtt");
});
ui.chooseFile.addEventListener("click", () => ui.file.click());
ui.replaceFile.addEventListener("click", () => ui.file.click());
ui.file.addEventListener("change", () => {
  const file = ui.file.files[0];
  ui.file.value = "";
  if (file) loadFile(file);
});
ui.loadSample.addEventListener("click", () => void loadAudio(async () => {
  const response = await fetch("/sample.wav", { cache: "no-store" });
  if (!response.ok) throw new Error("The sample audio could not be opened. You can still open your own file.");
  return response.blob();
}, "Delivery voicemail.wav"));
ui.loadVideoSample.addEventListener("click", () => void loadAudio(async () => {
  const response = await fetch("/sample.mp4", { cache: "no-store" });
  if (!response.ok) throw new Error("The sample video could not be opened. You can still open your own file.");
  return response.blob();
}, "Delivery screen recording.mp4", true));
document.addEventListener("dragover", (event) => {
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
  audioPanel.dataset.drop = "true";
});
document.addEventListener("dragleave", (event) => {
  if (!event.relatedTarget) delete audioPanel.dataset.drop;
});
document.addEventListener("drop", (event) => {
  delete audioPanel.dataset.drop;
  if (!event.dataTransfer.types.includes("Files")) return;
  event.preventDefault();
  loadFile(event.dataTransfer.files[0]);
});

ui.play.addEventListener("click", togglePlayback);
ui.rewind.addEventListener("click", () => seek(0, true));
ui.original.addEventListener("click", () => setMode("original"));
ui.protected.addEventListener("click", () => setMode("protected"));
ui.zoom.addEventListener("change", () => {
  state.zoom = Number(ui.zoom.value);
  ui.panControl.hidden = state.zoom === 1;
  setViewStart(state.playTime - viewLength() / 2);
});
ui.pan.addEventListener("input", () => {
  stopPlayback();
  setViewStart(Number(ui.pan.value) / 1000 * maxViewStart());
});
new ResizeObserver(() => {
  renderWave();
  updatePlayhead();
}).observe(ui.waveform);

function pointerTime(event) {
  const box = ui.waveform.getBoundingClientRect();
  const fraction = Math.max(0, Math.min(1, (event.clientX - box.left) / box.width));
  return limitTime(state.viewStart + fraction * viewLength());
}

ui.waveform.addEventListener("pointerdown", (event) => {
  if (event.button !== 0 || !state.track || pointerSelection) return;
  stopPlayback();
  wordAnchor = -1;
  keyboardAnchor = undefined;
  pointerSelection = { anchor: pointerTime(event), x: event.clientX, dragged: false, id: event.pointerId };
  ui.waveform.setPointerCapture(event.pointerId);
  ui.waveform.focus({ preventScroll: true });
});
ui.waveform.addEventListener("pointermove", (event) => {
  if (pointerSelection?.id !== event.pointerId) return;
  const pointer = pointerSelection;
  const time = pointerTime(event);
  pointer.dragged ||= Math.abs(event.clientX - pointer.x) >= 4;
  if (pointer.dragged) {
    setSelection(range(Math.min(pointer.anchor, time), Math.max(pointer.anchor, time), "Waveform selection"));
  }
});
ui.waveform.addEventListener("pointerup", (event) => {
  if (pointerSelection?.id !== event.pointerId) return;
  const selected = pointerSelection.dragged && state.selection && state.selection.end > state.selection.start;
  pointerSelection = undefined;
  seek(selected ? state.selection.start : pointerTime(event));
  if (!selected) setSelection(null);
});
ui.waveform.addEventListener("pointercancel", () => {
  pointerSelection = undefined;
  setSelection(null);
});
ui.waveform.addEventListener("keydown", (event) => {
  const { key, shiftKey } = event;
  if (!["ArrowRight", "ArrowLeft", "ArrowUp", "ArrowDown", "Home", "End"].includes(key)) return;
  event.preventDefault();
  const before = state.playTime;
  const direction = key === "ArrowRight" || key === "ArrowUp" ? 1 : -1;
  const after = key === "Home" ? 0 : key === "End" ? duration() : limitTime(before + direction * (shiftKey ? .1 : 1));
  seek(after);
  if (shiftKey) {
    keyboardAnchor ??= before;
    setSelection(range(Math.min(after, keyboardAnchor), Math.max(after, keyboardAnchor), "Waveform selection"));
  } else {
    keyboardAnchor = undefined;
    wordAnchor = -1;
    setSelection(null);
  }
});

for (const input of [ui.rangeStart, ui.rangeEnd]) {
  input.addEventListener("input", () => {
    rangeEdited = true;
    wordAnchor = -1;
    setSelection(readRangeFields(), false);
  });
}
ui.rangeForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!state.track) return;
  const value = rangeEdited ? readRangeFields() : state.selection;
  if (!value || value.end <= value.start) {
    notify("Select a waveform range, or enter a start and end in seconds or MM:SS.ss.", "error");
    ui.rangeStart.focus();
    return;
  }
  if (addRegions([value])) setSelection(null);
});
ui.undo.addEventListener("click", undoEdit);
ui.clearRanges.addEventListener("click", () => {
  setRegions([]);
  notify("All redactions cleared. Undo restores them.");
  ui.undo.focus();
});
ui.muteAll.addEventListener("click", () => {
  if (addRegions(pendingSuggestions().map(suggestedRange))) ui.muteRange.focus();
});
ui.transcriptAction.addEventListener("click", () => {
  if (transcriptState === "working") cancelTranscription("Transcription canceled. Select Transcribe to try again.");
  else void transcribe();
});
ui.languageChoice.addEventListener("change", () => void transcribe());
ui.findToggle.addEventListener("click", () => setFindOpen(ui.findBar.hidden));
ui.findTerm.addEventListener("input", updateFindMatches);
ui.findNext.addEventListener("click", jumpToMatch);
ui.findBar.addEventListener("submit", (event) => {
  event.preventDefault();
  jumpToMatch();
});
ui.findMute.addEventListener("click", () => {
  const matches = searchMatches.filter(({ start, end }) => !isCovered(start, end));
  if (addRegions(matches.map(({ start, end }) => range(start, end, "Transcript match", .1)))) ui.findTerm.focus();
});
ui.vocabToggle.addEventListener("click", () => setVocabOpen(ui.vocabPanel.hidden));
ui.vocabInput.addEventListener("input", () => {
  ui.vocabInput.dataset.dirty = "true";
  paintPrivateMatches();
});
ui.vocabForm.addEventListener("submit", (event) => {
  event.preventDefault();
  try {
    privatePhrases = readPrivatePhrases(ui.vocabInput.value);
    delete ui.vocabInput.dataset.dirty;
    cancelReview();
    updatePrivateMatches();
  } catch (error) {
    privateStatus(error.message);
    ui.vocabInput.focus();
  }
});
ui.vocabClear.addEventListener("click", () => {
  clearVocabulary();
  ui.vocabInput.focus();
});
ui.vocabAll.addEventListener("change", () => {
  privateSelection = new Set(ui.vocabAll.checked ? privateMatches.filter(({ start, end }) => !isCovered(start, end)) : []);
  paintPrivateMatches();
});
ui.vocabMute.addEventListener("click", () => {
  const regions = [...privateSelection].map(({ start, end }) => range(start, end, "Private phrase", .1));
  privateSelection.clear();
  if (addRegions(regions)) ui.vocabInput.focus({ preventScroll: true });
});
for (const [panel, toggle, close] of [
  [ui.findBar, ui.findToggle, setFindOpen],
  [ui.vocabPanel, ui.vocabToggle, setVocabOpen],
]) {
  panel.addEventListener("keydown", (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    close(false);
    toggle.focus();
  });
}
ui.boundaryForm.addEventListener("input", () => {
  stopBoundaryPreview();
  paintBoundary();
});
ui.boundaryStart.addEventListener("click", () => void playBoundary("start"));
ui.boundaryEnd.addEventListener("click", () => void playBoundary("end"));
ui.boundaryStop.addEventListener("click", () => stopBoundaryPreview("Playback stopped."));
ui.boundaryForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const draft = boundaryDraft();
  if (!draft || !state.regions.includes(boundaryEdit) || ui.boundarySave.disabled) return;
  const regions = state.regions.map((item) => item === boundaryEdit ? draft : item);
  stopBoundaryPreview();
  ui.boundaryDialog.close();
  setRegions(regions);
  previewRange(draft);
  boundaryButtons.get(draft)?.focus({ preventScroll: true });
  notify("Padding updated. Undo restores the previous boundaries.");
});
ui.boundaryDialog.addEventListener("close", () => {
  if (ui.boundaryDialog.open) return;
  stopBoundaryPreview();
  boundaryEdit = undefined;
});
ui.reviewAudio.addEventListener("click", () => {
  stopPlayback();
  ui.reviewDialog.showModal();
  if (!reviewResult) void runReview();
});
ui.reviewRetry.addEventListener("click", () => void runReview());
ui.reviewDialog.addEventListener("close", () => {
  if (ui.reviewDialog.open || !reviewController) return;
  reviewController.abort();
  if (reviewVerification.status === "running") reviewVerification = { status: "canceled" };
});
ui.export.addEventListener("click", () => void exportAudio());
ui.receipt.addEventListener("click", () => {
  if (exportReceipt) downloadBlob(exportReceipt, "hushcut-redaction-receipt.json");
});

document.addEventListener("keydown", (event) => {
  if (!state.track || ui.editFileDialog.open || ui.reviewDialog.open || ui.boundaryDialog.open || ui.captionDialog.open || ui.verifyDialog.open || event.defaultPrevented || event.target.closest("input, textarea, select, [contenteditable]")) return;
  if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === "z") {
    if (state.history.length) {
      event.preventDefault();
      undoEdit();
    }
    return;
  }
  if (event.ctrlKey || event.metaKey || event.altKey || event.repeat) return;
  if (event.code === "Space" && !event.target.closest("button, a")) {
    event.preventDefault();
    togglePlayback();
  } else if (event.key.toLowerCase() === "m" && state.selection) {
    event.preventDefault();
    ui.rangeForm.requestSubmit();
  } else if (event.key === "Escape" && state.selection) {
    wordAnchor = -1;
    keyboardAnchor = undefined;
    setSelection(null);
  }
});

// A project is an explicit local download. Never attach a previous edit to
// another track, even if a read finishes after the user switches files.
let editRequest = 0;
let pendingEdits;
function resetEditsDialog() {
  editRequest++;
  pendingEdits = null;
  ui.editPreview.replaceChildren();
  ui.applyEdits.hidden = ui.editPreview.hidden = true;
  ui.editsStatus.textContent = "";
  ui.saveEdits.disabled = !state.regions.length;
  ui.pickEdits.disabled = false;
}
ui.editFileOpen.addEventListener("click", () => {
  if (!state.track) return;
  stopPlayback();
  resetEditsDialog();
  const n = state.regions.length;
  ui.editCount.textContent = n ? n + (n===1 ? " edit in this recording" : " edits in this recording") : "No edits to save yet";
  ui.editFileDialog.showModal();
});
ui.editFileDialog.addEventListener("close", () => {
  if (ui.editFileDialog.open) return;
  resetEditsDialog();
  ui.pickEdits.value = "";
});
ui.saveEdits.addEventListener("click", async () => {
  const token = ++editRequest;
  const track = state.track;
  const regions = state.regions;
  ui.saveEdits.disabled = ui.pickEdits.disabled = true;
  ui.editsStatus.textContent = "Checking the original recording…";
  try {
    const blob = await saveEdits(track, regions);
    if (token !== editRequest || track !== state.track || regions !== state.regions || !ui.editFileDialog.open) return;
    downloadBlob(blob,"Hushcut-edits.json");
    ui.editsStatus.textContent = "Edits downloaded. Keep the original recording so you can reopen them.";
  } catch (e) {
    if (token === editRequest) ui.editsStatus.textContent = e.message;
  } finally {
    if (token === editRequest) ui.saveEdits.disabled = ui.pickEdits.disabled = false;
  }
});
ui.pickEdits.addEventListener("change", async () => {
  const file = ui.pickEdits.files[0];
  resetEditsDialog();
  if (!file) return;
  const token = editRequest;
  const track = state.track;
  ui.editsStatus.textContent = "Checking this recording and the saved timings…";
  ui.saveEdits.disabled = true;
  try {
    const rows = await loadEdits(track,file);
    if (token !== editRequest || track !== state.track || !ui.editFileDialog.open) return;
    const regions = rows.map(([a,b,left,right]) => range(a,b,"Restored range",left,right));
    pendingEdits = {track, regions};
    ui.editsStatus.textContent = "Recording matched. " + rows.length + (rows.length===1 ? " saved edit." : " saved edits.") + " Review the timings before applying.";
    ui.editPreview.replaceChildren(...regions.map(r => element("li","",timeLabel(r.start,3)+" – "+timeLabel(r.end,3))));
    ui.applyEdits.textContent = state.regions.length ? "Replace current edits" : "Apply saved edits";
    ui.editPreview.hidden = ui.applyEdits.hidden = false;
  } catch (e) {
    if (token === editRequest) ui.editsStatus.textContent = e.message;
  } finally {
    if (token === editRequest) ui.saveEdits.disabled = !state.regions.length;
  }
});
ui.applyEdits.addEventListener("click", () => {
  if (!pendingEdits || pendingEdits.track !== state.track || !ui.editFileDialog.open) return;
  const {regions} = pendingEdits;
  ui.editFileDialog.close();
  setSelection(null);
  setRegions(regions);
  setMode("protected");
  seek(regions[0].start);
  notify("Edits restored. Listen before exporting. Undo returns to your previous edits.");
});
void checkEngine();
if (location.hash==="#sample") ui.loadSample.click();

