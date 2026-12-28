import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

// Always keep payment, account and error responses out of shared caches; never echo
// provider exception messages, request bodies, or bearer tokens in logs.
export const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
};
export const json = (body,status=200,headers={}) => Response.json(body,{status,headers:{...privateHeaders,...headers}});
export const plain = (body,status=200,headers={}) => new Response(body,{status,headers:{...privateHeaders,...headers}});
export class RequestError extends Error { constructor(status,message){super(message);this.status=status;} }
export function requestFailure(error,message='Service temporarily unavailable',status=503){
  if(error instanceof RequestError) return json({error:error.message},error.status);
  return json({error:message},status);
}
export function browserSameOrigin(req){
  const origin=req.headers.get('origin'),site=req.headers.get('sec-fetch-site');
  return (!origin || origin===new URL(req.url).origin) && (!site || site==='same-origin' || site==='none');
}
export function requireSameOrigin(req){
  if(!browserSameOrigin(req)) throw new RequestError(403,'Request not allowed');
}
export async function boundedBytes(req,max){
  const length=req.headers.get('content-length');
  if(length!==null && (!/^\d+$/.test(length)||Number(length)>max)) throw new RequestError(413,'Request too large');
  if(!req.body) return new Uint8Array(0);
  const reader=req.body.getReader(), chunks=[];let total=0;
  try{
    while(true){
      const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;
      if(total>max){reader.cancel().catch(()=>{});throw new RequestError(413,'Request too large')}
      chunks.push(value);
    }
  }catch(e){if(e instanceof RequestError)throw e;throw new RequestError(400,'Invalid request body');}
  finally{reader.releaseLock()}
  const bytes=new Uint8Array(total);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}
  return bytes;
}
export async function boundedJson(req,max=4096){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('content-type')||'')) throw new RequestError(415,'JSON required');
  const bytes=await boundedBytes(req,max);let body;
  try{body=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes))}catch{throw new RequestError(400,'Invalid JSON')}
  if(!body||typeof body!=='object'||Array.isArray(body)) throw new RequestError(400,'Invalid request body');
  return body;
}
export async function boundedForm(req,max){
  const bytes=await boundedBytes(req,max);
  try{return await new Response(bytes,{headers:{'Content-Type':req.headers.get('content-type')||''}}).formData()}
  catch{throw new RequestError(400,'Invalid form data')}
}
export function safeEmail(raw){
  if(typeof raw!=='string') return null;
  const value=raw.trim().toLowerCase();
  if(value.length>254||!/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+$/.test(value))return null;
  const [local,domain]=value.split('@'),labels=domain.split('.');
  if(local.length>64||local.startsWith('.')||local.endsWith('.')||local.includes('..')||labels.length<2||labels.some(part=>!part||part.length>63||part.startsWith('-')||part.endsWith('-')))return null;
  return value;
}
export function boundedText(raw,max){
  return typeof raw==='string'&&raw.length<=max&&!/[\x00-\x1f\x7f]/.test(raw)?raw.trim():null;
}
export const orderIDValid = value => typeof value==='string'&&/^[A-Z0-9]{8,40}$/i.test(value);
export const recordIDValid = value => typeof value==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
export const escapeHtml = value => String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const CHECKOUT_SECONDS=7*24*60*60;
const proofName = id => '__Host-bawaba_paypal_'+id;
const digest = value => createHash('sha256').update(value).digest();
export async function createCheckoutAccess(store,orderID,now=Date.now()){
  if(!orderIDValid(orderID))throw new Error('Invalid order ID');
  const secret=randomBytes(32).toString('base64url');
  const result=await store.setJSON('checkout:'+orderID,{proofHash:digest(secret).toString('hex'),expiresAt:now+CHECKOUT_SECONDS*1000},{onlyIfNew:true});
  if(!result?.modified)throw new Error('Checkout could not be saved');
  return `${proofName(orderID)}=${secret}; Path=/; Max-Age=${CHECKOUT_SECONDS}; Secure; HttpOnly; SameSite=Strict`;
}
export async function ownsCheckout(req,store,orderID,now=Date.now()){
  if(!orderIDValid(orderID)||!browserSameOrigin(req))return false;
  const name=proofName(orderID)+'=';
  const values=(req.headers.get('cookie')||'').split(';').map(s=>s.trim()).filter(s=>s.startsWith(name));
  if(values.length!==1)return false;
  const secret=values[0].slice(name.length);
  if(!/^[A-Za-z0-9_-]{43}$/.test(secret))return false;
  const proof=await store.get('checkout:'+orderID,{type:'json'});
  return Boolean(proof&&Number.isFinite(proof.expiresAt)&&proof.expiresAt>now&&/^[0-9a-f]{64}$/.test(proof.proofHash)&&timingSafeEqual(digest(secret),Buffer.from(proof.proofHash,'hex')));
}
// Application-level protection in addition to the limited number of platform rules.
// A stable keyed hash avoids keeping the actual address. Window-specific records expire and are cleaned by the scheduled payment job;
// all writes must be atomic under contention.
export async function consumeLimit(store,{scope,identity,secret,limit,windowMs,now=Date.now()}){
  if(!identity||typeof secret!=='string'||!secret)return true; // platform covers missing IP/credentials
  const start=Math.floor(now/windowMs)*windowMs;
  const key='rate:'+scope+':'+start+':'+createHmac('sha256',secret).update(String(identity)).digest('hex');
  for(let i=0;i<8;i++){
    const old=await store.getWithMetadata(key,{type:'json'});
    const count=old?.data?.start===start?old.data.count:0;
    if(count>=limit)return false;
    const next={start,count:count+1,expiresAt:start+windowMs+3600000};
    const result=await store.setJSON(key,next,old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
    if(result?.modified)return true;
  }
  return false;
}
export async function limitRequest(store,args){
  if(!await consumeLimit(store,args))throw new RequestError(429,'Too many requests. Please retry later.');
}
// Preserve all concurrent submissions in the existing bounded index.
export async function appendIndex(store,id){
  for(let i=0;i<12;i++){
    const old=await store.getWithMetadata('index',{type:'json'}),index=Array.isArray(old?.data)?old.data:[];
    const saved=await store.setJSON('index',[id,...index.filter(x=>x!==id)].slice(0,500),old?{onlyIfMatch:old.etag}:{onlyIfNew:true});
    if(saved?.modified)return;
  }
  throw new Error('Order index unavailable');
}
