// Checks filler tidying, and that a hesitation never hides a private detail.
// Run from the repository root: node evaluation/check_tidy.mjs
import { mend, readSpeech } from "../docs/tidy.js";

const timed = (sentence, step = .4) => sentence.split(" ").map((word, index) => ({ word, start: index * step, end: index * step + step * .85 }));
const tidy = (sentence) => {
  const pieces = readSpeech(timed(sentence));
  return mend(pieces.map((piece) => ({ ...piece, gone: piece.cut || piece.fix !== undefined }))).filter((text) => text !== null).join(" ");
};

// [what Nano writes, what it should become]. One entry alone must come through unchanged.
const sentences = [
  // As Nano wrote them from three synthetic voices.
  ["So I think, um, we should move the meeting to Thursday.", "So I think we should move the meeting to Thursday."],
  ["Can you send me, uh, the budget file before lunch?", "Can you send me the budget file before lunch?"],
  ["Um, I wanted to ask about the leave policy.", "I wanted to ask about the leave policy."],
  ["The total was, er, about $40. Hmm, maybe $50.", "The total was about $40. Maybe $50."],
  ["It's, uh, um, the second option on the list.", "It's the second option on the list."],
  ["It was, you know, a really long day, and I mean, nobody finished on time.", "It was a really long day, and nobody finished on time."],
  ["I, I think that the report is ready to go.", "I think that the report is ready to go."],
  ["We should, we should call them first, and, and then write it up.", "We should call them first, and then write it up."],
  ["It's sort of finished, basically, but, um, not really tested.", "It's sort of finished, basically, but not really tested."],
  ["Um, ask Omar Hassan to, uh, call me on 050-123-4567.", "Ask Omar Hassan to call me on 050-123-4567."],
  // Sounds at the edges of a sentence, and several together.
  ["That's everything, um.", "That's everything."],
  ["Um. So let's start.", "So let's start."],
  ["Uh, uh, yes, that works.", "Yes, that works."],
  ["Please send the. Um, budget file today.", "Please send the budget file today."],
  ["um yes that is fine", "Yes that is fine"],
  // The comma stays where the sentence needs it.
  ["No, um, that's wrong.", "No, that's wrong."],
  ["Omar, um, can you check this?", "Omar, can you check this?"],
  ["We need apples, um, oranges, and pears.", "We need apples, oranges, and pears."],
  ["We need apples, um, oranges and pears.", "We need apples, oranges and pears."],
  ["It's finished, um, but nobody tested it.", "It's finished, but nobody tested it."],
  ["The access code is, um, ready. And ask Omar about it.", "The access code is ready. And ask Omar about it."],
  ["The total is, um, forty, and the rest is free.", "The total is forty, and the rest is free."],
  // Repeats, with and without a sound in the middle.
  ["We, um, should, we should go.", "We should go."],
  ["The, um, the report is late.", "The report is late."],
  ["I, uh, I think so.", "I think so."],
  ["Put it in, um, in the shared folder.", "Put it in the shared folder."],
  ["I want to to finish today.", "I want to finish today."],
  ["If we, if we leave now we can make it.", "If we leave now we can make it."],
  ["I, I, I don't know.", "I don't know."],
  // Empty phrases.
  ["You know, I never liked it.", "I never liked it."],
  ["It's hard, you know?", "It's hard."],
  ["I mean, it could work.", "It could work."],
  ["It was, like, the best talk of the day.", "It was the best talk of the day."],

  // Taking something back. The first three are as Nano wrote them.
  ["Let's meet at 4, no wait at 5 on Tuesday.", "Let's meet at 5 on Tuesday."],
  ["Let's meet at 4. No wait at 5 on Tuesday.", "Let's meet at 5 on Tuesday."],
  ["Let's meet at four, no wait, at five on Tuesday.", "Let's meet at five on Tuesday."],
  ["Let's meet at 4. No, wait. At 5 on Tuesday.", "Let's meet at 5 on Tuesday."],
  ["Let's meet at four, um, no wait, uh, at five.", "Let's meet at five."],
  ["Move the date from the 12th to the 15th, sorry, the 16th.", "Move the date from the 12th to the 16th."],
  ["It's due on Monday, sorry, Tuesday.", "It's due on Tuesday."],
  ["It's due on Monday. Sorry, Tuesday.", "It's due on Tuesday."],
  ["We have ten, no, eleven people.", "We have eleven people."],
  ["We can do four, make that five.", "We can do five."],
  ["Meet me at 4, no wait, make it 5.", "Meet me at 5."],
  ["I'll send it today, I mean tomorrow.", "I'll send it tomorrow."],
  ["See you Monday morning, sorry, Tuesday morning.", "See you Tuesday morning."],
  ["It costs 5 dollars, sorry, 6 euros.", "It costs 6 euros."],
  ["It's 5:30, actually 6:15.", "It's 6:15."],
  ["The red one, I mean, the blue one.", "The blue one."],
  ["The red one, sorry, the blue one is broken.", "The blue one is broken."],
  ["Send it to the manager, no wait, to the director of sales.", "Send it to the director of sales."],
  ["We should call them, no wait, we should email them today.", "We should email them today."],
  ["He, sorry, she said it was fine.", "She said it was fine."],
  ["Put it by the door, or rather, by the window.", "Put it by the window."],
  ["Ask Omar, sorry, Ahmed to call.", "Ask Ahmed to call."],
  ["Ask Omar Hassan, no wait, Ahmed Hassan to call.", "Ask Ahmed Hassan to call."],
  ["Let's meet on Monday. Scratch that. Let's talk next week.", "Let's talk next week."],
  ["The office is open. Buy some milk, scratch that, we have enough.", "The office is open. We have enough."],
  ["Let's meet at 4, no wait, at 5, no, at 6.", "Let's meet at 6."],

  // Near misses that must not change.
  ["I can't come at 5, sorry, I have a meeting."],
  ["I have a meeting, sorry, I have to go."],
  ["I'll be at the office, sorry, the meeting moved."],
  ["I'm sorry, I can't make it on Monday."],
  ["Sorry, I'm late."],
  ["I told you, sorry, I forgot."],
  ["I know, sorry, I forgot."],
  ["Is it on Monday? No, Tuesday."],
  ["It's not on Monday, no, Tuesday."],
  ["I'll come on Monday, sorry, Tuesday is busy."],
  ["We said no, wait until Monday."],
  ["No, wait for me at the door."],
  ["Call me on 050 123 4567, sorry, 4568."],
  ["It starts at 5 on Monday, no wait, at 6."],
  ["I need to scratch that itch."],
  ["It costs 5, no weight limit."],
  ["Take the red one, sorry, the blue one is broken."],
  ["He's good, I mean, he's the best."],
  ["It was good, actually, it was great."],
  ["I like it, no, I love it."],
  ["Do you know the answer? I mean the first one, not the second."],
  ["As you know, the office is closed on Friday."],
  ["If you see what I mean, press yes."],
  ["You know what I like, and that's enough."],
  ["Just so you know, we're leaving early."],
  ["I like the way she explained it."],
  ["Things you love, like, and share."],
  ["I know that that file is old. She had had enough by then."],
  ["It was very, very good."],
  ["No, no, that's wrong."],
  ["I know, I know."],
  ["I need someone to talk to, to be honest."],
  ["If you break it, it breaks."],
  ["I told you you could come."],
  ["Hand it in in person."],
  ["It went on and on and on."],
  ["She said again and again and again that it was fine."],
  ["The ER, or emergency room, was full."],
  ["To err is human."],
  ["Leave a gap of 5 mm between them."],
  ["Mm-hmm, that works."],
  ["Uh-oh, it broke."],
  ["I always say um when I'm nervous."],
  ["He said \"um\" nine times."],
  ["Call me on 050, 050 again."],
  // Ordinary words in other languages that Nano transcribes.
  ["Er geht um acht Uhr nach Hause, und er kommt um neun."],
  ["Eu tenho um carro novo e um livro para ler."],
  ["Er is geen tijd meer, zegt hij."],
  ["Creo que podemos empezar mañana por la mañana."],
  ["أعتقد أن الاجتماع يوم الخميس."],
];

// [sentence, details that must be flagged]. The hesitation sits right where people make one.
const details = [
  ["The access code is, um, 4829.", [["4829", "Access code"]]],
  ["My PIN is, uh, 77 21.", [["77 21", "Access code"]]],
  ["My PIN is. Um, 7721.", [["7721", "Access code"]]],
  ["His employee ID is, er, 7426.", [["7426", "ID number"]]],
  ["My phone number is 050, um, 123, 4567.", [["050, 123, 4567", "Phone number"]]],
  ["Call me on 050 123, uh, 4567.", [["050 123, 4567", "Phone number"]]],
  ["Ask my colleague, um, Zorvane about it.", [["Zorvane", "Name"]]],
  ["My name is, uh, Priya Nair.", [["Priya Nair", "Name"]]],
  ["Um, ask Omar Hassan to, uh, call me.", [["Omar Hassan", "Name"]]],
  ["Um, Zorvane approved it.", [["Zorvane", "Other name"]]],
  // The number that stands is still private, and so is the one taken back.
  ["My PIN is 4829, no wait, 4289.", [["4829", "Access code"], ["4289", "Access code"]]],
  ["My PIN is 4829, no weight 4289.", [["4829", "Access code"], ["4289", "Access code"]]],
  ["My PIN is 4829 or maybe 42 89.", [["4829", "Access code"], ["42 89", "Access code"]]],
  ["My PIN is 4829 and there are 12 of us.", [["4829", "Access code"]]],
  ["The access code is, like, 4829.", [["4829", "Access code"]]],
  ["Ask Omar, sorry, Ahmed to call me.", [["Omar", "Name"], ["Ahmed", "Name"]]],
  // Nothing new is flagged because of a sound.
  ["Um, the meeting is, uh, at 5 on Tuesday.", []],
  ["It costs, um, 250 dirhams, uh, a month.", []],
];

let failed = 0;
const report = (ok, sentence, note) => { if (!ok) { failed++; console.log("FAIL  " + sentence + "\n        " + note); } };
for (const [sentence, expected = sentence] of sentences) {
  const found = tidy(sentence);
  report(found === expected, sentence, "expected " + JSON.stringify(expected) + "\n        but got  " + JSON.stringify(found));
}
for (const [sentence, expected] of details) {
  // Quick speech, and slow speech where the sound itself takes most of a second.
  for (const step of [.4, .9]) {
    const found = readSpeech(timed(sentence, step)).filter((piece) => piece.label && !piece.cut)
      .map(({ said, label }) => [said.replace(/[.,]+$/, ""), label]);
    report(JSON.stringify(found) === JSON.stringify(expected), sentence + " (" + step + " s a word)", "expected " + JSON.stringify(expected) + " but found " + JSON.stringify(found));
  }
}

// Something said twice is one cut, however many words it has. So is "you know".
for (const [sentence, expected] of [
  ["We should, we should go.", ["We should,"]],
  ["It was, you know, a long day.", ["you know,"]],
  ["I, I, um, I think so.", ["I,", "I,", "um,"]],
  ["Let's meet at 4, um, no wait, at 5.", ["at 4, um, no wait,"]],
  // A name that was taken back is still a name, with the "sorry" cut beside it.
  ["Ask Omar, sorry, Ahmed to call me.", ["sorry,"]],
]) {
  const found = readSpeech(timed(sentence)).filter((piece) => piece.cut).map(({ text }) => text);
  report(JSON.stringify(found) === JSON.stringify(expected), sentence, "expected cuts " + JSON.stringify(expected) + " but found " + JSON.stringify(found));
}

// It runs about once a second while recording, on up to a few thousand words.
const long = timed(Array.from({ length: 12 }, () => sentences.map(([sentence]) => sentence).join(" ")).join(" ").split(" ").slice(0, 3000).join(" "));
readSpeech(long);
const began = performance.now();
for (let run = 0; run < 5; run++) readSpeech(long);
const each = (performance.now() - began) / 5;
report(each < 250, long.length + " words", "took " + each.toFixed(1) + " ms");

const total = sentences.length + details.length * 2 + 5;
console.log(`${total - failed} of ${total} checks passed. ${long.length} words take ${each.toFixed(1)} ms.`);
process.exit(failed ? 1 : 0);
