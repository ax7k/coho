// Compresses speech while it is recorded, with the browser's own Opus encoder. At 24 kbit/s a minute takes about 0.2 MB, where
// the raw sound takes about 6. A "sound" is {packets, skip, length}: one packet for every 20 ms, the encoder's delay, and the
// number of samples that went in.
import {rate,render} from './audio.js?v=4';

const CONFIG={codec:'opus',sampleRate:rate,numberOfChannels:1,bitrate:24000,opus:{application:'voip',frameDuration:20000,complexity:5}};
// Opus always counts in 48 kHz, so a packet is 960 samples there.
const FRAME=960,DOUBLE=48000/rate;
let able;
export const supported=()=>able??=(async()=>{
 try{return !!window.AudioDecoder&&(await AudioEncoder.isConfigSupported(CONFIG)).supported}catch{return false}
})();

export function createEncoder(){
 const sound={packets:[],skip:312,length:0};
 let failed=false;
 const encoder=new AudioEncoder({
  output(chunk,about){
   const packet=new Uint8Array(chunk.byteLength);chunk.copyTo(packet);sound.packets.push(packet);
   const head=about?.decoderConfig?.description;
   // The browser gives the delay at our rate, and the format counts it at 48 kHz.
   if(head?.byteLength>=12)sound.skip=new DataView(head.buffer||head,head.byteOffset||0).getUint16(10,true)*DOUBLE;
  },
  error(){failed=true},
 });
 encoder.configure(CONFIG);
 return {
  sound,
  get failed(){return failed},
  add(pcm){
   if(failed||!pcm.length)return;
   const data=new AudioData({format:'f32-planar',sampleRate:rate,numberOfFrames:pcm.length,numberOfChannels:1,timestamp:Math.round(sound.length/rate*1e6),data:pcm});
   encoder.encode(data);data.close();
   sound.length+=pcm.length;
  },
  // Waits for the last packets.
  async finish(){
   try{await encoder.flush();encoder.close()}catch{failed=true}
   return failed?null:sound;
  },
 };
}

// The samples between two positions. The decoder needs a few packets before the first one to settle.
export async function decode(sound,from=0,to=sound.length){
 const first=Math.max(0,Math.floor((from*DOUBLE+sound.skip)/FRAME)-4),last=Math.min(sound.packets.length,Math.ceil((to*DOUBLE+sound.skip)/FRAME));
 const out=new Float32Array(Math.max(0,to-from));
 let at=first*FRAME-sound.skip-from*DOUBLE,problem=null;
 const decoder=new AudioDecoder({
  output(data){
   const part=new Float32Array(data.numberOfFrames);
   data.copyTo(part,{planeIndex:0,format:'f32-planar'});data.close();
   // Nothing above 12 kHz went in, so every other sample is the original rate again.
   for(let i=((at%DOUBLE)+DOUBLE)%DOUBLE;i<part.length;i+=DOUBLE){const n=(at+i)/DOUBLE;if(n>=0&&n<out.length)out[n]=part[i]}
   at+=part.length;
  },
  error(e){problem=e},
 });
 decoder.configure({codec:'opus',sampleRate:48000,numberOfChannels:1});
 for(let i=first;i<last;i++){
  decoder.decode(new EncodedAudioChunk({type:'key',timestamp:i*20000,duration:20000,data:sound.packets[i]}));
  if(decoder.decodeQueueSize>500)await new Promise(go=>decoder.addEventListener('dequeue',go,{once:true}));
 }
 await decoder.flush().catch(e=>{problem??=e});
 if(decoder.state!=='closed')decoder.close();
 if(problem)throw Error('That audio could not be read.');
 return out;
}

const CRC=Uint32Array.from({length:256},(_,n)=>{let c=n<<24;for(let i=0;i<8;i++)c=c&0x80000000?c<<1^0x04c11db7:c<<1;return c>>>0});
// A file that browsers, phones and audio programs can play.
export function ogg({packets,skip,length}){
 const pages=[],serial=Math.floor(Math.random()*2**32);
 function page(list,granule,flags){
  const sizes=[];
  for(const packet of list){let left=packet.length;while(left>=255){sizes.push(255);left-=255}sizes.push(left)}
  const out=new Uint8Array(27+sizes.length+list.reduce((sum,p)=>sum+p.length,0)),view=new DataView(out.buffer);
  out.set([79,103,103,83,0,flags]);
  view.setBigUint64(6,BigInt(granule),true);view.setUint32(14,serial,true);view.setUint32(18,pages.length,true);
  out[26]=sizes.length;out.set(sizes,27);
  let at=27+sizes.length;
  for(const packet of list){out.set(packet,at);at+=packet.length}
  let crc=0;
  for(const byte of out)crc=(crc<<8^CRC[crc>>>24^byte])>>>0;
  view.setUint32(22,crc,true);
  pages.push(out);
 }
 const head=new Uint8Array(19),view=new DataView(head.buffer),name=text=>new TextEncoder().encode(text);
 head.set(name('OpusHead'));head[8]=1;head[9]=1;view.setUint16(10,skip,true);view.setUint32(12,rate,true);
 page([head],0,2);
 const tags=new Uint8Array(20);tags.set(name('OpusTags'));tags[8]=4;tags.set(name('Coho'),12);
 page([tags],0,0);
 const end=length*DOUBLE+skip,used=Math.min(packets.length,Math.ceil(end/FRAME));
 // One second to a page.
 for(let i=0;i<used;i+=50){
  const last=i+50>=used;
  page(packets.slice(i,Math.min(used,i+50)),last?Math.min(end,used*FRAME):(i+50)*FRAME,last?4:0);
 }
 return new Blob(pages,{type:'audio/ogg'});
}
export async function compress(pcm){
 const encoder=createEncoder();
 for(let i=0;i<pcm.length;i+=rate*10)encoder.add(pcm.slice(i,i+rate*10));
 const sound=await encoder.finish();
 if(!sound)throw Error('This browser could not compress the audio.');
 return sound;
}

// One level for every 85 ms, which is enough to draw a long recording.
export const LEVEL=2048;
export function levels(pcm){
 const out=new Float32Array(Math.ceil(pcm.length/LEVEL));
 for(let i=0;i<pcm.length;i++){const n=i/LEVEL|0,v=Math.abs(pcm[i]);if(v>out[n])out[n]=v}
 return out;
}

// Takes the hidden parts out of a long recording, about a minute at a time, so hours of it never have to fit in memory.
export async function cut(sound,hidden,mode,voices,progress){
 const encoder=createEncoder(),marks=[],peaks=[];
 for(let a=0;a<sound.length;){
  let b=Math.min(sound.length,a+60*rate);
  // Never split a detail, or the edge of one, between two parts.
  while(b<sound.length&&hidden.some(g=>b/rate>Math.min(g.start,g.before??g.start)-.3&&b/rate<Math.max(g.end,g.after??g.end)+.3))b=Math.min(sound.length,b+rate/4);
  const pcm=await decode(sound,a,b),from=a/rate,at=encoder.sound.length/rate;
  const mine=hidden.filter(g=>g.start>=from&&g.start<b/rate);
  const moved=mine.map(g=>({...g,start:g.start-from,end:g.end-from,before:g.before-from,after:g.after-from}));
  const done=mine.length?render(pcm,moved,mode,voices):{pcm,marks:[]};
  // "shift" is how much later things are heard in the result than in the original.
  for(const m of done.marks)marks.push({g:mine[moved.indexOf(m.g)],start:m.start+at,end:m.end+at,shift:m.shift+at-from});
  for(let i=0;i<done.pcm.length;i+=rate*10)encoder.add(done.pcm.slice(i,i+rate*10));
  for(const v of levels(done.pcm))peaks.push(v);
  a=b;
  if(progress?.(a/sound.length)===false)return null;
 }
 const result=await encoder.finish();
 if(!result)throw Error('This browser could not compress the audio.');
 return {sound:result,peaks:Float32Array.from(peaks),marks};
}
