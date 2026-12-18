const allowedRoles = ['admin','learner','reviewer'];
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const cookieName = '__Host-anchor';
function sessionCookie(value, lifetime) {
  return cookieName+'='+value+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+lifetime;
}
function fail(status, message) { throw Object.assign(new Error(message),{status}); }
module.exports = async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('Vary','Cookie');
 res.setHeader('Referrer-Policy','no-referrer');
 const send=(status,obj)=>res.status(status).json(obj);
 const clear=()=>res.setHeader('Set-Cookie',sessionCookie('',0));
 const cookie=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
 const action=req.query.action;
 try{
  if(req.method!=='POST') return send(405,{error:'Use POST.'});
  if(req.method==='POST'){
   if(req.headers.origin!=='https://'+req.headers.host || !/^application\/json(?:;|$)/i.test(req.headers['content-type']||'')) fail(403,'Request blocked.');
   if(!req.body || typeof req.body!=='object' || JSON.stringify(req.body).length>1800)fail(400,'Invalid request.');
  }
  const base=process.env.SUPABASE_URL?.replace(/\/$/,'');
  const key=process.env.SUPABASE_PUBLISHABLE_KEY;
  const ready=/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(base||'') && !!key?.startsWith('sb_publishable_');
  async function remote(route,{method='GET',body,token,extra={}}={}){
   const response=await fetch(base+route,{method,headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{}),...extra},redirect:'error',signal:AbortSignal.timeout(10000),body:body?JSON.stringify(body):undefined});
   if(response.status===429)fail(429,'Too many requests. Please wait before retrying.');
   if(!response.ok){
    if(response.status===401 && token)fail(401,'Session expired. Sign in again.');
    if(route==='/auth/v1/verify'&&[400,403,422].includes(response.status))fail(401,'Link expired or already used. Request another link.');
    fail(502,'Service unavailable. Check the project configuration or email delivery.');
   }
   if(response.status===204)return null;
   return response.json();
  }
  if(action==='logout'){
   clear();
   if(ready&&cookie)await remote('/auth/v1/logout?scope=local',{method:'POST',token:cookie}).catch(()=>{});
   return send(200,{signedOut:true});
  }
  if(!ready)fail(503,'Staff login is awaiting Supabase setup. No link was sent.');
  const allowed=async email=>typeof email==='string'&&email.length<=254&&emailPattern.test(email)&&
   (await remote('/rest/v1/rpc/anchor_allowed',{method:'POST',body:{address:email}}))===true;
  if(action==='request'){
   const email=typeof req.body.email==='string'?req.body.email.trim().toLowerCase():'';
   if(!await allowed(email))fail(403,'Enter an approved staff email address.');
   await remote('/auth/v1/otp',{method:'POST',body:{email,create_user:true}});
   return send(200,{sent:true});
  }
  async function profile(token){
   if(!token)fail(401,'Sign in first.');
   const user=await remote('/auth/v1/user',{token});
   if(!user.email_confirmed_at||!await allowed(user.email))fail(403,'Access denied.');
   const rows=await remote('/rest/v1/profiles?select=id,email,full_name,team,role,created_at&id=eq.'+encodeURIComponent(user.id),{token});
   const me=rows[0];
   if(!me||me.id!==user.id||me.email!==user.email.toLowerCase()||!allowedRoles.includes(me.role))fail(403,'No active staff profile.');
   return me;
  }
  if(action==='verify'){
   const hash=req.body.hash;
   if(typeof hash!=='string'||!/^[a-zA-Z0-9_-]{20,512}$/.test(hash))fail(400,'Invalid link.');
   const auth=await remote('/auth/v1/verify',{method:'POST',body:{type:'email',token_hash:hash}});
   await profile(auth.access_token);
   res.setHeader('Set-Cookie',sessionCookie(auth.access_token,Math.min(3600,Math.max(1,Math.floor(auth.expires_in||3600)))));
   return send(200,{verified:true});
  }
  const me=await profile(cookie);
  if((action!=='me'||req.body.actor)&&req.body?.actor!==me.id)fail(403,'Account changed. Reload this page.');
  if(action==='me')return send(200,me);
  if(action==='people'){
   if(me.role==='learner')fail(403,'Reviewer access required.');
   return send(200,await remote('/rest/v1/profiles?select=id,email,full_name,team,role,created_at&order=email.asc',{token:cookie}));
  }
  if(action==='role'){
   if(me.role!=='admin'||req.body.id===me.id)fail(403,'An administrator can change other accounts only.');
   const {id,role}=req.body;
   if(!allowedRoles.includes(role)||typeof id!=='string'||!/^([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})$/i.test(id))fail(400,'Invalid role or profile.');
   const changed=await remote('/rest/v1/profiles?id=eq.'+id+'&select=id,role',{method:'PATCH',body:{role},token:cookie,extra:{Prefer:'return=representation'}});
   if(changed.length!==1)fail(403,'Role unchanged.');
   return send(200,changed[0]);
  }
  fail(404,'Unknown operation.');
 }catch(e){
  return send(e.status||503,{error:e.status?e.message:'Service temporarily unavailable. Try again.'});
 }
};
