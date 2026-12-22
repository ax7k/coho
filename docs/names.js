// Remembers which real detail each placeholder stands for, so the names can go back into a reply. It lives in this tab's
// memory only and is never stored.
import {createAliases} from './audio.js?v=4';

const KINDS='Person|Number|Code|Account|Email|Detail';
// What was said, without the punctuation around it. "Omar's" is still Omar.
const clean=(text,label)=>{
 const said=text.trim().replace(/^["'“‘([]+|["'”’)\].,!?؟،;:]+$/gu,'').replace(/(\d), (?=\d)/g,'$1 ');
 return label==='Name'?said.replace(/['’]s$/,''):said;
};

export function createMemory(){
 let aliasFor=createAliases();
 const originals=new Map();
 return {
  // The placeholder for a detail. The same person keeps one across recordings.
  alias(g){
   const alias=aliasFor(g);
   if(alias!=='bleep'&&!originals.has(alias))originals.set(alias,clean(g.text,g.label));
   return alias;
  },
  // Placeholders for a live draft, which must not use up any letters.
  preview:()=>aliasFor.fork(),
  clear(){aliasFor=createAliases();originals.clear()},
  get size(){return originals.size},
  // Splits a reply into plain text and details put back: {parts: [{text, alias}], unknown: [placeholders with no match]}.
  // Assistants change the capitals, drop the brackets or escape them, so all of those count.
  restore(reply){
   const parts=[],unknown=new Set();
   const found=new RegExp('\\\\?\\[\\s*('+KINDS+')[\\s_]+([A-Z]{1,2})\\s*\\\\?\\]|\\b('+KINDS+') ([A-Z])\\b','gi');
   let at=0;
   for(const match of reply.matchAll(found)){
    const kind=match[1]||match[3],letter=match[2]||match[4],alias=kind[0].toUpperCase()+kind.slice(1).toLowerCase()+' '+letter.toUpperCase();
    const known=originals.get(alias);
    // Without brackets it has to look exactly like a placeholder: "person a" in a sentence is not one.
    if(!match[1]&&(!known||match[0]!==alias))continue;
    if(!known){unknown.add(alias);continue}
    if(match.index>at)parts.push({text:reply.slice(at,match.index)});
    parts.push({text:known,alias});
    at=match.index+match[0].length;
   }
   if(at<reply.length)parts.push({text:reply.slice(at)});
   return {parts,unknown:[...unknown]};
  },
 };
}
