import {findDetailSuggestions} from './details.js';
import {render,rate,wav,createAliases,voiceBank} from './audio.js';
const $=id=>document.getElementById(id), sound=$('sound'), wave=$('wave');
let aliasFor,worker,busy=false,serial=0,source,protectedAudio,preview,groups=[],original=false,url,voices,sample;
const seconds=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
const status=s=>$('status').textContent=s;
async function decode(bytes,limit=30.01){
 const ctx=new OfflineAudioContext(1,rate,rate);
 const audio=await ctx.decodeAudioData(bytes);
 if(audio.duration>limit||audio.duration<.3)throw Error('Choose a clip between 0.3 and 30 seconds.');
 const pcm=new Float32Array(audio.length);
 for(let c=0;c<audio.numberOfChannels;c++){
  const a=audio.getChannelData(c);
  for(let i=0;i<a.length;i++)pcm[i]+=a[i]/audio.numberOfChannels;
 }
 return pcm;
}
async function fetchClip(name){
 const r=await fetch(name+'.wav');
 if(!r.ok)throw Error('Audio unavailable. Reload the page.');
 return decode(await r.arrayBuffer(),name==='aliases'?90:30.01)
}
function load(pcm,chunks,isDemo,ran){
 let prev=-1;
 const words=chunks.map(({text,timestamp:[start,end]})=>{
  if(!text.trim()||!Number.isFinite(start+end)||start<prev||end<start||start<0||start>=pcm.length/rate)throw Error('Word timing was uncertain. Try a clearer clip.');
  prev=start;return {word:text,start,end:Math.min(pcm.length/rate,end)}
 });
 if(!words.length)throw Error('No clear speech found. Try another recording.');
 const suggestions=findDetailSuggestions(words);
 groups=[];
 aliasFor=createAliases();
 for(let i=0;i<words.length;i++){
  const hit=suggestions.find(x=>x.startIndex===i);
  const last=hit?.endIndex??i;
  groups.push({label:hit?.label||'Detail',text:words.slice(i,last+1).map(w=>w.word).join(' '),
   start:words[i].start,end:words[last].end,suggested:!!hit,hidden:false});
  i=last;
 }
 source=pcm;
 $('panel').hidden=false;
 $('title').textContent=isDemo?'Delivery voicemail':'Your recording';
 $('info').textContent=ran?'Live word timings from Nano. Suggestions use local rules and may miss private details.':'This sample uses saved Nano timings. Run the model again or open a recording of your own. Audio stays in this tab.';
 $('words').replaceChildren();
 for(const g of groups){
  if(g.suggested)g.alias=aliasFor(g);
  const btn=document.createElement('button');
  btn.classList.toggle('suggested',g.suggested);
  btn.onclick=()=>{g.hidden=!g.hidden;refresh()};
  g.btn=btn;$('words').append(btn,' ');
 }
 refresh();
}
function refresh(){
 const hidden=groups.filter(g=>g.hidden),suggested=groups.filter(g=>g.suggested),mode=$('mode').value;
 for(const g of hidden)g.alias??=aliasFor(g);
 protectedAudio=render(source,hidden,mode,voices);
 const pending=suggested.filter(g=>!g.hidden).length;
 const manual=hidden.filter(g=>!g.suggested).length;
 $('count').textContent=hidden.length
  ? (suggested.length?(suggested.length-pending)+' of '+suggested.length+' details processed'+(manual?' · '+manual+' manual':''):manual+' manual edits')
  : (pending?pending+(pending===1?' detail detected':' details detected'):'Select words to replace');
 $('all').hidden=!pending;
 $('processLabel').textContent=hidden.length?'Process remaining ('+pending+')':'Process audio';
 $('save').hidden=$('clear').hidden=!hidden.length;
 $('save').classList.toggle('primary',!pending);
 $('after').disabled=$('save').disabled=$('clear').disabled=!hidden.length;
 $('result').textContent=hidden.length?'Processed WAV · '+(protectedAudio.pcm.length/rate).toFixed(1)+' s':'';
 $('note').textContent=hidden.length?(pending?pending+' highlighted details remain audible.':'Listen to the processed track before sharing.'):'Click any word to replace it individually.';
 show(!hidden.length);
}
function show(before){
 original=before;
 $('listening').textContent=before?($('save').disabled?'Original audio':'Original audio · private details audible'):'Processed audio';
 $('listening').classList.toggle('warning',before&&!$('save').disabled);
 sound.pause();
 preview=before?{pcm:source,marks:[]}:protectedAudio;
 if(url)URL.revokeObjectURL(url);
 url=URL.createObjectURL(wav(preview.pcm));sound.src=url;
 $('before').setAttribute('aria-pressed',before);
 $('after').setAttribute('aria-pressed',!before);
 $('seek').max=preview.pcm.length/rate;
 let shift=0;
 for(const g of groups){
  const mark=preview.marks.find(m=>m.g===g);
  g.a=mark?.start??g.start+shift;g.b=mark?.end??g.end+shift;
  shift=mark?.shift??shift;
  const label=({tone:'Beep',silence:'Silence'})[$('mode').value]||g.alias;
  g.btn.textContent=mark?'['+label+']'+(g.text.match(/[.!?؟]$/)?.[0]||''):g.text;
  g.btn.classList.toggle('hidden',!!mark);
  g.btn.setAttribute('aria-pressed',g.hidden);
  g.btn.title=g.hidden?'Restore this detail':'Hide this detail';
 }
 update();
}
function update(){
 if(!preview)return;
 const t=sound.currentTime||0,duration=preview.pcm.length/rate;
 $('clock').textContent=seconds(t)+' / '+seconds(duration);
 $('play').textContent=sound.paused?'▶ Play':'Ⅱ Pause';$('seek').value=t;
 for(const g of groups)g.btn.classList.toggle('active',!sound.paused&&g.a<=t&&g.b>t);
 const w=wave.clientWidth,h=wave.clientHeight,scale=devicePixelRatio||1;
 wave.width=w*scale;wave.height=h*scale;
 const c=wave.getContext('2d');c.scale(scale,scale);
 for(const g of groups)if(g.hidden||g.suggested){
  c.fillStyle=g.hidden&&!original?'#dacbff':'#ebe4ff';c.fillRect(g.a*w/duration,0,(g.b-g.a)*w/duration,h)
 }
 const a=preview.pcm;
 c.fillStyle='#6741c8';
 for(let i=0;i<w;i+=3){
  let peak=0;
  for(let j=Math.floor(i/w*a.length);j<Math.min(a.length,(i+3)/w*a.length);j+=4)peak=Math.max(peak,Math.abs(a[j]));
  const v=1+Math.sqrt(peak)*(h/2-6);c.fillRect(i,h/2-v,1.8,2*v)
 }
 c.fillStyle='#201638';c.fillRect(t*w/duration,0,2,h)
}
new ResizeObserver(update).observe(wave);
for(const ev of ['pause','play','timeupdate','ended','loadedmetadata'])sound.addEventListener(ev,update);
$('seek').oninput=()=>{sound.currentTime=+$('seek').value;update()};
$('play').onclick=()=>sound.paused?sound.play():sound.pause();
$('restart').onclick=()=>{sound.currentTime=0;sound.play()};
$('before').onclick=()=>show(true);$('after').onclick=()=>show(false);
$('all').onclick=()=>{for(const g of groups)if(g.suggested)g.hidden=true;refresh()};
$('clear').onclick=()=>{for(const g of groups)g.hidden=false;refresh()};
$('mode').onchange=refresh;
$('save').onclick=()=>{
 const link=document.createElement('a');link.download='hushcut-protected.wav';
 link.href=URL.createObjectURL(wav(protectedAudio.pcm));link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
};
function lock(flag){
 busy=flag;
 for(const id of ['demo','open','device','run'])$(id).disabled=flag;
 $('cancel').hidden=$('progress').hidden=!flag;
 $('progress').removeAttribute('value');
 $('panel').inert=flag;
}
function stop(){
 serial++;worker?.terminate();worker=null;lock(false)
}
$('cancel').onclick=()=>{stop();status('Stopped. No changes applied.')};
$('device').onchange=()=>{stop();status('')};
$('demo').onclick=()=>{load(sample.pcm,sample.chunks,true,false);status('')};
$('open').onclick=()=>$('file').click();
$('file').onchange=async()=>{
 const file=$('file').files[0];$('file').value='';
 if(!file)return;
 if(file.size>15000000){status('Choose an audio file under 15 MB.');$('status').scrollIntoView();return}
 try{await run(file)}catch(e){stop();status(e.message)}
};
$('run').onclick=()=>run(null).catch(e=>{stop();status(e.message)});
async function run(file){
 if(busy)return;
 sound.pause();lock(true);$('info').scrollIntoView({block:'center'});const id=++serial;
 status('Preparing audio in this tab…');
 const pcm=file?await decode(await file.arrayBuffer()):sample.pcm;
 if(id!==serial)return;
 const ctx=new OfflineAudioContext(1,Math.ceil(pcm.length*16000/rate),16000);
 const b=ctx.createBuffer(1,pcm.length,rate);b.copyToChannel(pcm,0);
 const node=ctx.createBufferSource();node.buffer=b;node.connect(ctx.destination);node.start();
 const samples=(await ctx.startRendering()).getChannelData(0).slice();
 if(id!==serial)return;
 const gpu=$('device').value==='gpu',size=gpu?375:548;
 status('Loading Nano from cache or Hugging Face. Keep this tab open…');
 worker??=new Worker('worker.js',{type:'module'});
 function fail(msg){
  if(id!==serial)return;
  stop();status(msg+(gpu?' Try CPU mode.':' Try a shorter clip or reload.'))
 }
 worker.onerror=()=>fail('The browser could not start Nano.');
 worker.onmessage=({data:d})=>{
  if(id!==serial)return;
  if(d.mb!==undefined){
   $('progress').value=Math.min(.99,d.mb/size);
   status(d.mb>=size-5?'Starting Nano…':'Loading model · '+d.mb+' MB of about '+size+' MB');return;
  }
  if(d.ready){$('progress').removeAttribute('value');status('Transcribing and aligning words locally…');return}
  if(d.error){console.warn(d.error);return fail('Nano could not process the recording. Check your connection and available memory.')}
  try{
   load(pcm,d.result.chunks,!file,true);
   status('Done · '+d.result.chunks.length+' timed words · '+(gpu?'WebGPU':'CPU')+'. Review the highlighted suggestions above.');
   $('panel').scrollIntoView({block:'start'});
   lock(false)
  }catch(e){fail(e.message)}
 };
 worker.postMessage({samples,gpu},[samples.buffer])
}
async function init(){
 lock(true);$('cancel').hidden=true;
 const adapter=await navigator.gpu?.requestAdapter().catch(()=>null);
 const gpu=adapter?.features.has('shader-f16');
 $('device').value=gpu?'gpu':'cpu';$('device').options[0].disabled=!gpu;
 $('backend').textContent=gpu?'WebGPU available':'CPU · WebAssembly';
 const [pcm,bank,index,{result}]=await Promise.all([
  fetchClip('voicemail'),fetchClip('aliases'),fetch('aliases.json').then(r=>r.json()),fetch('sample.json').then(r=>r.json())
 ]);
 voices=voiceBank(bank,index);
 sample={pcm,chunks:result.chunks};
 load(pcm,result.chunks,true,false);
 lock(false)
}
init().catch(()=>status('Serve this folder over HTTPS or localhost to load audio. Reload to retry.'));

