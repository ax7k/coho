// No audio is sent to the output. Batch microphone samples for the main thread.
class Capture extends AudioWorkletProcessor {
 constructor(){
  super();
  this.block=new Float32Array(2048);
  this.used=0;
  this.port.onmessage=()=>{this.port.postMessage(this.block.slice(0,this.used));this.port.postMessage(null)};
 }
 process(inputs){
  const channel=inputs[0]?.[0];
  if(channel)for(const sample of channel){
   this.block[this.used++]=sample;
   if(this.used===this.block.length){this.port.postMessage(this.block);this.used=0}
  }
  return true;
 }
}
registerProcessor('capture',Capture);
