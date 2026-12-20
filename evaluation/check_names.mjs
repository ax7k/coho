// Checks the browser editor's detail suggestions on short English sentences.
// Run from the repository root: node evaluation/check_names.mjs
import { readFileSync } from "node:fs";
import { findDetailSuggestions } from "../docs/details.js";
import { createAliases } from "../docs/audio.js";

// [sentence, details that should be suggested, in order]
// A detail is its text, or [text, label] where the label matters. Each rule has sentences it must catch
// and near misses it must leave alone.
const cases = [
  // The sentence that was missed in the 30-second browser release.
  ["And I have this colleague whose name is Ahmed. So I want to see how it works.", ["Ahmed"]],
  ["Draft a short, polite email to my colleague Omar Hassan.", ["Omar Hassan"]],
  ["Copy in Dr. Sarah Khan from the data office and say he can call me on 050-123-4567.", ["Sarah Khan", "050-123-4567"]],
  ["His employee ID is 7426, and his phone number is 050-123-4567.", [["7426", "ID number"], ["050-123-4567", "Phone number"]]],
  ["You can ring me on 0501234567 after four.", ["0501234567"]],
  ["It's Fatima Ali, and the number is 050-765-4321.", [["Fatima Ali", "Name"], ["050-765-4321", "Phone number"]]],
  ["My account number is 5521-8890 and my student ID is 2023-1547.", [["5521-8890", "Account number"], ["2023-1547", "ID number"]]],
  // Swear words, including ones a transcriber has already masked.
  ["Honestly, the first version was shit.", [["shit", "Profanity"]]],
  ["We spent six months on a damn feature nobody asked for, and the onboarding was complete crap.", ["damn", "crap"]],
  ["That was a f***ing mess and he knows it.", ["f***ing"]],
  ["Thanks for calling. Before I open your account, can I confirm your full name and the phone number on file?", []],
  ["I can see the double charge from Monday. I've refunded it, and it will reach you within three days.", []],
  ["Please assess the class and pass the assignment to the assistant.", []],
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
  ["My access code is 4829.", [["4829", "Access code"]]],
  ["You can reach me at sara.k@example.com.", [["sara.k@example.com", "Email address"]]],
  ["My email is test.user@example.com. Later I will send the file.", ["test.user@example.com"]],
  // Sentences with nothing personal should stay clean.
  ["Can you explain our data sharing policy in simple words?", []],
  ["Format this as three bullet points for the team on Monday.", []],
  ["We use Microsoft Teams and Excel for the weekly report.", []],
  ["Please call HR and ask Finance about the budget.", []],
  ["The committee will mark the policy as approved in March.", []],
  ["He said the dean will review it in English and Arabic.", []],
  ["I got a message from Human Resources about leave.", []],
  // A place or an organisation is a detail too. These two were left alone before places were flagged.
  ["I work at Mohamed bin Zayed University in Abu Dhabi.", [["Mohamed bin Zayed University", "Other name"], ["Abu Dhabi", "Other name"]]],
  ["We drove along Sheikh Zayed Road to Burj Khalifa.", [["Sheikh Zayed Road", "Address"], ["Burj Khalifa", "Other name"]]],

  // Names with no cue word: the capital letter in the middle of a sentence is the evidence.
  ["Yesterday Zorvane signed the form.", [["Zorvane", "Other name"]]],
  ["The report went to Thandiwe and then to Omar.", [["Thandiwe", "Other name"], ["Omar", "Name"]]],
  ["I invited Sara, Kwabena and Thandiwe.", [["Sara", "Name"], ["Kwabena", "Name"], ["Thandiwe", "Name"]]],
  ["We hired Zorvane Maltek in March.", [["Zorvane Maltek", "Name"]]],
  ["Zorvane signed the form yesterday.", ["Zorvane"]],
  ["Zorvane Maltek approved it. Then Zorvane asked for a copy.", [["Zorvane Maltek", "Name"], ["Zorvane", "Name"]]],
  ["I'm Zorvane and I work in finance.", [["Zorvane", "Name"]]],
  ["Thanks, Zorvane.", [["Zorvane", "Name"]]],
  ["Give it to Mr Okonkwo-Reyes or Ms. Tanaka.", ["Okonkwo-Reyes", "Tanaka"]],
  ["I met John F. Kennedy once.", [["John F. Kennedy", "Name"]]],
  ["J. K. Rowling wrote it.", ["J. K. Rowling"]],
  ["We met de Souza and van der Berg.", ["de Souza", "van der Berg"]],
  ["Talk to al-Mansoori about it.", ["al-Mansoori"]],
  ["Omar's laptop and Zorvane's phone are missing.", ["Omar's", "Zorvane's"]],
  ["OMAR sent the file to ADNOC.", [["OMAR", "Name"], ["ADNOC", "Other name"]]],
  // Names that are also everyday words need a sign at the start of a sentence, and none in the middle of one.
  ["Mark Johnson approved it. Mark needs the file.", ["Mark Johnson", "Mark"]],
  ["Will said he would send it.", [["Will", "Name"]]],
  ["I saw Grace yesterday.", [["Grace", "Name"]]],
  ["Ask Will to call me.", ["Will"]],
  ["Dr. May will see you.", ["May"]],
  ["Hi, this is Jordan Ellis from Human Resources.", [["Jordan Ellis", "Name"]]],
  ["Mark the file as done.", []],
  ["Will you send it today?", []],
  ["May was a busy month.", []],
  ["Hope is not a plan. Grant applications close in June.", []],
  // An ordinary word at the start of a sentence, after a colon or inside a quotation is not a name.
  ["Customers love the new feature. Meetings are too long. Nobody asked for that.", []],
  ["Honestly, I think we should wait. Basically, it works. Onboarding was hard.", []],
  ["Um, yeah, so basically we shipped it on Friday.", []],
  ["He said: Please wait here.", []],
  ["She said, \"Thanks for the help.\"", []],
  ["I told him I'd call on Monday. I've sent it. I'm sure.", []],
  ["Engineering wants more time. Design is ready. Legal has concerns.", []],
  ["Good morning, everyone. Happy New Year.", []],
  ["Step one, open the app. Chapter three covers testing. Option B costs less.", []],
  ["We spoke in French and Arabic with the Canadian team in March.", []],
  // Places, organisations and products.
  ["I live in Toronto near Kensington Market.", [["Toronto", "Other name"], ["Kensington Market", "Other name"]]],
  ["I flew to New York and then New Zealand.", ["New York"]],
  ["The University of Sharjah is close to Sharjah Airport.", ["University of Sharjah", "Sharjah Airport"]],
  ["We stayed at Hotel Zorvane in Lisbon.", ["Hotel Zorvane", "Lisbon"]],
  ["Project Falcon is delayed.", ["Falcon"]],
  ["I bank with HSBC.", [["HSBC", "Other name"]]],
  ["I work at Cohere in the London office with Wojciech and Thandiwe.", [["Cohere", "Other name"], ["London", "Other name"], ["Wojciech", "Name"], ["Thandiwe", "Name"]]],
  ["Call Dr. Müller at the Charité in Berlin, extension 4417.", [["Müller", "Name"], ["Charité", "Other name"], ["Berlin", "Other name"], ["4417", "Phone number"]]],
  // A country or a well-known company is private after "I live in" or "I work at", and not otherwise.
  ["I live in Canada.", ["Canada"]],
  ["I'm from Pakistan and she is from the United States.", ["Pakistan", "United States"]],
  ["She works at Google.", ["Google"]],
  ["We use Google Drive and ship to Canada and India.", []],
  ["I work at the Ministry of Education.", [["Ministry of Education", "Other name"]]],
  ["The Ministry of Education sent a letter.", []],
  // Capitals that belong to ordinary vocabulary: numbered things, holidays, job titles, subjects and products.
  ["We board at Gate 12 from Terminal B after Black Friday and Labor Day.", []],
  ["Our Product Manager and the Head of People and Culture met the Vice President of Sales.", []],
  ["I studied Computer Science and got a Bachelor of Science in Economics.", []],
  ["Hi, I'm testing Hushere with Cohere Transcribe 2 Nano on WebGPU in Edge.", []],
  ["In Q3 we grew 20% and the H1B and COVID-19 rules changed for the 401K.", []],
  ["The RTX 4060 laptop has 16GB of RAM and a 1000MB drive.", []],
  ["Bill 23 passed and Route 66 is closed.", []],
  // A surname that is also an everyday word is still a name in the middle of a sentence.
  ["Talk to Ward about Booth and ask Banks to call Rivers.", ["Ward", "Booth", "Banks", "Rivers"]],
  ["I met Bill and Mark at the Hilton with Dr. Page.", [["Bill", "Name"], ["Mark", "Name"], ["Hilton", "Other name"], ["Page", "Name"]]],

  // Numbers with no cue: five or more digits in any grouping.
  ["You can get me on 050 123 4567 after four.", [["050 123 4567", "Phone number"]]],
  ["Try +971 50 123 4567 or (202) 555-0147.", ["+971 50 123 4567", "(202) 555-0147"]],
  ["The card is 4111 1111 1111 1111 and it expires 08/27.", [["4111 1111 1111 1111", "Account number"], ["08/27", "Date"]]],
  ["The order was 48213 and the ticket is 9917342.", [["48213", "Number"], ["9917342", "Number"]]],
  ["Call 0 5 0 1 2 3 4 5 6 7 now.", ["0 5 0 1 2 3 4 5 6 7"]],
  ["Send it to IBAN GB29 NWBK 6016 1331 9268 19 please.", [["GB29 NWBK 6016 1331 9268 19", "Account number"]]],
  ["My passport is N1234567 and the booking reference is X7K9Q2.", [["N1234567", "ID number"], ["X7K9Q2", "ID number"]]],
  ["The tracking number is 1Z999AA10123456784.", ["1Z999AA10123456784"]],
  ["My salary is 185000 and my employee number is 00417.", [["185000", "Number"], ["00417", "ID number"]]],
  ["My social security number is 123-45-6789.", ["123-45-6789"]],
  ["Her NHS number is 943 476 5919 and her National Insurance number is QQ 12 34 56 C.", [["943 476 5919", "ID number"], ["QQ 12 34 56 C", "ID number"]]],
  ["His number plate is LB07 SEO and the VIN is 1HGCM82633A004352.", [["LB07 SEO", "ID number"], ["1HGCM82633A004352", "ID number"]]],
  ["I owe Kwabena 500 dollars, his IBAN is AE07 0331 2345 6789 0123 456.", [["Kwabena", "Other name"], ["AE07 0331 2345 6789 0123 456", "Account number"]]],
  ["The meeting ID is 843 2291 0074 and the passcode is 739155.", [["843 2291 0074", "ID number"], ["739155", "Access code"]]],
  // Money is private when it is someone's own.
  ["My salary is 18,500 a month and the rent is two thousand.", [["18,500", "Number"], ["two thousand", "Number"]]],
  ["The ticket price is 18,500 and the fee is two thousand.", []],
  // Years, counts, times, prices, percentages and measures are not private.
  ["We met in 2024 and again in 2025.", []],
  ["It costs $20 or 20 dollars, about 15 percent more.", []],
  ["See you at 5 pm or 10:30 tomorrow.", []],
  ["Over 100000 people watched and 250000 downloads followed.", []],
  ["The budget is AED 125000 this year.", []],
  ["From 2019 to 2023, then 2023-2024.", []],
  ["On June 5 2024 we shipped version 10.0.19045.", []],
  ["The rate is 12.5 and the ratio is 3.14159.", []],
  ["We have 3 options, 12 people and 450 rows.", []],
  ["We had 100, 200, 300 users and scores of 10, 20, 30, 40.", []],
  ["The error code 404 and area code 212 are public. The dress code is casual.", []],
  // Digits spoken as words: four or more make a number.
  ["The number is zero five zero, one two three, four five six seven.", [["zero five zero, one two three, four five six seven", "Phone number"]]],
  ["It's double four seven nine one two.", [["double four seven nine one two", "Number"]]],
  ["My pin is four eight two nine.", [["four eight two nine", "Access code"]]],
  ["Reach me on plus nine seven one five zero one two three four five six seven.", [["plus nine seven one five zero one two three four five six seven", "Phone number"]]],
  ["Testing, one, two, three, four, five.", []],
  ["Ten nine eight seven six five four three two one.", []],
  ["I called twenty twenty four a good year.", []],
  // A short number counts when a cue says what it is.
  ["Extension 204 please.", [["204", "Phone number"]]],
  ["I'm in flat 4B, room 12.", [["4B", "Address"], ["12", "Address"]]],
  ["The code is 4829. Yes, 4829 again.", [["4829", "Access code"], ["4829", "Access code"]]],
  ["The wifi password is tiger one two three.", [["tiger one two three", "Access code"]]],
  ["My password is not working.", []],
  ["The plate was ABC 1234.", [["ABC 1234", "ID number"]]],
  ["His licence plate is KA 01 AB 1234.", ["KA 01 AB 1234"]],
  ["I saw the car XKR 4821 outside.", [["XKR 4821", "ID number"]]],

  // The draft is checked while someone is still speaking. A number that a cue announced is flagged before it is complete.
  ["My phone number is 050", [["050", "Phone number"]]],
  ["My phone number is 050 and that is all.", []],
  ["Call me on 05", [["05", "Phone number"]]],
  ["Call me at 5.", []],

  // Addresses.
  ["I live at 12 Baker Street, London.", [["12 Baker Street", "Address"], ["London", "Other name"]]],
  ["Deliver to 221B Baker Street.", ["221B Baker Street"]],
  ["We are at 45 Al Wasl Road in Jumeirah.", [["45 Al Wasl Road", "Address"], ["Jumeirah", "Other name"]]],
  ["Send it to P.O. Box 1234, Dubai.", [["P.O. Box 1234", "Address"], ["Dubai", "Other name"]]],
  ["My zip code is 90210 and my postcode is M5V 2T6.", [["90210", "Address"], ["M5V 2T6", "Address"]]],
  ["Our office is on King Street.", [["King Street", "Address"]]],
  ["It is 100 King Street West, Toronto, Ontario, M5X 1A9.", [["100 King Street West", "Address"], ["Toronto", "Other name"], ["Ontario", "Other name"], ["M5X 1A9", "Address"]]],
  ["The site is at 25.2048, 55.2708 on the map.", [["25.2048, 55.2708", "Address"]]],
  ["In 2019 the main road was closed for 5 minutes.", []],
  ["Flight EK203 leaves from Gate B12 at 14:35.", []],
  // Dates beside a cue, and any date written in full figures.
  ["I was born on the 5th of March 1990.", [["the 5th of March 1990", "Date"]]],
  ["My date of birth is 12/05/1990.", [["12/05/1990", "Date"]]],
  ["My birthday is March 5th.", ["March 5th"]],
  ["She was born in 1987.", [["1987", "Date"]]],
  ["The patient, Bartholomew Quince, was admitted on March 3rd, 2021.", [["Bartholomew Quince", "Name"], ["March 3rd, 2021", "Date"]]],
  ["We launch on March 5th and review it next Friday.", []],
  // Links, handles and network addresses.
  ["Visit www.zorvane.com or zorvane.io/docs for more.", [["www.zorvane.com", "Web address"], ["zorvane.io/docs", "Web address"]]],
  ["My site is zorvane dot com.", [["zorvane dot com", "Web address"]]],
  ["Find me on Instagram at zorvane99 or @zorvane_m.", ["zorvane99", "@zorvane_m"]],
  ["My username is zmaltek42.", [["zmaltek42", "Web address"]]],
  ["Ping me at zorvane underscore m on Telegram.", [["zorvane underscore m", "Web address"]]],
  ["Find me at the cafe and message me at noon.", []],
  ["Her Skype is live:.cid.3f2a1b9c8d7e6f50.", [["live:.cid.3f2a1b9c8d7e6f50", "Web address"]]],
  ["The server is 192.168.1.20.", [["192.168.1.20", "Web address"]]],
  ["My MAC address is 00:1A:2B:3C:4D:5E.", [["00:1A:2B:3C:4D:5E", "ID number"]]],
  ["We use node.js and e.g. next.js at 5 p.m. today.", []],
  ["My login is failing since the dot com era.", []],
  // Email addresses said aloud.
  ["My email is omar underscore h at gmail dot com.", [["omar underscore h at gmail dot com", "Email address"]]],
  ["Write to zorvane dot maltek at example dot com.", [["zorvane dot maltek at example dot com", "Email address"]]],
  ["Look at example dot com for details.", [["example dot com", "Web address"]]],
  ["You can find the repo at github dot com slash zorvane slash hushere.", [["github dot com slash zorvane slash hushere", "Web address"]]],
  ["Hi, I'm Nick from Cohere, and my email is nick at cohere dot com.", [["Nick", "Name"], ["nick at cohere dot com", "Email address"]]],

  // Evasion and messiness: lower case after a cue, spelling out, repeats and swear words beside names.
  ["ask nokuthula to call me", [["nokuthula", "Name"]]],
  ["my colleague nokuthula said hi", ["nokuthula"]],
  ["dr zorvane will see you now", ["zorvane"]],
  ["My friend zorvane is here.", [["zorvane", "Name"]]],
  ["My husband snores loudly and the manager called yesterday.", []],
  ["That's Z-O-R-V-A-N-E.", [["Z-O-R-V-A-N-E", "Other name"]]],
  ["My name is Sarah. S-A-R-A-H.", [["Sarah", "Name"], ["S-A-R-A-H", "Name"]]],
  ["My daughter Anwen was born on 3 July 2015 at St. Mary's Hospital.", [["Anwen", "Name"], ["3 July 2015", "Date"], ["St. Mary's Hospital", "Other name"]]],
  ["Send the contract to Okafor and Partners at 14 Maple Avenue, Suite 300.", [["Okafor", "Other name"], ["14 Maple Avenue", "Address"], ["300", "Address"]]],
  ["It is spelled Z O R V A N E.", ["Z O R V A N E"]],
  ["We work in the U.S.A. and the U K.", []],
  ["I flew to Zorvania. Flights to zorvania are cheap.", ["Zorvania", "zorvania"]],
  ["Dick Johnson is a prick.", [["Dick", "Profanity"], ["Johnson", "Other name"], ["prick", "Profanity"]]],

  // Whole transcripts from Nano, as saved while the page was built.
  ["Can you help me check our sick leave policy? My colleague, whose name is Omar, started work from home at 9. His employee ID is 7426. He signed off at noon and got a sick note for the rest of the day. Should I log a full day of sick leave or just the hours he missed?", ["Omar", "7426"]],
  ["Hi, this is Jordan Ellis from Human Resources. Under our confidentiality policy, only the hiring team can access candidate files. The temporary access code is 4829. If you receive a file by mistake, call me at 202-555-0147. Please don't forward it.", ["Jordan Ellis", "4829", "202-555-0147"]],
  ["Hey, this is Maya Collins. I'm calling about my delivery. My phone number is 202-555-0147. The access code is 4829. Could you leave the package at reception before 5? Thanks so much.", ["Maya Collins", "202-555-0147", "4829"]],
];

const timed = (sentence) => sentence.split(" ").map((word, index) => ({ word, start: index * .4, end: index * .4 + .35 }));
const labels = new Set();
let failed = 0;
for (const [sentence, expected] of cases) {
  const found = findDetailSuggestions(timed(sentence));
  for (const item of found) labels.add(item.label);
  const ok = found.length === expected.length && expected.every((detail, index) => (Array.isArray(detail)
    ? found[index].text === detail[0] && found[index].label === detail[1] : found[index].text === detail));
  if (!ok) failed++;
  console.log((ok ? "PASS  " : "FAIL  ") + sentence + (ok ? "" : "\n        expected " + JSON.stringify(expected)
    + " but found " + JSON.stringify(found.map((item) => [item.text, item.label]))));
}
console.log(`\n${cases.length - failed} of ${cases.length} sentences matched.`);

// Every label must have a spoken and written alias, or the page would show a blank where the detail was.
const clips = JSON.parse(readFileSync(new URL("../docs/aliases.json", import.meta.url)));
const aliasFor = createAliases();
const unvoiced = [...labels].filter((label) => {
  const alias = aliasFor({ label, text: "sample" });
  return alias !== "bleep" && !(alias.split(" ")[0] in clips && /^[A-Z]+$/.test(alias.split(" ")[1]));
});
console.log(`${labels.size - unvoiced.length} of ${labels.size} labels have an alias: ${[...labels].sort().join(", ")}.`);
if (unvoiced.length) console.log("FAIL  no alias for " + unvoiced.join(", "));

// The detector runs about once a second while recording, on up to a few thousand words.
const long = timed(Array.from({ length: 40 }, () => cases.map(([sentence]) => sentence).join(" ")).join(" ").split(" ").slice(0, 3000).join(" "));
findDetailSuggestions(long);
const began = performance.now();
for (let run = 0; run < 5; run++) findDetailSuggestions(long);
const each = (performance.now() - began) / 5;
console.log(`${long.length} words take ${each.toFixed(1)} ms.`);
if (each > 250) console.log("FAIL  too slow for a live transcript");
process.exit(failed || unvoiced.length || each > 250 ? 1 : 0);
