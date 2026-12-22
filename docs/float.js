// A small recorder that stays above your other apps: press, talk, press, paste. It mirrors the page's own recorder and
// adds what only a floating window can do, which is copying the text while you are already back in another app.
import {wav,rate} from './audio.js?v=4';
import {STYLES} from './rewrite.js?v=4';
import * as computer from './computer.js?v=3';

export const supported='documentPictureInPicture' in window;
// Keeps the app's earlier name, so that nothing already saved is lost.
const STORE='hushere-dictation';
// "Tidied" leaves out the "um"s and what you took back. "Word for word" keeps them.
const CHOICES={spoken:'Tidied',exact:'Word for word'};
for(const [style,name] of Object.entries(STYLES))CHOICES[style]??=name;
// Private details are hidden and the play button works until you say otherwise.
export const settings={hide:true,keys:true,auto:false,style:'spoken'};
try{
 const saved=JSON.parse(localStorage.getItem(STORE))||{};
 for(const key of ['hide','keys','auto'])if(typeof saved[key]==='boolean')settings[key]=saved[key];
 if(CHOICES[saved.style])settings.style=saved.style;
}catch{}
function remember(){try{localStorage.setItem(STORE,JSON.stringify(settings))}catch{}}

let win=null,parts={},actions={},restore,late='',said='';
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
   said=late='';
   // The menu names the text on show. For a new recording it goes back to your own choice.
   if(!root.dataset.command)parts.style.value=once||settings.style;
  }
  if(now==='asking')chime(520,780);
  if(phase==='recording'&&now==='working')chime(780,520);
  phase=now;
 }
 const starting=now==='idle'&&page('mic').disabled,busy=now!=='idle'&&!recording||starting,download=now==='idle'&&!starting&&needsModel();
 const order=!!root.dataset.command;
 const button=page('micText').textContent,resume=button.startsWith('Finish');
 win.document.body.dataset.phase=now;
 win.document.body.classList.toggle('download',needsModel());
 const asking=now==='idle'&&!starting&&!download&&computer.isOn();
 win.document.body.classList.toggle('asking',asking);win.document.body.classList.toggle('pc',computer.isOn());
 parts.pc.checked=computer.isOn();
 parts.go.disabled=busy;parts.cmd.disabled=busy||recording||needsModel();
 parts.go.setAttribute('aria-label',recording?order?'Stop listening':'Stop and copy':download?button:'Start recording');
 parts.say.textContent=asking&&talk?'Someone is talking':said||(recording&&order?'What should I do?':recording?'Listening':now==='working'?'Finishing…':busy?button
  :download?(resume?'Finish the download first':'Download the model first'):'Press and talk');
 parts.clock.textContent=recording&&!order&&once!=='notes'?page('time').textContent:now==='loading'?page('status').textContent
  :download&&!said?button.split('·').at(-1).trim()+(resume?' left':', only once')+' · then you can record':asking&&talk?'Shall I write it down?':asking&&settings.auto&&!said?'Starts by itself when someone talks':recording&&order?'Such as “copy the tidied one”':recording&&once==='notes'?page('time').textContent+' · for notes':'';
 // A command is about the text that is already there, so that stays.
 if(order);
 else if(recording)parts.out.replaceChildren(...mirror(page('draft')));
 else if(!said)parts.out.textContent=now==='idle'?(page('feedback').hidden||/^Nano is ready/.test(page('status').textContent)?hint(download):page('status').textContent):parts.out.textContent;
 // An answer to a command can take a few lines. The text below it matters more.
 parts.say.classList.toggle('long',said.length>44);
 if(recording&&!order)parts.out.scrollTop=parts.out.scrollHeight;
}
const hint=download=>download?'Nano turns your speech into text on this computer. It has to be downloaded before you can record, and then stays in this browser.'
 :computer.isOn()?'Records you and this computer together. Let the others know you are recording.'
 :'Your text is copied when you stop, ready to paste anywhere.';
function level(){
 if(!isOpen())return;
 const from=page('meter'),to=parts.level,g=to.getContext('2d');
 if(to.width!==to.clientWidth*2){to.width=to.clientWidth*2;to.height=to.clientHeight*2}
 g.clearRect(0,0,to.width,to.height);
 // The page draws the newest sound on the right, so keep the right-hand end.
 if(phase==='recording'&&from.width&&from.height){
  const wide=Math.min(from.width,to.width*from.height/to.height);
  g.drawImage(from,from.width-wide,0,wide,from.height,0,0,to.width,to.height);
 }
 win.requestAnimationFrame(level);
}

// What the recorder shows while the text is being rewritten. A recording that has started since keeps the screen.
export function progress(message,text){
 if(!isOpen()||phase!=='idle')return;
 said=message;sync();
 if(text!==undefined){parts.out.textContent=text;parts.out.scrollTop=parts.out.scrollHeight}
}
// Voice commands use these to start a recording and to flip a switch here.
export {begin};
export const put=copy;
export function flip(key,on){
 settings[key]=on;remember();
 if(!isOpen())return;
 parts[key].checked=on;
 if(key==='keys')keys(on);
 // It may be switched on in the middle of a conversation.
 if(key==='auto'){if(on)computer.listenAgain();talk=false;sync()}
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
 late=copied?'':text;
 // You may already be recording the next one. The copy still counts.
 if(phase!=='idle')return copied;
 said=copied?'Copied · paste it anywhere':'Click here to copy it';
 sync();
 words(pieces);parts.out.scrollTop=0;
 parts.clock.textContent=note||(pieces.some(piece=>piece.found)?'Click a word to hide or show it':'');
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
 const here=changedHere,top=parts.out.scrollTop,at=win.document.activeElement?.dataset.at;
 words(pieces);parts.out.scrollTop=top;
 if(at!==undefined)parts.out.querySelector('[data-at="'+CSS.escape(at)+'"]')?.focus({preventScroll:true});
 if(!here)return;
 const text=joined(pieces);
 try{await win.navigator.clipboard.writeText(text);late='';said='Copied · paste it anywhere'}catch{late=text;said='Click here to copy it'}
 parts.say.textContent=said;
}
function change(go){changedHere=true;try{go()}finally{changedHere=false}}
// What each control does, shown while you point at it or reach it with the keyboard.
const TIPS={
 hide:'Shows [Person A] instead of names, numbers and codes. To change just one, click it in the text.',
 keys:'The play button on your headphones or keyboard starts and stops a recording. For that, Coho has to keep a silent sound playing. Turn this off if it stops your music.',
 pc:'Also records what this computer plays, such as the other people on a call.',
 auto:'Starts recording when someone talks on this computer, and stops after two minutes without speech. You get the style in the menu. Let the others know you are recording.',
 style:'Switches the text above and copies it. Tidied leaves out the “um”s and what you took back. Word for word keeps them. The others rewrite it.',
 cmd:'Say what you want done, such as “copy the tidied one”, “show the first name” or “make it an email”.',
 notes:'Records until you press stop, then writes short notes.',
 transcribe:'Records until you press stop, then gives you all of the text.',
};
function tips(){
 for(const [id,text] of Object.entries(TIPS)){
  const control=parts[id],area=control.closest('label')||control;
  let timer;
  const show=()=>{clearTimeout(timer);timer=setTimeout(()=>{parts.tip.textContent=text;parts.tip.classList.add('on')},350)};
  const hide=()=>{clearTimeout(timer);parts.tip.classList.remove('on')};
  control.setAttribute('aria-description',text);
  area.addEventListener('pointerenter',show);area.addEventListener('pointerleave',hide);area.addEventListener('pointerdown',hide);
  control.addEventListener('focus',()=>{if(control.matches(':focus-visible'))show()});control.addEventListener('blur',hide);
 }
}

const LAYOUT=`<main><div class="top"><button id="go" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/></svg><svg class="arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11m-5-5 5 5 5-5M5 20h14"/></svg><i></i></button><div class="state"><b id="say" role="status"></b><small id="clock"></small></div><canvas id="level" aria-hidden="true"></canvas><button id="cmd" type="button" aria-label="Say a command"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v11H10l-5 4v-4H4z"/><path d="M9 10.5h.01M12 10.5h.01M15 10.5h.01"/></svg></button></div>
<div class="text"><div id="out" dir="auto" tabindex="0" aria-label="Text"></div><div id="tip" aria-hidden="true"></div></div>
<button id="get" type="button" hidden></button>
<div class="row"><label><input type="checkbox" id="hide"><span>Hide details</span></label><label><input type="checkbox" id="keys"><span>Headphone button</span></label><label id="pcLabel"><input type="checkbox" id="pc"><span>PC sound</span></label></div>
<div class="row"><select id="style" aria-label="Write it as"></select><span id="ask"><button id="notes" type="button">Take notes</button><button id="transcribe" type="button">Transcribe</button></span></div>
<div class="row" id="autoRow"><label><input type="checkbox" id="auto"><span>Start by itself when someone talks</span></label></div></main>`;

export async function open(from){
 if(isOpen())return win.focus();
 actions=from;restore=from.restore;
 win=await documentPictureInPicture.requestWindow({width:390,height:316});
 const doc=win.document;
 doc.documentElement.lang='en';doc.title='Coho';
 for(const from of document.querySelectorAll('link[href*="fonts.googleapis.com/css"]'))doc.head.append(doc.importNode(from));
 const sheet=doc.createElement('link');sheet.rel='stylesheet';sheet.href=new URL('./float.css?v=6',import.meta.url).href;doc.head.append(sheet);
 doc.body.innerHTML=LAYOUT;
 parts=Object.fromEntries([...doc.querySelectorAll('[id]')].map(el=>[el.id,el]));
 for(const [value,name] of Object.entries(CHOICES)){const option=doc.createElement('option');option.value=value;option.textContent=name;parts.style.append(option)}
 parts.style.value=settings.style;parts.hide.checked=settings.hide;parts.keys.checked=settings.keys;parts.auto.checked=settings.auto;
 tips();
 parts.style.onchange=()=>{settings.style=parts.style.value;remember();if(!actions.restyle?.(settings.style))actions.styled?.(settings.style)};
 parts.hide.onchange=()=>{settings.hide=parts.hide.checked;remember();change(()=>actions.hide(settings.hide))};
 parts.out.addEventListener('click',e=>{
  const at=e.target.closest('button')?.dataset.at;
  if(at!==undefined)change(()=>actions.flip(/^\d+$/.test(at)?+at:at));
 });
 parts.keys.onchange=()=>{settings.keys=parts.keys.checked;remember();keys(settings.keys)};
 parts.auto.onchange=()=>flip('auto',parts.auto.checked);
 parts.pcLabel.hidden=!computer.supported;
 parts.pc.onchange=()=>{parts.pc.checked=computer.isOn();actions.sound()};
 parts.go.onclick=()=>begin();parts.cmd.onclick=()=>actions.command();
 parts.notes.onclick=()=>begin('notes');parts.transcribe.onclick=()=>begin('spoken');
 // Every press or key here is a chance to line up the copies that follow.
 for(const event of ['pointerup','keyup'])doc.addEventListener(event,()=>setTimeout(lineUp));
 doc.addEventListener('click',async e=>{
  if(!late||e.target.closest('button,label,select'))return;
  try{await win.navigator.clipboard.writeText(late);late='';said='Copied · paste it anywhere';sync()}catch{}
 });
 doc.addEventListener('paste',async e=>{
  const {parts:list}=restore(e.clipboardData.getData('text/plain')),found=list.filter(part=>part.alias).length;
  e.preventDefault();
  if(root.dataset.phase!=='idle')return;
  if(!found){said='No placeholders in that text';sync();return}
  const text=list.map(part=>part.text).join('');
  try{await win.navigator.clipboard.writeText(text);said='Names are back · copied'}
  catch{late=text;said='Click here to copy it'}
  sync();parts.out.replaceChildren(...marked(list));parts.out.scrollTop=0;
 });
 const watch=new MutationObserver(sync);
 watch.observe(root,{attributes:true,attributeFilter:['data-phase']});
 for(const id of ['draft','time','status','micText'])watch.observe(page(id),{childList:true,characterData:true,subtree:true});
 win.addEventListener('pagehide',()=>{watch.disconnect();waiting.length=0;keys(false);win=null;phase=said=late=once='';talk=false;actions.closed?.()});
 phase=root.dataset.phase||'idle';said=late='';
 keys(settings.keys);sync();level();actions.styled?.(settings.style);
 return win;
}
export const close=()=>{if(isOpen())win.close()};
