import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createHandler as createPayPal} from '../netlify/functions/paypal-create.mjs';
import {createHandler as statusPayPal} from '../netlify/functions/paypal-status.mjs';
import {createHandler as capturePayPal} from '../netlify/functions/paypal-capture.mjs';
import {createHandler as download} from '../netlify/functions/download.mjs';
import {createHandler as bankTransfer} from '../netlify/functions/bank-transfer-request.mjs';
import {createHandler as weroRequest} from '../netlify/functions/wero-request.mjs';
import {resolvePayment,validEdition} from '../netlify/lib/payments.mjs';
import {boundedJson,consumeLimit,appendIndex} from '../netlify/lib/request-security.mjs';
import {purgeExpiredMetadata} from '../netlify/functions/payment-notification-retry.mjs';

// A deterministic, strong-consistency Blob simulation. No production service,
// credential, email or payment is used by these tests.
function mockStores(){
  const maps=new Map();let seq=0;
  return name=>{
    if(!maps.has(name))maps.set(name,new Map());const map=maps.get(name);
    async function set(k,data,options={}){
      const old=map.get(k);
      if(options.onlyIfNew&&old||options.onlyIfMatch&&options.onlyIfMatch!==old?.etag)return {modified:false};
      const etag=String(++seq);map.set(k,{data:structuredClone(data),etag,metadata:options.metadata||{}});return {modified:true,etag};
    }
    function items(prefix=''){return [...map.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}));}
    return {get:async k=>structuredClone(map.get(k)?.data??null),getWithMetadata:async k=>structuredClone(map.get(k)??null),set,setJSON:set,
      delete:async k=>map.delete(k),list:({prefix='',paginate=false}={})=>paginate?(async function*(){yield {blobs:items(prefix)}})():Promise.resolve({blobs:items(prefix)})};
  };
}
const origin='https://bawaba.example.test';
function get(path,cookie='',headers={}){return new Request(origin+path,{headers:{...(cookie?{cookie}:{}),...headers}})}
function post(path,body,cookie='',headers={}){return new Request(origin+path,{method:'POST',headers:{'Content-Type':'application/json',origin,...(cookie?{cookie}:{}),...headers},body:typeof body==='string'?body:JSON.stringify(body)})}
function secure(response){assert.equal(response.headers.get('Cache-Control'),'private, no-store');assert.equal(response.headers.get('Referrer-Policy'),'no-referrer');assert.equal(response.headers.get('X-Content-Type-Options'),'nosniff')}
const env={PAYPAL_CLIENT_SECRET:'fixture-payment-key',WERO_ADMIN_KEY:'fixture-wero-key',BANK_TRANSFER_ADMIN_KEY:'fixture-bank-key',RESEND_API_KEY:'fixture-resend-key'};
const now=Date.now();
const fakePDF = new TextEncoder().encode('%PDF-1.7 TEST').buffer;

test('bounded body validates media type and rejects malformed, non-object, oversized streamed requests',async()=>{
  assert.deepEqual(await boundedJson(post('/api',{a:1})),{a:1});
  for(const body of ['','not json','null','[]','"str"'])await assert.rejects(boundedJson(post('/api',body)),{status:400});
  await assert.rejects(boundedJson(post('/api',{},'',{'Content-Type':'text/plain'})),{status:415});
  await assert.rejects(boundedJson(post('/api',{long:'a'.repeat(5000)})),{status:413});
  await assert.rejects(boundedJson(post('/api',{},'',{'content-length':'5000'})),{status:413});
  assert.equal(validEdition(['idrissides'],'ar'),false);
  assert.equal(validEdition('almoravides',['fr']),false);
});

test('two browser checkouts, invalid proof, real handler chain capture and private book download (mocked)',async()=>{
  const store=mockStores(),clock=()=>now,orders=new Map();let creates=0,providerCalls=0,captures=0;
  await store('ebooks-private').set('idrissides/fr.pdf',fakePDF);
  await store('ebooks-private').set('almohades/en.pdf',fakePDF);
  const tokenProvider=async()=>({token:'fixture-oauth',api:'https://paypal.example.test'});
  const create=createPayPal({store,tokenProvider,env,clock});
  const resolve=(id,capture)=>resolvePayment(id,capture,{store,tokenProvider});
  const status=statusPayPal({store,resolve,env,clock});
  const capture=capturePayPal({store,resolve,env,clock});
  const file=download({store,clock});
  process.env.PAYPAL_CLIENT_SECRET='fixture-payment-key';process.env.RESEND_API_KEY='fixture-mail';process.env.RESEND_FROM_EMAIL='fixture@example.test';
  const original=global.fetch;
  global.fetch=async(url,options={})=>{
    providerCalls++;
    if(url==='https://api.resend.com/emails') return Response.json({id:'fixture-mail-id'});
    if(url==='https://paypal.example.test/v2/checkout/orders'&&options.method==='POST'){
      const id='TESTORDER'+String(++creates).padStart(6,'0'),purchase=JSON.parse(options.body).purchase_units[0];
      orders.set(id,{id,status:'APPROVED',payer:{name:{given_name:'Fixture'},email_address:'fixture@example.test'},purchase_units:[purchase]});
      return Response.json({id,links:[{rel:'approve',href:'https://www.paypal.com/checkoutnow?token='+id}]});
    }
    const m=/^https:\/\/paypal\.example\.test\/v2\/checkout\/orders\/(TESTORDER\d+)(\/capture)?$/.exec(url);
    assert(m,'unexpected service request');const data=orders.get(m[1]);assert(data);
    if(m[2]){captures++;data.status='COMPLETED';data.purchase_units[0].payments={captures:[{id:'CAPTURE'+m[1],status:'COMPLETED',amount:data.purchase_units[0].amount,create_time:new Date(now).toISOString()}]};}
    return Response.json(data);
  };
  try{
    const rA=await create(post('/api/paypal-create',{book:'idrissides',lang:'fr'}),{ip:'192.0.2.1'});secure(rA);assert.equal(rA.status,200);
    const rB=await create(post('/api/paypal-create',{book:'almohades',lang:'en'}),{ip:'192.0.2.2'});assert.equal(rB.status,200);
    const a=await rA.json(),b=await rB.json(),cookieA=rA.headers.get('Set-Cookie'),cookieB=rB.headers.get('Set-Cookie');
    for(const cookie of [cookieA,cookieB]){assert.match(cookie,/HttpOnly/);assert.match(cookie,/Secure/);assert.match(cookie,/SameSite=Strict/);assert.match(cookie,/Path=\//);assert.match(cookie,/Max-Age=604800/)}
    const pairA=cookieA.split(';')[0],pairB=cookieB.split(';')[0];
    const checkA='/api/paypal-status?orderID='+a.id,checkB='/api/paypal-status?orderID='+b.id;
    const before=providerCalls;
    for(const cookie of ['',pairB,pairA+'; '+pairA,pairA.slice(0,-1)+'!']){const r=await status(get(checkA,cookie));assert.equal(r.status,403);secure(r);assert.equal((await r.json()).downloadUrl,undefined)}
    assert.equal((await status(get(checkA,pairA,{'sec-fetch-site':'cross-site'}))).status,403);
    assert.equal((await capture(post('/api/paypal-capture',{orderID:b.id},pairA))).status,403);
    assert.equal((await status(get('/api/paypal-status?orderID=LEGACYORDER123'))).status,403);
    assert.equal(providerCalls,before,'unauthenticated requests cannot query or capture PayPal');
    const completedA=await status(get(checkA,pairA));assert.equal(completedA.status,200);secure(completedA);
    const paidA=await completedA.json();assert.equal(paidA.status,'COMPLETED');assert.equal(paidA.book,'idrissides');assert(!('order' in paidA));assert(!('customerEmail' in paidA));
    const completedB=await capture(post('/api/paypal-capture',{orderID:b.id},pairB));assert.equal(completedB.status,200);const paidB=await completedB.json();assert.equal(paidB.book,'almohades');assert.equal(captures,2);
    assert.notEqual(paidA.downloadUrl,paidB.downloadUrl);
    assert.equal((await status(get(checkB,pairA))).status,403);
    assert.equal((await status(get(checkA,pairB))).status,403);
    const response=await file(get(paidA.downloadUrl));assert.equal(response.status,200);secure(response);assert.match(response.headers.get('Content-Disposition'),/idrissides/);assert.equal(await response.text(),'%PDF-1.7 TEST');
    // Five-download cap remains five despite simultaneous requests and another poll.
    const results=await Promise.all(Array.from({length:8},()=>file(get(paidA.downloadUrl))));
    assert.equal(results.filter(x=>x.status===200).length,4);assert.equal(results.filter(x=>x.status===410).length,4);
    assert.equal((await status(get(checkA,pairA))).status,200);assert.equal((await file(get(paidA.downloadUrl))).status,410);
    assert.equal((await file(get(paidB.downloadUrl))).status,200);
    const expires=statusPayPal({store,resolve,env,clock:()=>now+7*86400000});assert.equal((await expires(get(checkA,pairA))).status,403);
    assert.equal((await create(post('/api/paypal-create',{book:'bad',lang:'fr'}))).status,400);
    assert.equal((await create(post('/api/paypal-create',{book:'idrissides',lang:'fr'},'',{origin:'https://evil.example.test'}))).status,403);
  } finally {global.fetch=original;delete process.env.PAYPAL_CLIENT_SECRET;delete process.env.RESEND_API_KEY;delete process.env.RESEND_FROM_EMAIL}
});

test('historical UUID download links, inline mode, malformed token, expiry and unavailable PDF',async()=>{
  const store=mockStores(),file=download({store,clock:()=>now}),token=randomUUID()+randomUUID().replaceAll('-','');
  const db=store('ebook-entitlements'),record={book:'almoravides',lang:'ar',expiresAt:now+60000,downloads:0,maxDownloads:5};
  await db.setJSON(token,record);assert.equal((await file(get('/api/download?token='+token))).status,503);
  assert.equal((await db.get(token)).downloads,0);
  await store('ebooks-private').set('almoravides/ar.pdf',fakePDF);
  const response=await file(get('/api/download?token='+token+'&mode=inline'));assert.equal(response.status,200);assert.match(response.headers.get('Content-Disposition'),/^inline/);secure(response);
  assert.equal((await file(get('/api/download?token=bad'))).status,400);
  assert.equal((await file(post('/api/download?token='+token,{}))).status,405);
  await db.setJSON(token,{...record,expiresAt:now});assert.equal((await file(get('/api/download?token='+token))).status,410);
  assert.equal((await file(get('/api/download?token='+randomUUID()+randomUUID().replaceAll('-','')))).status,404);
});

test('bank and Wero forms reject invalid input without email, preserve valid request flow and throttle repeat abuse',async()=>{
  const store=mockStores(),clock=()=>now,bank=bankTransfer({getStore:store,env,clock}),wero=weroRequest({store,env,clock});
  process.env.BANK_TRANSFER_IBAN='FIXTURE-IBAN';process.env.RESEND_API_KEY='fixture-resend-key';process.env.RESEND_FROM_EMAIL='sender@example.test';process.env.ORDER_ADMIN_EMAIL='owner@example.test';
  const original=global.fetch;let mails=0;
  global.fetch=async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');assert(JSON.parse(options.body).to.every(x=>x.endsWith('@example.test')));mails++;return Response.json({id:'fixture-mail'})};
  try{
    for(const handler of [bank,wero]){
      for(const email of ['',null,[],['person@example.test'],'a@b','a<b@example.test','a'.repeat(255)+'@example.test','two..dots@example.test']){
        const r=await handler(post('/api/form',{book:'almoravides',lang:'fr',email}));assert.equal(r.status,400);secure(r);
      }
      assert.equal((await handler(post('/api/form',''))).status,400);
      assert.equal((await handler(post('/api/form',{book:'no-such-book',lang:'fr',email:'person@example.test'}))).status,400);
      assert.equal((await handler(post('/api/form',{book:'almoravides',lang:'fr',email:'person@example.test',long:'x'.repeat(5000)}))).status,413);
      assert.equal((await handler(post('/api/form',{book:'almoravides',lang:'fr',email:'person@example.test'},'',{origin:'https://evil.example.test'}))).status,403);
    }
    assert.equal(mails,0);
    assert.equal((await wero(post('/api/form',{lang:'fr',email:'person@example.test',name:'x'.repeat(121)}))).status,400);
    assert.equal((await wero(post('/api/form',{lang:'fr',email:'person@example.test',reference:'x'.repeat(161)}))).status,400);
    await store('ebooks-private').set('almoravides/fr.pdf',fakePDF);
    const payment={book:'almoravides',lang:'fr',email:'person@example.test'};
    for(let i=0;i<3;i++){
      let r=await bank(post('/api/bank-transfer-request',payment),{ip:'192.0.2.10'});assert.equal(r.status,200);assert.equal((await r.json()).emailSent,true);
      r=await wero(post('/api/wero-request',payment),{ip:'192.0.2.10'});assert.equal(r.status,200);assert.equal((await r.json()).status,'pending');
    }
    assert.equal(mails,6);
    assert.equal((await bank(post('/api/bank-transfer-request',payment),{ip:'192.0.2.11'})).status,429);
    assert.equal((await wero(post('/api/wero-request',payment),{ip:'192.0.2.11'})).status,429);
    assert.equal(mails,6);
    assert.equal((await store('bank-transfer-orders').get('index')).length,3);
    assert.equal((await store('wero-requests').get('index')).length,3);
  }finally{global.fetch=original;for(const k of ['BANK_TRANSFER_IBAN','RESEND_API_KEY','RESEND_FROM_EMAIL','ORDER_ADMIN_EMAIL'])delete process.env[k]}
});

test('quota increments and order indexing are atomic; cleanup deletes only expired security records',async()=>{
  const store=mockStores(),db=store('paypal-entitlements');
  const rate={scope:'fixture',identity:'test@example.test',secret:'fixture-key',limit:3,windowMs:60000,now};
  const concurrent=await Promise.all(Array.from({length:8},()=>consumeLimit(db,rate)));
  assert.equal(concurrent.filter(Boolean).length,3);
  assert.equal(await consumeLimit(db,{...rate,now:now+60000}),true);
  const ids=Array.from({length:5},()=>randomUUID());await Promise.all(ids.map(id=>appendIndex(db,id)));assert.deepEqual(new Set(await db.get('index')),new Set(ids));
  const list=await db.list({prefix:'rate:'});assert(list.blobs.every(x=>!x.key.includes('test@example.test')));
  await db.setJSON('checkout:expired',{expiresAt:now-1});await db.setJSON('checkout:active',{expiresAt:now+99999999});
  await db.setJSON('order:existing',{expiresAt:now-1});
  await purgeExpiredMetadata(store,now+7200000);
  assert.equal(await db.get('checkout:expired'),null);assert(await db.get('checkout:active'));assert(await db.get('order:existing'));
  assert.equal((await db.list({prefix:'rate:'})).blobs.length,0);
});

test('academy limits actual body bytes even without Content-Length and rejects malformed form',async()=>{
  const {createHandler}=await import('../netlify/functions/formation-ai.mjs');
  const {createHash}=await import('node:crypto');
  const db=mockStores()('academy');const config={FORMATION_AI_ADMIN_HASH:createHash('sha256').update('fixture-admin').digest('hex'),FORMATION_AI_SESSION_SECRET:'a'.repeat(64)};
  await db.set('academy/active','v1');
  const academy=createHandler({env:config,store:async()=>db,clock:()=>now});
  const path=origin+'/formation-ai/';
  const huge=await academy(new Request(path,{method:'POST',headers:{origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({action:'login',code:'x'.repeat(5000)})}));assert.equal(huge.status,413);
  const wrong=await academy(new Request(path,{method:'POST',headers:{origin,'Content-Type':'text/plain'},body:'invalid'}));assert.equal(wrong.status,400);
  const adminHuge=await academy(new Request(path+'admin/',{method:'POST',headers:{origin,'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({action:'import',token:'x'.repeat(1600000)})}));assert.equal(adminHuge.status,413);
});
