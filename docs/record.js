import {findDetailSuggestions} from './details.js';
import {render,rate,wav,createAliases,voiceBank} from './audio.js';
const $=id=>document.getElementById(id);
const seconds=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
let worker,voices,session,pending,ready=false,serial=0;
function pause(){document.querySelectorAll('audio').forEach(audio=>audio.pause())}
function status(s){
 $('status').textContent=s;
 $('feedback').hidden=!s;
}

function editor(demo){
 const root=document.getElementById('panel');
 const panel=demo?root:root.cloneNode(true);
 const controls=Object.fromEntries([panel,...panel.querySelectorAll('[id]')].map(el=>[el.id,el]));
 const $=key=>controls[key]||document.getElementById(key);
 if(!demo){
  for(const [id,el] of Object.entries(controls))el.id='my-'+id;
  $('original').replaceChildren();$('processed').replaceChildren();
  document.getElementById('review').append(panel);
 }
 $('processed').classList.add('processed');$('save').classList.add('save');
 let groups=[],aliasFor,source,protectedAudio;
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
   for(let j=Math.floor(i/w*data.length);j<Math.min(data.length,(i+3)/w*data.length);j+=Math.max(4,Math.floor(data.length/(w*32))))peak=Math.max(peak,Math.abs(data[j]));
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
  const byGroup=new Map(marks.map(m=>[m.g,m]));
  let shift=0;
  for(const g of groups){
   const m=byGroup.get(g),button=document.createElement('button');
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

function load(pcm,chunks){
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
 if(!demo)$('title').textContent='Your recording';
 $('origin').textContent=demo?'Fictional example · Saved timings':'Nano · '+words.length+' timed words';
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
 // The same edit as text: placeholders stand in for each replaced detail.
 const text=$('text');
 text.replaceChildren();
 for(const g of groups){
  if(g.hidden){
   const mark=document.createElement('mark');
   mark.textContent='['+g.alias+']';
   text.append(mark,(g.text.match(/[.,!?؟،;:]+$/)?.[0]||'')+' ');
  }else text.append(g.text+' ');
 }
 $('prompt').hidden=demo&&!hidden.length;
 $('promptTitle').textContent=hidden.length?'Prompt to share':'Transcript';
 $('promptNote').textContent=hidden.length?hidden.length+' detail'+(hidden.length===1?'':'s')+' replaced with placeholders':'Nothing replaced yet';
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
$('copy').onclick=async()=>{
 const button=$('copy');
 try{
  await navigator.clipboard.writeText($('text').textContent.trim());
  button.textContent='Copied ✓';
 }catch{
  // Clipboard access can be blocked. Select the text so Ctrl+C still works.
  getSelection().selectAllChildren($('text'));
  button.textContent='Selected · press Ctrl+C';
 }
 setTimeout(()=>button.textContent='Copy prompt',2200)
};

 function discard(){
  original.reset();edited.reset();groups=[];source=protectedAudio=aliasFor=null;panel.hidden=true;
 }
 $('discard').onclick=()=>{discard();pending=null;status('Recording discarded.');state('idle')};
 return {load,discard}
}
const sample=editor(true),personal=editor(false);
let inflight,warmClip;
const device=()=>$('device').value==='gpu';
function state(phase){
 const busy=phase!=='idle',recording=phase==='recording';
 $('device').disabled=busy;$('mic').disabled=busy&&!recording;
 $('micText').textContent=recording?'Stop & process':phase==='working'?'Processing…':phase==='asking'?'Connecting…':phase==='loading'?'Preparing Nano…':'Record my voice';
 $('mic').classList.toggle('on',recording);
 $('live').hidden=!recording&&phase!=='working';
 $('retry').hidden=busy||!pending;
 $('cancel').hidden=!busy&&!pending;
 $('progress').hidden=!['working','loading'].includes(phase);
 $('progress').removeAttribute('value');
 $('review').inert=$('panel').inert=busy;
}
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
async function prepare(){
 const id=++serial;
 state('loading');status('Loading Nano locally. The microphone stays off until it is ready.');
 try{
  const size=device()?375:548;
  worker=new Worker('stream.js',{type:'module'});
  worker.onerror=()=>{inflight?.reject(Error('Worker unavailable'));inflight=null};
  worker.onmessage=({data:d})=>{
   if(d.mb!==undefined){
    if(!ready){
     $('progress').value=Math.min(.99,d.mb/size);
     status(d.mb>=size-5?'Warming up Nano…':'Loading Nano · '+d.mb+' MB of about '+size+' MB');
    }
    return
   }
   const job=inflight;inflight=null;
   if(d.error)job?.reject(Error('Transcription failed'));
   else job?.resolve(d.result?.chunks||[]);
  };
  await infer(warmClip);
  if(id!==serial)return;
  ready=true;
  // One press should lead to recording. If the tab was left during the download, wait for a second press.
  if(document.visibilityState==='visible')return record();
  state('idle');status('Nano is ready. Press Record my voice to begin.');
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
$('device').onchange=()=>{terminate();state('idle');status('')};
$('retry').onclick=()=>finalize(pending);
$('mic').onclick=()=>session?finish(session):ready?record():prepare();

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
 const words=chunks.map(c=>({word:c.text,start:c.timestamp[0],end:c.timestamp[1]}));
 if(!words.length)return;
 const draft=$('draft'),hits=findDetailSuggestions(words);
 draft.replaceChildren();
 for(let i=0;i<words.length;i++){
  const hit=hits.find(h=>h.startIndex===i);
  if(hit){
   const mark=document.createElement('mark');
   mark.textContent=words.slice(i,hit.endIndex+1).map(w=>w.word).join(' ');
   draft.append(mark,' ');i=hit.endIndex;
  }else draft.append(words[i].word+' ')
 }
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
// Each pass revises the current phrase. Never queue stale interim requests.
async function partial(s){
 if(s.preview||s.finishing||s.used-s.last<rate*.9)return;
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
 pause();pending=null;state('asking');status('Allow microphone access to start recording.');
 const id=++serial;
 try{
  const ctx=new AudioContext({sampleRate:rate});
  const s=session={ctx,id,blocks:[],used:0,last:0,levels:[],words:[]};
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
  state('recording');status('Draft updates as you speak. Highlighted details will be checked again when you stop.');
  $('studio').scrollIntoView({block:'center'});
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
 finalize(pending)
}
// Prefer quiet boundaries. Use context on both sides of each cut and own words by midpoint.
function boundary(pcm,a){
 if(pcm.length-a<=24*rate)return pcm.length;
 let quiet=Infinity,cut=a+21*rate;
 for(let i=a+18*rate;i<a+22*rate;i+=480){
  let energy=0;
  for(let j=i-1440;j<i+1440;j+=4)energy+=pcm[j]*pcm[j];
  if(energy<quiet){quiet=energy;cut=i}
 }
 return cut
}
async function finalize(pcm){
 const id=++serial;
 state('working');pause();
 try{
  const words=[];
  for(let a=0;a<pcm.length;){
   const b=boundary(pcm,a),start=Math.max(0,a-rate),end=Math.min(pcm.length,b+rate);
   status('Checking the final transcript · '+seconds(b/rate)+' of '+seconds(pcm.length/rate));
   const slice=pcm.slice(start,end);
   if(slice.some(v=>Math.abs(v)>.003)){
    const chunks=await infer(slice);
    if(id!==serial)return;
    for(const c of shifted(chunks,start)){
     const mid=(c.timestamp[0]+c.timestamp[1])*rate/2;
     if(mid>=a&&mid<b&&c.timestamp[0]>=(words.at(-1)?.timestamp[0]??0))words.push(c);
    }
   }
   a=b;$('progress').value=b/pcm.length;
  }
  personal.load(pcm,words);pending=null;clearLive();state('idle');
  status('Transcript ready. Check each highlighted detail before sharing.');
  $('review').scrollIntoView({block:'start'});
 }catch{
  if(id!==serial)return;
  state('idle');status('Unable to align this recording. Retry or record again.');
 }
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
  clip('prompt'),clip('aliases'),fetch('aliases.json').then(r=>r.json()),fetch('prompt.json').then(r=>r.json())
 ]);
 voices=voiceBank(bank,index);warmClip=pcm.slice(0,rate*3);
 sample.load(pcm,result.chunks);state('idle')
}
init().catch(()=>status('Could not load the editor. Reload the page over HTTPS or localhost.'));
