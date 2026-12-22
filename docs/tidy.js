// Finds what people say while they are still thinking: "um", a word said twice, "you know". It can be cut from the
// text and the audio without changing what was said, so anything that might carry meaning is left in.
import {commonWord,findDetailSuggestions,findPrivateMatches} from './details.js?v=4';

const core=word=>word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
const list=text=>new Set(text.split(/\s+/));
const stops=word=>/[.!?…؟]["'”’)\]]*$/.test(word);
const pauses=word=>/[,،;:—–-]["'”’)\]]*$/.test(word);

// "um", "uhh", "erm", "hmm". Not "err", "mm-hmm" (yes) or "uh-oh".
const SOUND=/^(?:u+m+|u+h+m*|er|er+m+|er{3,}|h+m+|m{2,})$/;
// After these a sound is being talked about: "I always say um".
const QUOTING=list('say says said saying word words called');
// Words nobody means to say twice. "That that", "had had", "very very" and "no, no" can all be meant.
const STUTTERED=list(`i we he she they the a an and but or if because my our your their can could would should i'm we're they're
it's that's i've we've i'll we'll there's`);
// These are doubled on purpose across a comma: "someone to talk to, to be honest". Without one it is a stutter.
const JOINING=list('to of at for with from');
// With a sound in between, these are restarts too: "in, um, in the office".
const RESTARTED=list('in on is was are');
// A phrase that starts over starts with one of these: "we should, we should call".
const OPENING=list(`i we he she they it you the a an and but so if because when what how there this that can could would should my our
your to in on for with i'm we're they're it's that's there's i've we've let's`);
const NUMBERS=/\d|^(?:zero|oh|one|two|three|four|five|six|seven|eight|nine|ten|double|triple)$/;

// "um" is a word in Portuguese and "er" is one in German and Dutch, and Nano writes all three.
// So the plain words around them have to be English first. Names and nouns with capitals do not count.
function english(words){
 let judged=0,known=0;
 for(const {word} of words){
  const text=core(word);
  if(!/^\p{Ll}/u.test(text)||SOUND.test(text))continue;
  judged++;
  if(/^[a-z'’-]+$/.test(text)&&commonWord(text))known++;
 }
 return !judged||known/judged>=.6;
}

function findSounds(words){
 const found=new Set();
 if(!words.some(({word})=>SOUND.test(core(word).toLowerCase()))||!english(words))return found;
 words.forEach(({word},i)=>{
  const text=core(word),before=i?words[i-1].word:'';
  if(!SOUND.test(text.toLowerCase())||/^\p{Lu}{2}/u.test(text)||/^["“‘'(\[]/.test(word))return;
  if(QUOTING.has(core(before).toLowerCase())&&!pauses(before)&&!stops(before))return;
  // "5 mm" is a measure.
  if(/^mm$/i.test(text)&&/\d$/.test(core(before)))return;
  found.add(i);
 });
 return found;
}

// Returns what can be cut, as a map from each word to {first, last, label}. "Filler" is a sound or an empty phrase.
// "Repeat" is the first copy of something said twice, because the second copy is the one that carries on.
// "Correction" is what the speaker took back, with the "no wait" that took it back.
function findCuts(words,sounds){
 const cut=new Map();
 const mark=(first,last,label)=>{for(let i=first;i<=last;i++)if(!cut.has(i))cut.set(i,{first,last,label})};
 for(const i of sounds)mark(i,i,'Filler');
 if(!english(words))return cut;
 const key=words.map(({word})=>core(word).toLowerCase().replace(/’/g,"'"));
 const ends=i=>stops(words[i].word);

 for(let i=0;i<words.length;i++){
  const word=words[i].word,open=!i||ends(i-1),comma=i>0&&pauses(words[i-1].word),next=words[i+1]?.word||'';
  if(key[i]==='you'&&key[i+1]==='know'&&!stops(word)&&!pauses(word)){
   // "It was, you know, a long day" and "It's hard, you know?" but not "as you know" or "what you know".
   if(pauses(next)?open||comma||['and','but','because'].includes(key[i-1]):comma&&stops(next))mark(i,i+1,'Filler');
  }else if(key[i]==='i'&&key[i+1]==='mean'&&!stops(word)&&!pauses(word)){
   // Between two commas it can be a correction, "the red one, I mean, the blue one", so there it stays.
   if(pauses(next)&&(open||(!comma&&['and','but','so','because'].includes(key[i-1]))))mark(i,i+1,'Filler');
  }else if(key[i]==='like'&&comma&&pauses(word)&&!['and','or'].includes(key[i+1]))mark(i,i,'Filler');
 }

 // What is left once those are gone, so "the, um, the report" reads as "the, the report".
 const live=words.map((_,i)=>i).filter(i=>!cut.has(i));
 for(let at=0;at<live.length;at++){
  for(let size=4;size>0;size--){
   const first=live.slice(at,at+size),second=live.slice(at+size,at+2*size),last=first.at(-1);
   if(second.length<size||!first.every((i,n)=>key[i]&&key[i]===key[second[n]]&&!NUMBERS.test(key[i])))continue;
   if(first.some(ends))continue;
   const broken=second[0]>last+1,comma=pauses(words[last].word);
   if(size===1){
    const said=key[last];
    // "Will" after "will" is a name.
    if(said!=='i'&&/^\p{Lu}/u.test(core(words[second[0]].word)))continue;
    if(!(STUTTERED.has(said)||(JOINING.has(said)&&(broken||!comma))||(RESTARTED.has(said)&&broken)))continue;
   }else{
    // "I know, I know." is said twice for effect. A restart carries on to something new.
    if(!OPENING.has(key[first[0]])||!(comma||broken)||second.some(i=>stops(words[i].word)||pauses(words[i].word))||!live[at+2*size])continue;
   }
   // Usually one run. A sound inside it, "we, um, should", splits it in two.
   for(let n=0;n<size;n++){
    const from=n;
    while(n+1<size&&first[n+1]===first[n]+1)n++;
    mark(first[from],first[n],'Repeat');
   }
   at+=size-1;
   break;
  }
 }
 findCorrections(words,key,words.map((_,i)=>i).filter(i=>!cut.has(i)),cut);
 return cut;
}

// How people take something back. Several can follow each other: "no, wait, sorry, make that five".
// Nano sometimes hears "no wait" as "no weight".
const CUES=[['no','weight'],['scratch','that'],['strike','that'],['or','rather'],['i','meant'],['i','mean'],['hold','on'],['hang','on'],['make','it'],
 ['make','that'],["let's",'say'],["let's",'make','it'],['correction'],['no'],['wait'],['sorry'],['actually'],['oh']].map(cue=>cue.join(' '));
const FIRM=list('scratch strike rather meant correction hold hang weight');
const DAYS=list('monday tuesday wednesday thursday friday saturday sunday today tomorrow tonight');
const MONTHS=list('january february march april may june july august september october november december');
const COUNTS=list(`zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen
eighteen nineteen twenty thirty forty fifty sixty seventy eighty ninety hundred thousand noon midnight half first second third fourth
fifth sixth seventh eighth ninth tenth`);
const SUBJECTS=list('he she they'),OBJECTS=list('him her them'),SPEAKERS=list('i we you he she they');
const PLACED=list('at on in to for from by with of the a an my our your his her their this that these those');
const VERBS=list("is are was were has have had will would can could should does did isn't aren't wasn't won't can't");

// "At four, no wait, at five" becomes "at five". The new words have to fit where the old ones were: the same words lead
// in, or both are numbers, days or names. "I can't come at five, sorry, I have a class" takes nothing back.
function findCorrections(words,key,live,cut){
 const said=n=>key[live[n]],text=n=>words[live[n]].word,breaks=n=>stops(text(n))||pauses(text(n));
 const kind=n=>{
  if(!(n<live.length))return '';
  const word=said(n);
  if(/\d/.test(word)||COUNTS.has(word))return 'number';
  if(DAYS.has(word))return 'day';
  if(MONTHS.has(word)&&/^\p{Lu}/u.test(core(text(n))))return 'month';
  return /^\p{Lu}\p{Ll}/u.test(core(text(n)))&&!/^i'/.test(word)&&!commonWord(word)?'name':'';
 };
 // The last word of a run of one kind, such as a full name or a phone number.
 const run=(n,limit)=>{while(n+1<limit&&!breaks(n)&&kind(n+1)===kind(n))n++;return n};
 let floor=0;
 for(let at=1;at<live.length;at++){
  if(at<=floor)continue;
  let next=at;
  const cues=[];
  for(let found=true;found&&next<live.length;){
   found=CUES.find(cue=>{const size=cue.split(' ').length;return next+size<=live.length&&cue===live.slice(next,next+size).map(i=>key[i]).join(' ')});
   if(found){cues.push(found);next+=found.split(' ').length}
  }
  if(!cues.length||cues[0]==='oh'&&cues.length<2||/^(?:make|let's)/.test(cues[0])&&!pauses(text(at-1)))continue;
  const kinds=new Set(cues.filter(cue=>cue!=='oh')),plain=[...kinds].filter(cue=>['no','wait','sorry','actually'].includes(cue));
  const firm=cues.some(cue=>cue.split(' ').some(word=>FIRM.has(word)))||plain.length>1,before=text(at-1),stopped=stops(before);
  if(/\?/.test(before)||!breaks(at-1)&&(!firm||cues[0]==='no weight'))continue;
  if(stopped&&!firm&&!['sorry','no'].includes(cues[0]))continue;
  const scratched=/^(?:scratch|strike)/.test(cues.at(-1))&&(next===live.length||breaks(next-1));
  // How much was said after it in one breath.
  let last=next;
  while(last<live.length-1&&!breaks(last)&&last-next<8)last++;
  const size=last-next+1;

  function fits(start){
   const length=at-start,opener=said(next);
   if(length===1&&next<live.length){
    const old=said(start);
    if(old!==opener&&(SUBJECTS.has(old)&&SUBJECTS.has(opener)||OBJECTS.has(old)&&OBJECTS.has(opener)
     ||(firm||kinds.has('i mean'))&&SPEAKERS.has(old)&&SPEAKERS.has(opener)))return true;
   }
   // "Take the red one, sorry, the blue one is broken" says something new. It only fits where the old words opened the sentence.
   const opened=start===floor||stops(text(start-1)),carriesOn=n=>VERBS.has(said(n))&&!opened;
   let same=0;
   while(same<length&&next+same<=last&&said(start+same)&&said(start+same)===said(next+same))same++;
   const slot=start+same,fresh=next+same,type=kind(slot);
   if(slot<at&&fresh<=last&&type&&type===kind(fresh)&&!(same===0&&start>floor&&!breaks(start-1)&&kind(start-1)===type)){
    const oldEnd=run(slot,at),newEnd=run(fresh,last+1),rest=at-1-oldEnd,left=last-newEnd;
    const digits=n=>/\d/.test(said(n));
    // "050 123 4567, sorry, 4568" changes the end of a number, and only the speaker knows which part.
    if(digits(slot)&&digits(oldEnd)&&newEnd-fresh<oldEnd-slot)return false;
    if(['no','actually'].includes([...kinds].join())&&[1,2,3].some(n=>/^not$|n't$|^never$/.test(start-n>=floor&&said(start-n)||'')))return false;
    if(left&&carriesOn(newEnd+1))return false;
    if(stopped&&!firm&&left)return false;
    if(!rest)return true;
    // "Monday morning, sorry, Tuesday morning", or "5 dollars, sorry, 6 euros".
    if(left>=rest&&Array.from({length:rest},(_,n)=>said(oldEnd+1+n)===said(newEnd+1+n)).every(Boolean))return true;
    return type==='number'&&rest===1&&left>0&&!PLACED.has(said(newEnd+1))&&!PLACED.has(said(at-1));
   }
   if(!same||stopped&&!firm||['no','actually','wait'].includes([...kinds].join()))return false;
   const placed=PLACED.has(opener);
   if(same===length)return firm&&size>length;
   if(placed&&length===size&&length<=4)return true;
   if((placed||firm)&&length>=3&&size>=length&&said(at-1)===said(next+length-1)&&(size===length||!carriesOn(next+length)))return true;
   if(same>=2&&size>=length&&(placed||firm||same>=3))return true;
   return same>=2&&firm&&opened;
  }
  let from=-1;
  if(next<live.length)for(let start=at-1;start>=Math.max(floor,at-8);start--){
   if(start<at-1&&breaks(start))break;
   if(fits(start)){from=start;break}
  }
  // "Scratch that" on its own takes back the whole sentence.
  if(from<0&&scratched){from=at-1;while(from>floor&&!stops(text(from-1))&&at-from<30)from--}
  if(from<0)continue;
  const first=live[from],end=next<live.length?live[next]-1:words.length-1;
  for(let i=first;i<=end;i++)cut.set(i,{first,last:end,label:'Correction',fix:first});
  floor=next;at=next;
 }
}

// Words that lead straight into a detail. Nano can end the sentence at the pause: "My PIN is. Um, 4829."
const LEADING=list('is was are to at on the a an my our your his her their and of for number code');

// Private details, read as spoken, without the sounds, and as the tidied text reads. "The access code is, um, 4829" is a code
// every time, and so is the second number in "My PIN is 4829, no wait, 4289".
// Words you asked to always hide come first and keep their own label.
function findDetails(words,sounds,cuts,hide){
 let spans=findDetailSuggestions(words);
 if(hide.length)spans=join(spans,findPrivateMatches(words,hide).matches.map(({startIndex,endIndex})=>({startIndex,endIndex,label:'Your word'})));
 if(sounds.size)spans=join(spans,readWithout(words,sounds,hide));
 if(cuts.size>sounds.size)spans=join(spans,readWithout(words,cuts,hide));
 return join(spans,secondTries(words,spans));
}
// A number said right after a private one, just as long, is another try at it, whatever Nano made of the words between.
function secondTries(words,spans){
 const digits=n=>words[n]?core(words[n].word).replace(/\D/g,''):'',found=[],taken=n=>spans.some(d=>d.startIndex<=n&&d.endIndex>=n);
 for(const {startIndex,endIndex,label} of spans){
  if(!['Access code','ID number','Phone number','Account number'].includes(label))continue;
  let size=0;
  for(let i=startIndex;i<=endIndex;i++)size+=digits(i).length;
  let first=endIndex+1;
  while(first<endIndex+4&&!digits(first))first++;
  if(size<3||first>endIndex+3||taken(first))continue;
  let last=first,length=digits(first).length;
  while(length<size&&digits(last+1)&&!taken(last+1))length+=digits(++last).length;
  if(length===size)found.push({startIndex:first,endIndex:last,label});
 }
 return found;
}
function readWithout(words,gone,hide){
 const index=[],heard=[];
 let shift=0;
 words.forEach(({word,start,end},i)=>{
  if(gone.has(i)){
   // Close the time it took, so the words on each side still belong together.
   if(words[i+1])shift+=words[i+1].start-start;
   const before=heard.at(-1);
   if(before&&LEADING.has(core(before.word).toLowerCase()))before.word=before.word.replace(/[.,]+$/,'');
   return;
  }
  index.push(i);heard.push({word,start:start-shift,end:end-shift});
 });
 const own=hide.length?findPrivateMatches(heard,hide).matches.map(match=>({...match,label:'Your word'})):[];
 return join(findDetailSuggestions(heard),own).map(({startIndex,endIndex,label})=>({startIndex:index[startIndex],endIndex:index[endIndex],label}));
}
// Nothing either reading found is dropped. Where they overlap, the detail covers both and the second reading names it.
function join(plain,spans){
 for(const {startIndex,endIndex,label} of plain){
  const over=spans.filter(span=>span.startIndex<=endIndex&&span.endIndex>=startIndex);
  if(!over.length)spans.push({startIndex,endIndex,label});
  else{
   over[0].startIndex=Math.min(startIndex,over[0].startIndex);
   over[0].endIndex=Math.max(endIndex,over.at(-1).endIndex);
   for(const span of over.slice(1))spans.splice(spans.indexOf(span),1);
  }
 }
 return spans.sort((a,b)=>a.startIndex-b.startIndex);
}

// One list of pieces for the transcript, in order: plain words, private details and things to cut.
// "said" is a detail without the sounds inside it, so a number read out twice keeps one placeholder.
// The pieces of one correction share a "fix". A private detail inside it stays a detail, so undoing the cut never reveals it.
// "hide" lists words to always hide.
export function readSpeech(words,hide=[]){
 const sounds=findSounds(words),cuts=findCuts(words,sounds),details=findDetails(words,sounds,cuts,hide);
 const starts=new Map(details.map(d=>[d.startIndex,d])),pieces=[];
 for(let i=0;i<words.length;i++){
  const detail=starts.get(i),taken=cuts.get(i),cut=!detail&&taken;
  let last=detail?.endIndex??i;
  // A phrase is cut in one piece, up to a detail if one starts inside it.
  while(cut&&last<cut.last&&!starts.has(last+1))last++;
  const within=words.slice(i,last+1);
  pieces.push({
   text:within.map(w=>w.word).join(' '),
   said:within.filter((_,n)=>within.length===1||!sounds.has(i+n)&&cuts.get(i+n)?.label!=='Filler').map(w=>w.word).join(' '),
   start:words[i].start,end:words[last].end,
   before:words[i-1]?.end??0,after:words[last+1]?.start??Infinity,
   label:detail?.label||cut?.label||'',cut:!!cut,
   ...(taken?.fix!==undefined&&last<=taken.last&&{fix:taken.fix}),
  });
  i=last;
 }
 return pieces;
}

// After these a comma belongs to the sentence whether or not a sound follows: "No, um, that's wrong".
const KEEPS_COMMA=list(`well so okay ok yes no yeah yep nope hi hello hey dear sorry thanks please anyway actually however first second
third finally also now right sure oh`);
const CLAUSE=list('and but or so because which who though although while whereas');
const OPEN_ENDED=list('the a an and but or my our your their because if of');

// Puts the punctuation and capitals right around what was cut. Takes [{text, gone}] and returns the text of each piece,
// or null where it is gone.
export function mend(parts){
 const out=parts.map(part=>part.gone?null:part.text);
 for(let i=0;i<parts.length;i++){
  if(!parts[i].gone)continue;
  let last=i;
  while(parts[last+1]?.gone)last++;
  const before=i-1,after=last+1,tail=parts[last].text;
  const lead=before>=0?out[before]:'',key=core(lead.split(' ').at(-1)||'').toLowerCase();
  const filler=parts[i].label==='Filler',corrected=parts.slice(i,last+1).some(part=>part.label==='Correction');
  let opens=before<0||stops(lead);
  if(corrected&&!opens&&after<parts.length){
   // Nano can start a new sentence at the correction: "at 4. No, wait. At 5 on Tuesday."
   const word=core(out[after]?.split(' ')[0]||'');
   if(/^\p{Lu}\p{Ll}*$/u.test(word)&&word!=='I'&&commonWord(word.toLowerCase())&&!DAYS.has(word.toLowerCase())&&!MONTHS.has(word.toLowerCase()))
    out[after]=out[after][0].toLowerCase()+out[after].slice(1);
  }else if(before>=0&&stops(tail)){
   // The filler closed the sentence, so the word before it does now. "It's hard, you know?" was not a question.
   if(!stops(lead))out[before]=lead.replace(/[,،;:—–-]+$/,'')+(/know\?/i.test(tail)?'.':tail.match(/[.!?…؟]+/)[0]);
  }else if(after<parts.length&&before>=0){
   if(opens&&filler&&OPEN_ENDED.has(key)&&lead.endsWith('.')){
    // Nano ended the sentence at the pause: "ask for the. Um, budget file".
    out[before]=lead.slice(0,-1);opens=false;
   }else if(filler&&/[,،]$/.test(lead)&&!sentenceComma(parts,out,before,after,key))out[before]=lead.slice(0,-1);
  }
  if(opens&&after<parts.length&&/^\p{Ll}[\p{Ll}'’-]*[.,!?;:]*(?: |$)/u.test(out[after]))out[after]=out[after][0].toUpperCase()+out[after].slice(1);
  i=last;
 }
 return out;
}

// Whether the comma before a filler would be there without it.
function sentenceComma(parts,out,before,after,key){
 const next=[];
 for(let i=after;i<parts.length&&next.length<7;i++){
  if(parts[i].gone)continue;
  next.push(parts[i].text);
  if(stops(parts[i].text))break;
 }
 const words=next.map(text=>core(text).toLowerCase());
 if(KEEPS_COMMA.has(key)||CLAUSE.has(words[0]))return true;
 // "The code is, um, 4829, and" is not a list. Nothing pauses after "is" or "the" on purpose.
 if(LEADING.has(key))return false;
 // Someone being spoken to: "Omar, um, can you check?"
 const said=core(out[before].split(' ').at(-1)),first=before===0||stops(out[before-1]??parts[before-1].text);
 if(/^\p{Lu}\p{Ll}/u.test(said)&&(!first||!commonWord(key)))return true;
 // A list: "apples, um, oranges, and pears".
 if(['and','or'].includes(words[1]))return true;
 const comma=next.slice(0,3).findIndex(text=>pauses(text));
 return comma>=0&&words.slice(comma+1,comma+4).some(word=>word==='and'||word==='or');
}
