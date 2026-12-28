import { getStore } from '@netlify/blobs';
import {boundedJson,requireSameOrigin,boundedText,safeEmail,limitRequest,appendIndex,json,plain,requestFailure} from '../lib/request-security.mjs';
const allowedLangs=new Set(['ar','fr','en','es','nl','it']);
export function createHandler({store=getStore,env=process.env,clock=()=>Date.now()}={}){
  return async(req,context={})=>{
    if(req.method!=='POST')return plain('Method not allowed',405,{Allow:'POST'});
    try{
      requireSameOrigin(req);
      const {book='almoravides',lang,email,name='',reference=''}=await boundedJson(req);
      if(book!=='almoravides'||!allowedLangs.has(lang))return json({error:'Livre ou langue invalide'},400);
      const normalizedEmail=safeEmail(email),safeName=boundedText(name,120),safeReference=boundedText(reference,160);
      if(!normalizedEmail)return json({error:'Adresse e-mail invalide'},400);
      if(safeName===null||safeReference===null)return json({error:'Nom ou référence invalide'},400);
      const requests=store('wero-requests',{consistency:'strong'}),secret=env.WERO_ADMIN_KEY||env.BANK_TRANSFER_ADMIN_KEY;
      await limitRequest(requests,{scope:'wero-ip',identity:context.ip,secret,limit:8,windowMs:60000,now:clock()});
      await limitRequest(requests,{scope:'wero-email',identity:normalizedEmail,secret,limit:3,windowMs:15*60000,now:clock()});
      const id=crypto.randomUUID();
      const request={id,book,lang,email:normalizedEmail,name:safeName,reference:safeReference,status:'pending',createdAt:clock(),amount:'4.99',currency:'EUR'};
      await requests.setJSON(`request:${id}`,request);
      await appendIndex(requests,id);
      return json({ok:true,id,status:'pending'});
    }catch(error){return requestFailure(error,'Impossible d’enregistrer la demande',500)}
  };
}
export default createHandler();
