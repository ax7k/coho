// A small recorder that stays above your other apps: press, talk, press, paste. It mirrors the page's own recorder and
// adds what only a floating window can do, which is copying the text while you are already back in another app.
import {wav,rate} from './audio.js?v=4';
import {STYLES} from './rewrite.js?v=4';
import * as computer from './computer.js?v=4';

export const supported='documentPictureInPicture' in window;
// Keeps the app's earlier name, so that nothing already saved is lost.
const STORE='hushere-dictation';
// "Tidied" leaves out the "um"s and what you took back. "Word for word" keeps them.
const CHOICES={spoken:'Tidied',exact:'Word for word'};
for(const [style,name] of Object.entries(STYLES))CHOICES[style]??=name;
// Private details are hidden and the play button works until you say otherwise.
export const settings={hide:true,keys:false,auto:false,style:'spoken'};
try{
 const saved=JSON.parse(localStorage.getItem(STORE))||{};
 if(typeof saved.hide==='boolean')settings.hide=saved.hide;
 // Older versions enabled the media shortcut by default, even if nobody selected it.
 settings.keys=saved.mediaShortcut===true;
 if(CHOICES[saved.style])settings.style=saved.style;
}catch{}
function remember(){try{localStorage.setItem(STORE,JSON.stringify({hide:settings.hide,style:settings.style,mediaShortcut:settings.keys}))}catch{}}

let win=null,parts={},actions={},restore,said='';
// "Take notes" and "Transcribe" choose the style for one recording and leave your own choice alone.
let once='',talk=false;
function begin(style=''){
 if(phase==='idle'){
  once=style;talk=false;
  if(style)actions.styled?.(style);
 }
 actions.press();
}
export function take(){const style=once||settings.style;once='';return style}
export const isOpen=()=>!!win&&!win.closed;
const root=document.documentElement,page=id=>document.getElementById(id);

// A browser only lets the window in front write to the clipboard, and by the time the text is ready you may be typing
// somewhere else. So each press here starts a few copies whose text is still to come, and every finished recording fills one.
const waiting=[];
function lineUp(){
 if(!isOpen()||!win.document.hasFocus()||!win.ClipboardItem)return;
 while(waiting.length<4){
  const copy={};
  const text=new Promise((resolve,reject)=>Object.assign(copy,{resolve,reject}));
  text.catch(()=>{});
  copy.done=win.navigator.clipboard.write([new win.ClipboardItem({'text/plain':text})]);
  copy.done.catch(()=>{if(waiting.includes(copy))waiting.splice(waiting.indexOf(copy),1)});
  waiting.push(copy);
 }
}
async function copy(text){
 while(waiting.length){
  const next=waiting.shift();
  next.resolve(new Blob([text],{type:'text/plain'}));
  try{await next.done;return true}catch{}
 }
 try{await win.navigator.clipboard.writeText(text);return true}catch{return false}
}

// Two soft notes: up when it starts listening, down when it stops, and a high pair when the text is ready to paste.
let speaker;
function chime(...notes){
 speaker??=new AudioContext();
 speaker.resume().catch(()=>{});
 notes.forEach((pitch,i)=>{
  const at=speaker.currentTime+i*.09,tone=speaker.createOscillator(),gain=speaker.createGain();
  tone.frequency.value=pitch;gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.05,at+.012);gain.gain.exponentialRampToValueAtTime(.0004,at+.085);
  tone.connect(gain).connect(speaker.destination);tone.start(at);tone.stop(at+.09);
 });
}

// The play button on headphones or a keyboard goes to whatever is playing. A loop too quiet to hear makes that Coho.
let hum,pressed=0;
function keys(on){
 const media=navigator.mediaSession;
 if(!media)return;
 if(!on){
  if(!hum)return;
  hum.pause();URL.revokeObjectURL(hum.src);hum=null;
  media.metadata=null;media.playbackState='none';
  for(const action of ['play','pause','stop'])media.setActionHandler(action,null);
  return;
 }
 if(hum)return;
 hum=new Audio(URL.createObjectURL(wav(Float32Array.from({length:rate*10},(_,i)=>.002*Math.sin(i*Math.PI/60)))));
 hum.loop=true;hum.play().catch(()=>{});
 media.metadata=new MediaMetadata({title:'Coho',artist:'Play starts and stops the recording'});
 const tap=()=>{
  media.playbackState='playing';
  // A stray press must not start a download.
  if(needsModel())return;
  // Some headphones send play and pause for one press.
  if(performance.now()-pressed<400)return;
  pressed=performance.now();begin();
 };
 for(const action of ['play','pause','stop'])media.setActionHandler(action,tap);
 media.playbackState='playing';
}

const mirror=from=>[...from.childNodes].map(node=>win.document.importNode(node,true));
function marked(list){
 return list.map(({text,alias})=>{
  if(!alias)return text;
  const mark=win.document.createElement('mark');mark.textContent=text;return mark;
 });
}
// Until the speech model is in this browser there is nothing to record with, and the page's own button says so.
const needsModel=()=>page('mic').classList.contains('get');
let phase='';
function sync(){
 if(!isOpen())return;
 const now=root.dataset.phase||'idle',recording=now==='recording';
 if(now!==phase){
  if(recording||now==='asking'&&phase==='idle'){
   said='';
   // The menu names the text on show. For a new recording it goes back to your own choice.
   if(!root.dataset.command){
    parts.style.value=once||settings.style;
    parts.copy.disabled=true;
   }
  }
  if(recording){showOptions(false);chime(520,780)}
  if(phase==='recording'&&now==='working')chime(780,520);
  phase=now;
 }
 const starting=now==='idle'&&page('mic').disabled,busy=now!=='idle'&&!recording||starting,download=now==='idle'&&!starting&&needsModel();
 const order=!!root.dataset.command;
 const button=page('micText').textContent,resume=button.startsWith('Finish');
 win.document.body.dataset.phase=now;
 win.document.body.classList.toggle('download',needsModel());
 const asking=now==='idle'&&!starting&&!download&&computer.isOn();
 win.document.body.classList.toggle('asking',asking&&talk);win.document.body.classList.toggle('pc',computer.isOn());
 parts.pc.checked=computer.isOn();
 parts.auto.disabled=page('autoCall').disabled;
 parts.pcOff.hidden=!computer.isOn();
 parts.pcOff.textContent=settings.auto?'PC sound · Auto on ×':'PC sound on ×';
 parts.goLabel.textContent=recording?'Stop':download?'Download':now==='loading'?'Loading…':now==='working'?'Processing…':now==='asking'?'Starting…':button==='Load & record'?'Load & record':'Record';
 parts.go.disabled=busy;parts.cmd.disabled=busy||recording||needsModel();
 parts.go.setAttribute('aria-label',recording?order?'Stop listening':'Stop and copy':download?button:parts.goLabel.textContent);
 parts.say.textContent=asking&&talk?'Someone is talking':said||(recording&&order?'Listening for a command…':recording?'Recording':now==='working'?'Finishing…':busy?button
  :download?(resume?'Finish the download first':'Download the model first'):button==='Load & record'?'Nano loads before recording':'Ready to record');
 parts.clock.textContent=recording&&!order&&once!=='notes'?page('time').textContent:now==='loading'?page('status').textContent
  :download&&!said?button.split('·').at(-1).trim()+(resume?' left':', only once')+' · then you can record':asking&&talk?'Shall I write it down?':asking&&settings.auto&&!said?'Starts by itself when someone talks':recording&&order?'Such as “copy the tidied one”':recording&&once==='notes'?page('time').textContent+' · for notes':'';
 // A command is about the text that is already there, so that stays.
 if(order);
 else if(recording)parts.out.replaceChildren(...mirror(page('draft')));
 else if(!said&&parts.copy.disabled)parts.out.textContent=now==='idle'?(page('feedback').hidden||/^Nano is ready/.test(page('status').textContent)?hint(download):page('status').textContent):parts.out.textContent;
 // An answer to a command can take a few lines. The text below it matters more.
 parts.say.classList.toggle('long',said.length>44);
 if(recording&&!order)parts.out.scrollTop=parts.out.scrollHeight;
}
const hint=download=>download?'Nano turns your speech into text on this computer. It has to be downloaded before you can record, and then stays in this browser.'
 :computer.isOn()?'Records you and this computer together. Let the others know you are recording.'
 :'Record a message to copy it as text. For a voice command, press Say a command, wait for the tone and ask “What can I say?”';
function level(){
 if(!isOpen())return;
 const from=page('meter'),to=parts.level,g=to.getContext('2d');
 if(to.width!==to.clientWidth*2){to.width=to.clientWidth*2;to.height=to.clientHeight*2}
 g.clearRect(0,0,to.width,to.height);
 // The page draws the newest sound on the right, so keep the right-hand end.
 if(phase==='recording'&&to.width&&to.height&&from.width&&from.height){
  const wide=Math.min(from.width,to.width*from.height/to.height);
  g.drawImage(from,from.width-wide,0,wide,from.height,0,0,to.width,to.height);
 }
 win.requestAnimationFrame(level);
}

// What the recorder shows while the text is being rewritten. A recording that has started since keeps the screen.
export function progress(message,text){
 if(!isOpen()||phase!=='idle')return;
 said=message;sync();
 if(text!==undefined){parts.copy.disabled=true;parts.out.textContent=text;parts.out.scrollTop=parts.out.scrollHeight}
}
// Voice commands use these to start a recording and to flip a switch here.
export {begin};
export const put=copy;
export function flip(key,on){
 settings[key]=on;
 // Auto-start is consent for the current sound share only.
 if(key==='auto'){
  page('autoCall').checked=on;
  if(on)computer.listenAgain();
 }else remember();
 if(!isOpen())return;
 parts[key].checked=on;
 if(key==='keys')keys(on);
 // It may be switched on in the middle of a conversation.
 if(key==='auto'){talk=false;sync()}
}
// The computer's sound was switched on or off.
export function sound(){if(isOpen()){talk=false;sync()}}
// Someone is talking on this computer, so offer to write it down.
export function heard(){if(isOpen()&&phase==='idle'){talk=true;sync()}}
// One extra button, for something that has to be fetched first.
export function offer(label,go=()=>{}){
 if(!isOpen())return;
 parts.get.hidden=!label;parts.get.textContent=label||'';
 parts.get.onclick=()=>{parts.get.hidden=true;go()};
}
// The finished text. "note" explains a rewrite that was not used. When nobody asked for it just now, your clipboard is left alone.
export async function deliver(pieces,note='',style=settings.style,unasked=false){
 if(!isOpen())return false;
 if(phase==='idle')parts.style.value=style;
 const text=joined(pieces);
 // Waiting also lets the window notice first that the recording is over.
 const copied=await(unasked?false:copy(text));
 if(!isOpen())return copied;

 // You may already be recording the next one. The copy still counts.
 if(phase!=='idle')return copied;
 said=copied?(note.startsWith('Kept as spoken')?'Tidied · copied':CHOICES[style]+' · copied'):unasked?'Transcript ready · not copied':'Not copied · press Copy';
 parts.copy.disabled=!text;
 sync();
 words(pieces);parts.out.scrollTop=0;
 parts.clock.textContent=note;
 win.document.body.classList.remove('ready');void win.document.body.offsetWidth;win.document.body.classList.add('ready');
 chime(1040,1560);
 return copied;
}

const joined=pieces=>pieces.map(piece=>piece.text).join('').trim();
// Every word can be clicked, as on the page. A hidden one shows its placeholder.
function words(pieces){
 parts.out.replaceChildren(...pieces.map(({text,hidden,found,at})=>{
  if(at===null)return text;
  const word=win.document.createElement('button'),space=text.match(/\s*$/)[0];
  word.type='button';word.className=hidden?'hidden':found?'found':'';word.textContent=text.trim();word.dataset.at=at;
  word.setAttribute('aria-pressed',hidden);word.title=hidden?'Show this':'Hide this';
  const both=win.document.createDocumentFragment();both.append(word,space);return both;
 }));
}
// The same text after a word was hidden or shown. The new version is copied when you changed it here.
let changedHere=false;
export async function redraw(pieces,style){
 if(!isOpen()||phase!=='idle')return;
 parts.style.value=style;
 const previous=parts.out.textContent.trim(),here=changedHere,top=parts.out.scrollTop,at=win.document.activeElement?.dataset.at;
 words(pieces);parts.out.scrollTop=top;
 if(at!==undefined)parts.out.querySelector('[data-at="'+CSS.escape(at)+'"]')?.focus({preventScroll:true});
 parts.copy.disabled=!joined(pieces);
 if(!here){
  if((said.endsWith(' · copied')||said==='Visible text copied')&&previous!==joined(pieces)){said='Edited · press Copy';parts.say.textContent=said}
  return
 }
 await copyVisible();
}
async function copyVisible(){
 const text=parts.out.textContent.trim();
 if(!text||parts.copy.disabled)return;
 const ok=await copy(text);
 if(!isOpen()||parts.out.textContent.trim()!==text)return;
 said=ok?'Visible text copied':'Could not copy · select the text instead';
 parts.say.textContent=said;
 parts.clock.textContent='';
}
function showOptions(open){
 parts.options.hidden=!open;
 parts.settings.setAttribute('aria-expanded',String(open));
 parts.mainText.hidden=open;
 parts.toolbar.hidden=open;
 parts.tip.classList.remove('on');
}
function change(go){changedHere=true;try{go()}finally{changedHere=false}}
// What each control does, shown while you point at it or reach it with the keyboard.
const TIPS={
 hide:'Shows [Person A] instead of names, numbers and codes. To change just one, click it in the text.',
 keys:'The play button on your headphones or keyboard starts and stops a recording. For that, Coho has to keep a silent sound playing. Turn this off if it stops your music.',
 pc:'Also records what this computer plays, such as the other people on a call.',
 auto:'Starts recording when someone talks on this computer, and stops after two minutes without speech. You get the style in the menu. Let the others know you are recording.',
 style:'Switches the text above and copies it. Tidied leaves out the “um”s and what you took back. Word for word keeps them. The others rewrite it.',
 cmd:'Press once, then speak after the tone. Try “copy the tidied one”, “show the first name” or “what can I say?”',
 notes:'Records until you press stop, then writes short notes.',
 transcribe:'Records until you press stop, then gives you all of the text.',
};
function tips(){
 for(const [id,text] of Object.entries(TIPS)){
  const control=parts[id],area=control.closest('label')||control;
  let timer;
  const show=()=>{clearTimeout(timer);timer=setTimeout(()=>{if(!isOpen()||phase!=='idle'||!parts.options.hidden)return;parts.tip.textContent=text;parts.tip.classList.add('on')},350)};
  const hide=()=>{clearTimeout(timer);parts.tip.classList.remove('on')};
  control.setAttribute('aria-description',text);
  area.addEventListener('pointerenter',show);area.addEventListener('pointerleave',hide);area.addEventListener('pointerdown',hide);
  control.addEventListener('focus',()=>{if(control.matches(':focus-visible'))show()});control.addEventListener('blur',hide);
 }
}

const LAYOUT=`<main><div class="top"><button id="go" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/></svg><svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg><i></i><span id="goLabel">Record</span></button>
<button id="cmd" type="button" aria-label="Say a command"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01"/></svg>Say a command</button>
<button id="settings" type="button" aria-label="Recorder settings" title="Recorder settings" aria-controls="options" aria-expanded="false"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 7h3m6 0h9M3 17h9m6 0h3M12 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0Zm6 10a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z"/></svg></button></div>
<div class="state"><b id="say" role="status"></b><small id="clock"></small><canvas id="level" aria-hidden="true"></canvas><button id="pcOff" type="button" aria-label="Stop sharing PC sound" hidden></button></div>
<div class="text" id="mainText"><div id="out" dir="auto" tabindex="0" aria-label="Text"></div><div id="tip" aria-hidden="true"></div></div>
<button id="get" type="button" hidden></button>
<div id="toolbar" class="row">
<select id="style" aria-label="Transcript format"></select>
<label><input type="checkbox" id="hide"><span>Hide details</span></label>
<button id="copy" type="button" aria-label="Copy visible text" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="13" height="13" rx="3"/><path d="M15 5V3H5a2 2 0 0 0-2 2v10h2"/></svg>Copy</button>
</div>
<div id="options" class="row" hidden>
<label id="pcLabel"><input type="checkbox" id="pc"><span>Include PC sound<small>Share a tab or screen with audio for calls.</small></span></label>
<label id="autoRow"><input type="checkbox" id="auto"><span>Start on speech<small>Record shared audio and your mic when someone speaks.</small></span></label>
<label><input type="checkbox" id="keys"><span>Headphone shortcut<small>Use the play button to start and stop dictation.</small></span></label>
</div>
<span id="ask"><button id="notes" type="button">Take notes</button><button id="transcribe" type="button">Transcribe</button></span></main>`;

export async function open(from){
 if(isOpen())return win.focus();
 actions=from;restore=from.restore;
 win=await documentPictureInPicture.requestWindow({width:390,height:316});
 const doc=win.document;
 doc.documentElement.lang='en';doc.title='Coho';
 for(const from of document.querySelectorAll('link[href*="fonts.googleapis.com/css"]'))doc.head.append(doc.importNode(from));
 const sheet=doc.createElement('link');sheet.rel='stylesheet';sheet.href=new URL('./float.css?v=7',import.meta.url).href;doc.head.append(sheet);
 doc.body.innerHTML=LAYOUT;
 parts=Object.fromEntries([...doc.querySelectorAll('[id]')].map(el=>[el.id,el]));
 for(const [value,name] of Object.entries(CHOICES)){const option=doc.createElement('option');option.value=value;option.textContent=name;parts.style.append(option)}
 parts.style.value=settings.style;parts.hide.checked=settings.hide;parts.keys.checked=settings.keys;parts.auto.checked=settings.auto;
 tips();
 parts.settings.onclick=()=>showOptions(parts.options.hidden);
 doc.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!parts.options.hidden){showOptions(false);parts.settings.focus()}
 });
 parts.pcOff.onclick=()=>computer.stop();
 parts.copy.onclick=copyVisible;
 parts.style.onchange=()=>{
  settings.style=parts.style.value;remember();
  if(!actions.restyle?.(settings.style)){
   actions.styled?.(settings.style);
   if(!parts.copy.disabled){said=CHOICES[settings.style]+' for the next recording';sync()}
  }
 };
 parts.hide.onchange=()=>{settings.hide=parts.hide.checked;remember();change(()=>actions.hide(settings.hide))};
 parts.out.addEventListener('click',e=>{
  const at=e.target.closest('button')?.dataset.at;
  if(at!==undefined)change(()=>actions.flip(/^\d+$/.test(at)?+at:at));
 });
 parts.keys.onchange=()=>{settings.keys=parts.keys.checked;remember();keys(settings.keys)};
 parts.auto.onchange=()=>flip('auto',parts.auto.checked);
 parts.pcLabel.hidden=!computer.supported;
 parts.pc.onchange=()=>{parts.pc.checked=computer.isOn();
 parts.auto.disabled=page('autoCall').disabled;
 parts.pcOff.hidden=!computer.isOn();
 parts.pcOff.textContent=settings.auto?'PC sound · Auto on ×':'PC sound on ×';
 parts.goLabel.textContent=recording?'Stop':download?'Download':now==='loading'?'Loading…':now==='working'?'Processing…':now==='asking'?'Starting…':button==='Load & record'?'Load & record':'Record';actions.sound()};
 parts.go.onclick=()=>begin();parts.cmd.onclick=()=>actions.command();
 parts.notes.onclick=()=>begin('notes');parts.transcribe.onclick=()=>begin('spoken');
 // Every press or key here is a chance to line up the copies that follow.
 for(const event of ['pointerup','keyup'])doc.addEventListener(event,()=>setTimeout(lineUp));
 doc.addEventListener('paste',async e=>{
  const {parts:list}=restore(e.clipboardData.getData('text/plain')),found=list.filter(part=>part.alias).length;
  e.preventDefault();
  if(root.dataset.phase!=='idle')return;
  if(!found){said='No placeholders in that text';sync();return}
  const text=list.map(part=>part.text).join('');
  try{await win.navigator.clipboard.writeText(text);said='Names are back · copied'}
  catch{said='Not copied · press Copy'}
  parts.copy.disabled=false;sync();parts.out.replaceChildren(...marked(list));parts.out.scrollTop=0;
 });
 const watch=new MutationObserver(sync);
 watch.observe(root,{attributes:true,attributeFilter:['data-phase']});
 for(const id of ['draft','time','status','micText'])watch.observe(page(id),{childList:true,characterData:true,subtree:true});
 win.addEventListener('pagehide',()=>{watch.disconnect();waiting.length=0;keys(false);win=null;phase=said=once='';talk=false;actions.closed?.()});
 phase=root.dataset.phase||'idle';said='';
 keys(settings.keys);sync();level();actions.styled?.(settings.style);
 return win;
}
export const close=()=>{if(isOpen())win.close()};
