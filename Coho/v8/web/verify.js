"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const form = $("verifyForm");
  const media = $("verifyMedia");
  const receipt = $("verifyReceipt");
  const status = $("verifyStatus");
  const report = $("verifyReport");
  const button = $("verifyButton");
  const offline = location.protocol === "file:";
  let version = 0;
  const demand = (ok,message) => { if (!ok) throw new Error(message); };
  const number = (value,lo,hi) => Number.isFinite(value) && value >= lo && value <= hi;
  function parseReceipt(data) {
    // Receipts exported before the rename carry an earlier schema name and still verify.
    demand(["coho.redaction-receipt","hushere.redaction-receipt","hushcut.redaction-receipt"].includes(data?.schema) && data.version === 1,
      "Choose a version 1 Coho receipt from an exported file.");
    const info = data.export, spec = data.audio, checks = data.verification?.audio;
    demand(["wav","mp4"].includes(info?.format) && Number.isSafeInteger(info.byteLength) && info.byteLength >= 44 &&
      /^[a-f0-9]{64}$/.test(info.sha256), "The receipt has an invalid file description or hash.");
    demand(number(spec?.sampleRateHz,8000,192000) && Number.isInteger(spec.sampleRateHz) &&
      Number.isInteger(spec.channels) && number(spec.channels,1,32) &&
      number(spec.durationSeconds,.001,info.format === "mp4" ? 180.001 : 900.001), "The recorded audio format is invalid.");
    demand(checks?.result === "passed" && (info.format === "wav" ? checks.method === "pcm16-zero" :
      checks.method === "decoded-aac" && checks.audioTracks === 1 && checks.maxAbsoluteSampleExclusive === .0005),
      "The receipt has no supported audio verification.");
    const rate = spec.sampleRateHz;
    demand(Array.isArray(data.mutedIntervals) && number(data.mutedIntervals.length,1,10000),
      "The receipt needs one or more mute intervals.");
    let previous = -1;
    const spans = data.mutedIntervals.map(range=>{
      const a=range?.startSeconds,b=range?.endSeconds;
      const start=Math.round(a*rate),end=Math.round(b*rate);
      demand(number(a,0,spec.durationSeconds) && number(b,0,spec.durationSeconds) &&
        start>=previous && end>start && Math.abs(a*rate-start)<.0001 && Math.abs(b*rate-end)<.0001,
        "The receipt has an invalid or overlapping time range.");
      previous=end;
      return [start,end];
    });
    return {spec,spans,info};
  }
  function verifyPcm(bytes,spec,spans) {
    const view=new DataView(bytes);
    const label=(i)=>String.fromCharCode(...new Uint8Array(bytes,i,4));
    const u16=i=>view.getUint16(i,true),u32=i=>view.getUint32(i,true);
    const frame=2*spec.channels,rate=spec.sampleRateHz;
    demand(label(0)==="RIFF" && label(8)==="WAVE" && label(12)==="fmt " && label(36)==="data" &&
      u32(4)===bytes.byteLength-8 && u32(16)===16 && u16(20)===1 && u16(22)===spec.channels &&
      u32(24)===rate && u32(28)===rate*frame && u16(32)===frame && u16(34)===16 &&
      u32(40)===bytes.byteLength-44 && Math.abs((bytes.byteLength-44)/frame-spec.durationSeconds*rate)<.0001,
      "The WAV header or duration differs from the recorded audio format.");
    for(const [start,end] of spans) {
      for(let i=44+start*frame;i<44+end*frame;i+=2) {
        if(view.getInt16(i,true)!==0) throw new Error("Audio was detected in a listed mute interval.");
      }
    }
  }
  function clear() {
    version++;
    button.disabled=!(media.files.length && receipt.files.length);
    report.hidden=true;
    report.replaceChildren();
    status.textContent="";
    status.dataset.state="";
  }
  function row(term,value) {
    const key=document.createElement("dt"),data=document.createElement("dd");
    key.textContent=term;
    data.textContent=value;
    report.append(key,data);
  }
  form.addEventListener("change",clear);
  form.addEventListener("reset",()=>queueMicrotask(clear));
  $("verifyDialog")?.addEventListener("close",()=>form.reset());
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    clear();
    const request=version;
    const file=media.files[0],json=receipt.files[0];
    if(!file || !json)return;
    button.disabled=true;
    try{
      demand(json.size>0 && json.size<=2*1024*1024,"Choose a JSON receipt smaller than 2 MiB.");
      demand(file.size>=44 && file.size<=256*1024*1024,"Choose an exported WAV or MP4 up to 256 MiB.");
      let data;
      try { data=JSON.parse(await json.text()); }
      catch { throw new Error("The receipt could not be read as JSON."); }
      if(request!==version)return;
      const {info,spec,spans}=parseReceipt(data);
      demand(file.size===info.byteLength,"The file size differs from this receipt. Check that you selected the exported copy.");
      status.textContent="Checking the SHA-256 fingerprint…";
      const bytes=await file.arrayBuffer();
      const digest=await crypto.subtle.digest("SHA-256",bytes);
      if(request!==version)return;
      const hash=[...new Uint8Array(digest)].map(byte=>byte.toString(16).padStart(2,"0")).join("");
      demand(hash===info.sha256,"The file fingerprint differs. This media does not match the receipt.");
      status.textContent="Checking the listed mute intervals…";
      if(info.format==="wav")verifyPcm(bytes,spec,spans);
      else if (!offline) {
        const {verifyMp4Audio}=await import("./video.js");
        if(request!==version)return;
        await verifyMp4Audio(file,spans,{ sampleRate:spec.sampleRateHz,numberOfChannels:spec.channels,
          duration:spec.durationSeconds });
      }
      if(request!==version)return;
      const limited=offline && info.format==="mp4";
      status.dataset.state=limited?"limited":"ok";
      status.textContent=limited?"File matches. Open Coho to check the MP4 audio.":"File and mute intervals match";
      const seconds=spans.reduce((sum,[a,b])=>sum+(b-a)/spec.sampleRateHz,0);
      row("Recording",info.format.toUpperCase()+" · "+spec.durationSeconds.toFixed(2)+" s");
      row("Audio check",limited?"Fingerprint only":info.format==="wav"?"Zero PCM samples in each mute":"One AAC track · peak below 0.0005 in each mute");
      if(!limited)row("Intervals checked",spans.length+" · "+seconds.toFixed(2)+" s muted");
      row("SHA-256",hash);
      report.hidden=false;
    }catch(error){
      if(request!==version)return;
      status.dataset.state="error";
      status.textContent=error.message || "The check could not be completed.";
    }finally{
      if(request===version)button.disabled=false;
    }
  });
  clear();
})();
