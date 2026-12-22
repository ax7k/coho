import {mend,readSpeech} from './tidy.js?v=3';
import {render,rate,wav,voiceBank} from './audio.js?v=4';
import {createMemory} from './names.js?v=1';
import {subtitles} from './subtitles.js?v=1';
import {readFile,MINUTES} from './files.js?v=1';
import * as dictionary from './dictionary.js?v=2';
import {stored} from './stored.js?v=2';
import * as rewriting from './rewrite.js?v=4';
import * as computer from './computer.js?v=4';
import * as commands from './commands.js?v=4';
import * as opus from './opus.js?v=3';
import * as saved from './saved.js?v=3';
import * as floating from './float.js?v=9';
const $=id=>document.getElementById(id);
const seconds=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
let worker,voices,session,pending,opened=null,ready=false,serial=0;
// Your own words, from the dictionary.
let entries=[],hides=[];
function pause(){document.querySelectorAll('audio').forEach(audio=>audio.pause())}
function status(s){
 $('status').textContent=s;
 $('feedback').hidden=!s;
}

// Open only the requested section. Keep the recorder and its live state in view.
const sections=[...document.querySelectorAll('.studioNav button')];
function showSection(active){
 for(const toggle of sections){
  toggle.setAttribute('aria-expanded',String(toggle===active));
  $(toggle.getAttribute('aria-controls')).hidden=toggle!==active;
 }
}
for(const toggle of sections)toggle.onclick=()=>showSection(toggle.getAttribute('aria-expanded')==='true'?null:toggle);
$('studio').addEventListener('keydown',event=>{
 if(event.key!=='Escape'||event.defaultPrevented||event.target.matches('select'))return;
 const active=sections.find(toggle=>toggle.getAttribute('aria-expanded')==='true');
 if(active){showSection(null);active.focus()}
});

// Each example has to hold up: the words were said for a reason, and the next audience has no use for them.
const examples=[
 {id:'call',label:'Training call',title:'A call kept as a training example',
  why:'New agents need to hear how the refund was handled. They don’t need the caller’s name or phone number.'},
 {id:'prompt',label:'AI prompt',title:'A request dictated to an AI assistant',
  why:'Your colleague’s name and your phone number belong in the email, but the assistant can write it without knowing them. It gets placeholders and you fill in the rest.'},
 {id:'podcast',label:'Podcast clip',title:'A podcast clip before it is published',
  why:'It’s a good story with a bit too much swearing for a public episode. Process the clip to hear a beep in place of each highlighted word.'},
];
// Writes a transcript into an element: placeholders for replaced details, and nothing at all for what was cut.
function write(target,pieces){
 const all=document.createDocumentFragment();
 mend(pieces).forEach((text,i)=>{
  if(text===null)return;
  if(!pieces[i].alias)return all.append(text+' ');
  const mark=document.createElement('mark');
  mark.textContent='['+pieces[i].alias+']';
  all.append(mark,(text.match(trailing)?.[0]||'')+' ');
 });
 target.append(all);
}
const plural=(n,word)=>n+' '+word+(n===1?'':'s');
// "2 details and 3 swear words"
function tally(list){
 const swears=list.filter(g=>g.label==='Profanity').length,details=list.length-swears;
 return [details&&plural(details,'detail'),swears&&plural(swears,'swear word')].filter(Boolean).join(' and ');
}
const trailing=/[.,!?؟،;:]+$/;
// A correction can take several pieces of the transcript. It counts once.
const units=list=>list.filter((g,i)=>g.fix===undefined||list.findIndex(other=>other.fix===g.fix)===i).length;
// "3 filler words, 1 repeat and 1 correction"
function fillers(list){
 const parts=[['Filler','filler word'],['Repeat','repeat'],['Correction','correction']]
  .map(([label,name])=>[units(list.filter(g=>g.label===label)),name]).filter(([n])=>n).map(([n,name])=>plural(n,name));
 return parts.length>1?parts.slice(0,-1).join(', ')+' and '+parts.at(-1):parts.join('');
}
const chipNames={Filler:'Filler words',Repeat:'Repeats',Correction:'Corrections','Your word':'Your words'};
const cutNames={Filler:'filler',Repeat:'said twice',Correction:'taken back'};

function download(blob,name){
 const link=document.createElement('a');link.download=name;
 link.href=URL.createObjectURL(blob);link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
// What can be played: the samples themselves, or the compressed sound of a long recording with one level for every 85 ms.
const samples=pcm=>({data:pcm,length:pcm.length/rate,blob:()=>wav(pcm)});
const packed=({sound,peaks})=>({data:peaks,length:sound.length/rate,blob:()=>opus.ogg(sound)});

// Whether two words are the same but for a letter or two, because Nano can spell a name differently each time.
function close(a,b){
 if(a.length<4||b.length<4||a[0]!==b[0]||Math.abs(a.length-b.length)>2)return false;
 let row=[...Array(b.length+1).keys()];
 for(let i=1;i<=a.length;i++){const next=[i];for(let j=1;j<=b.length;j++)next.push(Math.min(row[j]+1,next[j-1]+1,row[j-1]+(a[i-1]!==b[j-1])));row=next}
 return row.at(-1)<=2;
}

// One recording, one card: the transcript and the waveform both show what was replaced.
function editor(demo){
 const root=document.getElementById('panel');
 const panel=demo?root:root.cloneNode(true);
 const controls=Object.fromEntries([panel,...panel.querySelectorAll('[id]')].map(el=>[el.id,el]));
 const $=key=>controls[key]||document.getElementById(key);
 if(!demo){
  for(const [id,el] of Object.entries(controls))el.id='my-'+id;
  document.getElementById('review').append(panel);
 }
 const sound=$('sound'),seek=$('seek'),wave=$('wave'),copy=$('words');
 let reviewing=false;
 const memory=createMemory();
 let spoken=null,styled=0,rewritten='',written='';
 // A long recording has no "source" samples, only "long": its compressed sound. "original" is what can be played, if anything.
 let total=0,groups=[],source,long=null,original=null,playing=null,cutting=0,protectedAudio,view='original',items=[],data,duration=0,url,pressed=new Map();

 function paint(){
  if(!data||!wave.clientWidth)return;
  const w=wave.clientWidth,h=wave.clientHeight,scale=devicePixelRatio||1;
  wave.width=w*scale;wave.height=h*scale;
  const c=wave.getContext('2d');c.scale(scale,scale);
  const marked=items.filter(item=>item.state);
  for(const item of marked){
   c.fillStyle=item.state==='done'?'#c7efe5':'#e7dffc';
   c.fillRect(item.a*w/duration,0,Math.max(3,(item.b-item.a)*w/duration),h)
  }
  const step=Math.max(1,Math.floor(data.length/(w*32)));
  for(let i=0;i<w;i+=3){
   let peak=0;
   for(let j=Math.floor(i/w*data.length);j<Math.min(data.length,(i+3)/w*data.length);j+=step)peak=Math.max(peak,Math.abs(data[j]));
   const t=(i+1.5)/w*duration,v=1+Math.sqrt(peak)*(h/2-5);
   c.fillStyle=marked.some(item=>item.state==='done'&&item.a<=t&&item.b>t)?'#178571':'#6844ca';
   c.fillRect(i,h/2-v,1.8,2*v);
  }
  c.fillStyle='#201638';c.fillRect(sound.currentTime*w/duration,0,2,h);
 }
 function update(){
  if(!duration)return;
  const t=sound.currentTime,button=$('play');
  seek.value=t;$('clock').textContent=seconds(t)+' / '+seconds(duration);
  button.textContent=sound.paused?'▶':'Ⅱ';
  button.setAttribute('aria-label',(sound.paused?'Play ':'Pause ')+view+' audio');
  for(const i of items){
   const active=!sound.paused&&i.a<=t&&i.b>t;
   if(active&&!i.button.classList.contains('active')&&copy.scrollHeight>copy.clientHeight){
    const top=i.button.getBoundingClientRect().top-copy.getBoundingClientRect().top;
    if(top<0||top>copy.clientHeight-36)copy.scrollTop+=top-50;
   }
   i.button.classList.toggle('active',active);
  }
  paint()
 }
 function silence(){
  sound.pause();sound.removeAttribute('src');sound.load();
  if(url)URL.revokeObjectURL(url);
  url=null;data=null;playing=null;duration=0;
 }
 // When each group is heard, in the original or in the processed audio.
 function times(processed){
  const byGroup=new Map((protectedAudio?.marks||[]).map(m=>[m.g,m]));
  let shift=0;
  return groups.map(g=>{
   const m=processed&&byGroup.get(g),span={start:m?m.start:g.start+shift,end:m?m.end:g.end+shift};
   if(m)shift=m.shift;
   return span;
  });
 }
 // Draws the transcript once. Replaced details keep their original, struck through, beside the replacement.
 function show(){
  const processed=view==='processed'&&!!protectedAudio;
  const clip=processed?protectedAudio.clip:original,words=!source&&!protectedAudio;
  if(playing!==clip){
   silence();
   if(clip){
    playing=clip;data=clip.data;duration=clip.length;seek.max=duration;
    url=URL.createObjectURL(clip.blob());sound.src=url;
   }
  }
  const byGroup=new Map((protectedAudio?.marks||[]).map(m=>[m.g,m]));
  const sounded=({tone:'Beep',silence:'Silence'})[$('mode').value];
  const all=document.createDocumentFragment();items=[];
  let changed=0;
  const heard=times(processed);
  for(const [i,g] of groups.entries()){
   const m=words?g.hidden||g.gone:byGroup.get(g),button=document.createElement('button');
   const state=m?'done':g.suggested?'found':'';
   // Swear words stay blurred on screen whether or not the audio has been processed.
   const curse=g.label==='Profanity',end=g.text.match(trailing)?.[0]||'';
   if(g.cut||g.gone){
    // Nothing takes the place of what was cut, so it is only struck through.
    const was=document.createElement(m?'s':'span');
    was.textContent=g.text.replace(trailing,'');
    button.append(was);button.classList.add('cut');
    button.setAttribute('aria-label',was.textContent+', '+(cutNames[g.label]||cutNames.Correction)+(m?', cut':', kept'));
   }else if(m){
    const was=document.createElement('s'),now=document.createElement('b');
    was.textContent=g.text.replace(trailing,'');
    now.textContent=words?g.alias:curse&&$('mode').value!=='silence'?'Beep':sounded||g.alias;
    if(curse)was.className='veil';
    button.append(was,now,end);
    button.setAttribute('aria-label',(curse?'Swear word':was.textContent)+', replaced with '+now.textContent);
   }else if(curse){
    const word=document.createElement('span');
    word.className='veil';word.textContent=g.text.replace(trailing,'');
    button.append(word,end);
    button.setAttribute('aria-label','Swear word, blurred');
   }else button.textContent=g.text;
   if(state)button.classList.add('tag',state);
   // Only a chip whose state just changed wobbles, one after another.
   if(state&&g.shown!==state){button.classList.add('fresh');button.style.setProperty('--i',changed++)}
   g.shown=state;
   const cuts=g.cut||g.gone;
   button.setAttribute('aria-pressed',cuts?!!g.gone:g.hidden);
   button.title=(cuts?g.gone:g.hidden)?'Keep this in the processed audio':(cuts?'Cut this from':'Replace this in')+' the processed audio';
   button.onclick=()=>{
    const index=items.findIndex(item=>item.button===button);
    // A correction comes back as a whole, and so does a detail inside it.
    if(cuts&&g.fix!==undefined){const back=g.gone;for(const other of groups)if(other.cut&&other.fix===g.fix){other.hidden=!back;other.chosen=true}}
    else{g.hidden=!g.hidden;g.chosen=true}
    refresh();
    items[index].button.focus({preventScroll:true});
   };
   all.append(button);
   items.push({button,state,a:heard[i].start,b:heard[i].end});
  }
  copy.replaceChildren(all);
  $('hear').hidden=!protectedAudio;
  $('hearOriginal').setAttribute('aria-pressed',!processed);
  $('hearProcessed').setAttribute('aria-pressed',processed);
  update()
 }
 $('play').onclick=()=>{
  if(!sound.paused)return sound.pause();
  pause();sound.play().catch(()=>status('Unable to play the recording. Try again.'));
 };
 seek.oninput=()=>{sound.currentTime=+seek.value;update()};
 for(const event of ['play','pause','timeupdate','ended','loadedmetadata'])sound.addEventListener(event,update);
 new ResizeObserver(paint).observe(wave);
 $('hearOriginal').onclick=()=>{view='original';show()};
 $('hearProcessed').onclick=()=>{view='processed';show()};

// Without "pcm" it is a long recording of "length" seconds: "kept" is its compressed {sound, peaks}, or null for only the words.
function load(pcm,chunks,example,file=null,length=pcm.length/rate,kept=null){
 if(!demo)handed=null;
 let prev=-1;
 const timed=chunks.map(({text,timestamp:[start,end]})=>{
  if(!text.trim()||!Number.isFinite(start+end)||start<prev||end<start||start<0||start>=length)throw Error('Word timing was uncertain. Try a clearer clip.');
  prev=start;return {word:text,start,end:Math.min(length,end)}
 });
 if(!timed.length)throw Error('No clear speech found. Try another recording.');
 const words=demo?timed:dictionary.spell(timed,entries);
 reviewing=!demo;
 spoken=demo?null:{pcm,chunks,file,length,kept};
 // Your own recordings share their placeholders, so an older reply still fits.
 if(demo)memory.clear();
 groups=readSpeech(words,demo?[]:hides).map(piece=>({...piece,label:piece.label||'Detail',suggested:!!piece.label,hidden:!!piece.label&&!demo}));
 // Details that were taken back get the later letters: "Omar, sorry, Ahmed" makes Ahmed [Person A].
 const details=groups.filter(g=>g.suggested&&!g.cut);
 for(const g of [...details.filter(g=>g.fix===undefined),...details.filter(g=>g.fix!==undefined)])g.alias=memory.alias({label:g.label,text:g.said});
 source=pcm;total=length;long=pcm?null:kept;original=pcm?samples(pcm):kept&&packed(kept);protectedAudio=null;view='original';pressed=new Map();
 panel.classList.toggle('wordsOnly',!original);
 $('panel').hidden=false;
 // Restart the entrance so a new recording settles into place.
 panel.classList.remove('arrive');void panel.offsetWidth;panel.classList.add('arrive');
 $('discard').hidden=demo;
 $('title').textContent=demo?example.title:file?.name||'Your recording';
 $('why').textContent=demo?example.why:pcm?'':!kept?'Only the words of this recording were kept.':'A long recording, so its audio is compressed. The private details are cut from it when you ask for that version.'
  +(kept.sound.length/rate<length-5?' The audio covers the first '+seconds(Math.round(kept.sound.length/rate))+'.':'');$('why').hidden=!demo&&!!pcm;
 $('origin').textContent=demo?'Fictional example · Saved timings':'Nano · '+words.length+' timed words';
 refresh()
}
// A category acts only on this clip. Mixed counts preserve one-off choices.
function categories(suggested){
 const row=$('categories');
 row.replaceChildren();
 row.hidden=!reviewing||!suggested.length;
 if(row.hidden)return;
 // Private details first, then what can be tidied away.
 let section;
 for(const label of new Set([...suggested.filter(g=>!g.cut),...suggested.filter(g=>g.cut)].map(g=>g.label))){
  const matches=suggested.filter(g=>g.label===label),tidying=matches[0].cut;
  if(section!==tidying){
   const heading=document.createElement('b');
   heading.textContent=tidying?'Tidy up':'Redact';
   row.append(heading);section=tidying;
  }
  const n=units(matches.filter(g=>g.hidden)),total=units(matches),all=n===total;
  const chip=document.createElement('button'),count=document.createElement('span');
  chip.textContent=chipNames[label]||label;
  count.textContent=n+'/'+total;
  chip.append(count);
  const now=all?'true':n?'mixed':'false';
  chip.setAttribute('aria-pressed',now);
  if(pressed.has(label)&&pressed.get(label)!==now)chip.classList.add('fresh');
  pressed.set(label,now);
  chip.setAttribute('aria-label',(chipNames[label]||label)+', '+n+' of '+total+(tidying?' cut':' redacted'));
  chip.title=(all?'Restore':tidying?'Cut':'Redact')+' all occurrences in this recording';
  const index=row.children.length;
  chip.onclick=()=>{
   for(const g of matches){g.hidden=!all;g.chosen=true}
   refresh();
   row.children[index].focus({preventScroll:true});
  };
  row.append(chip);
 }
}
function refresh(){
 pause();
 // Everything inside a correction goes with it, private details included.
 const fixes=new Set(groups.filter(g=>g.cut&&g.hidden&&g.fix!==undefined).map(g=>g.fix));
 for(const g of groups)g.gone=g.cut&&g.hidden||fixes.has(g.fix);
 const hidden=groups.filter(g=>g.hidden||g.gone),suggested=groups.filter(g=>g.suggested&&(g.cut||!g.gone));
 const details=suggested.filter(g=>!g.cut),replaced=hidden.filter(g=>!g.gone),cuts=hidden.filter(g=>g.cut);
 reviewing||=hidden.length>0;
 categories(suggested);
 const remaining=details.filter(g=>!g.hidden).length;
 for(const g of replaced)g.alias??=memory.alias(g);
 const before=!!protectedAudio;
 protectedAudio=hidden.length&&source?render(source,hidden,$('mode').value,voices):null;cutting++;
 if(protectedAudio)protectedAudio.clip=samples(protectedAudio.pcm);
 // Play the result as soon as there is one. After that the listener's choice stands.
 if(!protectedAudio)view='original';
 else if(!before)view='processed';
 $('clear').hidden=!reviewing||(!hidden.length&&!suggested.length);
 // An example has nothing worth keeping. A download is for your own recording.
 $('save').hidden=demo||!hidden.length||!original;$('save').disabled=false;$('save').textContent=source?'Download WAV ↓':'Cut the audio';
 $('original').hidden=demo||!original;$('small').hidden=demo||!protectedAudio;$('download').hidden=demo;
 $('all').hidden=!remaining||reviewing;
 $('clear').textContent=hidden.length?'Restore all':details.length?'Redact all':'Tidy up';
 // Unless silenced, selected swear words are bleeped, so spoken aliases only apply when something else is replaced too.
 const mode=$('mode').value,bleeped=mode==='tone'||replaced.every(g=>g.label==='Profanity');
 const sounded=!original?'placeholders':mode==='silence'?'silence':bleeped?'a beep':'spoken aliases';
 const tidied=cuts.length?fillers(cuts)+(original&&mode==='silence'?' muted':' cut'):'';
 $('summary').textContent=(details.length?tally(details)+' detected':'No automatic matches')
  +(replaced.length?' · '+replaced.length+' replaced with '+sounded:'')
  +(reviewing&&remaining?' · '+remaining+(original?' kept in audio and text':' kept in the text'):'')
  +(tidied&&' · '+tidied);
 show();
 // The same edit as text: placeholders stand in for each replaced detail.
 $('copy').textContent='Copy text';
 const text=$('text');
 text.replaceChildren();
 write(text,groups.map(g=>({...g,alias:g.hidden&&g.alias})));
 $('subtitles').hidden=demo;
 // Only placeholders can be swapped back, and a bleep has nothing to remember.
 $('back').hidden=!reviewing||!replaced.some(g=>g.label!=='Profanity');
 putBack();
 // Any change to the words puts them back as spoken.
 styled++;rewritten=written='';$('style').value='spoken';$('style').hidden=demo;$('getStyle').hidden=true;
 $('prompt').hidden=demo&&!reviewing;
 $('promptTitle').textContent=replaced.length?'Redacted text':cuts.length?'Tidied text':'Transcript';
 $('promptNote').textContent=(replaced.length?tally(replaced)+' replaced with placeholders':'All details are visible')
  +(cuts.length?' · '+fillers(cuts)+' left out':'');
 if(!demo)echo();
}
$('all').onclick=()=>{for(const g of groups)if(g.suggested)g.hidden=true;refresh()};
$('clear').onclick=()=>{const restore=groups.some(g=>g.hidden);
 reviewing=!restore;
 for(const g of groups)g.hidden=!restore&&g.suggested;
 refresh()};
$('mode').onchange=refresh;
$('save').onclick=()=>{
 if(protectedAudio)return source?download(wav(protectedAudio.pcm),'coho-processed.wav'):download(protectedAudio.clip.blob(),'coho-processed.ogg');
 if(long)cutLong();
};
// A long recording is cut only when you ask for it, a minute at a time.
async function cutLong(){
 const run=++cutting,button=$('save'),hidden=groups.filter(g=>g.hidden||g.gone);
 button.disabled=true;button.textContent='Cutting…';
 try{
  const result=await opus.cut(long.sound,hidden,$('mode').value,voices,done=>{
   if(run===cutting)button.textContent='Cutting… '+Math.round(done*100)+'%';
   return run===cutting;
  });
  if(run!==cutting||!result)return;
  protectedAudio={marks:result.marks,clip:packed(result)};view='processed';
  show();
  button.textContent='Download audio ↓';$('small').hidden=true;
 }catch(e){if(run===cutting){button.textContent='Cut the audio';status(e.message)}}
 finally{if(run===cutting)button.disabled=false}
}
async function small(button,make,name){
 const label=button.textContent;
 button.disabled=true;button.textContent='Compressing…';
 try{download(await make(),name)}catch(e){status(e.message)}
 button.disabled=false;button.textContent=label;
}
$('small').onclick=()=>small($('small'),async()=>opus.ogg(await opus.compress(protectedAudio.pcm)),'coho-processed.ogg');
$('original').onclick=()=>small($('original'),async()=>source?opus.ogg(await opus.compress(source)):original.blob(),'coho-original.ogg');
// The text on screen, in the style you chose.
$('download').onclick=()=>download(new Blob([$('text').innerText.trim()+'\n'],{type:'text/plain'}),'coho-text.txt');
// Every piece of the finished text, with placeholders where a detail was replaced and null where something was cut.
const masked=(list=groups)=>mend(list).map((text,i)=>text&&groups[i].hidden&&groups[i].alias?'['+groups[i].alias+']'+(text.match(trailing)?.[0]||''):text);
// Subtitles follow the audio you download. An opened video keeps its own timing, so its captions do too.
$('subtitles').onclick=()=>{
 const processed=!!protectedAudio&&!spoken?.file?.video,heard=times(processed);
 const srt=subtitles(masked().map((text,i)=>({text,...heard[i]})),processed?protectedAudio.clip.length:total);
 download(new Blob([srt],{type:'application/x-subrip'}),'coho-subtitles.srt')
};
// Paste a reply that uses the placeholders, and the real details go back in.
function putBack(){
 const reply=$('reply').value,out=$('restored'),{parts,unknown}=memory.restore(reply),count=parts.filter(part=>part.alias).length;
 out.replaceChildren(...parts.map(({text,alias})=>{
  if(!alias)return text;
  const mark=document.createElement('mark');mark.textContent=text;return mark;
 }));
 out.hidden=$('backCopy').hidden=!reply.trim();
 $('backNote').textContent=!reply.trim()?'Paste the reply you got. The placeholders turn back into the real details, in this tab.'
  :unknown.length?'No match for '+unknown.map(alias=>'['+alias+']').join(', ')+'. The rest is back in.'
  :count?plural(count,'placeholder')+' put back':'No placeholders found in that text.';
}
$('reply').oninput=putBack;
function copier(button,from,label){
 button.onclick=async()=>{
  try{
   await navigator.clipboard.writeText(from.textContent.trim());
   button.textContent='Copied ✓';button.classList.add('ok');
  }catch{
   // Clipboard access can be blocked. Select the text so Ctrl+C still works.
   getSelection().selectAllChildren(from);
   button.textContent='Selected · press Ctrl+C';
  }
  setTimeout(()=>{button.textContent=label;button.classList.remove('ok')},2200)
 };
}
copier($('copy'),$('text'),'Copy text');
copier($('backCopy'),$('restored'),'Copy with real names');

 function discard(){
  rewriting.cancel();styled++;
  cutting++;silence();copy.replaceChildren();items=[];groups=[];source=protectedAudio=spoken=long=original=null;
  memory.clear();$('reply').value='';$('restored').replaceChildren();
  $('text').replaceChildren();$('categories').replaceChildren();
  wave.getContext('2d').clearRect(0,0,wave.width,wave.height);
  panel.hidden=true;
 }
 $('discard').onclick=()=>{handed=null;discard();pending=null;if(shown)saved.remove(shown).then(library,()=>{});shown='';status('Recording discarded.');state('idle')};
 // Reads the recording again with the latest dictionary. What you switched by hand stays as you left it.
 function reread(){
  if(!spoken||panel.hidden)return;
  const chosen=groups.filter(g=>g.chosen);
  load(spoken.pcm,spoken.chunks,null,spoken.file,spoken.length,spoken.kept);
  for(const old of chosen){
   const g=groups.find(g=>g.start===old.start&&g.end===old.end&&g.cut===old.cut);
   if(g){g.hidden=old.hidden;g.chosen=true}
  }
  if(chosen.length)refresh();
 }
 // The finished text, with placeholders for what is hidden. "exact" has every word that was said. "safe" has a placeholder for
 // every detail, also those you chose to show, and is all the rewriting model ever sees.
 function texts(){
  const join=list=>list.filter(text=>text!==null).join(' ');
  return {redacted:join(masked()),exact:join(masked(whole())),
   safe:join(mend(groups).map((text,i)=>text&&groups[i].alias&&(groups[i].hidden||groups[i].suggested)?'['+groups[i].alias+']'+(text.match(trailing)?.[0]||''):text))};
 }
 const whole=()=>groups.map(g=>({...g,gone:false}));
 // The same text in pieces, for the floating recorder: "at" is what to flip to hide or show that piece.
 function pieces(style,rewritten){
  if(!rewritten)return masked(style==='exact'?whole():groups).flatMap((text,i)=>{
   const g=groups[i],hidden=!g.cut&&g.hidden&&!!g.alias;
   return text===null?[]:[{text:text+' ',hidden,found:!g.cut&&g.suggested,at:g.cut?null:i}];
  });
  return rewritten.split(/(\[[^\]\n]+\])/).filter(Boolean).map(text=>{
   const alias=text.match(/^\[(.+)\]$/)?.[1],same=alias?groups.filter(g=>g.alias===alias):[];
   if(!same.length)return {text,hidden:false,at:null};
   const hidden=same.some(g=>g.hidden);
   return {text:hidden?text:memory.restore(text).parts.map(part=>part.text).join(''),hidden,found:true,at:alias};
  });
 }
 function flip(at){
  const same=typeof at==='number'?[groups[at]]:groups.filter(g=>g.alias===at),hidden=!same.some(g=>g.hidden);
  for(const g of same){g.hidden=hidden;g.chosen=true}
  refresh();
 }
 function hideAll(on){
  for(const g of groups)if(g.suggested&&!g.cut)g.hidden=on;
  refresh();
 }
 // The chosen style, for the text on screen. The tidied text is always one choice away.
 async function restyle(style){
  const run=++styled,download=$('getStyle'),gpu=device(),note=text=>{if(run===styled)$('promptNote').textContent=text};
  rewriting.cancel();download.hidden=true;
  if(style==='spoken')return refresh();
  if(style==='exact'){
   showText(texts().exact);
   return note('Every word you said, with the “um”s and corrections. The audio is not changed.');
  }
  const loading=mb=>note(writerLoading(mb));
  try{
   if(!await rewriting.held(gpu)){
    if(run!==styled)return;
    note('Rewriting uses a second, smaller model. It downloads once and also runs in this tab.');
    download.textContent='Download · '+rewriting.megabytes(gpu)+' MB';download.hidden=false;
    await new Promise(go=>download.onclick=go);
    if(run!==styled)return;
    download.hidden=true;
   }
   if(run!==styled)return;
   note('Rewriting…');
   const {text,kept,rough,of}=await rewriting.rewrite(texts().safe,style,{gpu,loading,writing:part=>{if(run===styled)$('text').textContent=part}});
   if(run!==styled)return;
   if(kept){refresh();$('promptNote').textContent='Kept as spoken: the rewrite '+kept+'.';return}
   written=text;rewritten=pieces(style,text).map(piece=>piece.text).join('');showRewritten(style);
   if(rough)$('promptNote').textContent+=' '+rough+' of '+of+' parts are as you said them.';
  }catch(e){
   if(run!==styled||e.message==='Cancelled')return;
   refresh();$('promptNote').textContent=e.message;
  }
 }
 function showText(text){
  $('text').replaceChildren(...text.split(/(\[[^\]\n]+\])/).map(part=>{
   if(!/^\[/.test(part))return part;
   const mark=document.createElement('mark');mark.textContent=part;return mark;
  }));
 }
 function showRewritten(style){
  showText(rewritten);
  $('promptNote').textContent='Rewritten as '+({polished:'clean sentences',email:'an email',message:'a message',notes:'notes'})[style]+' on this device. Check it still says what you meant.';
 }
 $('style').onchange=()=>restyle($('style').value);
 // Which words a command means: everything, a kind, the nth detail, a placeholder or the words themselves.
 function find({all,kinds,nth,alias,words}){
  const details=groups.filter(g=>g.suggested&&!g.cut&&!g.gone),same=g=>groups.filter(other=>other===g||!other.cut&&other.alias&&other.alias===g.alias&&g.alias!=='bleep');
  if(all)return details;
  if(alias)return groups.filter(g=>!g.cut&&g.alias?.toLowerCase()===alias);
  if(nth){
   const list=[];
   for(const g of details)if((!kinds||kinds.includes(g.label))&&!list.some(other=>other.alias===g.alias&&g.alias!=='bleep'))list.push(g);
   const g=list.at(nth>0?nth-1:nth);
   return g?same(g):[];
  }
  if(kinds)return groups.filter(g=>kinds.includes(g.label)&&(g.cut||!g.gone));
  const core=text=>text.toLowerCase().replace(/['’]s\b/g,'').replace(/[^\p{L}\p{N} ]/gu,'').replace(/\s+/g,' ').trim(),want=core(words),found=[];
  for(let i=0;i<groups.length;i++){
   let text='';
   for(let n=i;n<groups.length&&n<i+5&&text.length<want.length;n++){
    text=(text+' '+core(groups[n].text)).trim();
    // A name on its own also means the full name.
    if(text===want||n===i&&groups[n].suggested&&text.split(' ').includes(want)){found.push(...groups.slice(i,n+1));break}
   }
  }
  return found.length?found:details.filter(g=>core(g.text).split(' ').some(word=>close(word,want)));
 }
 function setHidden(list,hidden){
  const fixes=new Set(list.filter(g=>g.cut&&g.fix!==undefined).map(g=>g.fix));
  for(const g of groups)if(list.includes(g)||g.cut&&fixes.has(g.fix)){g.hidden=hidden;g.chosen=true}
  refresh();
 }
 return {find,setHidden,restyle,get written(){return written},get shown(){return !panel.hidden&&groups.length>0},
  marks:()=>groups.map(g=>g.hidden),
  putMarks(list){if(list.length===groups.length){groups.forEach((g,i)=>{g.hidden=list[i]});refresh()}},
  plain:(style,rewritten)=>rewritten?memory.restore(rewritten).parts.map(part=>part.text).join(''):mend(style==='exact'?whole():groups).filter(text=>text!==null).join(' '),
  load,discard,reread,texts,pieces,flip,hideAll,preview:memory.preview,restore:memory.restore}
}
const sample=editor(true),personal=editor(false);
let inflight,warmClip,missing=Infinity;
// The saved recording on the card, and the one that is being made.
let shown='',keeping=null;
// The recording was started from the floating recorder or the extension, so the text goes there and the page stays put.
const elsewhere=()=>floating.isOpen()||remote;
const device=()=>$('device').value==='gpu';
// The two parts of Nano for each engine, in MB. With the runtime that makes the size of a first download.
const whole=()=>device()?405:580;
const parts=()=>device()?{encoder_model_q4f16:292,decoder_model_merged_q4f16:81}:{encoder_model_q4:424,decoder_model_merged_q4:120};
// Looks up how many MB this browser still has to download for the chosen engine. Nothing is missing once both parts are here.
async function look(){
 const gpu=device(),sizes=parts(),names=Object.keys(sizes),have=await stored('cohere-transcribe-2.0-nano-ONNX',names);
 if(gpu!==device())return;
 missing=have.length===names.length?0:whole()-have.reduce((sum,name)=>sum+sizes[name],0);
 if((document.documentElement.dataset.phase||'idle')==='idle')state('idle');
}
function state(phase){
 const busy=phase!=='idle',recording=phase==='recording';
 // The button always names what a press will do. Until the model is in this browser, that is a download.
 const fetching=!ready&&missing>0;
 // The backdrop reads this and holds still while the model is busy.
 document.documentElement.dataset.phase=phase;
 $('command').disabled=busy||fetching;
 $('commandHint').hidden=!fetching;
 $('autoCall').disabled=!ready;
 if(!ready&&floating.settings.auto)floating.flip('auto',false);
 $('shareHint').textContent=ready?'Each recording includes your mic and shared audio. Tell others before recording.':fetching?'Download Nano to enable automatic recording.':phase==='loading'?'Preparing Nano for calls…':'Load Nano to use automatic recording.';
 $('device').disabled=busy;$('mic').disabled=busy&&!recording;$('open').disabled=busy;
 $('micText').textContent=recording?'Stop & process':phase==='working'?'Processing…':phase==='asking'?'Starting microphone…'
  :phase==='loading'?(fetching?'Downloading model…':'Loading model…'):ready?'Record my voice':!fetching?'Load & record':(missing<whole()?'Finish download · ':'Download model · ')+Math.min(missing,whole())+' MB';
 $('mic').classList.toggle('get',fetching&&(phase==='idle'||phase==='loading'));
 $('mic').classList.toggle('on',recording);
 $('live').hidden=!recording&&phase!=='working';
 $('retry').hidden=busy||!pending;$('again').hidden=true;
 for(const button of $('savedList').querySelectorAll('button'))button.disabled=busy;
 $('cancel').hidden=!busy&&!pending;
 $('progress').hidden=!['working','loading'].includes(phase);
 $('progress').removeAttribute('value');
 $('review').inert=$('panel').inert=$('examples').inert=busy;
}
const writerLoading=mb=>mb<rewriting.megabytes(device())*.99?'Loading the rewriting model · '+mb+' MB of '+rewriting.megabytes(device())+' MB':'Warming up the rewriting model…';
function terminate(){
 serial++;ready=false;worker?.terminate();worker=null;
 inflight?.reject(Error('Cancelled'));inflight=null;
}
function request(samples){
 if(inflight)throw Error('Model is busy.');
 return new Promise((resolve,reject)=>{
  inflight={resolve,reject};
  worker.postMessage({samples,gpu:device()},[samples.buffer]);
 })
}
async function infer(pcm){
 const ctx=new OfflineAudioContext(1,Math.ceil(pcm.length*16000/rate),16000);
 const b=ctx.createBuffer(1,pcm.length,rate);b.copyToChannel(pcm,0);
 const node=ctx.createBufferSource();node.buffer=b;node.connect(ctx.destination);node.start();
 const id=serial;
 const samples=(await ctx.startRendering()).getChannelData(0).slice();
 if(id!==serial)throw Error('Cancelled');
 return request(samples)
}
// "next" is what to do once the model is ready, such as reading the file you opened.
// Loading it ahead of time, "ahead", leaves you on the page with the button ready.
async function prepare(next,ahead=false){
 const id=++serial,had=!missing;
 state('loading');status(next===command?'Loading Nano, so it can hear your command.':ahead?'Loading Nano, so it is ready when you are.':next?(had?'Loading Nano for your file.':'Downloading Nano to this browser first. Your file is next.')
  :had?'Loading Nano. Recording will start automatically. Wait for the waveform to speak.':'Downloading Nano to this browser. Nothing is recorded yet.');
 try{
  const size=device()?375:548;
  worker=new Worker('stream.js',{type:'module'});
  worker.onerror=()=>{inflight?.reject(Error('Worker unavailable'));inflight=null};
  worker.onmessage=({data:d})=>{
   if(d.mb!==undefined){
    if(!ready){
     $('progress').value=Math.min(.99,d.mb/size);
     if(d.mb>=size-5){
      $('micText').textContent='Preparing Nano…';
      status(had&&!next&&!ahead?'Almost ready. Wait for the waveform to speak.':'Preparing Nano…');
     }else if(!had)status('Downloading Nano · '+d.mb+' MB of about '+size+' MB');
    }
    return
   }
   const job=inflight;inflight=null;
   if(d.error)job?.reject(Error('Transcription failed'));
   else job?.resolve(d.result?.chunks||[]);
  };
  await infer(warmClip);
  if(id!==serial)return;
  ready=true;missing=0;
  if(next)return next();
  if(ahead){state('idle');return status('')}
  // Load & record goes straight to recording. A press on Download model only downloads:
  // the button then changes to Record my voice and waits. The same if the tab was left meanwhile.
  if(had&&(document.visibilityState==='visible'||elsewhere()))return record();
  state('idle');status('Nano is ready. Press Record my voice to start.');
 }catch{
  if(id!==serial)return;
  terminate();state('idle');status('Nano could not start. Check your connection or choose CPU under Tools.');look()
 }
}
function release(s){
 if(!s)return;
 clearTimeout(s.flush);s.done?.();
 s.stream?.getTracks().forEach(t=>t.stop());
 s.node?.disconnect();s.input?.disconnect();s.extra?.disconnect();
 if(s.ctx.state!=='closed')s.ctx.close().catch(()=>{});
 if(session===s)session=null;
}
function clearLive(){
 $('draft').replaceChildren();
 const c=$('meter');c.getContext('2d').clearRect(0,0,c.width,c.height);
}
function cancel(){
 keeping?.drop().then(library,()=>{});keeping=null;
 release(session);terminate();pending=null;clearLive();state('idle');
 // A download that was stopped may have left some of it here.
 look()
}
$('cancel').onclick=()=>{cancel();status('Cancelled. No audio was saved.')};
// Leaving in the middle of a recording keeps what was saved of it.
addEventListener('pagehide',()=>{if(session)save(session);keeping=null;cancel();computer.stop()});

// The computer's sound joins the microphone, also halfway through a recording.
$('system').hidden=!computer.supported;
async function toggleSound(){
 if(computer.isOn())return computer.stop();
 try{
  await computer.start();
  if(document.documentElement.dataset.phase!=='idle')return;
  if(!ready&&!missing)prepare(null,true);
  else status('');
 }catch(e){status(e.message)}
}
$('system').onclick=toggleSound;
$('soundOff').onclick=()=>{computer.stop();$('toolsToggle').focus({preventScroll:true})};
$('autoCall').onchange=()=>floating.flip('auto',$('autoCall').checked);
let shareId=0;
let probing=null;
computer.tell({
 change(){
  const on=computer.isOn(),s=session;
  shareId++;
  $('sharing').hidden=!on;
  if(!on)floating.flip('auto',false);
  if(on&&s&&!s.done)s.shared=true;
  if(!on&&s?.alone&&!s.finishing){
   if(s.node){s.unasked=true;finish(s)}
   else{cancel();status('Sharing ended before recording started.')}
  }
  $('system').setAttribute('aria-pressed',on);$('system').textContent=on?'Stop PC sound':'Add PC sound';
  if(s?.node&&!s.finishing&&!s.done){
   s.extra?.disconnect();s.extra=computer.source(s.ctx);s.extra?.connect(s.node);
   status(on?'Recording your microphone and the computer.':'The computer’s sound stopped. Your microphone is still recording.');
  }
  floating.sound();
 },
 // Nano decides whether it is speech: music and noise come back with hardly any words. What it heard is dropped again.
 async talk(heard){
  const idle=()=>document.documentElement.dataset.phase==='idle';
  const current=shareId;
  const canListen=()=>current===shareId&&computer.isOn()&&(floating.isOpen()||floating.settings.auto)&&ready&&idle();
  if(!canListen()||inflight||probing)return;
  try{
   probing=infer(heard);
   if((await probing).length<8||!canListen())return;
  }catch{return}
  finally{probing=null}
  computer.hush();
  if(!floating.settings.auto)return floating.heard();
  remote=false;wanted='';record(true);
 },
});
$('device').onchange=async()=>{terminate();status('');look()};
const check=()=>finalize(pending);
$('retry').onclick=()=>ready?check():prepare(check);
const press=()=>{if($('mic').disabled)return;if(!session)wanted='';session?finish(session):ready?record():prepare()};
$('mic').onclick=()=>{remote=false;press()};

// The floating recorder gets the text as soon as a recording is finished, in the style chosen there.
$('float').hidden=!floating.supported;
$('float').onclick=()=>floating.open({press,sound:toggleSound,command:()=>listen(),
 // Hiding and showing words there is the same edit as on the card here.
 flip:at=>{if(handed)personal.flip(at)},hide:on=>{if(handed)personal.hideAll(on)},restore:personal.restore,styled:offerWriter,closed(){handed=null},
 // Another style for the text that is already there. Without one, the choice waits for the next recording.
 restyle(style){if(!handed&&!current||document.documentElement.dataset.phase!=='idle')return false;handOver(style,true);return true}})
 .catch(()=>status('The floating recorder could not open. Press the button again.'));
// Picking a style there offers the rewriting model right away, so the first recording does not have to wait for it.
let owed='';
// The text the floating recorder is showing: its style, and the rewritten text with every detail as a placeholder.
let handed=null;
function echo(){if(handed)floating.redraw(personal.pieces(handed.style,handed.rewritten),handed.style)}
async function offerWriter(style){
 const gpu=device();
 floating.offer(rewriting.writes(style)&&!await rewriting.held(gpu)&&'Get the rewriting model · '+rewriting.megabytes(gpu)+' MB',async()=>{
  try{
   await rewriting.fetchModel({gpu,loading:mb=>floating.progress(writerLoading(mb))});
   floating.progress('');
   // A recording that was waiting for the model gets its notes now.
   if(owed===style)handOver(style,true);
  }catch(e){if(e.message!=='Cancelled')floating.progress(e.message)}
 });
}
// An optional browser extension can press the button from any other tab and gets the text back. The page is complete without it.
let remote=false;
document.addEventListener('coho:toggle',()=>{remote=true;press()});
// "again" is the same recording in another style, so what you hid or showed by hand stays that way.
let handing=0,current=0,writing=0;
// "unasked" is a recording that also stopped by itself.
async function handOver(style=floating.take(),again=false,unasked=false){
 const run=current=++handing;
 try{await hand(style,again,run,unasked)}finally{if(current===run)current=0}
}
async function hand(style,again,run,unasked){
 const gpu=device(),asked=remote;
 // The newest choice takes over from a rewrite that is still going.
 if(writing){writing=0;rewriting.cancel()}
 remote=false;owed='';handed=null;offerWriter(style);
 if(!again&&!floating.settings.hide)personal.hideAll(false);
 let rewritten='',note='';
 if(rewriting.writes(style)){
  const here=await rewriting.held(gpu);
  if(run!==handing)return;
  if(!here){owed=style;note='Kept as spoken until you get the rewriting model'}
  else try{
   writing=run;floating.progress('Rewriting…');
   const result=await rewriting.rewrite(personal.texts().safe,style,{gpu,loading:mb=>floating.progress(writerLoading(mb)),writing:(part,n,of)=>floating.progress(of>1?'Writing part '+n+' of '+of:'Rewriting…',part)});
   // The model only ever sees placeholders. The real details go in afterwards when you want them.
   if(result.kept)note='Kept as spoken: the rewrite '+result.kept;
   else{
    rewritten=result.text;
    note=result.rough?result.rough+' of '+result.of+' parts are as you said them':'Rewritten · read it before you send it';
   }
  }catch(e){
   // A newer recording or a discard took over.
   if(e.message==='Cancelled')return;
   note='Kept as spoken: '+e.message;
  }finally{if(writing===run)writing=0}
  if(run!==handing)return;
 }
 handed={style,rewritten};
 const list=personal.pieces(style,rewritten),text=list.map(piece=>piece.text).join('').trim();
 floating.deliver(list,note||(unasked?'The talking stopped, so I did too':''),style,unasked);
 if(asked)document.dispatchEvent(new CustomEvent('coho:text',{detail:text}));
}

// Voice commands. Press the button, say it, and it stops listening by itself. Nothing of it is saved.
let before=null,wanted='',unsaid=null,sure=0;
async function command(){
 if(!ready)return prepare(command);
 pause();
 const id=++serial,html=document.documentElement;
 const over=()=>{if(html.dataset.command===String(id))delete html.dataset.command};
 html.dataset.command=id;state('asking');status('Allow microphone access to say a command.');
 let s;
 try{
  const ctx=new AudioContext({sampleRate:rate});
  s=session={ctx,id,blocks:[],levels:[],used:0};
  await ctx.resume();
  s.stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1},video:false});
  await ctx.audioWorklet.addModule('capture.js');
  if(id!==serial)throw Error('Cancelled');
  s.input=ctx.createMediaStreamSource(s.stream);
  s.node=new AudioWorkletNode(ctx,'capture',{channelCount:1,channelCountMode:'explicit'});
  let top=0,quiet=0,loud=0;
  const heard=await new Promise(done=>{
   s.done=()=>done(loud>0);
   s.node.port.onmessage=({data})=>{
    if(session!==s)return done(false);
    if(!data)return;
    s.blocks.push(data);s.used+=data.length;
    let peak=0;for(const x of data)peak=Math.max(peak,Math.abs(x));
    top=Math.max(top,peak);if(peak>.02)loud++;
    draw(s,peak);$('time').textContent=seconds(s.used/rate);
    quiet=peak<Math.max(.012,top*.12)?quiet+data.length:0;
    // It ends a second after you do, or when nobody says anything. A click or the chime is over within two blocks and speech is not.
    if(loud>2?quiet>rate*1.1||s.used>rate*12:s.used>rate*6)done(loud>0);
   };
   s.input.connect(s.node).connect(ctx.destination);
   clearLive();$('time').textContent='0:00';$('draft').textContent='Such as “copy the tidied one”, “show the first name” or “make it an email”.';
   state('recording');$('micText').textContent='Listening…';status('Say what you want done.');
  });
  const pcm=new Float32Array(s.used);
  s.blocks.forEach((b,i)=>pcm.set(b,i*2048));
  release(s);
  if(id!==serial)return;
  state('working');status('Working it out…');
  if(probing)await probing.catch(()=>{});
  const words=heard?await infer(pcm):[];
  if(id!==serial)return;
  clearLive();state('idle');status('');over();
  await obey(words.map(c=>c.text).join(' '));
 }catch(e){
  if(s)release(s);
  if(id!==serial)return;
  clearLive();state('idle');
  answer(e.name==='NotAllowedError'?'Microphone access is blocked. Allow it in site settings and try again.':'That command could not be heard. Try again.');
 }finally{over()}
}
const listen=()=>{if(!$('command').disabled)command()};
$('command').onclick=listen;
// Says what was done, here and in the floating recorder.
async function answer(text){
 if(!text)return;
 status(text);floating.progress(text);echo();
}
async function obey(text){
 const order=commands.read(text);
 // The floating recorder first has to notice that the page is idle again.
 await new Promise(go=>setTimeout(go));
 if(!order)return answer(text.trim()?'I heard “'+(text.trim().length>60?text.trim().slice(0,60)+'…':text.trim())+'” and don’t know that one. Ask “what can I say?”':'I didn’t hear anything. Press it and say it again.');
 try{await answer(await carryOut(order))}catch(e){await answer(e.message)}
}
const looks={spoken:'the tidied text',exact:'the word for word text',email:'the email',message:'the message',notes:'the notes',polished:'the polished text'};
async function copyOut(text){
 if(floating.isOpen()?await floating.put(text):await navigator.clipboard.writeText(text).then(()=>true,()=>false))return;
 throw Error('The browser blocked copying. Click in the window once and try again.');
}
async function carryOut(order){
 const needs=()=>{if(!personal.shown)throw Error('There is no recording to do that with yet.')};
 const press=(id,missing)=>{const button=$('my-'+id);if(button.hidden||button.disabled)throw Error(missing);button.click()};
 // Changes to what is hidden can be undone.
 const mark=()=>{unsaid=personal.marks()};
 switch(order.do){
  case 'nothing':return 'Okay, nothing changed.';
  case 'help':return commands.HELP;
  case 'undo':
   needs();if(!unsaid)return 'There is nothing to undo.';
   {const now=personal.marks();personal.putMarks(unsaid);unsaid=now}
   return 'Undone.';
  case 'copy':{
   needs();
   if(order.style&&rewriting.writes(order.style)){
    const said=await carryOut({do:'style',style:order.style});
    // The floating recorder copies by itself.
    if(floating.isOpen()||!personal.written)return said;
    await copyOut($('my-text').textContent.trim());
    return 'Copied '+looks[order.style]+' · check it before you send it';
   }
   const now=handed||{style:$('my-style').value,rewritten:personal.written},style=order.style||now.style,rewritten=order.style?'':now.rewritten;
   if(order.style&&handed)handed={style,rewritten:''};
   else if(order.style){$('my-style').value=style;await personal.restyle(style)}
   const text=order.hidden===false?personal.plain(style,rewritten):order.hidden?rewritten||personal.texts().safe
    :handed?personal.pieces(style,rewritten).map(piece=>piece.text).join(''):$('my-text').textContent;
   await copyOut(text.trim());
   return 'Copied '+(looks[order.style]||(order.hidden===false?'it with the real details':order.hidden?'it with the details hidden':'it'))+' · paste it anywhere';
  }
  case 'style':
   needs();
   if(floating.isOpen()){await handOver(order.style,!!handed);return ''}
   $('my-style').value=order.style;
   if(rewriting.writes(order.style)&&!await rewriting.held(device())){
    personal.restyle(order.style);
    return 'That needs the rewriting model. Press Download under the text, only once.';
   }
   await personal.restyle(order.style);
   return $('my-style').value===order.style?(order.style==='notes'?'Here are ':'Here is ')+looks[order.style]+'.':$('my-promptNote').textContent;
  case 'show':case 'hide':{
   needs();
   const list=personal.find(order),hidden=order.do==='hide';
   if(!list.length)throw Error('I couldn’t find '+(order.words?'“'+order.words+'”':'that')+' in this recording.');
   const change=list.filter(g=>!!g.hidden!==hidden),cut=list[0].cut;
   if(!change.length)return cut?hidden?'Those are already cut.':'Those are already in.':'That is already '+(hidden?'hidden.':'showing.');
   mark();personal.setHidden(list,hidden);
   const what=order.all?'Everything':[...new Set(change.map(g=>g.text.replace(trailing,'')))].slice(0,3).join(', ');
   // Saying a hidden name on screen would show it again.
   return cut?plural(change.length,'word')+(hidden?' cut.':' put back.'):order.all?hidden?'All details are hidden.':'All details are showing.':hidden?plural(change.length,'word')+' hidden.':'Showing '+what+'.';
  }
  case 'mode':needs();$('my-mode').value=order.mode;$('my-mode').onchange();return 'Details are replaced with '+({tone:'a beep',silence:'silence',voice:'spoken aliases'})[order.mode]+' now.';
  case 'play':
   needs();
   if(order.version==='processed'&&$('my-hear').hidden)throw Error('There is no processed version yet.');
   if(order.version&&!$('my-hear').hidden)$(order.version==='original'?'my-hearOriginal':'my-hearProcessed').click();
   if(!$('my-sound').src)throw Error('Only the words of this recording were kept.');
   if($('my-sound').paused)$('my-play').click();
   return 'Playing.';
  case 'pause':pause();return 'Paused.';
  case 'download':
   needs();
   if(order.what==='audio'&&$('my-save').hidden&&!$('my-original').hidden)return 'Nothing is hidden, so there is only the original. Say “download the original audio”.';
   press({audio:'save',text:'download'}[order.what]||order.what,'There is no '+({audio:'processed audio',small:'processed audio',original:'audio'}[order.what]||order.what)+' to download for this recording.');
   return order.what==='audio'&&$('my-save').textContent.startsWith('Cut')?'Cutting the audio first. Ask again when it is done.':'Downloading.';
  case 'discard':needs();sure=Date.now();return 'Discard this recording for good? Say “yes” as your next command.';
  case 'yes':
   if(Date.now()-sure>60000)return 'There is nothing to confirm.';
   sure=0;$('my-discard').click();return 'Recording discarded.';
  case 'record':
   if(floating.isOpen())floating.begin(order.style||'');
   else{wanted=order.style||'';remote=false;record()}
   return '';
  case 'switch':{
   const {key,on}=order;
   if(key==='pc'){if(!computer.supported)throw Error('This browser can’t share the computer’s sound.');
    if(on&&!computer.isOn()&&!navigator.userActivation?.isActive)return 'A browser only lets a click share the computer’s sound. Press '+(floating.isOpen()?'PC sound.':'Add PC sound under Tools.');
    if(computer.isOn()!==on)await toggleSound();
    return computer.isOn()?'PC sound is on.':on?$('status').textContent:'PC sound is off.';
   }
   if(key==='save'){$('savedOn').checked=on;$('savedOn').onchange()}
   else{floating.flip(key,on);if(key==='hide'&&personal.shown){mark();personal.hideAll(on)}}
   return ({auto:on?'I start by myself when someone talks'+(computer.isOn()?'.':', once PC sound is on.'):'I only start when you say so.',hide:'Details are '+(on?'hidden':'showing')+'.',keys:'The headphone button is '+(on?'on':'off')+'.',save:on?'Recordings are saved as you talk.':'Recordings are not saved.'})[key];
  }
  case 'keep':$('keep').value=order.audio?'audio':'text';$('keep').onchange();return order.audio?'Your next recordings keep the text and the audio.':'Your next recordings keep only the text.';
  case 'always':{
   const box=$(order.hide?'hides':'spellings'),line=order.hide||order.spell;
   box.value=(box.value.trim()+'\n'+line).trim();box.oninput();box.onchange();
   return '“'+line+'” is on your list now.';
  }
  case 'open':
   if(order.what==='file')return 'Press Open a file for that. A browser only lets a click choose a file.';
   if(order.what==='last'){const [last]=await saved.list();if(!last)throw Error('There are no saved recordings yet.');await openSaved(last.id);return ''}
   await choose(examples.find(example=>example.id===order.what));$('examples').scrollIntoView({block:'start'});return 'Here is the example.';
 }
}

// Existing recordings take the same path as the microphone, from the final check on.
async function openFile(file){
 if(!file||$('open').disabled)return;
 pause();pending=null;
 const id=++serial;
 state('working');status('Opening '+file.name+'…');
 try{
  const {pcm,...about}=await readFile(file);
  if(id!==serial)return;
  if(!pcm.some(v=>Math.abs(v)>.003))throw Error('That file has no sound in it.');
  pending=allOf(pcm);opened=about;
 }catch(e){
  if(id!==serial)return;
  state('idle');status(e.message);return
 }
 ready?check():prepare(check);
}
$('open').onclick=()=>$('file').click();
$('file').onchange=()=>{openFile($('file').files[0]);$('file').value=''};
const carries=e=>[...e.dataTransfer?.types||[]].includes('Files');
addEventListener('dragover',e=>{if(carries(e)){e.preventDefault();$('studio').classList.add('drop')}});
addEventListener('dragleave',e=>{if(!e.relatedTarget)$('studio').classList.remove('drop')});
addEventListener('drop',e=>{
 if(!carries(e))return;
 e.preventDefault();$('studio').classList.remove('drop');
 if(!$('open').disabled)$('studio').scrollIntoView({block:'center'});
 openFile(e.dataTransfer.files[0]);
});

// Recordings saved in this browser, newest first.
$('keep').value=saved.settings.audio?'audio':'text';$('keep').onchange=()=>saved.set({audio:$('keep').value==='audio'});
let storageBlocked=false;
function storageStatus(){
 $('storageStatus').textContent=storageBlocked?'Browser storage unavailable':$('savedOn').checked?'Autosaved in this browser':'Autosave off · Private to this browser';
}
$('savedOn').checked=saved.settings.save;
$('savedOn').onchange=()=>{saved.set({save:$('savedOn').checked});storageStatus()};
storageStatus();
async function library(){
 let all=[];
 try{all=await saved.list()}catch{storageBlocked=true;storageStatus();$('savedNote').textContent='This browser blocks storage, so nothing is saved';return all}
 const size=all.reduce((sum,item)=>sum+item.size,0),megabytes=n=>(Math.max(1e5,n)/1e6).toFixed(n<1e7?1:0)+' MB';
 $('savedNote').textContent=all.length?plural(all.length,'recording')+(size?' · '+megabytes(size):''):'Your saved recordings will appear here.';
 $('savedClear').hidden=!all.length;
 $('savedList').replaceChildren(...all.map(item=>{
  const row=document.createElement('li'),about=document.createElement('div'),name=document.createElement('b'),more=document.createElement('small');
  name.textContent=new Date(item.at).toLocaleString([],{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})+' · '+seconds(item.length/rate);
  more.textContent=(item.done?'':'Cut off · ')+(item.preview||'The words are here up to the last few seconds')+(item.size?'':' · text only');
  about.append(name,more);
  const buttons=[['Open',()=>openSaved(item.id)],['Delete',async()=>{await saved.remove(item.id).catch(()=>{});if(shown===item.id)shown='';library()}]].map(([label,go])=>{
   const button=document.createElement('button');button.textContent=label;button.onclick=go;
   button.setAttribute('aria-label',label+' the recording from '+name.textContent);button.disabled=document.documentElement.dataset.phase!=='idle';return button;
  });
  row.append(about,...buttons);return row;
 }));
 return all;
}
// Deleting everything takes a second press.
$('savedClear').onclick=async()=>{
 const button=$('savedClear');
 if(!button.dataset.sure){
  button.dataset.sure='1';button.textContent='Delete all of them for good?';
  setTimeout(()=>{delete button.dataset.sure;button.textContent='Delete all'},4000);return;
 }
 delete button.dataset.sure;button.textContent='Delete all';
 for(const item of await saved.list())await saved.remove(item.id);
 shown='';library();
};
async function openSaved(id){
 if(document.documentElement.dataset.phase!=='idle')return;
 pause();pending=null;
 const run=++serial;
 state('working');status('Opening the recording…');
 try{
  const {words,sound,peaks,length,done}=await saved.open(id);
  if(!words.length)throw Error('There were no words saved in that recording yet.');
  const pcm=sound&&length<=rate*(60*MINUTES+1)&&sound.length>length-5*rate?await opus.decode(sound):null;
  if(run!==serial)return;
  personal.load(pcm,words,null,null,Math.max(length,pcm?.length||0)/rate,!pcm&&sound?{sound,peaks}:null);shown=id;
  state('idle');status(done?'Opened from this browser.':'This one was cut off. Its last few seconds come from the live draft, so read the end again.');
  $('review').scrollIntoView({block:'start'});
 }catch(e){if(run===serial){state('idle');status(e.message)}}
}

// The dictionary saves as you type and applies to the recording on screen when you leave the box.
function readLists(){
 entries=dictionary.readSpellings($('spellings').value);hides=dictionary.readHidden($('hides').value);
 const parts=[entries.length&&plural(entries.length,'spelling'),hides.length&&hides.length+' always hidden'].filter(Boolean);
 $('dictionaryNote').textContent=parts.join(' · ')||'Names to spell right, words to always hide';
}
for(const id of ['spellings','hides']){
 $(id).oninput=()=>{
  readLists();
  const kept=dictionary.save({spell:$('spellings').value.trim(),hide:$('hides').value.trim()});
  $('dictionaryKept').textContent=kept?'Kept in this browser only.':'This browser blocks storage, so the lists last until you close the tab.';
 };
 $(id).onchange=()=>{if(document.documentElement.dataset.phase==='idle')personal.reread()};
}
{const saved=dictionary.load();$('spellings').value=saved.spell;$('hides').value=saved.hide;readLists()}

function draw(s,peak){
 const c=$('meter'),w=c.clientWidth,h=c.clientHeight,scale=devicePixelRatio||1;
 c.width=w*scale;c.height=h*scale;
 const g=c.getContext('2d');g.scale(scale,scale);
 s.levels.push(Math.sqrt(peak));if(s.levels.length>300)s.levels.shift();
 for(let i=0;i<w/5;i++){
  const amplitude=s.levels[s.levels.length-1-i],v=1+Math.min(h/2-2,(amplitude||0)*40);
  g.fillStyle=amplitude===undefined?'#776699':'#cabaff';
  g.fillRect(w-3-i*5,h/2-v,3,2*v)
 }
}
function display(chunks){
 // An hour of words would slow the draft down, and only the end of it is on screen.
 if(chunks.length>2500)chunks=chunks.slice(-800);
 const words=dictionary.spell(chunks.map(c=>({word:c.text,start:c.timestamp[0],end:c.timestamp[1]})),entries);
 if(!words.length)return;
 const draft=$('draft'),alias=personal.preview();
 draft.replaceChildren();
 // Redaction happens as you speak: the draft shows a detail's placeholder, never the detail itself. Fillers never appear.
 write(draft,readSpeech(words,hides).map(g=>{
  const gone=g.cut||g.fix!==undefined;
  return {...g,gone,alias:g.label&&!gone&&alias({label:g.label,text:g.said})};
 }));
 draft.scrollTop=draft.scrollHeight;
}
function range(s,from,to){
 const out=new Float32Array(to-from);
 for(let i=Math.floor(from/2048);i<s.blocks.length&&i*2048<to;i++){
  if(!s.blocks[i])continue;
  const offset=i*2048;
  out.set(s.blocks[i].subarray(Math.max(0,from-offset),to-offset),Math.max(0,offset-from))
 }
 return out
}
function shifted(chunks,offset){
 return chunks.map(c=>({text:c.text,timestamp:c.timestamp.map(t=>t+offset/rate)}))
}
// A section owns the words whose midpoint falls inside it.
function own(words,chunks,a,b){
 for(const c of chunks){
  const mid=(c.timestamp[0]+c.timestamp[1])*rate/2;
  if(mid>=a&&mid<b&&c.timestamp[0]>=(words.at(-1)?.timestamp[0]??0))words.push(c);
 }
}
// Past the time limit only the words are kept. A section's audio goes as soon as it has been written down for good.
function forget(s){
 const keep=Math.floor(Math.min(s.settled-rate,s.used-9*rate)/2048);
 while(s.dropped<keep)s.blocks[s.dropped++]=null;
}
// Settle each finished section while the recording goes on, with the same cuts and context as the final check.
// Stopping then leaves only the last few seconds to check, however long the recording was.
async function settle(s){
 const a=s.settled,b=a+quiet(range(s,a,a+22*rate+1440),0),start=Math.max(0,a-rate),slice=range(s,start,b+rate);
 if(!slice.some(v=>Math.abs(v)>.003)){s.settled=b;return s.long&&forget(s)}
 s.preview=infer(slice);
 try{
  const chunks=await s.preview;
  if(s.id!==serial)return;
  own(s.final,shifted(chunks,start),a,b);
  s.settled=b;
  if(s.long)forget(s);
 }catch{
  // Try again in a minute instead of on every block. Stopping checks whatever is left.
  s.stuck=s.used+60*rate;
 }finally{s.preview=null}
}
// Each pass revises the current phrase. Never queue stale interim requests.
async function partial(s){
 if(s.preview||s.finishing||inflight)return;
 if(s.used>s.stuck&&s.used-s.settled>24*rate)return settle(s);
 if(s.used-s.last<rate*.9)return;
 const end=s.used;
 const start=Math.max(0,end-rate*8);
 const part=range(s,start,end);
 if(!part.some(v=>Math.abs(v)>.005))return;
 s.last=end;
 s.preview=infer(part);
 try{
  const chunks=await s.preview;
  if(session!==s||s.finishing)return;
  const split=start?start/rate+1:0;
  const next=shifted(chunks,start).filter(c=>(c.timestamp[0]+c.timestamp[1])/2>=split);
  s.words=s.words.filter(c=>(c.timestamp[0]+c.timestamp[1])/2<split).concat(next);
  display(s.words);
  // "Coho, stop" ends the recording. The words themselves are left out at the end.
  if(!s.shared&&commands.stopping(s.words.slice(-6).map(c=>c.text)))finish(s);
 }catch{
  if(session===s&&!s.finishing)status('Live preview interrupted. Stop to retry with the full recording.');
 }finally{s.preview=null}
}
// The audio of one recording, compressed. Its text has no limit.
const HOURS=2;
function save(s){
 if(!keeping||!s.used)return;
 return keeping.save({final:s.final,draft:s.words,settled:s.settled/rate,sound:s.sound?.sound,levels:s.peaks,length:s.used});
}
// Near the end of the audio you can start a new recording. Doing nothing carries on with the text.
function almostFull(s){
 s.asked=true;
 const label='Audio stops at '+HOURS+' hours · start a new recording',go=()=>{if(session===s){s.next=true;finish(s)}};
 status('The audio stops at '+HOURS+' hours. The text carries on for as long as you talk.');
 $('again').hidden=false;$('again').onclick=go;floating.offer(label,go);
}
// "alone" is a recording that started by itself because someone was talking. It also stops by itself.
const REST=120;
async function record(alone=false){
 before=handed;pause();pending=opened=handed=null;owed='';computer.hush();state('asking');status('Allow microphone access to start recording.');
 const id=++serial;
 try{
  const ctx=new AudioContext({sampleRate:rate});
  const s=session={ctx,id,blocks:[],used:0,last:0,levels:[],words:[],settled:0,final:[],stuck:0,dropped:0,peaks:[],kept:0,long:!saved.settings.audio,alone};
  await ctx.resume();
  if(id!==serial)return;
  const stream=await navigator.mediaDevices.getUserMedia({video:false,
   // With both recorded, what the speakers play must not come in through the microphone a second time.
   audio:{channelCount:1,...computer.isOn()&&{echoCancellation:{ideal:'all'}}}});
  if(id!==serial){stream.getTracks().forEach(t=>t.stop());return}
  s.stream=stream;
  await ctx.audioWorklet.addModule('capture.js');
  if(!s.long&&await opus.supported())s.sound=opus.createEncoder();
  if(id!==serial)return;
  keeping=saved.settings.save?saved.keeper():null;
  s.input=ctx.createMediaStreamSource(stream);
  s.node=new AudioWorkletNode(ctx,'capture',{channelCount:1,channelCountMode:'explicit'});
  const add=data=>{
   s.blocks.push(data);s.used+=data.length;
   let peak=0;for(const x of data)peak=Math.max(peak,Math.abs(x));
   if(s.sound&&s.used<=rate*3600*HOURS){s.sound.add(data);s.peaks.push(peak)}
   if(s.sound&&!s.asked&&s.used>rate*(3600*HOURS-300))almostFull(s);
   if(s.used-s.kept>=3*rate){s.kept=s.used;save(s)}
   draw(s,peak);$('time').textContent=seconds(s.used/rate);
   // Raw audio has to fit in the tab's memory. After a while only the compressed sound and the words stay, so nothing has to stop.
   if(!s.long&&s.used>=rate*60*MINUTES){
    s.long=true;forget(s);
    if(!s.sound)status('Past '+MINUTES+' minutes. This browser can’t compress audio, so from here on only the words are kept.');
   }
  };
  s.node.port.onmessage=({data})=>{
   if(session!==s)return;
   if(data===null)return stopped(s);
   add(data);partial(s);
   // Two minutes without a word, and not just without a sound, because a room is never silent.
   if(s.alone&&s.used/rate-Math.max(s.heard||0,s.words.at(-1)?.timestamp[1]||0,s.final.at(-1)?.timestamp[1]||0)>REST){s.unasked=true;finish(s)}
  };
  stream.getAudioTracks()[0].onended=()=>finish(s);
  if(alone){for(const block of computer.lead())add(block);s.heard=s.used/rate}
  s.input.connect(s.node).connect(ctx.destination);
  s.extra=computer.source(ctx);s.extra?.connect(s.node);s.shared=!!s.extra;
  clearLive();$('time').textContent='0:00';$('draft').textContent='Listening…';
  state('recording');status(alone?'Someone was talking, so this started by itself. Let them know you are recording.':'Listening now. Review the highlighted details when you stop.');
  if(!elsewhere())$('studio').scrollIntoView({block:'center'});
 }catch(e){
  if(id!==serial)return;
  if(alone)floating.flip('auto',false);
  release(session);state('idle');
  status(e.name==='NotAllowedError'?'Microphone access is blocked. Allow it in site settings and try again.':'Could not start the microphone. Check your input device and browser settings.')
 }
}
function finish(s){
 if(s.done)return s.done();
 if(s!==session||s.finishing||!s.node)return;
 s.finishing=true;
 s.input.disconnect();s.extra?.disconnect();s.stream.getTracks().forEach(t=>t.stop());
 s.node.port.postMessage('flush');s.flush=setTimeout(()=>stopped(s),350);
 state('working');status('Microphone off. Checking word timings…')
}
// Whatever goes wrong here, what was saved along the way is still in the list.
const stopped=s=>collected(s).catch(()=>{
 if(s.id!==serial)return;
 release(s);keeping=null;clearLive();state('idle');library();
 status('Something went wrong after you stopped. What was saved is under Recordings.');
});
async function collected(s){
 if(session!==s||s.collected)return;
 clearTimeout(s.flush);s.collected=true;
 const keeper=keeping,sound=await s.sound?.finish();
 if(session!==s)return;
 save(s);release(s);
 if(s.preview)await s.preview.catch(()=>{});
 if(s.id!==serial)return;
 // Words that are already settled count, also when their audio has been let go and it ends in silence.
 if(!s.final.length&&(s.used<.5*rate||!s.blocks.some(b=>b?.some(v=>Math.abs(v)>.003)))){
  keeper?.drop().then(library,()=>{});keeping=null;
  clearLive();state('idle');status('No speech captured. Check the microphone and try again.');return
 }
 if(s.long){
  const base=Math.max(0,s.settled-rate),tail=range(s,base,s.used);
  pending={pcm:null,length:s.used,part:(a,b)=>tail.slice(a-base,b-base),words:s.final,from:s.settled,kept:sound?{sound,peaks:Float32Array.from(s.peaks)}:null};
 }else pending=allOf(range(s,0,s.used));
 s.blocks=[];pending.next=s.next;pending.unasked=s.unasked;pending.shared=s.shared;
 finalize(pending,s.final,s.settled)
}
// What the final check reads from: all of the audio, or the end of a long recording and the words before it.
const allOf=pcm=>({pcm,length:pcm.length,part:(a,b)=>pcm.slice(a,b),words:[],from:0});
// Prefer quiet boundaries. Use context on both sides of each cut and own words by midpoint.
// The quietest point 18 to 22 seconds after a.
function quiet(pcm,a){
 let least=Infinity,cut=a+21*rate;
 for(let i=a+18*rate;i<a+22*rate;i+=480){
  let energy=0;
  for(let j=i-1440;j<i+1440;j+=4)energy+=pcm[j]*pcm[j];
  if(energy<least){least=energy;cut=i}
 }
 return cut
}
const boundary=(take,a)=>take.length-a<=24*rate?take.length:a+quiet(take.part(a,a+22*rate+1440),0);
// Checks from sample `from` on, keeping the words already settled before it. A retry starts over from as far back as there is audio.
async function finalize(take,settled=take.words,from=take.from){
 const id=++serial;
 state('working');pause();
 try{
  if(probing)await probing.catch(()=>{});
  if(id!==serial)return;
  const words=settled.slice();
  for(let a=from;a<take.length;){
   const b=boundary(take,a),start=Math.max(0,a-rate),end=Math.min(take.length,b+rate);
   status('Checking the final transcript · '+seconds(b/rate)+' of '+seconds(take.length/rate));
   const slice=take.part(start,end);
   if(slice.some(v=>Math.abs(v)>.003)){
    const chunks=await infer(slice);
    if(id!==serial)return;
    own(words,shifted(chunks,start),a,b);
   }
   a=b;$('progress').value=b/take.length;
  }
  const over=!take.shared&&commands.stopping(words.slice(-6).map(c=>c.text));
  if(over){
   words.length-=over;
   if(take.pcm&&words.length)take.pcm=take.pcm.slice(0,Math.min(take.pcm.length,Math.round((words.at(-1).timestamp[1]+.3)*rate)));
  }
  // "Coho, copy that" is meant for Coho and not for the page.
  // Somebody can have a name like it, so words to hide or show also have to be in the last recording. Nothing you dictate is lost.
  const spoken=words.map(c=>c.text).join(' '),order=!opened&&!take.shared&&words.length<=16&&commands.called(spoken)&&commands.read(spoken);
  if(over&&!words.length){
   keeping?.drop().then(library,()=>{});keeping=pending=null;
   clearLive();state('idle');return status('Nothing was said before that.');
  }
  if(order&&!(order.words&&!(personal.shown&&personal.find(order).length))){
   keeping?.drop().then(library,()=>{});keeping=pending=null;handed=before;
   clearLive();state('idle');return obey(spoken);
  }
  personal.load(take.pcm,words,null,opened,(take.pcm?.length||take.length)/rate,take.kept);pending=null;
  // It is saved from here on. Until this worked, the words from along the way were.
  const keeper=keeping;keeping=null;shown=keeper?.id||'';
  keeper?.finish({words,length:take.length,preview:personal.texts().redacted.slice(0,140)}).then(library,()=>{});clearLive();state('idle');
  status('Transcript ready. Check each highlighted detail before sharing.');
  if(take.next){if(elsewhere())handOver();return record()}
  const style=wanted;wanted='';
  if(elsewhere())handOver(undefined,false,take.unasked);
  else if(style&&style!=='spoken'){$('my-style').value=style;personal.restyle(style);$('review').scrollIntoView({block:'start'})}
  else $('review').scrollIntoView({block:'start'});
 }catch{
  if(id!==serial)return;
  state('idle');status('Unable to align this recording. Retry or record again.');
 }
}
// Raised whenever an example recording or its transcript is regenerated, so browsers fetch the new files.
const media='?v=2';
async function clip(name){
 const r=await fetch(name+'.wav'+media);
 if(!r.ok)throw Error('Missing audio');
 const ctx=new OfflineAudioContext(1,rate,rate);
 return (await ctx.decodeAudioData(await r.arrayBuffer())).getChannelData(0)
}
async function init(){
 const adapter=await navigator.gpu?.requestAdapter().catch(()=>null);
 const gpu=adapter?.features.has('shader-f16');
 $('device').value=gpu?'gpu':'cpu';$('device').options[0].disabled=!gpu;
 const [bank,index]=await Promise.all([clip('aliases'),fetch('aliases.json').then(r=>r.json())]);
 voices=voiceBank(bank,index);
 for(const example of examples){
  example.button=document.createElement('button');
  example.button.textContent=example.label;
  example.button.onclick=()=>choose(example).catch(()=>status('Could not load that example. Check your connection and try again.'));
  $('examples').append(example.button);
 }
 await choose(examples[0]);
 warmClip=(await examples[0].loaded)[0].slice(0,rate*3);
 await look();
 const lost=(await library()).filter(item=>!item.done);
 if(lost.length&&document.documentElement.dataset.phase==='idle'){
  showSection($('savedToggle'));
  status('A recording was cut off before it finished. What you said is under Recordings.');
 }
}
let chosen;
// Examples load on first use. A slower earlier choice never replaces a later one.
async function choose(example){
 chosen=example;pause();
 for(const other of examples)other.button.setAttribute('aria-pressed',other===example);
 example.loaded??=Promise.all([clip(example.id),fetch(example.id+'.json'+media).then(r=>r.json())]);
 const [pcm,{result}]=await example.loaded.catch(e=>{example.loaded=null;throw e});
 if(chosen===example)sample.load(pcm,result.chunks,example)
}
init().catch(()=>status('Could not load the editor. Reload the page over HTTPS or localhost.'));
