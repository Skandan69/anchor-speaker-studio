const {begin,gateway,problem,wav}=require('../lib/voice');
module.exports=async(req,res)=>{
 const key=begin(req,res,'transcribe');if(!key)return;
 if(req.headers['content-type']!=='application/octet-stream')return res.status(415).json({error:'Audio required'});
 let audio;
 try{audio=wav(req.body).toString('base64')}catch{return res.status(400).json({error:'Use 1 second to 12 minutes of audio.'})}
 try{
 const data=await gateway('v4/ai/transcription-model',key,{audio,mediaType:'audio/wav'},{'ai-gateway-protocol-version':'0.0.1','ai-transcription-model-specification-version':'4','ai-model-id':'openai/gpt-4o-mini-transcribe'});
 if(!data.text?.trim())throw Error('empty');
 res.status(200).json({text:data.text.trim().slice(0,18000)})
 }catch(e){problem(res,e)}
}
