const NUMBER_WORDS = new Set([
  "zero", "oh", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine",
  "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen",
  "eighteen", "nineteen", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety",
  "صفر", "واحد", "واحدة", "اثنان", "اثنين", "اثنتان", "اثنتين", "ثلاثة", "ثلاث", "اربعة",
  "اربع", "خمسة", "خمس", "ستة", "ست", "سبعة", "سبع", "ثمانية", "ثمان",
  "تسعة", "تسع", "عشرة", "عشر", "عشرون", "ثلاثون", "اربعون", "خمسون",
  "ستون", "سبعون", "ثمانون", "تسعون",
]);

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

  detect("Email address", /\b[a-z0-9._%+-]+\s*@\s*[a-z0-9-]+(?:\.[a-z0-9-]+)*\s*\.\s*[a-z]{2,24}\b/dg);
  detect("Email address", /(?:\b(?:e-?mail(?: address)?)(?:\s+is)?|بريدي(?: الالكتروني)?|البريد الالكتروني)(?:\s+هو)?\s*[:،,-]?\s*([a-z0-9._%+-]+(?:\s+(?:dot|نقطة|دوت)\s+[a-z0-9._%+-]+)*\s+(?:at|ات|على)\s+[a-z0-9-]+(?:\s+(?:dot|نقطة|دوت)\s+[a-z0-9-]+)*\s+(?:dot|نقطة|دوت)\s+[a-z]{2,24}\b)/dgu, 1);
  detect("Name", /\b(?:[Tt]his is|[Mm]y name is|[Ii][’']m|[Ii] am)\s+([\p{Lu}][\p{L}’'-]+(?:\s+[\p{Lu}][\p{L}’'-]+){1,2})/dgu, 1, raw);

  const notArabicName = new Set(["اتصل", "اريد", "عندي", "ارسل", "من", "اليوم", "بخصوص", "معكم", "معك", "اتحدث", "هنا", "في", "اعمل", "استطيع", "ساكون", "طالب", "موظف", "مسؤول"]);
  for (const match of normalized.text.matchAll(/(?:^|[^\p{L}])(?:اسمي|معكم|معك|انا)\s+((?:عبد\s+)?[\p{Script=Arabic}]+\s+[\p{Script=Arabic}]+)/dgu)) {
    if (!terms(match[1]).some((term) => notArabicName.has(term))) add("Name", match.indices[1]);
  }

  const cuePatterns = [
    ["Phone number", /\b(?:(?:phone|callback|mobile|telephone) number|(?:call|text|reach) me at\b)/g, 7],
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
  detect("Phone number", /(?<![\p{L}\d])(?:05\d[ .،–-]+\d{3}[ .،–-]+\d{4}|01[0125]\d[ .،–-]+\d{3}[ .،–-]+\d{4}|07\d{3}[ .،–-]+\d{6})(?![\p{L}\d])/dgu);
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
