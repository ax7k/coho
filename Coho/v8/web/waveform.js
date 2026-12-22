import { normalizeDigits } from "./details.js";

const TICKS = [.1, .2, .5, 1, 2, 5, 10, 15, 30, 60];

export function timeLabel(seconds, fractional = 2) {
  const base = 10 ** fractional;
  const units = Math.max(0, Math.round(seconds * base));
  const minutes = String(Math.floor(units / base / 60)).padStart(2, "0");
  const wholeSeconds = String(Math.floor(units / base) % 60).padStart(2, "0");
  const decimal = fractional ? "." + String(units % base).padStart(fractional, "0") : "";
  return minutes + ":" + wholeSeconds + decimal;
}

export function readTime(value) {
  const text = normalizeDigits(value.trim()).replace(/٫/g, ".");
  if (/^\d*(?:\.\d+)?$/.test(text) && text) return Number(text);
  const match = text.match(/^(\d+):([0-5]?\d(?:\.\d+)?)$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : NaN;
}

export function drawWave(canvas, track, window, spans, selection, protectedMode) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!track || width < 1 || height < 1) return;
  const dpr = Math.min(2, window.devicePixelRatio);
  const rulerHeight = 22;
  const axis = (height + rulerHeight) / 2;
  const renderedWidth = Math.round(width * dpr);
  const renderedHeight = Math.round(height * dpr);
  if (canvas.width !== renderedWidth) canvas.width = renderedWidth;
  if (canvas.height !== renderedHeight) canvas.height = renderedHeight;
  const cx = canvas.getContext("2d");
  cx.setTransform(dpr, 0, 0, dpr, 0, 0);
  cx.clearRect(0, 0, width, height);
  const { viewStart, viewLength } = window;
  const end = viewStart + viewLength;
  const fraction = (time) => (time - viewStart) / viewLength;
  const xAt = (time) => fraction(time) * width;
  const step = TICKS.find((tick) => xAt(viewStart + tick) >= 76) ?? 60;

  cx.fillStyle = "#f0ebfa";
  cx.fillRect(0, 0, width, rulerHeight);
  cx.fillStyle = "#e5ddef";
  cx.fillRect(0, rulerHeight, width, 1);
  cx.fillRect(0, axis, width, 1);
  cx.font = "10px Consolas, monospace";
  const firstTick = Math.ceil(viewStart / step - 1e-8) * step;
  for (let tick = firstTick; tick <= end + 1e-7; tick += step) {
    const x = xAt(tick);
    cx.fillStyle = "#e8dff3";
    cx.fillRect(x, rulerHeight, 1, height - rulerHeight);
    const label = timeLabel(tick, step < 1 ? 1 : 0);
    if (x > width - cx.measureText(label).width - 6) continue;
    cx.fillStyle = "#6e6083";
    cx.fillText(label, x + 5, 15);
  }

  const timeRanges = spans.map(([start, end]) => [start / track.buffer.sampleRate, end / track.buffer.sampleRate]);
  for (const [start, stop] of timeRanges) {
    const from = Math.max(0, xAt(start));
    const to = Math.min(width, xAt(stop));
    if (to <= from) continue;
    cx.fillStyle = "#e9dcfb";
    cx.fillRect(from, rulerHeight, to - from, height - rulerHeight);
    if (to - from >= 4) {
      cx.save();
      cx.beginPath();
      cx.rect(from, rulerHeight, to - from, height - rulerHeight);
      cx.clip();
      cx.strokeStyle = "#c5a9ee77";
      cx.beginPath();
      for (let x = from - height; x < to; x += 11) {
        cx.moveTo(x, height);
        cx.lineTo(x + height - rulerHeight, rulerHeight);
      }
      cx.stroke();
      cx.restore();
    }
  }

  const pixelsPerBar = width > 600 ? 3 : 2.5;
  const { peaks, scale } = track.wave;
  let spanIndex = 0;
  const duration = track.buffer.duration;
  for (let x = 1; x < width; x += pixelsPerBar) {
    const time = viewStart + (x / width) * viewLength;
    const toTime = time + (pixelsPerBar / width) * viewLength;
    const from = Math.floor((time / duration) * peaks.length);
    const to = Math.min(peaks.length, Math.ceil((toTime / duration) * peaks.length));
    let peak = 0;
    for (let bin = from; bin < to; bin++) peak = Math.max(peak, peaks[bin]);
    while (spanIndex < timeRanges.length && time >= timeRanges[spanIndex][1]) spanIndex++;
    const muted = spanIndex < timeRanges.length && time >= timeRanges[spanIndex][0];
    const amplitude = muted && protectedMode ? 0 : Math.pow(Math.min(1, peak / scale), .73);
    const barHeight = Math.max(1.5, amplitude * (height - rulerHeight - 14));
    cx.fillStyle = muted ? "#8c60c6" : "#7856cc";
    cx.fillRect(x, axis - barHeight / 2, pixelsPerBar - 1, barHeight);
  }

  if (selection) {
    const from = xAt(selection.start);
    const to = xAt(selection.end);
    cx.fillStyle = "#7540d629";
    cx.fillRect(from, rulerHeight, to - from, height - rulerHeight);
    cx.fillStyle = "#8453dc";
    cx.fillRect(from, rulerHeight, 1.5, height - rulerHeight);
    cx.fillRect(to - 1, rulerHeight, 1.5, height - rulerHeight);
  }
}
