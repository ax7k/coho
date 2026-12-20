// Protects the three example recordings. The page must flag exactly these words in their saved transcripts,
// with these categories and placeholders. check_microphone.py asserts the same lists on the page in Edge.
// Run from the repository root: node evaluation/check_examples.mjs
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { findDetailSuggestions } from "../docs/details.js";
import { createAliases } from "../docs/audio.js";

// [words as the page shows them, category, placeholder]
const examples = {
  prompt: [["Omar Hassan.", "Name", "Person A"], ["Sarah Khan", "Name", "Person B"], ["050-123-4567.", "Phone number", "Number A"]],
  call: [["Fatima Ali,", "Name", "Person A"], ["050-765-4321.", "Phone number", "Number A"]],
  podcast: [["shit.", "Profanity", "bleep"], ["damn", "Profanity", "bleep"], ["crap.", "Profanity", "bleep"]],
};

for (const [name, expected] of Object.entries(examples)) {
  const { result } = JSON.parse(readFileSync(new URL("../docs/" + name + ".json", import.meta.url)));
  // The same words record.js builds: one per chunk, with its punctuation.
  const words = result.chunks.map(({ text, timestamp: [start, end] }) => ({ word: text, start, end }));
  const aliasFor = createAliases();
  const hits = findDetailSuggestions(words);
  const found = hits.map((hit) => {
    const text = words.slice(hit.startIndex, hit.endIndex + 1).map(({ word }) => word).join(" ");
    return [text, hit.label, aliasFor({ label: hit.label, text })];
  });
  assert.deepEqual(found, expected, name);

  // The live draft runs the detector on the transcript so far. While it grows, nothing outside the final details
  // may light up, or the draft would flicker.
  const final = new Set(hits.flatMap((hit) => words.slice(hit.startIndex, hit.endIndex + 1)));
  for (let length = 1; length < words.length; length++) {
    for (const hit of findDetailSuggestions(words.slice(0, length))) {
      for (let index = hit.startIndex; index <= hit.endIndex; index++) {
        assert.ok(final.has(words[index]), name + ": \"" + words[index].word + "\" was flagged after " + length + " words");
      }
    }
  }
  console.log("PASS  " + name + ": " + found.map(([text, , alias]) => text + " -> " + alias).join(" | "));
}

// check_microphone.py records the prompt example on a loop for 41 seconds, so the same details come round again.
// Each must keep the placeholder it had the first time, and nothing new may appear.
{
  const { result } = JSON.parse(readFileSync(new URL("../docs/prompt.json", import.meta.url)));
  const length = result.chunks.at(-1).timestamp[1] + .3;
  const words = [0, 1, 2].flatMap((loop) => result.chunks.map(({ text, timestamp: [start, end] }) => ({ word: text, start: start + loop * length, end: end + loop * length })))
    .filter(({ end }) => end < 41);
  const aliasFor = createAliases();
  const found = findDetailSuggestions(words).map((hit) => aliasFor({ label: hit.label, text: words.slice(hit.startIndex, hit.endIndex + 1).map(({ word }) => word).join(" ") }));
  assert.deepEqual(found, ["Person A", "Person B", "Number A", "Person A", "Person B", "Number A"], "looped prompt");
  console.log("PASS  looped prompt: " + found.join(" | "));
}
console.log("\n3 of 3 examples matched.");
