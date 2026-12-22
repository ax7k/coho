// Turns timed text into an SRT subtitle file: up to two lines of 42 characters, on screen for one to six seconds.
const WIDE=42,LONGEST=6,SHORTEST=1,PAUSE=.7;
const stamp=t=>{
 const ms=Math.max(0,Math.round(t*1000)),two=n=>String(n).padStart(2,'0');
 return two(Math.floor(ms/3600000))+':'+two(Math.floor(ms/60000)%60)+':'+two(Math.floor(ms/1000)%60)+','+String(ms%1000).padStart(3,'0');
};

// Splits a caption at the space that makes the two lines most even. Null when it cannot fit in two.
function lines(text){
 if(text.length<=WIDE)return [text];
 let best=null;
 for(let i=text.indexOf(' ');i>0;i=text.indexOf(' ',i+1)){
  const pair=[text.slice(0,i),text.slice(i+1)],widest=Math.max(...pair.map(line=>line.length));
  if(widest<=WIDE&&(!best||widest<Math.max(...best.map(line=>line.length))))best=pair;
 }
 return best;
}

// Takes [{text, start, end}] in order. "limit" is the length of the recording.
export function subtitles(pieces,limit=Infinity){
 const cues=[];
 for(const {text,start,end} of pieces){
  if(!text)continue;
  const cue=cues.at(-1),joined=cue&&cue.text+' '+text;
  const ended=cue&&(/[.!?؟…]["'”’)\]]*$/.test(cue.text)&&cue.text.length>12||/[,،;:]$/.test(cue.text)&&cue.text.length>WIDE);
  if(!cue||ended||start-cue.end>PAUSE||end-cue.start>LONGEST||!lines(joined))cues.push({text,start,end});
  else{cue.text=joined;cue.end=Math.max(cue.end,end)}
 }
 return cues.map((cue,i)=>{
  // A short caption stays up long enough to read, but never into the next one.
  const until=Math.min(cues[i+1]?.start??limit,limit,Math.max(cue.end+.15,cue.start+SHORTEST));
  return (i+1)+'\r\n'+stamp(cue.start)+' --> '+stamp(Math.max(until,cue.start+.05))+'\r\n'+(lines(cue.text)||[cue.text]).join('\r\n')+'\r\n';
 }).join('\r\n');
}
