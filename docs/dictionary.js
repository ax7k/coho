// Your own words: names to always spell right, and words to always hide. Both lists stay in this browser.
import {commonWord,normalizeDigits} from './details.js?v=4';

// Keeps the app's earlier name, so that nothing already saved is lost.
const STORE='hushere-dictionary',LONGEST=60,MOST=200;
const letters=text=>normalizeDigits(text).normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const core=word=>word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu,'');
const ends=word=>/[.!?…؟,،;:]["'”’)\]]*$/.test(word);

// Spellings that sound alike fold to the same letters: "Zorvane" and "Sorvain", "Priya" and "Preea".
function fold(text){
 return letters(text).replace(/ph/g,'f').replace(/ck|[cq]/g,'k').replace(/x/g,'ks').replace(/z/g,'s').replace(/sch|sh/g,'S')
  .replace(/ee|ea|ie|y/g,'i').replace(/oo|ou/g,'u').replace(/ai|ei|ay|ey/g,'a').replace(/wh/g,'w').replace(/gh/g,'g')
  .replace(/(.)\1+/g,'$1').replace(/(?<=.)[eh]$/,'');
}
function distance(a,b){
 let row=Array.from({length:b.length+1},(_,i)=>i);
 for(let i=1;i<=a.length;i++){
  const next=[i];
  for(let j=1;j<=b.length;j++)next[j]=Math.min(next[j-1]+1,row[j]+1,row[j-1]+(a[i-1]!==b[j-1]));
  row=next;
 }
 return row[b.length];
}

// One entry a line. "Nginx = engine x, engine ex" also lists what it gets heard as.
export function readSpellings(value){
 const entries=new Map();
 for(const line of value.split(/\r?\n/)){
  const [write,heard='']=line.split('=').map(part=>part.trim().replace(/\s+/g,' '));
  if(!letters(write)||write.length>LONGEST||entries.size>=MOST)continue;
  entries.set(letters(write),{write,heard:heard.split(/[,،]/).map(letters).filter(Boolean)});
 }
 // A longer entry wins: "Omar Hassan" before "Omar".
 return [...entries].map(([key,entry])=>({...entry,key,sound:fold(entry.write),count:entry.write.split(' ').length}))
  .sort((a,b)=>b.key.length-a.key.length);
}
export const readHidden=value=>[...new Set(value.split(/\r?\n/).map(line=>line.trim()).filter(line=>letters(line)&&line.length<=LONGEST))].slice(0,MOST);

function same(entry,within){
 const heard=letters(within.join('')),one=within.length===1;
 if(entry.heard.includes(heard))return true;
 // "Teams" the product would otherwise put a capital on every team.
 if(heard===entry.key)return !(one&&commonWord(entry.key));
 if(Math.abs(within.length-entry.count)>2)return false;
 // Fuzzy matching must not swallow "or" in "or Skyforge" when the exact name follows it.
 if(!one&&letters(within.slice(1).join(''))===entry.key)return false;
 if(entry.key.length<5||Math.abs(heard.length-entry.key.length)>2)return false;
 const sound=fold(within.join('')),off=distance(sound,entry.sound),ordinary=within.every(word=>commonWord(word.toLowerCase()));
 // An ordinary word is what was said. Two ordinary words can be one name split in half: "data bricks".
 if(ordinary)return !one&&within.length!==entry.count&&off===0;
 return off<=(entry.key.length>=8?2:entry.key.length>=6||one&&off===0?1:0)&&distance(heard,entry.key)<=Math.ceil(entry.key.length*.4);
}

// Returns the words with every dictionary entry spelled as you wrote it. Timings stay with the words they belong to.
export function spell(words,entries){
 if(!entries.length)return words;
 const out=[];
 for(let i=0;i<words.length;){
  let hit=null;
  for(const entry of entries){
   // Letters read out one by one, "M B Z U H", take a word each.
   for(const size of [entry.count,entry.count+1,entry.count+2,entry.count-1,entry.count+3,entry.count+4,entry.count+5]){
    if(size<1||i+size>words.length||words.slice(i,i+size-1).some(({word})=>ends(word)))continue;
    const within=words.slice(i,i+size).map(({word})=>core(word));
    const owner=within.at(-1).match(/['’]s$/)?.[0]||'';
    if(owner)within[size-1]=within[size-1].slice(0,-2);
    if(within.every(Boolean)&&same(entry,within)){hit={entry,size,owner};break}
   }
   if(hit)break;
  }
  if(!hit){out.push(words[i++]);continue}
  const taken=words.slice(i,i+hit.size),said=hit.entry.write.split(' '),first=taken[0],last=taken.at(-1);
  const opening=first.word.match(/^[^\p{L}\p{N}]*/u)[0],closing=last.word.match(/[^\p{L}\p{N}]*$/u)[0];
  const step=(last.end-first.start)/said.length;
  said.forEach((word,n)=>out.push({
   ...first,word:(n?'':opening)+word+(n===said.length-1?hit.owner+closing:''),
   start:said.length===taken.length?taken[n].start:first.start+n*step,
   end:said.length===taken.length?taken[n].end:first.start+(n+1)*step,
  }));
  i+=hit.size;
 }
 return out;
}

export function load(){
 try{
  const saved=JSON.parse(localStorage.getItem(STORE))||{};
  return {spell:String(saved.spell??''),hide:String(saved.hide??'')};
 }catch{return {spell:'',hide:''}}
}
// Whether it could be kept. A private window or blocked storage still uses the words until the tab closes.
export function save(lists){
 try{
  if(lists.spell||lists.hide)localStorage.setItem(STORE,JSON.stringify(lists));
  else localStorage.removeItem(STORE);
  return true;
 }catch{return false}
}
