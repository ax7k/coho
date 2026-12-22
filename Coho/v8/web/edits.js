// A project contains mute geometry only. It grants no verification status.
const FORMAT = "coho-edits-v1";
// Edit files saved before the rename carry an earlier format name and still reopen.
const FORMATS = [FORMAT, "hushere-edits-v1", "hushcut-edits-v1"];
const MAX = 3000;
const digests = new WeakMap();

async function fingerprint(blob) {
  if (!digests.has(blob)) {
    const digest = blob.arrayBuffer()
      .then(data => crypto.subtle.digest("SHA-256", data))
      .then(data => Array.from(new Uint8Array(data), b => b.toString(16).padStart(2,"0")).join(""))
      .catch(() => {
        digests.delete(blob);
        throw new Error("The source could not be checked. Reopen the original recording.");
      });
    digests.set(blob, digest);
  }
  return digests.get(blob);
}

function checkedRows(rows, duration) {
  if (!Array.isArray(rows) || !rows.length || rows.length > MAX)
    throw new Error("Save between 1 and 3,000 edits in a project.");
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 4 || !row.every(Number.isFinite))
      throw new Error("One of the edit timings is unreadable.");
    const [a,b,before,after] = row;
    if (a < 0 || b <= a || a >= duration || b > duration + .001 ||
        before < 0 || before > 2 || after < 0 || after > 2)
      throw new Error("An edit lies outside the recording or has invalid padding.");
  }
  return rows;
}

export async function saveEdits(track, regions) {
  const seconds = track.buffer.duration;
  const edits = checkedRows(regions.map(r => [r.baseStart ?? r.start, r.baseEnd ?? r.end,
    r.before ?? 0, r.after ?? 0]), seconds);
  const sha256 = await fingerprint(track.original);
  const json = JSON.stringify({format: FORMAT, sha256, seconds, edits});
  return new Blob([json], {type:"application/json"});
}

export async function loadEdits(track, file) {
  if (!file || !file.size || file.size > 512*1024) throw new Error("Choose a saved edit file up to 512 KiB.");
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error("This file is not readable JSON."); }
  if (!FORMATS.includes(data?.format) || typeof data.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(data.sha256) ||
      !Number.isFinite(data.seconds))
    throw new Error("Choose a Coho edits file. Export receipts cannot restore edits.");
  const rows = checkedRows(data.edits, track.buffer.duration);
  if (Math.abs(track.buffer.duration - data.seconds) > .001 || (await fingerprint(track.original)) !== data.sha256)
    throw new Error("This edit file belongs to a different recording. Open the exact original file.");
  return rows;
}
