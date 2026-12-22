// Presses Hushere's own button from anywhere and types the result where the cursor is. It never sees audio.
const HOME='https://ax7k.github.io/hushere/';
const badge=(text,color='#5530c9')=>{chrome.action.setBadgeText({text});chrome.action.setBadgeBackgroundColor({color})};

// Asks every tab. Only a Hushere page has the script that answers.
async function findPage(){
 for(const tab of await chrome.tabs.query({})){
  const answer=await chrome.tabs.sendMessage(tab.id,{ask:'here?'}).catch(()=>null);
  if(answer?.hushere)return {tab,...answer};
 }
}
const inUse=tabId=>chrome.scripting.executeScript({target:{tabId},func:()=>document.hasFocus()}).then(([frame])=>!!frame.result,()=>false);
async function toggle(tab){
 const page=await findPage();
 if(!page){await chrome.tabs.create({url:HOME});return}
 // The first use needs you on the page: to download the model, and because browsers want one click before a page may record.
 if(page.needsYou){
  await chrome.tabs.update(page.tab.id,{active:true});await chrome.windows.update(page.tab.windowId,{focused:true});
  return;
 }
 // Type only when you started in the browser. From another app the text is copied.
 const using=tab&&tab.id!==page.tab.id&&((await chrome.windows.get(tab.windowId)).focused||await inUse(tab.id));
 await chrome.tabs.sendMessage(page.tab.id,{ask:'toggle',target:using?tab.id:null});
}
chrome.commands.onCommand.addListener((command,tab)=>{if(command==='toggle')toggle(tab)});
chrome.action.onClicked.addListener(toggle);

// Runs in the page you are writing in.
function type(text,sure){
 let field=document.activeElement;
 while(field?.shadowRoot?.activeElement)field=field.shadowRoot.activeElement;
 const usable=field&&(field.isContentEditable||field.tagName==='TEXTAREA'||field.tagName==='INPUT'&&/^(text|search|url|email|tel|)$/.test(field.type))&&!field.readOnly&&!field.disabled;
 return !!usable&&(sure||document.hasFocus())&&document.execCommand('insertText',false,text);
}
async function copy(text){
 if(!await chrome.offscreen.hasDocument())await chrome.offscreen.createDocument({url:'copy.html',reasons:['CLIPBOARD'],justification:'Copies the finished text when there is no text field to type it into.'});
 await chrome.runtime.sendMessage({copy:text});
 await chrome.offscreen.closeDocument();
}
chrome.runtime.onMessage.addListener(({phase,text,target})=>{
 if(phase)badge({recording:'REC',working:'…',loading:'…',asking:'…'}[phase]||'',phase==='recording'?'#b3203f':undefined);
 if(text===undefined)return;
 (async()=>{
  const attempt=(where,sure)=>chrome.scripting.executeScript({target:{tabId:target,...where},func:type,args:[text,sure]}).then(frames=>frames.some(frame=>frame.result),()=>false);
  // A notice about the microphone can hold the keyboard for a moment. The page itself still knows where your cursor was.
  const typed=target!==null&&(await attempt({allFrames:true},false)||await attempt({frameIds:[0]},true));
  if(!typed)await copy(text);
  badge(typed?'✓':'copy','#0b7a5f');setTimeout(()=>badge(''),4000);
 })();
});
