// A small recorder that stays above your other apps: press, talk, press, paste. It mirrors the page's own recorder and
// adds what only a floating window can do, which is copying the text while you are already back in another app.
import {wav,rate} from './audio.js?v=4';
import {STYLES} from './rewrite.js?v=1';

export const supported='documentPictureInPicture' in window;
const STORE='hushere-dictation';
// Private details are hidden and the play button works until you say otherwise.
export const settings={hide:true,keys:true,style:'spoken'};
try{
 const saved=JSON.parse(localStorage.getItem(STORE))||{};
 for(const key of ['hide','keys'])if(typeof saved[key]==='boolean')settings[key]=saved[key];
 if(STYLES[saved.style])settings.style=saved.style;
}catch{}
function remember(){try{localStorage.setItem(STORE,JSON.stringify(settings))}catch{}}

let win=null,parts={},press,restore,late='',said='';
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

// The play button on headphones or a keyboard goes to whatever is playing. A loop too quiet to hear makes that Hushere.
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
 media.metadata=new MediaMetadata({title:'Hushere',artist:'Play starts and stops the recording'});
 const tap=()=>{
  media.playbackState='playing';
  // Some headphones send play and pause for one press.
  if(performance.now()-pressed<400)return;
  pressed=performance.now();press();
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
let phase='';
function sync(){
 if(!isOpen())return;
 const now=root.dataset.phase||'idle',recording=now==='recording';
 if(now!==phase){
  if(recording||now==='asking'&&phase==='idle')said=late='';
  if(now==='asking')chime(520,780);
  if(phase==='recording'&&now==='working')chime(780,520);
  phase=now;
 }
 const busy=now!=='idle'&&!recording;
 win.document.body.dataset.phase=now;
 parts.go.disabled=busy;
 parts.go.setAttribute('aria-label',recording?'Stop and copy':'Start recording');
 parts.say.textContent=said||(recording?'Listening':now==='working'?'Finishing…':busy?page('micText').textContent
  :page('mic').classList.contains('get')?'Get the speech model · '+page('micText').textContent.split('·').at(-1).trim():'Press and talk');
 parts.clock.textContent=recording?page('time').textContent:now==='loading'?page('status').textContent:'';
 if(recording)parts.out.replaceChildren(...mirror(page('draft')));
 else if(!said)parts.out.textContent=now==='idle'?(page('feedback').hidden||/^Nano is ready/.test(page('status').textContent)?hint():page('status').textContent):parts.out.textContent;
 parts.out.scrollTop=parts.out.scrollHeight;
}
const hint=()=>'Your text is copied when you stop, ready to paste anywhere.';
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
// One extra button, for something that has to be fetched first.
export function offer(label,go){
 if(!isOpen())return;
 parts.get.hidden=!label;parts.get.textContent=label||'';
 parts.get.onclick=()=>{parts.get.hidden=true;go()};
}
// The finished text. "note" explains a rewrite that was not used.
export async function deliver(text,note=''){
 if(!isOpen())return false;
 const copied=await copy(text);
 if(!isOpen())return copied;
 late=copied?'':text;
 // You may already be recording the next one. The copy still counts.
 if(phase!=='idle')return copied;
 said=copied?'Copied · paste it anywhere':'Click here to copy it';
 sync();
 parts.out.replaceChildren(...marked(text.split(/(\[[^\]\n]+\])/).map(part=>({text:part,alias:/^\[/.test(part)}))));parts.out.scrollTop=0;
 parts.clock.textContent=note||(/\[\w+ [A-Z]{1,2}\]/.test(text)?'Paste a reply here to restore names':'');
 win.document.body.classList.remove('ready');void win.document.body.offsetWidth;win.document.body.classList.add('ready');
 chime(1040,1560);
 return copied;
}

const LAYOUT=`<main><div class="top"><button id="go" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-3 0h6"/></svg><i></i></button><div class="state"><b id="say" role="status"></b><small id="clock"></small></div><canvas id="level" aria-hidden="true"></canvas></div>
<div id="out" dir="auto" tabindex="0" aria-label="Text"></div>
<button id="get" type="button" hidden></button>
<div class="row"><label><input type="checkbox" id="hide"><span>Hide details</span></label><label><input type="checkbox" id="keys"><span>Play button</span></label><select id="style" aria-label="Write it as"></select></div></main>`;

export async function open(actions){
 if(isOpen())return win.focus();
 ({press,restore}=actions);
 win=await documentPictureInPicture.requestWindow({width:390,height:250});
 const doc=win.document;
 doc.documentElement.lang='en';doc.title='Hushere';
 for(const from of document.querySelectorAll('link[href*="fonts.googleapis.com/css"]'))doc.head.append(doc.importNode(from));
 const sheet=doc.createElement('link');sheet.rel='stylesheet';sheet.href=new URL('./float.css?v=1',import.meta.url).href;doc.head.append(sheet);
 doc.body.innerHTML=LAYOUT;
 parts=Object.fromEntries([...doc.querySelectorAll('[id]')].map(el=>[el.id,el]));
 for(const [value,name] of Object.entries(STYLES)){const option=doc.createElement('option');option.value=value;option.textContent=name;parts.style.append(option)}
 parts.style.value=settings.style;parts.hide.checked=settings.hide;parts.keys.checked=settings.keys;
 parts.hide.closest('label').title='Copy placeholders such as [Person A] instead of names, numbers and codes';
 parts.keys.closest('label').title='The play button on your headphones or keyboard starts and stops the recording';
 parts.style.onchange=()=>{settings.style=parts.style.value;remember();actions.styled?.(settings.style)};
 parts.hide.onchange=()=>{settings.hide=parts.hide.checked;remember()};
 parts.keys.onchange=()=>{settings.keys=parts.keys.checked;remember();keys(settings.keys)};
 parts.go.onclick=()=>press();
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
 win.addEventListener('pagehide',()=>{watch.disconnect();waiting.length=0;keys(false);win=null;phase=said=late='';actions.closed?.()});
 phase=root.dataset.phase||'idle';said=late='';
 keys(settings.keys);sync();level();actions.styled?.(settings.style);
 return win;
}
export const close=()=>{if(isOpen())win.close()};
