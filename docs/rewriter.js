// Runs the small rewriting model. It is separate from the speech model, loads on first use and is closed when it rests.
import {env,pipeline,TextStreamer,InterruptableStoppingCriteria} from './vendor/nano.js';
env.allowLocalModels=false;
env.useBrowserCache=true;
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.wasmPaths=new URL('./vendor/',import.meta.url).href;
const brake=new InterruptableStoppingCriteria();
let writer,line=Promise.resolve();
async function run({id,chat,longest,gpu,model,revision}){
 brake.reset();
 try{
  const sizes={};
  writer??=await pipeline('text-generation',model,{
   revision,device:gpu?'webgpu':'wasm',dtype:gpu?'q4f16':'q4',
   progress_callback:p=>{if(p.status==='progress'){sizes[p.file]=p.loaded;postMessage({id,mb:Math.floor(Object.values(sizes).reduce((a,b)=>a+b,0)/1e6)})}}
  });
  let text='';
  const streamer=new TextStreamer(writer.tokenizer,{skip_prompt:true,skip_special_tokens:true,callback_function:part=>{text+=part;postMessage({id,text})}});
  const result=await writer(chat,{max_new_tokens:longest,do_sample:false,streamer,stopping_criteria:brake,tokenizer_encode_kwargs:{enable_thinking:false}});
  postMessage({id,done:result[0].generated_text.at(-1).content.trim()});
 }catch(e){postMessage({id,error:String(e)})}
}
// One at a time. "halt" ends the current one early, so a change of mind does not wait or reload the model.
self.onmessage=({data})=>{
 if(data.halt)return brake.interrupt();
 line=line.then(()=>run(data));
};
