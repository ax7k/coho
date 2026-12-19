export const rate=24000;
export function wav(pcm){
 const buf=new ArrayBuffer(44+2*pcm.length),view=new DataView(buf);
 function tag(at,s){for(const c of s)view.setUint8(at++,c.charCodeAt(0))}
 const u32=(at,x)=>view.setUint32(at,x,true),u16=(at,x)=>view.setUint16(at,x,true);
 tag(0,'RIFF');u32(4,buf.byteLength-8);tag(8,'WAVEfmt ');u32(16,16);u16(20,1);u16(22,1);
 u32(24,rate);u32(28,2*rate);u16(32,2);u16(34,16);tag(36,'data');u32(40,2*pcm.length);
 pcm.forEach((x,i)=>view.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,x))*32767),true));
 return new Blob([buf],{type:'audio/wav'})
}
const chime=Float32Array.from({length:rate*.42},(_,i)=>{
 const t=i/rate;
 return .17*Math.sin(Math.PI*i/(rate*.42))**2*(Math.sin(2*Math.PI*588*t)+.48*Math.sin(2*Math.PI*882*t))
});
export function render(input,groups,mode,voices){
 const parts=[],marks=[];let offset=0,length=0;
 function push(a){parts.push(a);length+=a.length}
 function keep(end){
  const a=input.slice(offset,end);
  for(let i=0;i<Math.min(a.length,180);i++){
   if(offset>0)a[i]*=i/180;
   if(end<input.length)a[a.length-i-1]*=i/180;
  }
  push(a)
 }
 for(const g of groups){
  const start=Math.max(offset,Math.floor((g.start-.065)*rate));
  const end=Math.min(input.length,Math.ceil((g.end+.095)*rate));
  keep(start);
  const at=length;
  if(mode==='silence')push(new Float32Array(end-start));
  else if(mode==='tone')push(chime);
  else push(voices[g.label]||voices.Detail);
  marks.push({g,start:at/rate,end:length/rate,shift:(length-end)/rate});
  offset=end;
 }
 keep(input.length);
 const pcm=new Float32Array(length);let n=0;
 for(const p of parts){pcm.set(p,n);n+=p.length}
 return {pcm,marks};
}
