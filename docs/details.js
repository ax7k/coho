const NUMBER_WORDS = new Set([
  "zero", "oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen",
  "eighteen", "nineteen", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
  "صفر", "واحد", "واحدة", "اثنان", "اثنين", "اثنتان", "اثنتين", "ثلاثة", "ثلاث", "اربعة",
  "اربع", "خمسة", "خمس", "ستة", "ست", "سبعة", "سبع", "ثمانية", "ثمان",
  "تسعة", "تسع", "عشرة", "عشر", "عشرون", "ثلاثون", "اربعون", "خمسون",
  "ستون", "سبعون", "ثمانون", "تسعون",
]);

// Common given names. Words that are also everyday English (will, mark, may, dean, said) are left out
// so plain sentences are not flagged. The cue rules in findNames still catch those names in context.
const GIVEN = new Set(`ahmed ahmad mohamed mohammed mohammad muhammad mohamad mahmoud mahmood mustafa mostafa omar umar
othman osman ali hassan hasan hussein hussain husain khalid khaled abdullah abdulla abdulaziz abdulrahman abdelrahman abdul
ibrahim ismail yousef yusuf youssef yousif yaqoub hamad hamed hamid hamza hani hadi hazem hisham faisal faysal fahad fahd
saeed saud sultan salem salim saleh salman sami samir tariq tarek talal waleed walid yasser yasir zayed zaid ziad nasser
nasir nabil nader naser majid majed mansour mansoor marwan mazen rashid rashed rami ramy rayan karim kareem jamal jaber
jassim bilal bassam anas amir ameer amr adel adil adnan ayman aymen essa issa eissa imran irfan khalifa mubarak obaid saif
suhail sohail tamer wael yahya younes younis zakaria fatima fatma fatimah aisha aysha ayesha maryam mariam noura nora noor
nour huda hind hessa hamda latifa layla leila laila lina lama lamia maha mona muna reem rima rana rania raghad sara sarah
salma samira sana shamma amal amina amna asma aya dana dina eman iman farah ghada hala hana hanan haya heba hiba jawaher
khadija khawla lubna maitha mahra meera mira nada nadia najla nawal rawan ruba sahar salama shahd suha wafa yasmin yasmine
yasmeen zainab zeinab zahra zeina raj rahul rohit rohan ravi vijay vikram arjun anil amit ajay sanjay suresh ramesh rajesh
mahesh dinesh ganesh deepak ashok arun karthik naveen nikhil pradeep prakash sachin sandeep sunil varun vivek priya pooja
neha anjali divya kavita lakshmi meena nisha rekha shreya sneha sunita swati aditi ananya ishaan aarav kabir farhan faizan
usman asad arslan junaid kashif nadeem naveed rizwan saad shahid tahir waqas zeeshan zubair hira maham mehwish sadia sidra
zara james john robert michael david william richard joseph thomas charles christopher daniel matthew anthony stephen steven
andrew joshua kevin brian george edward ronald timothy jason jeffrey ryan jacob nicholas eric jonathan justin scott brandon
benjamin samuel gregory alexander patrick jack dennis tyler aaron jose adam henry nathan douglas zachary peter kyle walter
ethan jeremy keith roger noah gerald carl sean arthur lawrence jesse dylan bryan joe bruce albert gabriel logan alan juan
wayne roy ralph vincent russell elijah louis philip liam oliver lucas mary patricia jennifer linda elizabeth barbara susan
jessica karen nancy lisa betty margaret sandra ashley kimberly emily donna michelle amanda melissa deborah stephanie rebecca
sharon laura cynthia kathleen amy angela anna brenda pamela emma nicole helen samantha katherine christine rachel carolyn
janet catherine maria heather diane ruth julie olivia joyce victoria kelly lauren christina joan evelyn judith megan andrea
hannah jacqueline martha gloria teresa ann kathryn janice jean abigail alice julia judy sophia isabella mia charlotte amelia
ella chloe mike steve dave tom tim jim bob sam ben dan alex chris matt tony andy kate katie jen jenny liz meg tina`.split(/\s+/));
const NAME_TITLES = new Set(["mr", "mrs", "ms", "miss", "mister", "dr", "doctor", "prof", "professor", "eng", "sheikh", "sheikha", "sir", "madam"]);
const NAME_ROLES = new Set(`colleague coworker co-worker teammate employee manager boss supervisor director friend student
client customer patient intern assistant brother sister wife husband son daughter cousin uncle aunt neighbor neighbour
landlord tenant teacher lecturer instructor analyst engineer officer applicant candidate contact`.split(/\s+/));
const NAME_VERBS = new Set(`ask asked tell told met meet email emailed message messaged text texted thank thanked cc call called
contact contacted remind reminded inform informed notify notified invite invited`.split(/\s+/));
const NAME_PARTICLES = new Set(["al", "el", "bin", "ibn", "bint", "abu", "abd", "van", "von", "de", "del", "da", "di", "la", "le"]);
// A capitalised word next to one of these is a place or an organisation, not a person.
const ORG_WORDS = new Set(`university college school hospital clinic street road avenue bridge company department committee
office ministry bank mall airport mosque center centre institute foundation academy tower towers group council authority
team policy award prize stadium park city island`.split(/\s+/));
// Capitalised words that are not personal names.
const NOT_NAMES = new Set([...ORG_WORDS, ...`i monday tuesday wednesday thursday friday saturday sunday january february march
april may june july august september october november december english arabic french urdu hindi spanish german chinese
hr it ai id finance legal admin procurement marketing sales support security compliance audit operations management
microsoft google apple amazon openai anthropic cohere chatgpt claude gemini copilot excel word powerpoint outlook teams
sharepoint onedrive slack zoom whatsapp linkedin github python windows android iphone dubai abu dhabi sharjah ajman uae
emirates saudi arabia riyadh qatar doha kuwait bahrain oman egypt cairo india pakistan uk usa america london paris europe
asia africa canada china japan new york united states kingdom burj ramadan eid christmas god inshallah ok okay yes no
human resources data governance information technology student affairs academic quality assurance customer service
the this that these those he she we they it you my our his her their your and but or so if when then also please thanks
hello hi dear regards can could should would will what which who how why where is are was were do does did have has had`.split(/\s+/)]);

// English swear words to bleep. Words with an everyday meaning (hell, bloody, cock) are left out.
const PROFANITY = new Set(`fuck fucks fucked fucking fucker fuckers motherfucker motherfucking shit shits shitty shitting
bullshit horseshit crap crappy bullcrap damn damned dammit goddamn goddamned bitch bitches bitching bastard bastards
ass asses asshole assholes arse arsehole arseholes jackass dumbass piss pissed pissing dick dicks dickhead prick pricks
bollocks wanker wankers twat twats cunt cunts slut sluts whore whores douche douchebag wtf`.split(/\s+/));

const bare = (word) => word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "").replace(/['’]s$/, "");
const endsClause = (word) => /[.,!?;:،؛؟]["')\]]*$/.test(word);

// Returns [startIndex, endIndex] word ranges that look like personal names.
function findNames(words) {
  const key = words.map(({ word }) => bare(word).toLowerCase());
  // Capitalised, more than one letter and not an acronym such as HR or ID.
  const cap = words.map(({ word }) => /^\p{Lu}[\p{L}’'-]*\p{Ll}[\p{L}’'-]*$/u.test(bare(word)));
  const candidate = (i) => i < words.length && cap[i] && !NOT_NAMES.has(key[i]) && !NAME_TITLES.has(key[i]);
  const joined = (i) => i >= 0 && i + 1 < words.length && !endsClause(words[i].word) && samePassage(words, i, i + 1);
  const spans = [];
  for (let i = 0; i < words.length; i++) {
    const before = i > 0 && samePassage(words, i - 1, i) ? key[i - 1] : "";
    const direct = i > 0 && !endsClause(words[i - 1].word);
    const afterRole = NAME_ROLES.has(before) && !/[.!?;:؛؟]["')\]]*$/.test(words[i - 1].word);
    const named = (before === "named" || before === "called") && direct && NAME_ROLES.has(key[i - 2]);
    const listed = GIVEN.has(key[i]) && (cap[i] || key[i].length > 3);
    const cued = candidate(i) && (NAME_TITLES.has(before) || afterRole || named
      || (NAME_VERBS.has(before) && direct)
      || ((before === "with" || before === "from") && direct && joined(i) && candidate(i + 1)));
    if (!listed && !cued) continue;
    let end = i;
    while (end - i < 5 && joined(end)) {
      if (candidate(end + 1) || (listed && !cap[i] && GIVEN.has(key[end + 1]))) end++;
      else if (NAME_PARTICLES.has(key[end + 1]) && joined(end + 1) && candidate(end + 2)) end += 2;
      else break;
    }
    const next = joined(end) ? key[end + 1] : "";
    if (ORG_WORDS.has(next) || before === "burj") { i = end; continue; }
    spans.push([i, end]);
    i = end;
  }
  return spans;
}

export function normalizeDigits(text) {
  return text.replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) - (digit <= "٩" ? 0x660 : 0x6f0)));
}

function normalizeTerm(text) {
  return normalizeDigits(text).normalize("NFKD").toLowerCase().replace(/[\p{M}\p{Cf}ـ]/gu, "")
    .replace(/[ىی]/g, "ي").replace(/ک/g, "ك");
}

function terms(text) {
  return normalizeTerm(text).replace(/['’ʼ]/g, "").match(/[\p{L}\p{N}]+/gu) ?? [];
}

export function wordKey(text) {
  return terms(text).join("");
}

function transcriptTokens(words) {
  return words.flatMap(({ word }, wordIndex) => terms(word).map((term) => ({ term, wordIndex })));
}

function wordRange(words, startIndex, endIndex) {
  const end = Math.max(...words.slice(startIndex, endIndex + 1).map((word) => word.end));
  return { startIndex, endIndex, start: words[startIndex].start, end };
}

function samePassage(words, startIndex, endIndex, maxGap = .95) {
  for (let index = startIndex + 1; index <= endIndex; index++) {
    if (words[index].start - words[index - 1].end > maxGap) return false;
  }
  return true;
}

function matchTokens(words, tokens, needles) {
  if (!needles.length) return [];
  const numeric = needles.every((term) => /^\d+$/.test(term));
  const target = needles.join("");
  const results = new Map();
  for (let first = 0; first < tokens.length; first++) {
    let last = first;
    if (numeric) {
      let match = "";
      while (last < tokens.length && /^\d+$/.test(tokens[last].term) && match.length < target.length) {
        match += tokens[last++].term;
      }
      if (match !== target) continue;
      last--;
    } else {
      last = first + needles.length - 1;
      if (!needles.every((needle, offset) => tokens[first + offset]?.term === needle)) continue;
    }
    const startIndex = tokens[first].wordIndex;
    const endIndex = tokens[last].wordIndex;
    if (samePassage(words, startIndex, endIndex)) {
      results.set(startIndex + ":" + endIndex, wordRange(words, startIndex, endIndex));
    }
  }
  return [...results.values()];
}

export function findOccurrences(words, query) {
  return matchTokens(words, transcriptTokens(words), terms(query));
}

export function readPrivatePhrases(value) {
  const phrases = new Map();
  for (const line of value.split(/\r?\n/)) {
    const phrase = line.trim();
    if (!phrase) continue;
    if (phrase.length > 120) throw new Error("Keep each phrase at 120 characters or fewer.");
    const tokens = terms(phrase);
    if (!tokens.length) throw new Error("Each phrase needs a word or number.");
    const key = tokens.every((term) => /^\d+$/.test(term)) ? tokens.join("") : tokens.join(" ");
    if (!phrases.has(key)) phrases.set(key, phrase);
  }
  if (phrases.size > 30) throw new Error("Enter up to 30 different phrases.");
  return [...phrases.values()];
}

export function findPrivateMatches(words, phrases) {
  const tokens = transcriptTokens(words);
  const matches = new Map();
  let unmatched = 0;
  for (const phrase of phrases) {
    const occurrences = matchTokens(words, tokens, terms(phrase));
    if (!occurrences.length) unmatched++;
    for (const match of occurrences) matches.set(match.startIndex + ":" + match.endIndex, match);
  }
  return { matches: [...matches.values()].sort((a, b) => a.startIndex - b.startIndex || a.endIndex - b.endIndex), unmatched };
}

export function auditTranscript(words, originalWords, suggestions, spans, sampleRate, privatePhrases = []) {
  const phrases = new Set(privatePhrases);
  for (const { text, start, end } of suggestions) {
    if (spans.some(([first, last]) => start >= first / sampleRate && end <= last / sampleRate)) phrases.add(text);
  }
  for (const [first, last] of spans) {
    const inRange = originalWords.filter(({ start, end }) => (start + end) / 2 >= first / sampleRate
      && (start + end) / 2 < last / sampleRate);
    if (inRange.length > 0 && inRange.length <= 8) phrases.add(inRange.map(({ word }) => word).join(" "));
  }
  const repeats = new Set();
  for (const match of findPrivateMatches(words, phrases).matches) {
    for (let index = match.startIndex; index <= match.endIndex; index++) repeats.add(index);
  }
  const overlaps = new Set();
  words.forEach(({ start, end }, index) => {
    const position = (start + end) / 2;
    if (spans.some(([first, last]) => position >= first / sampleRate && position < last / sampleRate)) overlaps.add(index);
  });
  return { repeats, overlaps };
}

export function readWords(payload, duration) {
  if (!Array.isArray(payload?.words)) throw new Error("The local engine sent an invalid transcript.");
  return payload.words.flatMap((item) => {
    const word = typeof item?.word === "string" ? item.word.trim().replace(/\s+/g, " ") : "";
    if (!word || !Number.isFinite(item.start) || !Number.isFinite(item.end)) return [];
    const start = Math.max(0, item.start);
    const end = Math.min(duration, item.end);
    return end > start ? [{ word, start, end }] : [];
  }).sort((a, b) => a.start - b.start);
}

export function findDetailSuggestions(words) {
  function mapText(transform) {
    const offsets = [];
    const lengths = [];
    let text = "";
    for (const { word } of words) {
      if (offsets.length) text += " ";
      offsets.push(text.length);
      const part = transform(word);
      lengths.push(part.length);
      text += part;
    }
    return { text, offsets, lengths };
  }
  const raw = mapText((word) => word);
  const normalized = mapText(normalizeTerm);
  const results = [];
  function add(label, [from, to], projection = normalized) {
    const { offsets, lengths } = projection;
    const startIndex = offsets.findIndex((offset, index) => offset + lengths[index] > from);
    const endIndex = offsets.findLastIndex((offset) => offset < to);
    if (startIndex < 0 || endIndex < startIndex || !samePassage(words, startIndex, endIndex)) return;
    if (results.some((item) => startIndex <= item.endIndex && endIndex >= item.startIndex)) return;
    results.push({
      label,
      text: words.slice(startIndex, endIndex + 1).map(({ word }) => word).join(" ").replace(/[.،,؛;!?؟]+$/, ""),
      ...wordRange(words, startIndex, endIndex),
    });
  }

  function detect(label, regex, group = 0, projection = normalized) {
    for (const match of projection.text.matchAll(regex)) add(label, match.indices[group], projection);
  }

  // A cleanly written address first, so the looser spaced form below cannot run on into the next sentence.
  detect("Email address", /\b[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+/dg);
  detect("Email address", /\b[a-z0-9._%+-]+\s*@\s*[a-z0-9-]+(?:\.[a-z0-9-]+)*\s*\.\s*[a-z]{2,24}\b/dg);
  detect("Email address", /(?:\b(?:e-?mail(?: address)?)(?:\s+is)?|بريدي(?: الالكتروني)?|البريد الالكتروني)(?:\s+هو)?\s*[:،,-]?\s*([a-z0-9._%+-]+(?:\s+(?:dot|نقطة|دوت)\s+[a-z0-9._%+-]+)*\s+(?:at|ات|على)\s+[a-z0-9-]+(?:\s+(?:dot|نقطة|دوت)\s+[a-z0-9-]+)*\s+(?:dot|نقطة|دوت)\s+[a-z]{2,24}\b)/dgu, 1);
  for (const [first, last] of findNames(words)) add("Name", [raw.offsets[first], raw.offsets[last] + raw.lengths[last]], raw);
  detect("Name", /\b(?:[Tt]his is|[Mm]y name is|[Ii][’']m|[Ii] am)\s+([\p{Lu}][\p{L}’'-]+(?:\s+[\p{Lu}][\p{L}’'-]+){1,2})/dgu, 1, raw);

  // A name cue can identify a single given name, even with lower-case ASR output.
  const cueName=/\b(?:(?:[Mm]y|[Yy]our|[Hh]is|[Hh]er|[Tt]heir|[Ww]hose|[Tt]he employee['’]s|the colleague['’]s)\s+name\s+(?:is|was)|(?:colleague|coworker|co-worker|employee|manager|client)\s+(?:called|named))[\s,:-]+(\p{L}[\p{L}’'-]*(?:\s+\p{Lu}[\p{L}’'-]+){0,2})/dgu;
  for(const match of raw.text.matchAll(cueName)){
    if(!/^(unknown|private|missing|not|on|in|the|a|an|unavailable|redacted)\b/i.test(match[1]))add('Name',match.indices[1],raw);
  }
  detect('Name',/(?:^|\s)(?:اسمي|اسمه|اسمها|زميلي|زميلتي)\s+([\p{Script=Arabic}]{2,})/dgu,1);

  const notArabicName = new Set(["اتصل", "اريد", "عندي", "ارسل", "من", "اليوم", "بخصوص", "معكم", "معك", "اتحدث", "هنا", "في", "اعمل", "استطيع", "ساكون", "طالب", "موظف", "مسؤول"]);
  for (const match of normalized.text.matchAll(/(?:^|[^\p{L}])(?:اسمي|معكم|معك|انا)\s+((?:عبد\s+)?[\p{Script=Arabic}]+\s+[\p{Script=Arabic}]+)/dgu)) {
    if (!terms(match[1]).some((term) => notArabicName.has(term))) add("Name", match.indices[1]);
  }

  const cuePatterns = [
    ["ID number", /\b(?:employee|staff|personnel|student|member|patient|national|passport)\s+(?:id|i\.?d\.?|number)(?: number)?\b/g, 3],
    ["Phone number", /\b(?:(?:phone|callback|mobile|telephone) number|(?:call|text|reach|ring|message) (?:me|him|her|us|them) (?:at|on)\b)/g, 7],
    ["Access code", /\b(?:(?:access|door|entry|security|verification|one[- ]time|unlock) code|passcode|pin(?: code)?)\b/g, 3],
    ["Account number", /\b(?:(?:account|(?:credit |debit )?card) number|social security number|ssn)\b/g, 4],
    ["Phone number", /(?:^|[^\p{L}])(?:رقم (?:هاتفي?|جوالي?|تليفوني?|الهاتف|الجوال|التليفون|الموبايل|المحمول)|رقمي)(?!\p{L})/gu, 7],
    ["Access code", /(?:^|[^\p{L}])(?:(?:رمز|كود) (?:الدخول|الوصول|الباب|التحقق|التفعيل|الامان)|الرمز السري|الرقم السري)(?!\p{L})/gu, 3],
    ["Account number", /(?:^|[^\p{L}])رقم (?:الحساب|حسابي|البطاقة|بطاقتي)(?!\p{L})/gu, 4],
  ];
  const { text, offsets, lengths } = normalized;
  for (const [label, cue, min] of cuePatterns) {
    for (const match of text.matchAll(cue)) {
      const afterCue = match.index + match[0].length;
      const connector = text.slice(afterCue).match(/^[\s:،,=–-]*(?:(?:is|هو|هي)[\s:،,=–-]+)?/u)[0];
      const start = afterCue + connector.length;
      const first = offsets.findIndex((offset, index) => offset + lengths[index] > start);
      if (first < 0 || (first > 0 && !samePassage(words, first - 1, first))) continue;
      let position = first;
      let characters = 0;
      let repeat = 1;
      let end = start;
      while (position < words.length && position - first < 20) {
        if (position > first && !samePassage(words, position - 1, position)) break;
        const offset = offsets[position];
        const token = text.slice(Math.max(start, offset), offset + lengths[position]);
        const cleaned = token.replace(/[.،,!?؛؟;:]+$/, "");
        const multiplier = cleaned === "double" ? 2 : cleaned === "triple" ? 3 : 1;
        if (multiplier > 1 && repeat === 1) {
          repeat = multiplier;
          position++;
          continue;
        }
        const parts = cleaned.split(/[ -]/);
        const digitCount = cleaned.replace(/\D/g, "").length;
        const formattedNumber = digitCount > 0 && /^[+()\d .،,٬٫–−-]+$/.test(cleaned);
        const spokenNumber = parts.every((part) => NUMBER_WORDS.has(part) || NUMBER_WORDS.has(part.replace(/^و/, "")));
        if ((!spokenNumber && !formattedNumber) || (repeat > 1 && (formattedNumber ? digitCount : parts.length) !== 1)) break;
        characters += (formattedNumber ? digitCount : parts.length) * repeat;
        repeat = 1;
        end = offset + lengths[position];
        position++;
        if (/[.!?؛؟;]$/.test(token)) break;
      }
      if (characters >= min && characters <= 24) add(label, [start, end]);
    }
  }

  detect("Phone number", /(?<![\p{L}\d])\+[1-9]\d{0,2}(?:[ ()\u00a0.،–-]*\d){6,13}(?!\d)/dgu);
  detect("Phone number", /(?<![\p{L}\d])(?:1[ .،–-]+)?\(?[2-9]\d{2}\)?[ .،–-]*[2-9]\d{2}[ .،–-]*\d{4}(?![\p{L}\d])/dgu);
  detect("Phone number", /(?<![\p{L}\d])(?:05\d[ .،–-]+\d{3}[ .،–-]+\d{4}|05\d{8}|01[0125]\d[ .،–-]+\d{3}[ .،–-]+\d{4}|07\d{3}[ .،–-]+\d{6})(?![\p{L}\d])/dgu);
  // Swear words, including forms a transcriber has already masked such as "f***" or "s**t".
  words.forEach(({ word }, i) => {
    const masked = /^\p{L}+[*#]{2,}\p{L}*$/u.test(word.replace(/[.,!?;:]+$/, ""));
    if (masked || PROFANITY.has(bare(word).toLowerCase())) add("Profanity", [raw.offsets[i], raw.offsets[i] + raw.lengths[i]], raw);
  });
  // Once a name has been introduced, flag later standalone mentions as well.
  // A repeat must be capitalised unless it is a listed given name, so "Mark" does not flag every "mark".
  for(const person of results.filter(r=>r.label==='Name')){
    for(let part=person.startIndex;part<=person.endIndex;part++){
      const name=bare(words[part].word).toLowerCase();
      if(name.length<3||NAME_PARTICLES.has(name))continue;
      words.forEach(({word},i)=>{
        const same=bare(word).toLowerCase()===name&&(GIVEN.has(name)||/^\p{Lu}/u.test(bare(word)));
        if(same)add('Name',[raw.offsets[i],raw.offsets[i]+raw.lengths[i]],raw);
      });
    }
  }
  return results.sort((a, b) => a.start - b.start);
}

export function groupWords(words) {
  const groups = [];
  for (const { word, start, end } of words) {
    const previous = groups.at(-1);
    const sentenceEnded = previous && /[.!?؟]$/.test(previous.lastWord);
    if (!previous || start - previous.end > .8 || previous.count >= 17 || (sentenceEnded && previous.count >= 6)) {
      groups.push({ start, end, lastWord: word, count: 1 });
    } else {
      previous.end = Math.max(previous.end, end);
      previous.lastWord = word;
      previous.count++;
    }
  }
  return groups;
}
