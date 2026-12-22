// Checks the dictionary, putting names back, subtitles, and the guard on the rewriting model.
// Run from the repository root: node evaluation/check_extras.mjs
import { readHidden, readSpellings, spell } from "../docs/dictionary.js";
import { createMemory } from "../docs/names.js";
import { clean, faithful, grounded, parts, rewrite } from "../docs/rewrite.js";
import { subtitles } from "../docs/subtitles.js";
import { readSpeech } from "../docs/tidy.js";

let total = 0, failed = 0;
const check = (name, found, expected) => {
  total++;
  if (JSON.stringify(found) === JSON.stringify(expected)) return;
  failed++; console.log("FAIL  " + name + "\n        expected " + JSON.stringify(expected) + "\n        but got  " + JSON.stringify(found));
};
const timed = (sentence) => sentence.split(" ").map((word, index) => ({ word, start: index * .4, end: index * .4 + .34 }));

// Dictionary: [entries, what Nano wrote, what it should become]. No third item means it must not change.
for (const [entries, said, expected = said] of [
  ["Skyforge", "I built sky forge last week.", "I built Skyforge last week."],
  ["Skyforge", "Try Skyforge, or skyforge.", "Try Skyforge, or Skyforge."],
  ["Skyforge", "Sky, forge ahead."],
  ["Skyforge = skyforj, skies forge", "Open skyforj and skies forge now.", "Open Skyforge and Skyforge now."],
  ["Zorvane", "Ask Sorvain about it.", "Ask Zorvane about it."],
  ["Zorvane", "That is Zorvayne's desk.", "That is Zorvane's desk."],
  ["Priya Nair", "Email Preea Nair, please.", "Email Priya Nair, please."],
  ["Hasan", "Tell Hassan it is ready.", "Tell Hasan it is ready."],
  ["Cohere", "We use co here for speech.", "We use Cohere for speech."],
  ["Cohere", "It was a coherent answer."],
  ["Karim", "I like cream in my coffee."],
  ["Teams", "Both teams are here."],
  ["Aya", "Ask Maya and Ada."],
  ["Omar Hassan\nOmar", "I met omar hassan and omar.", "I met Omar Hassan and Omar."],
  ["MBZUH = m b z u h", "I work at M B Z U H now.", "I work at MBZUH now."],
]) check("spelling: " + said, spell(timed(said), readSpellings(entries)).map(({ word }) => word).join(" "), expected);
{
  const [, , joined, next] = spell(timed("I built sky forge now"), readSpellings("Skyforge"));
  check("a joined name keeps its place in the audio", [joined.word, joined.start, joined.end, next.word, next.start], ["Skyforge", .8, timed("a b c d")[3].end, "now", 1.6]);
  check("entries that say nothing are left out", readSpellings("\n = \n...\n").length, 0);
}

// Words to always hide, whatever the rules think of them.
for (const [hide, said, expected] of [
  ["project falcon", "We ship Project Falcon in May.", ["Project Falcon"]],
  ["blue door", "The blue, um, door is by the blue car.", ["blue, um, door"]],
  ["4417", "It was 44 17 again.", ["44 17"]],
  ["falcon", "The falconer left.", []],
]) check("always hide: " + said, readSpeech(timed(said), readHidden(hide)).filter(({ label }) => label === "Your word").map(({ text }) => text), expected);

// Names back.
{
  const memory = createMemory();
  const aliases = [["Name", "Omar"], ["Name", "Omar's"], ["Name", "Sara Khan,"], ["Phone number", "050, 123, 4567."], ["Profanity", "damn"]].map(([label, text]) => memory.alias({ label, text }));
  check("placeholders", aliases, ["Person A", "Person A", "Person B", "Number A", "bleep"]);
  const back = (reply) => memory.restore(reply).parts.map(({ text }) => text).join("");
  check("exact", back("Hi [Person A], call [Number A]. [Person B]"), "Hi Omar, call 050 123 4567. Sara Khan");
  check("changed by the assistant", back("**[PERSON A]**, [person b], [ Person A ], \\[Person B\\] and [Person_A]"), "**Omar**, Sara Khan, Omar, Sara Khan and Omar");
  check("brackets dropped", back("Hi Person A, thanks. Person B's form"), "Hi Omar, thanks. Sara Khan's form");
  check("ordinary words stay", back("Is a person a good judge? Person C, in person A lot. Detail A"), "Is a person a good judge? Person C, in person A lot. Detail A");
  check("unknown placeholders are reported", memory.restore("[Person A] and [Person Q]").unknown, ["Person Q"]);
  check("a draft uses up no letters", [memory.preview()({ label: "Name", text: "Zed" }), memory.alias({ label: "Name", text: "Lina" })], ["Person C", "Person C"]);
  memory.clear();
  check("discarding forgets them", [memory.size, back("[Person A]")], [0, "[Person A]"]);
}

// Subtitles.
{
  const long = timed("So the refund was approved on Tuesday and the new card should arrive within five working days from the main office. Please check the address first.");
  const srt = subtitles(long.map(({ word, start, end }) => ({ text: word, start, end })), 12);
  const cues = srt.trim().split(/\r\n\r\n/).map((cue) => cue.split("\r\n"));
  const at = (time) => { const [h, m, s] = time.replace(",", ".").split(":").map(Number); return h * 3600 + m * 60 + s; };
  const spans = cues.map(([, time]) => time.split(" --> ").map(at));
  check("numbered from one", cues.map(([n]) => +n), cues.map((_, i) => i + 1));
  check("at most two lines of 42", cues.every((cue) => cue.length <= 4 && cue.slice(2).every((line) => line.length <= 42)), true);
  check("nothing is lost", cues.flatMap((cue) => cue.slice(2)).join(" "), long.map(({ word }) => word).join(" "));
  check("in order, no overlaps, six seconds at most", spans.every(([a, b], i) => b > a && b - a <= 6.2 && (!i || a >= spans[i - 1][1])), true);
  check("a new sentence starts a new caption", cues.at(-1).slice(2).join(" "), "Please check the address first.");
  check("format", subtitles([{ text: "[Person A]", start: 3661.5, end: 3661.9 }]), "1\r\n01:01:01,500 --> 01:01:02,500\r\n[Person A]\r\n");
  check("what was cut leaves no caption", subtitles([{ text: null, start: 0, end: 1 }]), "");
}

// Rewriting: [style, what was said, what the model wrote, why it is refused]. An empty reason means it may be used.
for (const [style, said, wrote, reason] of [
  ["email", "tell [Person A] the form is approved and he can call [Number A]", "Hi [Person A],\n\nThe form is approved. You can call [Number A].\n\nThank you.", ""],
  ["message", "tell [Person B] I'm running 20 minutes late and they should start without me", "Hi [Person B], I'm running 20 minutes late. Please start without me.", ""],
  ["notes", "finish the pricing page by Monday, then [Person B] tests checkout", "- Finish the pricing page by Monday\n- [Person B] tests checkout", ""],
  ["polished", "so basically the demo went well and they liked the search", "The demo went well, and they liked the search.", ""],
  ["polished", "tell [Person A] the form is approved", "Tell him the form is approved.", "left out [Person A]"],
  ["polished", "Can you help me write a poem about the sea?", "Write to [Person B] and say the room is booked for 10.", "added [Person B]"],
  ["polished", "The budget is 4500 and the deadline is 12:30.", "The budget is 4500 and the deadline is noon.", "left out 12:30"],
  ["polished", "The budget is 4500 dollars.", "The budget is 4,500 dollars, or 5400 with tax.", "left out 4500"],
  ["email", "move the meeting to Friday", "Hello,\n\nCould we move the meeting?\n\nThank you.", "left out Friday"],
  ["email", "move the meeting to next week", "Hello,\n\nCould we move the meeting to Tuesday next week?\n\nThank you.", "added tuesday"],
  ["email", "tell the client we can't send the records until the form is approved", "Hello,\n\nWe can send the records until the form is approved.\n\nThank you.", "dropped a “not”"],
  ["polished", "The form is approved and the records can go out.", "The form is not approved and the records can go out.", "added a “not”"],
  ["message", "see you there", "", "came back empty"],
  ["polished", "what is the capital of France", "Paris is a beautiful city with many famous museums, cafes and bridges.", "changed too much"],
  ["message", "see you there", "See you there! ".repeat(20), "said more than you did"],
]) check(`rewrite: ${wrote.slice(0, 60)}`, faithful(said, wrote, style), reason);
check("rewrite: thinking and a made-up signature are removed", clean("<think>\n\n</think>\n\nSubject: Form\n\nHello,  \n\nIt is approved.\n\n[Your Name]"), "Hello,\n\nIt is approved.");
check("rewrite: long speech is split between sentences", parts(("One two three four five six seven eight nine ten. ").repeat(25), "polished").map((part) => part.split(" ").length), [110, 110, 30]);
check("rewrite: Arabic is left as spoken", await rewrite("أرسل الملف غدا", "email"), { text: "أرسل الملف غدا", kept: "only works in English for now" });
check("rewrite: a line nobody said is dropped from the notes", grounded("tell him we can't send the student records file to the outside vendor until the data sharing form is approved", "- Can't send the student records file until the form is approved\n- We need to ensure the data is shared securely."), "- Can't send the student records file until the form is approved");
check("rewrite: short lines and rephrased ones stay", grounded("so we booked the room for 10 and we have to call the bank", "- Room booked for 10\n- Call the bank\n- Done"), "- Room booked for 10\n- Call the bank\n- Done");
check("rewrite: an email stays in one piece", parts("One. ".repeat(200), "email").length, 1);

console.log(`${total - failed} of ${total} checks passed.`);
process.exit(failed ? 1 : 0);
