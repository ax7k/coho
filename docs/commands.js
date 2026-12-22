// Turns something you said, such as "copy the tidied one" or "show the first name", into what to do. Nano writes the words down
// and fixed rules read them, so no other model is needed. Anything that isn't clearly a command gives null and nothing happens.

// Nano also writes the name as "Koho", and "Coho, stop" as "co-host stop".
const NAME='(?:[ck]o[ -]?ho|co[ -]?host(?= s))';
// It also has its own spellings of "tidied".
const plain=text=>text.toLowerCase().replace(/[’‘]/g,"'").replace(/\b(?:tittied|titied|teddied|tiddied|tidied|tidyed|tidy'd)\b/g,'tidied').replace(/[^\p{L}\p{N}'\s-]/gu,' ').replace(/\s+/g,' ').trim();
const CALLED=new RegExp('^(?:(?:hey|okay|ok|hi|take) )?'+NAME+'\\b ?');
// "Coho, copy that" at the start of a normal recording.
export const called=text=>CALLED.test(plain(text));
// "…and that's all. Coho, stop." The number of words at the end that only stop the recording, or 0.
export function stopping(words){
 // The longest first, so that "okay" in front of the name goes too.
 for(let n=Math.min(6,words.length);n>1;n--){
  // "I'll ask my co-host. Stop." has a real one.
  if(/^co-?host/i.test(words.at(-n))&&/^(?:a|an|the|my|our|your|his|her|their|as|and|with)$/i.test(words.at(-n-1)||''))continue;
  if(new RegExp('^(?:(?:hey|okay|ok) )?'+NAME+' (?:please )?(?:stop|stop it|stop recording|stop there|finish|that\'?s it|i\'?m done|done)$').test(plain(words.slice(-n).join(' '))))return n;
 }
 return 0;
}

const ORDER={first:1,'1st':1,second:2,'2nd':2,third:3,'3rd':3,fourth:4,'4th':4,fifth:5,'5th':5,sixth:6,'6th':6,seventh:7,'7th':7,eighth:8,'8th':8,ninth:9,'9th':9,tenth:10,'10th':10,last:-1,final:-1};
const NUMBERS={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10};
// What a spoken word for a kind of detail covers.
const KINDS=[
 [/^(?:names?|persons?|people)$/,['Name','Other name']],
 [/^(?:phone ?numbers?|phones?)$/,['Phone number']],
 [/^(?:numbers?|digits)$/,['Phone number','ID number','Account number','Number','Access code']],
 [/^(?:access |pin |security )?(?:codes?|pins?|passwords?)$/,['Access code']],
 [/^(?:accounts?|account numbers?|cards?|card numbers?)$/,['Account number']],
 [/^(?:ids?|id numbers?)$/,['ID number']],
 [/^(?:e-?mails?|e-?mail address(?:es)?)$/,['Email address']],
 [/^(?:address(?:es)?|places?|streets?)$/,['Address','Other name']],
 [/^(?:dates?|birthdays?|dates? of birth)$/,['Date']],
 [/^(?:links?|websites?|web address(?:es)?)$/,['Web address']],
 [/^(?:swear words?|swearing|curses?|curse words?|bad words?|profanity)$/,['Profanity']],
 [/^(?:u[hm]+s?|filler words?|fillers?|ums and uhs|uhs and ums)$/,['Filler']],
 [/^(?:repeats?|repeated words?|repetitions?)$/,['Repeat']],
 [/^(?:corrections?)$/,['Correction']],
];
const kindOf=text=>KINDS.find(([said])=>said.test(text))?.[1];
const STYLES=[[/\b(?:word for word|exact(?:ly)?|verbatim|normal|raw|full|untidied|original (?:text|transcript|version|words|one)|everything i said)\b/,'exact'],[/\b(?:e-?mail)\b/,'email'],[/\b(?:message|text message|chat)\b/,'message'],
 [/\b(?:notes?|bullet points?|bullets|summary)\b/,'notes'],[/\b(?:polished?|clean sentences|better written)\b/,'polished'],[/\b(?:tidy|tidied|tidier|tidied up|clean|cleaned|cleaned up|as spoken)\b/,'spoken']];
// Every word that can be part of naming a version. "Copy Sara in on the email to the bank" has others.
const NAMING=/^(?:it|this|that|the|an?|as|my|me|in|into|of|to|with|without|version|text|transcript|transcription|one|recording|words?|for|tid(?:y|ied|ier)|up|clean(?:ed)?|normal|raw|full|exact(?:ly)?|verbatim|untidied|original|i|said|everything|e-?mail|message|chat|notes?|bullets?|points?|summary|polish(?:ed)?|sentences|better|written|spoken|redacted|hidden|safe|private|names?|details)$/;
const styleOf=text=>STYLES.find(([said])=>said.test(text))?.[1];

// What to hide or show: everything, a kind, the nth one, a placeholder or the words themselves.
function target(text,said){
 const bare=text.replace(/^(?:me |us )?(?:the |all of the |all the |my |that |this |those |these |any )+/,'').replace(/ (?:again|back|please|now|too|as well)$/g,'').trim();
 if(!bare||/^(?:it|that|this|everything|all|all of it|all of them|them|them all|(?:private |personal )?details|all (?:private |personal )?details|text|words)$/.test(bare))return {all:true};
 const placeholder=bare.match(/^(person|number|code|account|e-?mail|detail) ([a-z])$/);
 if(placeholder)return {alias:placeholder[1].replace('-','')+' '+placeholder[2]};
 const words=bare.split(' ');
 // "the first one", "the second name", "number three", "the last two codes" is not supported and falls through.
 const place=ORDER[words[0]];
 if(place){
  const rest=words.slice(1).join(' ').replace(/^(?:one|word|detail|thing|item)$/,'');
  if(!rest)return {nth:place};
  if(kindOf(rest))return {nth:place,kinds:kindOf(rest)};
 }
 const counted=bare.match(/^(.+?) (?:number )?(\d+|one|two|three|four|five|six|seven|eight|nine|ten)$/);
 if(counted&&(kindOf(counted[1])||/^(?:number|detail|item)$/.test(counted[1]))){
  const n=NUMBERS[counted[2]]||+counted[2];
  if(n<=50)return {nth:n,kinds:/^(?:number|detail|item)$/.test(counted[1])?undefined:kindOf(counted[1])};
 }
 const every=bare.replace(/^(?:all|every|each) (?:of )?(?:the )?/,'');
 if(kindOf(every))return {kinds:kindOf(every)};
 const literal=every.replace(/^(?:words?|names?|phrase) (?=\S)/,'');
 return literal.split(' ').length<=5?{words:literal,said}:null;
}

const HIDE='hide|redact|block|censor|mask|cover|blur|black out|bleep',SHOW='show|unhide|un-hide|un hide|unblock|un-block|un block|reveal|unredact|un-redact|uncover|unmask|restore|bring back|put back|display';
const ON='(?:turn|switch|put) on|enable|activate|start|use',OFF="(?:turn|switch) off|disable|deactivate|stop|don't|do not|never";
const SWITCHES=[[/\bauto(?:matic)?[ -]?(?:start|record(?:ing)?)\b|\b(?:start|starting|record|recording) (?:meetings |calls |a meeting |a call )?(?:by (?:itself|yourself)|on (?:its|your) own|automatically)\b/,'auto'],[/\b(?:hide|hiding|hidden) (?:the )?(?:private )?details\b/,'hide'],[/\b(?:headphones?|headset|play) (?:button|key)\b/,'keys'],[/\b(?:pc|computer|computer's|system|desktop) (?:sound|audio)\b/,'pc'],[/\bsaving\b|\bsave (?:recordings|as i talk)\b/,'save']];

export function read(text){
 let say=plain(text).replace(CALLED,'');
 // Politeness around a command.
 say=say.replace(/^(?:(?:okay|ok|so|um|uh|now|hey|alright|all right|right|yeah|please|just|can you|could you|would you|will you|i want you to|i want to|i'd like you to|i would like you to|let's|go ahead and|and|then)\s+)+/,'')
  .replace(/\s+(?:please|for me|now|thanks|thank you|right now|if you can)$/g,'').replace(/\s+(?:please|for me|now|thanks|thank you)$/g,'').trim();
 if(!say||say.split(' ').length>14)return null;
 let m;
 if(/^(?:never ?mind|cancel|forget it|nothing|cancel that)$/.test(say))return {do:'nothing'};
 if(/^(?:help|what can i say|what can you do|what are the commands|show (?:me )?(?:the )?commands)$/.test(say))return {do:'help'};
 if(/^(?:undo|undo that|undo it|go back|take that back)$/.test(say))return {do:'undo'};
 if(/^(?:yes|yeah|yep|yes please|confirm|i'm sure|yes i'm sure|do it|yes do it|yes (?:discard|delete) it)$/.test(say))return {do:'yes'};
 if(/^(?:discard|delete|throw away|get rid of|erase) (?:the |this |that |my )?(?:recording|it|this|that|everything)$/.test(say))return {do:'discard'};

 // Lists for every recording. The words keep the capitals Nano gave them.
 const own=pattern=>text.match(new RegExp(pattern,'i'))?.[1]?.replace(/[.,!?;:]+$/,'').trim();
 if(m=own('\\balways (?:hide|redact|block)(?: the (?:words?|name|phrase))? (.+)$'))return {do:'always',hide:m};
 if(m=own('\\balways spell(?: it| that)?(?: as| like)? (.+)$')||own('\\badd (.+?) to (?:my|the) (?:words|dictionary|spellings?)\\b'))return {do:'always',spell:m};

 // Recording.
 if(/^(?:take|make|write|start taking|start) (?:some )?(?:meeting )?notes$/.test(say))return {do:'record',style:'notes'};
 if(/^(?:transcribe|transcribe (?:this|it|that|the meeting|the call|everything|a meeting)|start transcribing|start (?:a |the )?transcript(?:ion)?)$/.test(say))return {do:'record',style:'spoken'};
 if(/^(?:start|start recording|record|record (?:me|my voice|this|something|again)|start (?:a )?(?:new )?recording|new recording|begin recording|make a (?:new )?recording)$/.test(say))return {do:'record'};

 // Switches, before "stop" and "hide" get to them.
 for(const [said,key] of SWITCHES){
  if(!said.test(say))continue;
  if(new RegExp('^(?:'+OFF+')\\b|\\boff$').test(say))return {do:'switch',key,on:false};
  if(new RegExp('^(?:'+ON+')\\b|\\bon$').test(say)||key==='pc'&&/^(?:record|add|include)\b/.test(say)||key==='auto'&&/^(?:auto|record)/.test(say))return {do:'switch',key,on:true};
 }
 if(/^(?:keep|save) (?:only (?:the )?text|(?:the )?text only|just (?:the )?text)$|^(?:don't|do not) keep (?:the )?audio$/.test(say))return {do:'keep',audio:false};
 if(/^(?:keep|save) (?:the )?(?:text and (?:the )?audio|audio(?: too| as well)?)$/.test(say))return {do:'keep',audio:true};

 // Listening back.
 if(/^(?:pause|stop playing|stop the (?:audio|sound|recording)|pause (?:it|the (?:audio|recording))|stop|stop it)$/.test(say))return {do:'pause'};
 if(m=say.match(/^(?:play|listen to|let me hear|hear)(?: (.*))?$/)){
  const what=m[1]||'';
  if(/\boriginal|before\b/.test(what))return {do:'play',version:'original'};
  if(/\b(?:processed|redacted|new|clean|cleaned|edited|after)\b/.test(what))return {do:'play',version:'processed'};
  if(/^(?:|it|that|this|(?:the |my )?(?:audio|recording|sound|it back|clip)|it back|that back|back)$/.test(what))return {do:'play'};
 }

 // Files.
 if(m=say.match(/^(?:download|save|export|give me|get me) (?:me )?(?:the |a |my |as )?(.+?)(?: file)?$/)){
  const what=m[1];
  if(/\bsubtitles?|captions?|srt\b/.test(what))return {do:'download',what:'subtitles'};
  if(/\boriginal (?:audio|recording|sound)\b/.test(what))return {do:'download',what:'original'};
  if(/\b(?:small|smaller|compressed)\b/.test(what))return {do:'download',what:'small'};
  if(/\b(?:audio|wav|wave|recording|sound)\b/.test(what))return {do:'download',what:'audio'};
  if(/^(?:download|save|export)/.test(say)&&/\b(?:text|transcript|transcription|notes|it|this|that|words)\b/.test(what))return {do:'download',what:'text'};
 }
 if(/^open (?:the |my )?(?:last|latest|previous|most recent|saved) recording$/.test(say))return {do:'open',what:'last'};
 if(/^(?:open|choose|pick) (?:a |the |an )?(?:audio |video )?file$/.test(say))return {do:'open',what:'file'};
 if(m=say.match(/^(?:open|show|play|load)(?: me)? (?:the )?(training call|ai prompt|podcast(?: clip)?)(?: example)?$/))return {do:'open',what:m[1].startsWith('podcast')?'podcast':m[1]==='ai prompt'?'prompt':'call'};

 // Copying, in the version you name.
 if(m=say.match(/^(?:copy|give me|get me|grab|paste)\b ?(.*)$/)){
  const what=m[1];
  if(/\b(?:real names|names (?:back )?in|with (?:the )?(?:names|details)|unhidden|unredacted|everything showing)\b/.test(what))return {do:'copy',hidden:false};
  const hidden=/\b(?:redacted|hidden|safe|private|without (?:the )?(?:names|details))\b/.test(what)?true:undefined,style=styleOf(what);
  if((style||hidden)&&what.split(' ').every(word=>NAMING.test(word)))return {do:'copy',...style&&{style},...hidden&&{hidden}};
  if(/^(?:|it|that|this|them|(?:all|the|this|that|my|all the|all of the|whole|the whole)? ?(?:text|content|contents|transcript|transcription|thing|it|words|result|everything|recording|one)|everything|all of it|all)$/.test(what))
   return {do:'copy',...(/\btranscript(?:ion)?\b/.test(what)&&!/tid/.test(what)?{}:{})};
  return null;
 }
 // Another style.
 if(m=say.match(/^(?:make|turn|write|rewrite|change|convert|format|put|give|do|use|switch to|set)\b ?(.*)$/)){
  const what=m[1],mode=/\b(?:beeps?|bleeps?)\b/.test(what)?'tone':/\bsilence|silent|mute\b/.test(what)?'silence':/\b(?:alias(?:es)?|spoken)\b/.test(what)?'voice':null;
  if(mode)return {do:'mode',mode};
  const style=styleOf(what);
  if(style&&(/^(?:it|this|that|the text|me)?\b/.test(what)))return {do:'style',style};
 }
 if(m=say.match(/^(?:replace|swap) (?:them |it |everything |(?:the |all |all the )?(?:details|names|numbers) )?(?:with|by|for) (?:a |an )?(.+)$/)){
  const mode=/beep|bleep/.test(m[1])?'tone':/silence|nothing/.test(m[1])?'silence':/alias|spoken|voice/.test(m[1])?'voice':null;
  if(mode)return {do:'mode',mode};
 }
 if(/^(?:tidy|tidy up|clean up|tidy (?:it|this|that)(?: up)?|clean (?:it|this|that)(?: up)?)$/.test(say))return {do:'style',style:'spoken'};
 if(/^(?:polish|polish (?:it|this|that)(?: up)?)$/.test(say))return {do:'style',style:'polished'};
 if(/^(?:word for word|verbatim|notes|e-?mail|message|tidied|polished)$/.test(say))return {do:'style',style:styleOf(say)};
 if(m=say.match(/^(?:summari[sz]e|list) (?:it|this|that|the text)?$/))return {do:'style',style:'notes'};

 // Hiding and showing. "Remove the ums" cuts them, and "keep the ums" brings them back.
 if(m=say.match(new RegExp('^(?:'+SHOW+'|keep|leave in)\\b ?(.*)$'))){const what=target(m[1],text);return what&&!(/^(?:keep|leave)/.test(say)&&!what.kinds)?{do:'show',...what}:null}
 if(m=say.match(new RegExp('^(?:'+HIDE+'|remove|cut|take out|cut out|leave out|delete)\\b ?(.*)$'))){
  const what=target(m[1],text);
  // "Delete" and "cut" on their own are too close to losing the recording.
  return what&&!(/^(?:remove|cut|take|leave|delete)/.test(say)&&what.all)?{do:'hide',...what}:null;
 }
 return null;
}

export const HELP='Try “copy the tidied one”, “show the first name”, “hide all numbers”, “make it an email”, “play the original”, “download the text” or “undo”.';
