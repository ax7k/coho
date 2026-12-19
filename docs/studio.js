import {findDetailSuggestions} from './details.js';
import {render,rate,wav,createAliases,voiceBank} from './audio.js';
const $=id=>document.getElementById(id);
const seconds=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
let example,worker,serial=0,source,protectedAudio,groups=[],aliasFor,voices,session,pending;
function status(s){
 $('status').textContent=s;
 $('feedback').hidden=!s;
}
function player(id,processed){
 const box=$(id);
 box.append($('track').content.cloneNode(true));
 const el=q=>box.querySelector(q), sound=el('audio'), seek=el('input'), wave=el('canvas'),btn=el('.play'),copy=el('.words');
 const name=processed?'Processed':'Original';
 el('h3').textContent=name;
 seek.setAttribute('aria-label','Seek '+name);
 let duration=0,url,items=[],data;
 function paint(){
  if(!data||!wave.clientWidth)return;
  const w=wave.clientWidth,h=wave.clientHeight,scale=devicePixelRatio||1;
  wave.width=w*scale;wave.height=h*scale;
  const c=wave.getContext('2d');c.scale(scale,scale);
  for(const item of items)if(item.tag){
   c.fillStyle=processed?'#c7efe5':'#e7dffc';
   c.fillRect(item.a*w/duration,0,(item.b-item.a)*w/duration,h)
  }
  c.fillStyle=processed?'#178571':'#6844ca';
  for(let i=0;i<w;i+=3){
   let peak=0;
   for(let j=Math.floor(i/w*data.length);j<Math.min(data.length,(i+3)/w*data.length);j+=4)peak=Math.max(peak,Math.abs(data[j]));
   const v=1+Math.sqrt(peak)*(h/2-5);c.fillRect(i,h/2-v,1.8,2*v);
  }
  c.fillStyle='#201638';c.fillRect(sound.currentTime*w/duration,0,2,h);
 }
 function update(){
  if(!duration)return;
  const t=sound.currentTime;
  seek.value=t;el('.clock').textContent=seconds(t)+' / '+seconds(duration);
  btn.textContent=sound.paused?'▶':'Ⅱ';
  btn.setAttribute('aria-label',(sound.paused?'Play ':'Pause ')+name);
  for(const i of items)i.button.classList.toggle('active',!sound.paused&&i.a<=t&&i.b>t);
  paint()
 }
 function reset(){
  sound.pause();sound.removeAttribute('src');sound.load();
  if(url)URL.revokeObjectURL(url);
  url=null;data=null;duration=0;items=[];copy.replaceChildren();
 }
 function set(pcm,marks,summary){
  if(data!==pcm){
   reset();data=pcm;duration=pcm.length/rate;seek.max=duration;
   url=URL.createObjectURL(wav(pcm));sound.src=url;
  }
  el('.summary').textContent=summary;
  copy.replaceChildren();items=[];
  let shift=0;
  for(const g of groups){
   const m=marks.find(x=>x.g===g),button=document.createElement('button');
   const tag=processed?!!m:g.suggested||g.hidden;
   const label=({tone:'Beep',silence:'Silence'})[$('mode').value]||g.alias;
   button.textContent=m?label+(g.text.match(/[.!?؟]$/)?.[0]||''):g.text;
   button.classList.toggle('tag',tag);
   button.setAttribute('aria-pressed',g.hidden);
   button.title=g.hidden?'Restore in processed track':'Replace in processed track';
   button.onclick=()=>{g.hidden=!g.hidden;refresh()};
   copy.append(button);
   items.push({button,tag,a:m?.start??g.start+shift,b:m?.end??g.end+shift});
   shift=m?.shift??shift;
  }
  update()
 }
 btn.onclick=()=>{
  if(!sound.paused)return sound.pause();
  pause();sound.play().catch(()=>status('Unable to play the track. Try again.'));
 };
 seek.oninput=()=>{sound.currentTime=+seek.value;update()};
 for(const event of ['play','pause','timeupdate','ended','loadedmetadata'])sound.addEventListener(event,update);
 new ResizeObserver(paint).observe(wave);
 return {set,reset,sound}
}
const original=player('original',false),edited=player('processed',true);
function pause(){original.sound.pause();edited.sound.pause()}
function load(pcm,chunks,demo){
 let prev=-1;
 const words=chunks.map(({text,timestamp:[start,end]})=>{
  if(!text.trim()||!Number.isFinite(start+end)||start<prev||end<start||start<0||start>=pcm.length/rate)throw Error('Word timing was uncertain. Try a clearer clip.');
  prev=start;return {word:text,start,end:Math.min(pcm.length/rate,end)}
 });
 if(!words.length)throw Error('No clear speech found. Try another recording.');
 const suggestions=findDetailSuggestions(words);
 groups=[];aliasFor=createAliases();
 for(let i=0;i<words.length;i++){
  const hit=suggestions.find(x=>x.startIndex===i),last=hit?.endIndex??i;
  const g={label:hit?.label||'Detail',text:words.slice(i,last+1).map(w=>w.word).join(' '),
   start:words[i].start,end:words[last].end,suggested:!!hit,hidden:!!hit&&!demo};
  if(hit)g.alias=aliasFor(g);
  groups.push(g);i=last;
 }
 source=pcm;
 $('panel').hidden=false;
 $('discard').hidden=demo;
 $('title').textContent=demo?'Workplace confidentiality':'Your recording';
 $('origin').textContent=demo?'Fictional HR briefing · Saved timings':'Nano · '+words.length+' timed words';
 refresh()
}
function refresh(){
 pause();
 const hidden=groups.filter(g=>g.hidden),suggested=groups.filter(g=>g.suggested);
 const pending=suggested.filter(g=>!g.hidden).length;
 for(const g of hidden)g.alias??=aliasFor(g);
 $('clear').hidden=$('save').hidden=$('processed').hidden=!hidden.length;
 $('all').hidden=!pending;
 $('all').textContent=hidden.length?'Process remaining ('+pending+')':'Process audio';
 original.set(source,[],suggested.length? suggested.length+' detail'+(suggested.length===1?'':'s')+' detected':'No automatic matches');
 protectedAudio=null;
 if(hidden.length){
  protectedAudio=render(source,hidden,$('mode').value,voices);
  edited.set(protectedAudio.pcm,protectedAudio.marks,hidden.length+' replacement'+(hidden.length===1?'':'s')+' · '+$('mode').selectedOptions[0].textContent)
 }else edited.reset();
 $('note').textContent=hidden.length?(pending?pending+' highlighted details still audible.':'Compare both tracks. Click a word to restore or replace it.'):
 pending?'Process the highlighted details or click individual words.':'Click any words you want to replace.';
}
$('all').onclick=()=>{for(const g of groups)if(g.suggested)g.hidden=true;refresh()};
$('clear').onclick=()=>{for(const g of groups)g.hidden=false;refresh()};
$('mode').onchange=refresh;
$('save').onclick=()=>{
 if(!protectedAudio)return;
 const link=document.createElement('a');link.download='hushcut-processed.wav';
 link.href=URL.createObjectURL(wav(protectedAudio.pcm));link.click();
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
};
function state(phase){
 const busy=phase!=='idle',recording=phase==='recording';
 $('device').disabled=busy;$('mic').disabled=busy&&!recording;
 $('micText').textContent=recording?'Stop & process':phase==='working'?'Processing…':phase==='asking'?'Connecting…':'Record my voice';
 $('mic').classList.toggle('on',recording);
 $('meter').hidden=!recording;
 $('retry').hidden=busy||!pending;
 $('cancel').hidden=!busy&&!pending;
 $('progress').hidden=phase!=='working';
 $('progress').removeAttribute('value');
 $('panel').inert=busy;
}
function release(s){
 if(!s)return;
 clearTimeout(s.timer);clearTimeout(s.flush);
 s.stream?.getTracks().forEach(t=>t.stop());
 s.node?.disconnect();s.input?.disconnect();
 if(s.ctx.state!=='closed')s.ctx.close().catch(()=>{});
 if(session===s)session=null;
}
function stop(){
 serial++;release(session);worker?.terminate();worker=null;pending=null;state('idle')
}
$('discard').onclick=()=>{
 stop();load(example.pcm,example.chunks,true);status('Recording discarded.');
};
$('cancel').onclick=()=>{stop();status('Cancelled. Recording discarded.')};
addEventListener('pagehide',stop);
$('device').onchange=()=>{worker?.terminate();worker=null;status(pending?'Ready to retry on the selected device.':'')};
$('retry').onclick=()=>transcribe(pending);
$('mic').onclick=()=>session?finish(session):record();
async function record(){
 if(!navigator.mediaDevices?.getUserMedia||!window.AudioWorkletNode)return status('Use a recent browser on HTTPS with microphone access.');
 pause();pending=null;state('asking');status('Allow microphone access to start recording.');
 const id=++serial;
 try{
  const ctx=new AudioContext({sampleRate:rate});
  const s=session={ctx,id,pcm:new Float32Array(rate*30),used:0};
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
   const n=Math.min(data.length,s.pcm.length-s.used);
   s.pcm.set(data.subarray(0,n),s.used);s.used+=n;
   let peak=0;for(const x of data)peak=Math.max(peak,Math.abs(x));
   $('level').value=Math.sqrt(peak);
   $('time').textContent=seconds(s.used/rate)+' / 0:30';
   if(s.used>=s.pcm.length)finish(s)
  };
  stream.getAudioTracks()[0].onended=()=>finish(s);
  s.input.connect(s.node).connect(ctx.destination);
  s.timer=setTimeout(()=>finish(s),30000);
  $('level').value=0;$('time').textContent='0:00 / 0:30';
  state('recording');status('Recording now. Try saying “My access code is four eight two nine.”')
 }catch(e){
  if(id!==serial)return;
  release(session);state('idle');
  status(e.name==='NotAllowedError'?'Microphone access is blocked. Allow it in site settings and try again.':'Could not start the microphone. Check your input device and browser settings.')
 }
}
function finish(s){
 if(s!==session||s.finishing||!s.node)return;
 s.finishing=true;clearTimeout(s.timer);
 s.input.disconnect();s.stream.getTracks().forEach(t=>t.stop());
 s.node.port.postMessage('flush');s.flush=setTimeout(()=>collected(s),350);
 state('working');status('Preparing your recording…')
}
function collected(s){
 if(session!==s)return;
 release(s);
 const pcm=s.pcm.slice(0,s.used);
 if(pcm.length<.5*rate||!pcm.some(v=>Math.abs(v)>.003)){
  state('idle');status('No speech captured. Record a little longer and check the input meter.');return
 }
 pending=pcm;transcribe(pcm)
}
async function transcribe(pcm){
 const id=++serial;
 state('working');pause();
 const gpu=$('device').value==='gpu',size=gpu?375:548;
 function fail(msg){
  if(id!==serial)return;
  worker?.terminate();worker=null;state('idle');
  status(msg+(gpu?' Try CPU mode or record again.':' Retry or record again.'))
 }
 try{
  const ctx=new OfflineAudioContext(1,Math.ceil(pcm.length*16000/rate),16000);
  const b=ctx.createBuffer(1,pcm.length,rate);b.copyToChannel(pcm,0);
  const node=ctx.createBufferSource();node.buffer=b;node.connect(ctx.destination);node.start();
  const samples=(await ctx.startRendering()).getChannelData(0).slice();
  if(id!==serial)return;
  status('Loading Nano from cache or Hugging Face. Your audio stays here.');
  worker??=new Worker('worker.js',{type:'module'});
  worker.onerror=()=>fail('The browser could not start Nano.');
  worker.onmessage=({data:d})=>{
   if(id!==serial)return;
   if(d.mb!==undefined){
    $('progress').value=Math.min(.99,d.mb/size);
    status(d.mb>=size-5?'Starting Nano…':'Loading model · '+d.mb+' MB of about '+size+' MB');return;
   }
   if(d.ready){$('progress').removeAttribute('value');status('Transcribing and aligning words locally…');return}
   if(d.error)return fail('Nano could not process the recording. Check your connection and available memory.');
   try{
    load(pcm,d.result.chunks,false);pending=null;state('idle');
    status(protectedAudio?'Transcribed and processed. Compare the tracks below.':'Transcribed. Select words below to replace them.');
   }catch(e){fail(e.message)}
  };
  worker.postMessage({samples,gpu},[samples.buffer])
 }catch{fail('Unable to start transcription.')}
}
async function clip(name){
 const r=await fetch(name+'.wav');
 if(!r.ok)throw Error('Missing audio');
 const ctx=new OfflineAudioContext(1,rate,rate);
 return (await ctx.decodeAudioData(await r.arrayBuffer())).getChannelData(0)
}
async function init(){
 const adapter=await navigator.gpu?.requestAdapter().catch(()=>null);
 const gpu=adapter?.features.has('shader-f16');
 $('device').value=gpu?'gpu':'cpu';$('device').options[0].disabled=!gpu;
 const [pcm,bank,index,{result}]=await Promise.all([
  clip('policy'),clip('aliases'),fetch('aliases.json').then(r=>r.json()),fetch('policy.json').then(r=>r.json())
 ]);
 voices=voiceBank(bank,index);
 example={pcm,chunks:result.chunks};
 load(pcm,result.chunks,true);state('idle')
}
init().catch(()=>status('Could not load the editor. Reload the page over HTTPS or localhost.'));

