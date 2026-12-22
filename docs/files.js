// Reads the sound out of an audio or video file, in this tab.
import {rate} from './audio.js?v=4';

export const MINUTES=15;
const LARGEST=700e6;

// How long it is and whether it has a picture, read from the file's header before anything is decoded.
function look(file){
 return new Promise(done=>{
  const probe=document.createElement('video'),url=URL.createObjectURL(file);
  const finish=result=>{clearTimeout(timer);probe.removeAttribute('src');probe.load();URL.revokeObjectURL(url);done(result)};
  const timer=setTimeout(()=>finish(null),8000);
  probe.preload='metadata';probe.muted=true;
  probe.onloadedmetadata=()=>finish({duration:probe.duration,video:probe.videoWidth>0});
  probe.onerror=()=>finish(null);
  probe.src=url;
 });
}

export async function readFile(file){
 if(file.size>LARGEST)throw Error('That file is over '+LARGEST/1e6+' MB. Export just the audio and open that.');
 const about=await look(file);
 const long='That file is longer than '+MINUTES+' minutes. Cut it into parts and open them one at a time.';
 if(Number.isFinite(about?.duration)&&about.duration>MINUTES*60+1)throw Error(long);
 let audio;
 try{audio=await new OfflineAudioContext(1,1,rate).decodeAudioData(await file.arrayBuffer())}
 catch{throw Error('This browser can’t read the sound in that file. MP3, M4A, WAV and MP4 usually work.')}
 if(audio.duration>MINUTES*60+1)throw Error(long);
 const pcm=new Float32Array(audio.length);
 for(let n=0;n<audio.numberOfChannels;n++){
  const channel=audio.getChannelData(n);
  for(let i=0;i<pcm.length;i++)pcm[i]+=channel[i]/audio.numberOfChannels;
 }
 return {pcm,name:file.name,video:!!about?.video};
}
