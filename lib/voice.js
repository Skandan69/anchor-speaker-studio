const {steps,cases}=require('./rubric.json');
const {createHash}=require('node:crypto');
const counters=new Map();
function begin(req,res,kind){
 res.setHeader('Cache-Control','private, no-store');
 const refuse=(code,error)=>{res.status(code).json({error});return false};
 if(req.method!=='POST'||req.headers.origin!=='https://'+req.headers.host||req.headers['x-anchor-action']!==kind)return refuse(403,'Request denied.');
 if(process.env.VERCEL_ENV!=='preview')return refuse(403,'Voice pilot is available in the test environment only.');
 const secret=req.headers['x-vercel-oidc-token']||process.env.VERCEL_OIDC_TOKEN||process.env.AI_GATEWAY_API_KEY;
 if(!secret)return refuse(503,'Gateway authentication unavailable.');
 // Best-effort guest protection. Only use behind Vercel preview protection.
 const key=createHash('sha256').update(kind+':'+(req.headers['x-vercel-forwarded-for']||req.headers['x-real-ip']||'guest')).digest('hex');
 const day=Math.floor(Date.now()/86400000);
 const prev=counters.get(key);
 if(prev?.day===day&&prev.n>=20)return refuse(429,'Guest test limit reached. Try again tomorrow.');
 counters.set(key,{day,n:prev?.day===day?prev.n+1:1});
 return secret
}
async function gateway(route,key,data,headers={}){
 const r=await fetch('https://ai-gateway.vercel.sh/'+route,{method:'POST',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...headers},body:JSON.stringify(data),signal:AbortSignal.timeout(51000)});
 if(!r.ok){const err=await r.json().catch(()=>({}));const code=err.error?.code||err.code||''; console.error('Gateway',route,r.status,typeof code==='string'&&/^[a-zA-Z_-]{1,60}$/.test(code)?code:'none');throw Error('Gateway '+r.status)}
 return r.json()
}
function problem(res,e){
 const issue=/^Gateway \d+$/.test(e.message)?e.message:'Response unavailable';
 return res.status(502).json({error:issue})
}
function wav(input){
 if(!Buffer.isBuffer(input)||input.length<4000||input.length>3969000)throw RangeError('length');
 const out=Buffer.alloc(44+input.length*4);
 out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(11025,24);out.writeUInt32LE(22050,28);out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(out.length-44,40);
 let value=0,step=32,pos=44;
 const factors=[.87,.87,.87,.87,1.2,1.5,1.75,2];
 for(let i=0;i<input.length*2;i++){
  const n=(input[i>>1]>>((i&1)*4))&15;
  value=Math.min(32767,Math.max(-32768,value+((n&8)?-1:1)*Math.round(((n&7)+.5)*step/4)));
  step=Math.min(32767,Math.max(12,Math.round(step*factors[n&7])));
  out.writeInt16LE(value,pos);pos+=2;
 }
 return out
}
function questions(k,stage){
 if(!Number.isInteger(k)||!cases[k]||!Number.isInteger(stage)||stage< -1||stage>5)throw RangeError('brief');
 return steps.flatMap(([title,...items],i)=>stage<0||stage===i?items.map((criterion,j)=>({id:i*3+j,title,criterion})):[])
}
function score(raw,qs,transcript){
 const norm=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
 const text=norm(transcript);
 const results=qs.map(q=>{
  const a=raw.items.find(x=>x.id===q.id);
  if(!a||typeof a.met!=='boolean'||typeof a.quote!=='string'||typeof a.tip!=='string'||!a.tip.trim())throw Error('format');
  const met=a.met&&norm(a.quote).length>=4&&text.includes(norm(a.quote));
  return {...q,met,quote:met?a.quote:'',tip:a.met&&!met?'Evidence could not be verified. '+q.criterion+'.':a.tip.slice(0,280)}
 });
 const strengths=results.filter(a=>a.met).filter((x,i,arr)=>i===arr.findIndex(y=>y.quote===x.quote)).slice(0,2).map(x=>x.criterion+' — “'+x.quote+'”');
 return {results,strengths,score:Math.round(100*results.filter(x=>x.met).length/results.length)}
}
module.exports={begin,gateway,problem,wav,questions,score,cases};
