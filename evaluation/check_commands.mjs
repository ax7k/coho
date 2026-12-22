// What voice commands are understood as, and what has to be left alone. Run: node evaluation/check_commands.mjs
import { called, read, stopping } from "../docs/commands.js";
let bad = 0, n = 0;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
function check(said, wanted) { n++; const got = said === null ? null : read(said); const { said: _, ...rest } = got || {}; const result = got && rest; if (!same(result, wanted)) { bad++; console.log("FAIL", JSON.stringify(said), "->", JSON.stringify(result), "wanted", JSON.stringify(wanted)); } }
const yes = (wanted, ...said) => said.forEach((text) => check(text, wanted)), no = (...said) => yes(null, ...said);
const PHONE = ["Phone number", "ID number", "Account number", "Number", "Access code"], NAMES = ["Name", "Other name"];

yes({ do: "copy" }, "Copy.", "Copy that.", "Copy this, please.", "Okay, copy the content.", "Can you copy it for me?", "Copy the text.", "Copy everything.", "Copy the transcript.", "Give me the text.");
yes({ do: "copy", style: "spoken" }, "Copy the tidied one.", "Copy the tidy version.", "Copy the clean text.", "Okay, now copy the tidied text please.", "Copy the tidied transcript.");
yes({ do: "copy", style: "exact" }, "Copy the normal transcript.", "Copy the word for word one.", "Copy the original text.", "Copy it word for word.", "Copy the raw transcript.");
yes({ do: "copy", style: "email" }, "Copy it as an email.", "Copy the email.");
yes({ do: "copy", style: "notes" }, "Copy the notes.");
yes({ do: "copy", hidden: false }, "Copy it with the real names.", "Copy the text with the names back in.", "Copy it with names.");
yes({ do: "copy", hidden: true }, "Copy the redacted text.", "Copy it without the names.");

yes({ do: "show", nth: 1 }, "Unblock the first one.", "Show the first one.", "Unhide the first one, please.", "Reveal the first.", "Unblock first one.", "Show me the first one.");
yes({ do: "show", nth: 2, kinds: NAMES }, "Show the second name.", "Unhide the second name.");
yes({ do: "hide", nth: -1 }, "Hide the last one.", "Block the last one again.");
yes({ do: "hide", nth: 3, kinds: PHONE }, "Hide the third number.");
yes({ do: "show", all: true }, "Show everything.", "Unhide all.", "Show all the details.", "Restore everything.", "Reveal all of them.");
yes({ do: "hide", all: true }, "Hide everything.", "Redact all.", "Hide all private details.");
yes({ do: "hide", kinds: NAMES }, "Hide all the names.", "Hide names.", "Redact every name.");
yes({ do: "show", kinds: PHONE }, "Show the numbers.", "Unblock all numbers.");
yes({ do: "show", kinds: ["Phone number"] }, "Show the phone number.");
yes({ do: "hide", kinds: ["Profanity"] }, "Bleep the swear words.", "Hide the swearing.");
yes({ do: "hide", kinds: ["Filler"] }, "Remove the ums.", "Cut the filler words.", "Take out the ums.");
yes({ do: "show", kinds: ["Filler"] }, "Keep the ums.", "Bring back the filler words.", "Put back the ums.");
yes({ do: "show", kinds: ["Correction"] }, "Bring back the corrections.");
yes({ do: "show", alias: "person a" }, "Show person A.", "Reveal Person A.");
yes({ do: "hide", alias: "code b" }, "Hide code B.");
yes({ do: "show", words: "ahmed" }, "Show Ahmed.", "Unblock Ahmed.", "Show the name Ahmed.");
yes({ do: "hide", words: "project falcon" }, "Hide Project Falcon.", "Hide the words project falcon.");

yes({ do: "style", style: "email" }, "Make it an email.", "Turn this into an email.", "Write it as an email.", "Email.");
yes({ do: "style", style: "notes" }, "Turn it into notes.", "Make it bullet points.", "Summarize it.", "Make this notes.");
yes({ do: "style", style: "message" }, "Make it a message.", "Rewrite it as a message.");
yes({ do: "style", style: "spoken" }, "Tidy it up.", "Clean it up.", "Make it tidy.");
yes({ do: "style", style: "polished" }, "Polish it.");
yes({ do: "style", style: "exact" }, "Word for word.", "Make it word for word.");
yes({ do: "mode", mode: "tone" }, "Use a beep.", "Replace the names with a beep.", "Replace them with beeps.");
yes({ do: "mode", mode: "silence" }, "Use silence.", "Replace it with silence.");
yes({ do: "mode", mode: "voice" }, "Use spoken aliases.", "Switch to spoken aliases.");

yes({ do: "play" }, "Play.", "Play it.", "Play the recording.", "Play it back.");
yes({ do: "play", version: "original" }, "Play the original.", "Play the original recording.");
yes({ do: "play", version: "processed" }, "Play the processed version.", "Play the redacted one.");
yes({ do: "pause" }, "Pause.", "Stop playing.", "Stop.");
yes({ do: "download", what: "text" }, "Download the text.", "Download the transcript.", "Save it as a text file.", "Export the notes.");
yes({ do: "download", what: "audio" }, "Download the audio.", "Save the recording.");
yes({ do: "download", what: "original" }, "Download the original audio.");
yes({ do: "download", what: "subtitles" }, "Download the subtitles.", "Give me the subtitles.");
yes({ do: "download", what: "small" }, "Download the small file.");
yes({ do: "discard" }, "Discard the recording.", "Delete this recording.");
yes({ do: "yes" }, "Yes.", "Yes, delete it.");
yes({ do: "undo" }, "Undo.", "Undo that.");
yes({ do: "nothing" }, "Never mind.", "Cancel.");
yes({ do: "help" }, "What can I say?", "Help.");

yes({ do: "record" }, "Start recording.", "Start a new recording.", "Record again.");
yes({ do: "record", style: "notes" }, "Take notes.", "Start taking notes.", "Take meeting notes.");
yes({ do: "record", style: "spoken" }, "Transcribe this.", "Start transcribing.", "Transcribe the meeting.");
yes({ do: "switch", key: "pc", on: true }, "Turn on PC sound.", "Turn on the computer sound.", "Record the computer sound.", "Turn PC sound on.");
yes({ do: "switch", key: "pc", on: false }, "Turn off PC sound.", "Stop the computer sound.");
yes({ do: "switch", key: "keys", on: false }, "Turn off the headphone button.");
yes({ do: "switch", key: "hide", on: true }, "Turn on hide details.");
yes({ do: "switch", key: "hide", on: false }, "Turn off hide details.", "Stop hiding details.");
yes({ do: "switch", key: "save", on: false }, "Turn off saving.");
yes({ do: "switch", key: "auto", on: true }, "Turn on auto start.", "Start by yourself.", "Start recording automatically.", "Record meetings automatically.", "Turn on automatic recording.");
yes({ do: "switch", key: "auto", on: false }, "Turn off auto start.", "Stop starting by yourself.", "Don't start on your own.");
yes({ do: "keep", audio: false }, "Keep only the text.", "Text only please.".replace("Text only", "Keep text only"));
yes({ do: "keep", audio: true }, "Keep the audio too.");
yes({ do: "always", hide: "Project Falcon" }, "Always hide Project Falcon.");
yes({ do: "always", spell: "Priya Nair" }, "Always spell it Priya Nair.", "Add Priya Nair to my words.");
yes({ do: "open", what: "last" }, "Open the last recording.", "Open my latest recording.");
yes({ do: "open", what: "file" }, "Open a file.");
yes({ do: "open", what: "podcast" }, "Open the podcast clip.");
yes({ do: "copy", style: "spoken" }, "Coho, copy the tidied one.", "Hey Koho, copy the tidied one.", "Co-ho, copy the tidied one.");

// What the real Nano wrote for spoken commands.
yes({ do: "copy", style: "spoken" }, "Copy the tittied one.", "Copy the teddied one.", "Koho, copy the teddied one.");

// Ordinary speech is not a command.
no("", "The meeting is on Thursday.", "I told Ahmed to copy the file to the new drive.", "Copy Sara in on the email to the bank.", "Remove everything.", "Delete it all.".replace(" it all", ""), "Can you send the report to David by Friday?", "Show up at three.".replace("Show up at three", "We show up at three"),
 "The first one was better than the second one.", "I think we should make the budget bigger this year.", "Play is important for children.", "It was a normal transcript.", "So the thing about the website is that nobody has written the text yet.");

const heard = (text, wanted) => { n++; if (called(text) !== wanted) { bad++; console.log("FAIL called", text); } };
heard("Coho, copy that.", true); heard("Koho copy that", true); heard("Hey coho, stop.", true); heard("Co ho. Copy that.", true); heard("Copy that.", false); heard("Cohorts share the file.", false); heard("Cohere, copy that.", false); heard("The coho was fresh.", false); heard("Cole, copy Sara in.", false); heard("Co-host stop.", true); heard("Co-host Sara joined late.", true); heard("Co-hosts are welcome.", false); heard("Co-host and speaker.", false); heard("Joe, copy that.", false);
const ends = (text, wanted) => { n++; const got = stopping(text.split(" ").slice(-6)); if (got !== wanted) { bad++; console.log("FAIL stopping", text, got); } };
ends("and that is the plan. Co ho, stop.", 3); ends("see you there. Coho, stop recording.", 3); ends("Thank you. Okay koho, that's it.", 4); ends("that is all. Coho. Stop.", 2); ends("on Tuesday, co-host stop.", 2); ends("Tuesday. Coho, stop it.", 3); ends("I will ask my co-host. Stop.", 0); ends("Thank you to my co-host. Done.", 0); ends("we have to stop.", 0); ends("they work at Cohere. Stop.", 0); ends("Thank you Cole, that's it.", 0); ends("please stop here", 0);
console.log(n - bad + " of " + n + " command checks passed."); process.exit(bad ? 1 : 0);
