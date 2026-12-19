function clock(seconds) {
  const t = Math.round(seconds * 1000);
  const two = value => String(value).padStart(2, "0");
  return two(Math.floor(t / 3600000)) + ":" + two(Math.floor(t / 60000) % 60) + ":" +
    two(Math.floor(t / 1000) % 60) + "." + String(t % 1000).padStart(3, "0");
}

function escapeWord(word) {
  return word.replace(/[\u0000-\u001F]/g," ").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
}

// Only fully timed words can enter a caption. Suppress even partial overlaps,
// adding 80 ms around each edit to allow for timestamp jitter. Never use raw text.
export function captionTrack(words, spans, sampleRate) {
  if (!spans.length) return null;
  const cues = [];
  const entries = [];
  let group;
  let omitted = 0;
  const times = spans.map(([a,b])=>[a / sampleRate - .08,b / sampleRate + .08]);
  const close = () => {
    if (group && Math.round(group.start * 1000) < Math.round(group.end * 1000)) {
      entries.push({...group});
      cues.push(clock(group.start) + " --> " + clock(group.end) + "\n" + escapeWord(group.body));
    }
    group = null;
  };
  for (const {start,end,word} of words) {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start<0 || !(end>start) || !word.trim()) return null;
    if (times.some(([a,b])=>start < b && end > a)) {
      close();
      omitted++;
      continue;
    }
    if (group && (end-group.start > 4.4 || start-group.end > .7 || group.body.length+word.length > 58 ||
       times.some(([a,b])=>group.end <= a && start >= b))) close();
    if (!group) group = { start, end, body:word };
    else {
      group.end = Math.max(group.end,end);
      group.body += " "+word;
    }
    if (/[.?!؟。]$/u.test(word)) close();
  }
  close();
  return cues.length ? { vtt:"WEBVTT\n\n"+cues.join("\n\n")+"\n", entries, omitted, count:cues.length } : null;
}
