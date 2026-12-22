// The computer's own sound, such as the other people on a call. A browser only hands it over together with a picture of the
// screen, so the picture is stopped at once and never looked at. The sound stays open until you switch it off.
import {rate} from './audio.js?v=4';

// Only Chrome and Edge on a computer can share sound.
export const supported=!!navigator.mediaDevices?.getDisplayMedia&&navigator.userAgentData?.mobile===false;
let track=null,asking=false,changed=()=>{},talking=()=>{};
export const isOn=()=>track?.readyState==='live';
// "change" runs whenever the sound comes or goes, and "talk" gets the last few seconds when it sounds like someone is speaking.
export function tell({change,talk}){changed=change;talking=talk}

export async function start(){
 if(isOn()||asking)return;
 asking=true;
 try{
  // The browser's question opens on this page, which may be behind another app.
  window.focus();
  const shared=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'monitor',frameRate:1},
   audio:{echoCancellation:false,noiseSuppression:false,autoGainControl:false},
   systemAudio:'include',windowAudio:'system',monitorTypeSurfaces:'include',selfBrowserSurface:'exclude',surfaceSwitching:'exclude'});
  for(const picture of shared.getVideoTracks())picture.stop();
  [track=null]=shared.getAudioTracks();
  if(!track)throw Error('No sound came with that. Try again, pick your whole screen and turn on “Also share system audio”.');
  // The browser has its own button to stop sharing.
  track.onended=stop;
  changed();listen();
 }catch(e){
  throw e.name==='NotAllowedError'?Error('Computer sound is still off. To add it, pick your screen and turn on “Also share system audio”.'):e;
 }finally{asking=false}
}
export function stop(){
 if(!track)return;
 track.stop();track=null;
 ears?.close().catch(()=>{});ears=null;recent=[];
 changed();
}
export const source=ctx=>isOn()?ctx.createMediaStreamSource(new MediaStream([track])):null;

// Speech has gaps, so it counts when almost half of the last eight seconds had sound in it. A little more than those is kept.
const BLOCKS=Math.round(8*rate/2048),KEPT=Math.round(14*rate/2048),LOUD=.012,REST=Math.round(45*rate/2048);
let ears=null,told=false,recent=[],wait=0;
// One offer for each conversation. The next one has to follow 45 seconds of quiet.
export const hush=()=>{told=true};
// Starting an automatic session must never include the seconds before opt-in.
export const listenAgain=()=>{told=false;wait=0;recent=[]};
// Noticing speech takes a few seconds. A recording that starts by itself begins with what was said in them.
export function lead(){
 const first=recent.findIndex(b=>b.loud);
 return first<0?[]:recent.slice(Math.max(0,first-2)).map(b=>b.data);
}
async function listen(){
 const ctx=ears=new AudioContext({sampleRate:rate});
 told=false;recent=[];wait=0;
 try{
  await ctx.resume();await ctx.audioWorklet.addModule('capture.js');
  if(ears!==ctx)return;
  const node=new AudioWorkletNode(ctx,'capture',{channelCount:1,channelCountMode:'explicit'});
  let still=0;
  node.port.onmessage=({data})=>{
   if(!data||ears!==ctx)return;
   const loud=data.some(v=>Math.abs(v)>LOUD);
   recent.push({data,loud});if(recent.length>KEPT)recent.shift();
   const last=recent.slice(-BLOCKS);
   still=loud?0:still+1;
   if(still>REST)told=false;
   if(told||--wait>0||last.length<BLOCKS||last.filter(b=>b.loud).length<BLOCKS*.4)return;
   wait=BLOCKS;
   const heard=new Float32Array(BLOCKS*2048);
   last.forEach((b,i)=>heard.set(b.data,i*2048));
   talking(heard);
  };
  source(ctx).connect(node).connect(ctx.destination);
 }catch{
  // The recording itself does not depend on this.
  if(ears===ctx)ears=null;
 }
}
