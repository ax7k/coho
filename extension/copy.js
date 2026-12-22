chrome.runtime.onMessage.addListener(({copy},sender,done)=>{
 if(copy===undefined)return;
 const field=document.querySelector('textarea');
 field.value=copy;field.select();document.execCommand('copy');field.value='';
 done(true);
});
