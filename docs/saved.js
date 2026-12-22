// Saves a recording in this browser while it is being made, so a crash or a closed tab costs a few seconds at most.
// It holds what you said, private details included, and it stays until you delete it.
// The storage and lock names keep the app's earlier name, so that nothing already saved is lost.
const STORE='hushere-keep';
export const settings={audio:true,save:true};
try{
 const kept=JSON.parse(localStorage.getItem(STORE))||{};
 for(const key of ['audio','save'])if(typeof kept[key]==='boolean')settings[key]=kept[key];
}catch{}
export function set(changes){
 Object.assign(settings,changes);
 try{localStorage.setItem(STORE,JSON.stringify(settings))}catch{}
}

let opened;
const base=()=>opened??=new Promise((resolve,reject)=>{
 const ask=indexedDB.open('hushere',1);
 ask.onupgradeneeded=()=>{ask.result.createObjectStore('recordings',{keyPath:'id'});ask.result.createObjectStore('parts',{keyPath:['id','kind','n']})};
 ask.onsuccess=()=>resolve(ask.result);
 ask.onerror=()=>{opened=null;reject(ask.error)};
});
// Runs "work" in one transaction, so what is saved is always complete.
async function change(mode,work){
 const all=(await base()).transaction(['recordings','parts'],mode);
 let result;
 const done=new Promise((resolve,reject)=>{all.oncomplete=()=>resolve(result?.result??result);all.onerror=all.onabort=()=>reject(all.error||Error('Not saved'))});
 result=work(all.objectStore('recordings'),all.objectStore('parts'));
 return done;
}
const range=(id,kind)=>IDBKeyRange.bound(kind?[id,kind,0]:[id],kind?[id,kind,Infinity]:[id,[]]);
const middle=word=>(word.timestamp[0]+word.timestamp[1])/2;

// One of these goes with each recording.
export function keeper(){
 const about={id:crypto.randomUUID(),at:Date.now(),length:0,done:false,skip:0,size:0,sound:0};
 let words=0,packets=0,peaks=0,n=0,busy=null,over=false,free;
 // Another tab can tell from this lock that the recording is still going.
 navigator.locks?.request('hushere-'+about.id,()=>new Promise(go=>{free=go})).catch(()=>{});
 return {
  id:about.id,working:true,
  // "final" are the words that are settled and "draft" the ones that can still change.
  save({final,draft,settled,sound,levels,length}){
   if(busy||over)return busy;
   const fresh=final.slice(words),tail=draft.filter(word=>middle(word)>=settled),count=sound?.packets.length||0,part=++n;
   about.length=length;
   let bytes=null;
   if(count>packets){
    const list=sound.packets.slice(packets,count);
    bytes={id:about.id,kind:'sound',n:part,sizes:Uint16Array.from(list,p=>p.length),data:new Blob(list),levels:Float32Array.from(levels.slice(peaks))};
    about.skip=sound.skip;about.sound=sound.length;about.size+=bytes.data.size;
   }
   const upTo=[final.length,count,levels.length];
   return busy=change('readwrite',(recordings,parts)=>{
    recordings.put(about);
    if(fresh.length)parts.put({id:about.id,kind:'words',n:part,list:fresh});
    parts.put({id:about.id,kind:'tail',n:0,list:tail});
    if(bytes)parts.put(bytes);
   }).then(()=>{[words,packets,peaks]=upTo;this.working=true},()=>{this.working=false}).finally(()=>{busy=null});
  },
  // The checked words replace everything saved on the way.
  async finish({words:list,length,preview}){
   await busy;over=true;free?.();
   Object.assign(about,{length,preview,done:true});
   await change('readwrite',(recordings,parts)=>{
    parts.delete(range(about.id,'words'));parts.delete(range(about.id,'tail'));
    parts.put({id:about.id,kind:'words',n:1,list});recordings.put(about);
   });
  },
  async drop(){over=true;await busy;free?.();await remove(about.id)},
 };
}
export const remove=id=>change('readwrite',(recordings,parts)=>{recordings.delete(id);parts.delete(range(id))});
export async function list(){
 const all=await change('readonly',recordings=>recordings.getAll());
 const held=new Set((await navigator.locks?.query().catch(()=>null))?.held?.map(lock=>lock.name));
 return all.filter(item=>!held.has('hushere-'+item.id)).sort((a,b)=>b.at-a.at);
}
// The words and the sound, put back together from what was saved.
export async function open(id){
 const about=await change('readonly',recordings=>recordings.get(id)),parts=await change('readonly',(_,parts)=>parts.getAll(range(id)));
 const pick=kind=>parts.filter(part=>part.kind===kind).sort((a,b)=>a.n-b.n);
 const words=[];
 for(const word of [...pick('words').flatMap(part=>part.list),...pick('tail').flatMap(part=>part.list)])if(word.timestamp[0]>=(words.at(-1)?.timestamp[0]??0))words.push(word);
 const packets=[],peaks=[];
 for(const part of pick('sound')){
  const data=new Uint8Array(await part.data.arrayBuffer());
  let at=0;
  for(const size of part.sizes){packets.push(data.subarray(at,at+size));at+=size}
  for(const v of part.levels)peaks.push(v);
 }
 // A recording that was cut off can be a few packets short of its last words.
 const sound=packets.length>5?{packets,skip:about.skip,length:Math.min(about.sound||Infinity,Math.floor((packets.length*960-about.skip)/2))}:null;
 return {...about,words,sound,peaks:Float32Array.from(peaks)};
}
