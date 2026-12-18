const fs=require('node:fs'),path=require('node:path');
async function run(){
 const dest='public/engine';
 fs.mkdirSync(dest,{recursive:true});
 for(const dir of ['node_modules/@huggingface/transformers/dist','node_modules/onnxruntime-web/dist']){
  for(const f of fs.readdirSync(dir))if(/^transformers.min.js$|^ort-wasm.*\.(wasm|mjs)$/.test(f))
   fs.copyFileSync(path.join(dir,f),path.join(dest,f))
 }
 for(const name of ['whisper-tiny.en','all-MiniLM-L6-v2']){
  const model='Xenova/'+name;
  const folder='public/models/'+model;
  fs.mkdirSync(folder+'/onnx',{recursive:true});
  const files=['config.json','tokenizer.json','tokenizer_config.json',...(name.includes('whisper')?['generation_config.json','preprocessor_config.json','onnx/encoder_model_quantized.onnx','onnx/decoder_model_merged_quantized.onnx']:['onnx/model_quantized.onnx'])];
  const meta=await fetch('https://huggingface.co/api/models/'+model);
  if(!meta.ok)throw Error('metadata '+meta.status);
  const ref=(await meta.json()).sha;
  console.log(model,ref);
  for(const f of files){
   const dest=folder+'/'+f;
   const r=await fetch('https://huggingface.co/'+model+'/resolve/'+ref+'/'+f,{signal:AbortSignal.timeout(60000)});
   if(!r.ok)throw Error(f+' '+r.status);
   const data=Buffer.from(await r.arrayBuffer());
   if(f.endsWith('.json'))JSON.parse(data);else if(data.length<1000000)throw Error('model size');
   fs.writeFileSync(dest,data);console.log(f,data.length);
  }
 }
}
run().catch(e=>{console.error('Optional voice assets unavailable',e.message)})
