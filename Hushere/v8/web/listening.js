/* Only the verified export and the filtered caption list enter this module.
   Never pass in a track, filename, raw recognition response or edit history. */
export const pageLimit = 48*1024*1024;
function asUrl(blob) {
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);
    reader.onerror=()=>reject(new Error("The export could not be read."));
    reader.readAsDataURL(blob);
  });
}
function escape(value) {
  return value.replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}
function label(value) {
  const t=Math.floor(value);
  return Math.floor(t/60)+":"+String(t%60).padStart(2,"0");
}
// This function is copied verbatim into the offline document. User text is
// escaped before layout and never interpolated into the script.
function listen() {
  const media=document.querySelector("video, audio");
  const items=Array.from(document.querySelectorAll("button[data-from]"));
  const fill=document.querySelector("#position");
  const follow=document.querySelector("#follow");
  let current;
  function update() {
    const at=media.currentTime;
    fill.style.width=(media.duration>0?100*at/media.duration:0)+"%";
    let lo=0,hi=items.length;
    while(lo<hi) {
      const mid=(lo+hi)>>>1;
      if(Number(items[mid].dataset.from)<=at)lo=mid+1;
      else hi=mid;
    }
    const active=lo>0 && at<Number(items[lo-1].dataset.to)?items[lo-1]:null;
    if(active===current)return;
    current?.removeAttribute("aria-current");
    current=active;
    if(active) {
      active.setAttribute("aria-current","true");
      if(follow.checked) {
        const box=active.parentElement;
        if(active.offsetTop<box.scrollTop || active.offsetTop+active.offsetHeight>box.scrollTop+box.clientHeight)
          box.scrollTop=Math.max(0,active.offsetTop-box.clientHeight/3);
      }
    }
  }
  for(const row of items)row.addEventListener("click",()=>{
    media.currentTime=Number(row.dataset.from);
    update();
    media.play().catch(()=>{document.getElementById("tip").textContent="Press Play to continue.";});
  });
  media.addEventListener("timeupdate",update);
  media.addEventListener("seeking",update);
  media.addEventListener("loadedmetadata",update);
  media.addEventListener("error",()=>{document.getElementById("tip").textContent="This browser could not play the recording. Open the page in Microsoft Edge.";});
  update();
}

export async function listeningPage(blob,captions,intervals,duration) {
  if (!blob || !captions?.entries?.length || !intervals.length || blob.size>pageLimit ||
      !Number.isFinite(duration) || duration<=0) throw new Error("No supported recording is ready.");
  const video=blob.type.startsWith("video/");
  const mediaTag=video?"video":"audio";
  const url=await asUrl(blob);
  if (!/^data:(audio\/wav|video\/mp4)(?:;[^,]*)?;base64,[a-zA-Z0-9+/=]+$/.test(url)) throw new Error("The media format could not be verified.");
  const events=[...captions.entries.map(item=>({...item,muted:false})),
    ...intervals.map(([start,end])=>({start,end,muted:true,body:"Muted"}))].sort((a,b)=>a.start-b.start);
  const list=events.map(e=>{
    if(!Number.isFinite(e.start)||!Number.isFinite(e.end)||e.start<0||e.end<=e.start||e.end>duration+.01)
      throw new Error("The caption timing could not be verified.");
    if(!e.muted && intervals.some(([a,b])=>a<e.end && b>e.start))
      throw new Error("A caption crosses a mute. Check the captions or download WebVTT instead.");
    return '<button class="'+(e.muted?'mute':'cue')+'" data-from="'+e.start+'" data-to="'+e.end+'"><time>'+
      label(e.start)+'</time><span dir="auto">'+escape(e.body)+'</span></button>';
  }).join("");
  const marks=intervals.map(([a,b])=>'<i style="left:'+100*a/duration+'%;width:'+100*(b-a)/duration+'%"></i>').join("");
  const nonce=crypto.randomUUID().replaceAll("-","");
  const before='<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
    '<meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; media-src data:; script-src \'nonce-'+nonce+'\'; base-uri \'none\'; form-action \'none\'">'+
    '<title>Hushere · Protected recording</title><style>'+
    '*{box-sizing:border-box}body{margin:0;color:#231b39;font:16px/1.5 "Segoe UI",sans-serif;background:#f6f5fa}main{max-width:760px;margin:auto;padding:30px 18px}header,section{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}header{border-bottom:1px solid #ddd9e9;padding-bottom:14px}b{letter-spacing:-1.5px;font-size:25px}b i{color:#603ccb}small,label{font-size:14px;color:#534966}h1{font-size:clamp(28px,5vw,42px);line-height:1.15;letter-spacing:-.05em;margin:24px 0 17px}article{padding:14px;background:white;border:1px solid #e3dfef;border-radius:16px}audio,video{display:block;width:100%;max-height:44vh;border-radius:9px}video{background:#1c1533}.bar{margin:12px 8px 3px;height:9px;background:#eeecf9;border-radius:4px;position:relative;overflow:hidden}.bar i,#position{display:block;position:absolute;top:0;bottom:0;background:#8a69de}#position{left:0;background:#5032a7;opacity:.3}h2{font-size:18px;margin:23px 0 12px;letter-spacing:-.35px}input{accent-color:#5633c3}#words{position:relative;overflow:auto;max-height:48vh;background:white;border-radius:14px;border:1px solid #e3dfef}button{font:inherit;display:flex;text-align:start;gap:15px;align-items:center;width:100%;padding:12px 16px;border:none;border-bottom:1px solid #efedf4;cursor:pointer;background:white;color:inherit}button span{overflow-wrap:anywhere}button:hover{background:#f5f0ff}button[aria-current]{background:#eae2ff;box-shadow:inset 4px 0 0 #6845cd}button:focus-visible{outline:2px solid #6036cd;outline-offset:-3px}.mute{font-size:14px;color:#523194;background:#faf9fe}.mute span::before{content:"";display:inline-block;width:22px;height:10px;margin-right:10px;border-radius:2px;background:repeating-linear-gradient(-45deg,#d3c2ff 0 2px,#f2edff 2px 4px)}time{font:13px Consolas,monospace;color:#665681;min-width:38px}p{font-size:13px;color:#645979}'+
    '</style></head><body><main><header><b>hushere<i>.</i></b><small>Offline copy</small></header><h1>Protected recording</h1><article><'+mediaTag+
    ' controls preload="metadata" playsinline src="';
  const after='"></'+mediaTag+'><div class="bar" aria-hidden="true">'+marks+'<span id="position"></span></div></article>'+
    '<section><h2>Transcript</h2><label><input type="checkbox" id="follow" checked> Follow playback</label></section>'+
    '<div id="words">'+list+'</div><p id="tip">Choose a line to play from that point. Shaded marks show muted audio. Check the recording for transcription errors.</p>'+
    '</main><script nonce="'+nonce+'">('+listen.toString()+')();</script></body></html>';
  return new Blob([before,url,after],{type:"text/html;charset=utf-8"});
}
