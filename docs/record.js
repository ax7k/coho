import {mend,readSpeech} from './tidy.js?v=2';
import {render,rate,wav,voiceBank} from './audio.js?v=4';
import {createMemory} from './names.js?v=1';
import {subtitles} from './subtitles.js?v=1';
import {readFile} from './files.js?v=1';
import * as dictionary from './dictionary.js?v=1';
import * as rewriting from './rewrite.js?v=1';
import * as floating from './float.js?v=1';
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
 mend(pieces).forEach((text,i)=>{
  if(text===null)return;
  if(!pieces[i].alias)return target.append(text+' ');
  const mark=document.createElement('mark');
  mark.textContent='['+pieces[i].alias+']';
  target.append(mark,(text.match(trailing)?.[0]||'')+' ');
 });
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
 let spoken=null,styled=0,rewritten='';
 let groups=[],source,protectedAudio,view='original',items=[],data,duration=0,url,pressed=new Map();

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
  const step=Math.max(4,Math.floor(data.length/(w*32)));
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
  url=null;data=null;duration=0;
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
  const pcm=processed?protectedAudio.pcm:source;
  if(data!==pcm){
   silence();data=pcm;duration=pcm.length/rate;seek.max=duration;
   url=URL.createObjectURL(wav(pcm));sound.src=url;
  }
  const byGroup=new Map((protectedAudio?.marks||[]).map(m=>[m.g,m]));
  const sounded=({tone:'Beep',silence:'Silence'})[$('mode').value];
  copy.replaceChildren();items=[];
  let changed=0;
  const heard=times(processed);
  for(const [i,g] of groups.entries()){
   const m=byGroup.get(g),button=document.createElement('button');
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
    now.textContent=curse&&$('mode').value!=='silence'?'Beep':sounded||g.alias;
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
   copy.append(button);
   items.push({button,state,a:heard[i].start,b:heard[i].end});
  }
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

function load(pcm,chunks,example,file=null){
 let prev=-1;
 const timed=chunks.map(({text,timestamp:[start,end]})=>{
  if(!text.trim()||!Number.isFinite(start+end)||start<prev||end<start||start<0||start>=pcm.length/rate)throw Error('Word timing was uncertain. Try a clearer clip.');
  prev=start;return {word:text,start,end:Math.min(pcm.length/rate,end)}
 });
 if(!timed.length)throw Error('No clear speech found. Try another recording.');
 const words=demo?timed:dictionary.spell(timed,entries);
 reviewing=!demo;
 spoken=demo?null:{pcm,chunks,file};
 // Your own recordings share their placeholders, so an older reply still fits.
 if(demo)memory.clear();
 groups=readSpeech(words,demo?[]:hides).map(piece=>({...piece,label:piece.label||'Detail',suggested:!!piece.label,hidden:!!piece.label&&!demo}));
 // Details that were taken back get the later letters: "Omar, sorry, Ahmed" makes Ahmed [Person A].
 const details=groups.filter(g=>g.suggested&&!g.cut);
 for(const g of [...details.filter(g=>g.fix===undefined),...details.filter(g=>g.fix!==undefined)])g.alias=memory.alias({label:g.label,text:g.said});
 source=pcm;protectedAudio=null;view='original';pressed=new Map();
 $('panel').hidden=false;
 // Restart the entrance so a new recording settles into place.
 panel.classList.remove('arrive');void panel.offsetWidth;panel.classList.add('arrive');
 $('discard').hidden=demo;
 $('title').textContent=demo?example.title:file?.name||'Your recording';
 $('why').textContent=demo?example.why:'';$('why').hidden=!demo;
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
 protectedAudio=hidden.length?render(source,hidden,$('mode').value,voices):null;
 // Play the result as soon as there is one. After that the listener's choice stands.
 if(!protectedAudio)view='original';
 else if(!before)view='processed';
 $('clear').hidden=!reviewing||(!hidden.length&&!suggested.length);
 // An example has nothing worth keeping. A download is for your own recording.
 $('save').hidden=demo||!hidden.length;
 $('all').hidden=!remaining||reviewing;
 $('clear').textContent=hidden.length?'Restore all':details.length?'Redact all':'Tidy up';
 // Unless silenced, selected swear words are bleeped, so spoken aliases only apply when something else is replaced too.
 const mode=$('mode').value,bleeped=mode==='tone'||replaced.every(g=>g.label==='Profanity');
 const sounded=mode==='silence'?'silence':bleeped?'a beep':'spoken aliases';
 const tidied=cuts.length?fillers(cuts)+(mode==='silence'?' muted':' cut'):'';
 $('summary').textContent=(details.length?tally(details)+' detected':'No automatic matches')
  +(replaced.length?' · '+replaced.length+' replaced with '+sounded:'')
  +(reviewing&&remaining?' · '+remaining+' kept in audio and text':'')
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
 styled++;rewritten='';$('style').value='spoken';$('style').hidden=demo;$('getStyle').hidden=true;
 $('prompt').hidden=demo&&!reviewing;
 $('promptTitle').textContent=replaced.length?'Redacted text':cuts.length?'Tidied text':'Transcript';
 $('promptNote').textContent=(replaced.length?tally(replaced)+' replaced with placeholders':'All details are visible')
  +(cuts.length?' · '+fillers(cuts)+' left out':'');

}
$('all').onclick=()=>{for(const g of groups)if(g.suggested)g.hidden=true;refresh()};
$('clear').onclick=()=>{const restore=groups.some(g=>g.hidden);
 reviewing=!restore;
 for(const g of groups)g.hidden=!restore&&g.suggested;
 refresh()};
$('mode').onchange=refresh;
$('save').onclick=()=>{
 if(!protectedAudio)return;
 const link=document.createElement('a');link.download='hushere-processed.wav';
 link.href=URL.createObjectURL(wav(protectedAudio.pcm));link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
};
// Every piece of the finished text, with placeholders where a detail was replaced and null where something was cut.
const masked=()=>mend(groups).map((text,i)=>text&&groups[i].hidden&&groups[i].alias?'['+groups[i].alias+']'+(text.match(trailing)?.[0]||''):text);
// Subtitles follow the audio you download. An opened video keeps its own timing, so its captions do too.
$('subtitles').onclick=()=>{
 const processed=!!protectedAudio&&!spoken?.file?.video,heard=times(processed);
 const srt=subtitles(masked().map((text,i)=>({text,...heard[i]})),(processed?protectedAudio.pcm:source).length/rate);
 const link=document.createElement('a');link.download='hushere-subtitles.srt';
 link.href=URL.createObjectURL(new Blob([srt],{type:'application/x-subrip'}));link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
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
  silence();copy.replaceChildren();items=[];groups=[];source=protectedAudio=spoken=null;
  memory.clear();$('reply').value='';$('restored').replaceChildren();
  $('text').replaceChildren();$('categories').replaceChildren();
  wave.getContext('2d').clearRect(0,0,wave.width,wave.height);
  panel.hidden=true;
 }
 $('discard').onclick=()=>{discard();pending=null;status('Recording discarded.');state('idle')};
 // Reads the recording again with the latest dictionary. What you switched by hand stays as you left it.
 function reread(){
  if(!spoken||panel.hidden)return;
  const chosen=groups.filter(g=>g.chosen);
  load(spoken.pcm,spoken.chunks,null,spoken.file);
  for(const old of chosen){
   const g=groups.find(g=>g.start===old.start&&g.end===old.end&&g.cut===old.cut);
   if(g){g.hidden=old.hidden;g.chosen=true}
  }
  if(chosen.length)refresh();
 }
 // The finished text, with placeholders and with the real details.
 function texts(){
  const join=list=>list.filter(text=>text!==null).join(' ');
  return {redacted:join(masked()),plain:join(mend(groups))};
 }
 // The chosen style, for the text on screen. "As spoken" is always one choice away.
 async function restyle(style){
  const run=++styled,download=$('getStyle'),gpu=device(),note=text=>{if(run===styled)$('promptNote').textContent=text};
  rewriting.cancel();download.hidden=true;
  if(style==='spoken')return refresh();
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
   const {text,kept}=await rewriting.rewrite(texts().redacted,style,{gpu,loading,writing:part=>{if(run===styled)$('text').textContent=part}});
   if(run!==styled)return;
   if(kept){refresh();$('promptNote').textContent='Kept as spoken: the rewrite '+kept+'.';return}
   rewritten=text;showRewritten(style);
  }catch(e){
   if(run!==styled||e.message==='Cancelled')return;
   refresh();$('promptNote').textContent=e.message;
  }
 }
 function showRewritten(style){
  $('text').replaceChildren(...rewritten.split(/(\[[^\]\n]+\])/).map(part=>{
   if(!/^\[/.test(part))return part;
   const mark=document.createElement('mark');mark.textContent=part;return mark;
  }));
  $('promptNote').textContent='Rewritten as '+({polished:'clean sentences',email:'an email',message:'a message',notes:'notes'})[style]+' on this device. Check it still says what you meant.';
 }
 $('style').onchange=()=>restyle($('style').value);
 return {load,discard,reread,texts,preview:memory.preview,restore:memory.restore}
}
const sample=editor(true),personal=editor(false);
let inflight,warmClip,stored=false;
// The recording was started from the floating recorder or the extension, so the text goes there and the page stays put.
const elsewhere=()=>floating.isOpen()||remote;
const device=()=>$('device').value==='gpu';
// Whether this browser already holds the model files for the chosen engine, so that loading needs no download.
async function held(){
 try{
  if(!await caches.has('transformers-cache'))return false;
  const part=device()?'_q4f16.onnx':'_q4.onnx',keys=await (await caches.open('transformers-cache')).keys();
  return keys.some(k=>k.url.includes('cohere-transcribe-2.0-nano-ONNX')&&k.url.includes(part));
 }catch{return false}
}
function state(phase){
 const busy=phase!=='idle',recording=phase==='recording';
 // The button always names what a press will do. Until the model is in this browser, that is a download.
 const fetching=!ready&&!stored;
 // The backdrop reads this and holds still while the model is busy.
 document.documentElement.dataset.phase=phase;
 $('device').disabled=busy;$('mic').disabled=busy&&!recording;$('open').disabled=busy;
 $('micText').textContent=recording?'Stop & process':phase==='working'?'Processing…':phase==='asking'?'Connecting…'
  :phase==='loading'?(fetching?'Downloading model…':'Loading model…'):fetching?'Download model · '+(device()?405:580)+' MB':'Record my voice';
 $('mic').classList.toggle('get',fetching&&(phase==='idle'||phase==='loading'));
 $('mic').classList.toggle('on',recording);
 $('live').hidden=!recording&&phase!=='working';
 $('retry').hidden=busy||!pending;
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
async function prepare(next){
 const id=++serial,had=stored;
 state('loading');status(next?(had?'Loading Nano for your file.':'Downloading Nano to this browser first. Your file is next.')
  :had?'Loading Nano. The microphone stays off until it is ready.':'Downloading Nano to this browser. Nothing is recorded yet.');
 try{
  const size=device()?375:548;
  worker=new Worker('stream.js',{type:'module'});
  worker.onerror=()=>{inflight?.reject(Error('Worker unavailable'));inflight=null};
  worker.onmessage=({data:d})=>{
   if(d.mb!==undefined){
    if(!ready){
     $('progress').value=Math.min(.99,d.mb/size);
     status(d.mb>=size-5?'Warming up Nano…':(had?'Loading':'Downloading')+' Nano · '+d.mb+' MB of about '+size+' MB');
    }
    return
   }
   const job=inflight;inflight=null;
   if(d.error)job?.reject(Error('Transcription failed'));
   else job?.resolve(d.result?.chunks||[]);
  };
  await infer(warmClip);
  if(id!==serial)return;
  ready=stored=true;
  if(next)return next();
  // A press on Record my voice leads straight to recording. A press on Download model only downloads:
  // the button then changes to Record my voice and waits. The same if the tab was left meanwhile.
  if(had&&(document.visibilityState==='visible'||elsewhere()))return record();
  state('idle');status('Nano is ready. Press Record my voice to start.');
 }catch{
  if(id!==serial)return;
  terminate();state('idle');status('Nano could not start. Check your connection or try CPU mode.')
 }
}
function release(s){
 if(!s)return;
 clearTimeout(s.flush);
 s.stream?.getTracks().forEach(t=>t.stop());
 s.node?.disconnect();s.input?.disconnect();
 if(s.ctx.state!=='closed')s.ctx.close().catch(()=>{});
 if(session===s)session=null;
}
function clearLive(){
 $('draft').replaceChildren();
 const c=$('meter');c.getContext('2d').clearRect(0,0,c.width,c.height);
}
function cancel(){
 release(session);terminate();pending=null;clearLive();state('idle')
}
$('cancel').onclick=()=>{cancel();status('Cancelled. No audio was saved.')};
addEventListener('pagehide',cancel);
$('device').onchange=async()=>{terminate();status('');stored=await held();state('idle')};
const check=()=>finalize(pending);
$('retry').onclick=()=>ready?check():prepare(check);
const press=()=>{if(!$('mic').disabled)session?finish(session):ready?record():prepare()};
$('mic').onclick=()=>{remote=false;press()};

// The floating recorder gets the text as soon as a recording is finished, in the style chosen there.
$('float').hidden=!floating.supported;
$('float').onclick=()=>floating.open({press,restore:personal.restore,styled:offerWriter})
 .catch(()=>status('The floating recorder could not open. Press the button again.'));
// Picking a style there offers the rewriting model right away, so the first recording does not have to wait for it.
async function offerWriter(style){
 const gpu=device();
 floating.offer(style!=='spoken'&&!await rewriting.held(gpu)&&'Get the rewriting model · '+rewriting.megabytes(gpu)+' MB',async()=>{
  try{
   await rewriting.fetchModel({gpu,loading:mb=>floating.progress(writerLoading(mb))});
   floating.progress('');
  }catch(e){if(e.message!=='Cancelled')floating.progress(e.message)}
 });
}
// An optional browser extension can press the button from any other tab and gets the text back. The page is complete without it.
let remote=false;
document.addEventListener('hushere:toggle',()=>{remote=true;press()});
async function handOver(){
 const {hide,style}=floating.settings,{redacted,plain}=personal.texts(),gpu=device(),asked=remote;
 remote=false;offerWriter(style);
 let text=hide?redacted:plain,note='';
 if(style!=='spoken'){
  if(!await rewriting.held(gpu))note='Kept as spoken until you get the rewriting model';
  else try{
   floating.progress('Rewriting…');
   const result=await rewriting.rewrite(redacted,style,{gpu,loading:mb=>floating.progress(writerLoading(mb)),writing:part=>floating.progress('Rewriting…',part)});
   // The model only ever sees placeholders. The real details go in afterwards when you want them.
   if(result.kept)note='Kept as spoken: the rewrite '+result.kept;
   else{
    text=hide?result.text:personal.restore(result.text).parts.map(part=>part.text).join('');
    note='Rewritten · read it before you send it';
   }
  }catch(e){
   // A newer recording or a discard took over.
   if(e.message==='Cancelled')return;
   note='Kept as spoken: '+e.message;
  }
 }
 floating.deliver(text,note);
 if(asked)document.dispatchEvent(new CustomEvent('hushere:text',{detail:text}));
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
  pending=pcm;opened=about;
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
// Settle each finished section while the recording goes on, with the same cuts and context as the final check.
// Stopping then leaves only the last few seconds to check, however long the recording was.
async function settle(s){
 const a=s.settled,b=a+quiet(range(s,a,a+22*rate+1440),0),start=Math.max(0,a-rate),slice=range(s,start,b+rate);
 if(!slice.some(v=>Math.abs(v)>.003)){s.settled=b;return}
 s.preview=infer(slice);
 try{
  const chunks=await s.preview;
  if(s.id!==serial)return;
  own(s.final,shifted(chunks,start),a,b);
  s.settled=b;
 }catch{
  // Leave the rest for the check at stop instead of trying again on every block.
  s.stuck=true;
 }finally{s.preview=null}
}
// Each pass revises the current phrase. Never queue stale interim requests.
async function partial(s){
 if(s.preview||s.finishing)return;
 if(!s.stuck&&s.used-s.settled>24*rate)return settle(s);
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
 }catch{
  if(session===s&&!s.finishing)status('Live preview interrupted. Stop to retry with the full recording.');
 }finally{s.preview=null}
}
async function record(){
 pause();pending=opened=null;state('asking');status('Allow microphone access to start recording.');
 const id=++serial;
 try{
  const ctx=new AudioContext({sampleRate:rate});
  const s=session={ctx,id,blocks:[],used:0,last:0,levels:[],words:[],settled:0,final:[]};
  await ctx.resume();
  if(id!==serial)return;
  const stream=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1},video:false});
  if(id!==serial){stream.getTracks().forEach(t=>t.stop());return}
  s.stream=stream;
  await ctx.audioWorklet.addModule('capture.js');
  if(id!==serial)return;
  s.input=ctx.createMediaStreamSource(stream);
  s.node=new AudioWorkletNode(ctx,'capture',{channelCount:1,channelCountMode:'explicit'});
  s.node.port.onmessage=({data})=>{
   if(session!==s)return;
   if(data===null)return collected(s);
   s.blocks.push(data);s.used+=data.length;
   let peak=0;for(const x of data)peak=Math.max(peak,Math.abs(x));
   draw(s,peak);$('time').textContent=seconds(s.used/rate);
   // No short cutoff. Ten minutes is a ceiling that keeps the tab's memory in check.
   if(s.used>=rate*600)return finish(s);
   partial(s);
  };
  stream.getAudioTracks()[0].onended=()=>finish(s);
  s.input.connect(s.node).connect(ctx.destination);
  clearLive();$('time').textContent='0:00';$('draft').textContent='Listening…';
  state('recording');status('Details are redacted as you speak. The audio is cut to match when you stop.');
  if(!elsewhere())$('studio').scrollIntoView({block:'center'});
 }catch(e){
  if(id!==serial)return;
  release(session);state('idle');
  status(e.name==='NotAllowedError'?'Microphone access is blocked. Allow it in site settings and try again.':'Could not start the microphone. Check your input device and browser settings.')
 }
}
function finish(s){
 if(s!==session||s.finishing||!s.node)return;
 s.finishing=true;
 s.input.disconnect();s.stream.getTracks().forEach(t=>t.stop());
 s.node.port.postMessage('flush');s.flush=setTimeout(()=>collected(s),350);
 state('working');status('Microphone off. Checking word timings…')
}
async function collected(s){
 if(session!==s)return;
 release(s);
 if(s.preview)await s.preview.catch(()=>{});
 if(s.id!==serial)return;
 if(s.used<.5*rate||!s.blocks.some(b=>b.some(v=>Math.abs(v)>.003))){
  clearLive();state('idle');status('No speech captured. Check the microphone and try again.');return
 }
 pending=range(s,0,s.used);s.blocks=[];
 finalize(pending,s.final,s.settled)
}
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
const boundary=(pcm,a)=>pcm.length-a<=24*rate?pcm.length:quiet(pcm,a);
// Checks from sample `from` on, keeping the words already settled before it. A retry starts over from zero.
async function finalize(pcm,settled=[],from=0){
 const id=++serial;
 state('working');pause();
 try{
  const words=settled.slice();
  for(let a=from;a<pcm.length;){
   const b=boundary(pcm,a),start=Math.max(0,a-rate),end=Math.min(pcm.length,b+rate);
   status('Checking the final transcript · '+seconds(b/rate)+' of '+seconds(pcm.length/rate));
   const slice=pcm.slice(start,end);
   if(slice.some(v=>Math.abs(v)>.003)){
    const chunks=await infer(slice);
    if(id!==serial)return;
    own(words,shifted(chunks,start),a,b);
   }
   a=b;$('progress').value=b/pcm.length;
  }
  personal.load(pcm,words,null,opened);pending=null;clearLive();state('idle');
  status('Transcript ready. Check each highlighted detail before sharing.');
  if(elsewhere())handOver();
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
 stored=await held();
 state('idle')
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
