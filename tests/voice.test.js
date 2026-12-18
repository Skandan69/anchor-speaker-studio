const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {begin,wav,questions,score}=require('../lib/voice');
test('audio compression round trip and 12 minute limit',()=>{
 const src=fs.readFileSync('public/index.html','utf8');
 const pack=vm.runInNewContext(src.slice(src.indexOf('function packVoice'),src.indexOf('async function loadDemo'))+';packVoice');
 const tone=Float32Array.from({length:11025*2},(_,n)=>.36*Math.sin(n*2*Math.PI*220/11025));
 const audio=wav(Buffer.from(pack(tone)));assert.equal(audio.readUInt32LE(24),11025);
 const error=tone.reduce((s,x,i)=>s+Math.abs(x-audio.readInt16LE(44+2*i)/32768),0)/tone.length;assert(error<.02);
 assert.throws(()=>wav(Buffer.alloc(3969001)));assert.throws(()=>wav(Buffer.alloc(30)))
});
test('unverified quotes cannot earn points',()=>{
 const qs=questions(3,0);assert.equal(questions(0,-1).length,18);assert.equal(qs.length,3);
 const items=qs.map(({id})=>({id,quote:id?'made up':'our family budget',met:true,tip:'Add detail.'}));
 assert.equal(score({items},qs,'Review our family budget.').score,33)
});
test('guest endpoint is preview-only, same-origin and throttled per running instance',()=>{
 process.env.VERCEL_ENV='production';const req={method:'POST',headers:{origin:'https://test',host:'test','x-anchor-action':'feedback','x-vercel-oidc-token':'test'}},res={setHeader(){},status(n){this.code=n;return this},json(){}};
 assert(!begin(req,res,'feedback'));process.env.VERCEL_ENV='preview';assert(!begin(req,res,'transcribe'));
 for(let i=0;i<20;i++)assert.equal(begin(req,res,'feedback'),'test');assert(!begin(req,res,'feedback'));assert.equal(res.code,429)
})
