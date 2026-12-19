// Checks the browser editor's detail suggestions on short English sentences.
// Run from the repository root: node evaluation/check_names.mjs
import { findDetailSuggestions } from "../docs/details.js";

// [sentence, details that should be suggested, in order]
const cases = [
  // The sentence that was missed in the 30-second browser release.
  ["And I have this colleague whose name is Ahmed. So I want to see how it works.", ["Ahmed"]],
  ["Draft a short, polite email to my colleague Omar Hassan.", ["Omar Hassan"]],
  ["Copy in Dr. Sarah Khan from the data office and say he can call me on 050-123-4567.", ["Sarah Khan", "050-123-4567"]],
  ["His employee ID is 7426, and his phone number is 050-123-4567.", ["7426", "050-123-4567"]],
  ["You can ring me on 0501234567 after four.", ["0501234567"]],
  ["Sure, it's Fatima Ali, and my account number is 5521-8890.", ["Fatima Ali", "5521-8890"]],
  ["Ahmed Ibrahim, student ID 2023-1547, please see me after class about your grade appeal.", ["Ahmed Ibrahim", "2023-1547"]],
  ["Thanks for calling support. Can I take your name and account number?", []],
  ["Right, let's open Chapter 4.", []],
  ["I spoke with Ahmed yesterday about the audit.", ["Ahmed"]],
  ["Can you ask Sara to review the draft?", ["Sara"]],
  ["Please email Dr. Khalid Al Mansoori before Sunday.", ["Khalid Al Mansoori"]],
  ["Fatima's request was approved last week.", ["Fatima's"]],
  ["Our manager, Priya Nair, signed the form.", ["Priya Nair"]],
  ["I have a student called Yousef who missed the exam.", ["Yousef"]],
  ["The email came from Daniel Reyes in procurement.", ["Daniel Reyes"]],
  ["Tell Mr. Brown the meeting moved to Monday.", ["Brown"]],
  ["my name is ahmed and i work in finance", ["ahmed"]],
  ["Omar approved it. Then Omar asked for a copy.", ["Omar", "Omar"]],
  ["Omar Hassan approved it. Later Hassan asked for a copy.", ["Omar Hassan", "Hassan"]],
  ["I met Mohammed bin Rashid Al Nuaimi at the workshop.", ["Mohammed bin Rashid Al Nuaimi"]],
  ["My access code is 4829.", ["4829"]],
  ["You can reach me at sara.k@example.com.", ["sara.k@example.com"]],
  // Sentences with nothing personal should stay clean.
  ["Can you explain our data sharing policy in simple words?", []],
  ["Format this as three bullet points for the team on Monday.", []],
  ["I work at Mohamed bin Zayed University in Abu Dhabi.", []],
  ["We use Microsoft Teams and Excel for the weekly report.", []],
  ["Please call HR and ask Finance about the budget.", []],
  ["The committee will mark the policy as approved in March.", []],
  ["He said the dean will review it in English and Arabic.", []],
  ["We drove along Sheikh Zayed Road to Burj Khalifa.", []],
  ["I got a message from Human Resources about leave.", []],
];

let failed = 0;
for (const [sentence, expected] of cases) {
  const words = sentence.split(" ").map((word, index) => ({ word, start: index * .4, end: index * .4 + .35 }));
  const found = findDetailSuggestions(words).map((item) => item.text);
  const ok = JSON.stringify(found) === JSON.stringify(expected);
  if (!ok) failed++;
  console.log((ok ? "PASS  " : "FAIL  ") + sentence + (ok ? "" : "\n        expected " + JSON.stringify(expected) + " but found " + JSON.stringify(found)));
}
console.log(`\n${cases.length - failed} of ${cases.length} sentences matched.`);
process.exit(failed ? 1 : 0);
