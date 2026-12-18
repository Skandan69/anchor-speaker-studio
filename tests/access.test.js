const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const handler=require('../api/session');
const id='00000000-0000-4000-8000-000000000001',other=id.slice(0,-1)+'2';
let role='learner',sent=0,changes=0,email='speaker@staff.example.org',allowed=true;
async function run(action,body={},cookie=true,origin='https://test.local'){
 const res={headers:{},setHeader(k,v){this.headers[k]=v},status(s){this.code=s;return this},json(d){this.data=d}};
 await handler({query:{action},headers:{host:'test.local',origin,'content-type':'application/json',cookie:cookie?'__Host-anchor=sample':''},method:'POST',body},res);
 return res
}
test('session and staff actions against simulated Supabase', async t=>{
 delete process.env.SUPABASE_URL;
 assert.equal((await run('request',{email})).code,503);
 process.env.SUPABASE_URL='https://test.supabase.co';process.env.SUPABASE_PUBLISHABLE_KEY='sb_publishable_test';
 global.fetch=async(url,opts)=>{
  let result;
  if(url.endsWith('anchor_allowed'))result=allowed&&JSON.parse(opts.body).address===email;
  else if(url.endsWith('/otp')){sent++;result={}}
  else if(url.endsWith('/verify'))result={access_token:'private-token',expires_in:3600};
  else if(url.endsWith('/user'))result={id,email,email_confirmed_at:'now'};
  else if(opts.method==='PATCH'){changes++;result=[{id:other,role:'reviewer'}]}
  else if(url.includes('profiles?'))result=[{id,email,role}];
  else result={};
  return Response.json(result)
 };
 for(const bad of ['test@gmail.com','speaker@staff.example.org.evil','a@b@staff.example.org','']){
  assert.equal((await run('request',{email:bad})).code,403)}
 assert.equal(sent,0);assert.equal((await run('request',{email:email.toUpperCase()})).code,200);assert.equal(sent,1);
 assert.equal((await run('request',{email},false,'https://evil.example')).code,403);
 assert.equal((await run('people',{},false)).code,401);
 const sign=await run('verify',{hash:'a'.repeat(40)},false);
 assert.match(sign.headers['Set-Cookie'],/HttpOnly; Secure; SameSite=Lax/);assert(!JSON.stringify(sign.data).includes('private-token'));
 const edit={actor:id,id:other,role:'reviewer'};
 assert.equal((await run('people',{actor:id})).code,403);assert.equal((await run('role',edit)).code,403);
 role='reviewer';assert.equal((await run('people',{actor:id})).code,200);assert.equal((await run('role',edit)).code,403);
 role='admin';assert.equal((await run('role',{...edit,id})).code,403);assert.equal((await run('role',{...edit,role:'root'})).code,400);
 assert.equal((await run('role',{...edit,actor:other})).code,403);assert.equal(changes,0);
 assert.equal((await run('role',edit)).code,200);assert.equal(changes,1);
 allowed=false;assert.equal((await run('me')).code,403);assert.match((await run('logout')).headers['Set-Cookie'],/Max-Age=0/)
});
test('guest can practise without network or persistent history',()=>{
 const elements={}, ctx={document:{getElementById(k){return elements[k]??={parentElement:{},value:''}},querySelector(){return {}}},window:{addEventListener(){},scrollTo(){}},location:{hash:'',search:'',protocol:'https:'},URLSearchParams,assert,confirm:()=>true};
 const src=fs.readFileSync('public/index.html','utf8').split('<script>')[1].split('</script>')[0];
 vm.runInNewContext(src+`
 $('alias').value='Test User';$('guestForm').onsubmit({preventDefault(){}});
 assert.equal(page,2);assert.equal(filename(),'Test-User');assert(!$('nav').innerHTML.includes('Trainer'));
 go(8);assert.equal(page,2);go(6);assert(!$('panel').innerHTML.includes('Open trainer'));
 keep('Peer');assert.equal(journal.length,1);assert.equal(historyKey,undefined);
 for(k=0;k<4;k++){go(9);for(let i=0;i<6;i++){let j=rounds[k].slots[i];assert.equal(choices(i)[j][0],sample(i));rounds[k].answers[i]=j;rounds[k].pos++}assert(practiceLab().includes('All six stages'))}
 `,ctx)
})
