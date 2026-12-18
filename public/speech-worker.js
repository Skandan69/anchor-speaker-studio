import {pipeline,env} from '/engine/transformers.min.js';
env.allowRemoteModels=false;
env.allowLocalModels=true;
env.localModelPath='/models/';
env.backends.onnx.wasm.wasmPaths=self.location.origin+'/engine/';
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.proxy=false;
let speech,embed;
const status=text=>self.postMessage({status:text});
self.onmessage=async({data})=>{
 try{
 let text=data.text;
 if(data.audio){
  status('Loading the English speech model…');
  speech??=await pipeline('automatic-speech-recognition','Xenova/whisper-tiny.en',{dtype:'q8',device:'wasm'});
  status('Transcribing on this device…');
  const chunks=[];
  for(let start=0;start<data.audio.length;start+=16000*30){
   status('Transcribing part '+(1+start/480000)+' of '+Math.ceil(data.audio.length/480000)+'…');
   const piece=data.audio.slice(start,start+480000);
   if(piece.length<4000)break;
   const result=await speech(piece,{});
   chunks.push(result.text.trim())
  }
  text=chunks.join(' ').trim();
  if(!text)throw Error('No speech');
  self.postMessage({transcript:text})
 }
 status('Matching your words to the six ANCHOR stages…');
 embed??=await pipeline('feature-extraction','Xenova/all-MiniLM-L6-v2',{dtype:'q8',device:'wasm'});
 const lines=(text.match(/[^.!?\n]+[.!?]?/g)||[]).map(x=>x.trim()).filter(Boolean).slice(0,90);
 if(!lines.length)throw Error('No sentences found');
 const vectors=[];
 const input=[...data.targets,...lines];
 for(let i=0;i<input.length;i+=8){
 const out=await embed(input.slice(i,i+8),{pooling:'mean',normalize:true});
 vectors.push(...out.tolist());out.dispose?.()
 }
 const scores=data.targets.map((_,i)=>lines.map((_,j)=>vectors[i].reduce((a,b,n)=>a+b*vectors[data.targets.length+j][n],0)));
 self.postMessage({matches:scores,lines,text})
 }catch(e){self.postMessage({failure:String(e.message).slice(0,150)})}
};
