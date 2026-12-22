// Runs on the Hushere page only. Passes on a press of the shortcut, and passes back the finished text.
// The text goes to the tab where you started talking.
let target=null;
chrome.runtime.onMessage.addListener(({ask,target:tab},sender,answer)=>{
 const mic=document.getElementById('mic');
 if(!mic||!document.getElementById('studio'))return;
 if(ask==='here?')answer({hushere:true,needsYou:!navigator.userActivation.hasBeenActive||mic.classList.contains('get')});
 if(ask==='toggle'){
  if(document.documentElement.dataset.phase!=='recording')target=tab;
  document.dispatchEvent(new CustomEvent('hushere:toggle'));answer({});
 }
});
document.addEventListener('hushere:text',({detail})=>chrome.runtime.sendMessage({text:String(detail),target}));
if(document.getElementById('studio'))new MutationObserver(()=>chrome.runtime.sendMessage({phase:document.documentElement.dataset.phase||'idle'}).catch(()=>{}))
 .observe(document.documentElement,{attributes:true,attributeFilter:['data-phase']});
