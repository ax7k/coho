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
// A single 1 kHz censor beep with a 6 ms ramp to avoid clicks.
const beep=Float32Array.from({length:rate*.32},(_,i)=>{
 const gain=Math.min(1,i/144,(rate*.32-1-i)/144);
 return .135*gain*Math.sin(2*Math.PI*1000*i/rate);
});

export function createAliases(){
 const categories=new Map();
 return g=>{
  // A swear word needs no identity. Every one is the same bleep.
  if(g.label==='Profanity')return 'bleep';
  // Every label the detector returns has a kind here, and every kind has a recorded clip in aliases.wav.
  // A place, an address, a date and a link are all "Detail": there is no clip for a narrower word yet.
  const kind=({Name:'Person','ID number':'Number','Phone number':'Number',Number:'Number','Access code':'Code',
   'Account number':'Account','Email address':'Email','Other name':'Detail',Address:'Detail',Date:'Detail',
   'Web address':'Detail'})[g.label]||'Detail';
  if(!categories.has(kind))categories.set(kind,new Map());
  const ids=categories.get(kind);
  let key=g.text.normalize('NFKC').toLowerCase().trim().replace(/[.,!?،؟;:]+$/u,'');
  if(['Number','Code','Account'].includes(kind))key=key.replace(/[ ().+-]/g,'');
  // An address or a date is one piece, so "London" is never taken for part of "12 Baker Street, London".
  else if(kind==='Detail'&&g.label!=='Other name')key=g.label+'#'+key.replace(/\s+/g,'_');
  if(kind==='Person'||g.label==='Other name'){
   // "Omar", "Omar's" and "Omar Hassan" are one person and share an alias. So do "Burj Khalifa" and "Khalifa".
   key=key.replace(/['’]s(?=\s|$)/g,'');
   const names=key.split(/\s+/);
   for(const [known,alias] of ids){
    const parts=known.split(/\s+/);
    if(names.every(n=>parts.includes(n))||parts.every(n=>names.includes(n))){ids.set(key,alias);break}
   }
  }
  if(!ids.has(key)){
   let id='',n=new Set(ids.values()).size+1;
   while(n>0){n--;id=String.fromCharCode(65+n%26)+id;n=Math.floor(n/26)}
   ids.set(key,kind+' '+id);
  }
  return ids.get(key);
 };
}

export function voiceBank(pcm,index){
 const clips=new Map(Object.entries(index).map(([key,[a,b]])=>[key,pcm.subarray(a,b)]));
 return alias=>{
  if(!clips.has(alias)){
   const [kind,id]=alias.split(' ');
   const parts=[kind,...id].map(k=>clips.get(k));
   const joined=new Float32Array(parts.reduce((n,p)=>n+p.length,0));
   let at=0;
   for(const part of parts){joined.set(part,at);at+=part.length}
   clips.set(alias,joined);
  }
  return clips.get(alias);
 };
}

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
  else if(mode==='tone'||g.label==='Profanity')push(beep);
  else push(voices(g.alias));
  marks.push({g,start:at/rate,end:length/rate,shift:(length-end)/rate});
  offset=end;
 }
 keep(input.length);
 const pcm=new Float32Array(length);let n=0;
 for(const p of parts){pcm.set(p,n);n+=p.length}
 return {pcm,marks};
}
