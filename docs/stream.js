import {env,pipeline} from './vendor/nano.js';
env.allowLocalModels=false;
env.useBrowserCache=true;
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.wasmPaths=new URL('./vendor/',import.meta.url).href;
let asr;
self.onmessage=async({data:{samples,gpu}})=>{
 try{
 const sizes={};
 asr??=await pipeline('automatic-speech-recognition','onnx-community/cohere-transcribe-2.0-nano-ONNX',{
 revision:'772ddbc4c50b683b944afd58dc48e1bbc9040797',
 device:gpu?'webgpu':'wasm',dtype:gpu?'q4f16':'q4',
 progress_callback:p=>{if(p.status==='progress'){sizes[p.file]=p.loaded;postMessage({mb:Math.floor(Object.values(sizes).reduce((a,b)=>a+b,0)/1e6)})}}
 });
 if(!samples){postMessage({ready:true});return}
 const result=await asr(samples,{return_timestamps:'word'});
 postMessage({result});
 }catch(e){postMessage({error:String(e),stack:e.stack})}
};
