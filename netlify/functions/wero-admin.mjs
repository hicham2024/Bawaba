import { getStore } from '@netlify/blobs';
import { authorizedAdmin, withAdminSecurity } from '../lib/admin-security.mjs';
import {boundedJson,requireSameOrigin,recordIDValid,requestFailure} from '../lib/request-security.mjs';

function authorized(req){return authorizedAdmin(req,process.env.WERO_ADMIN_KEY||'');}

const handler = async (req)=>{
  if(!authorized(req)) return new Response('Forbidden',{status:403});
  const requests=getStore('wero-requests',{consistency:'strong'});
  try{
    if(req.method==='GET'){
      const ids=(await requests.get('index',{type:'json'}))||[];
      const items=[];
      for(const id of ids.slice(0,100)){
        const item=await requests.get(`request:${id}`,{type:'json'});
        if(item) items.push(item);
      }
      return Response.json({items});
    }
    if(req.method==='POST'){
      requireSameOrigin(req);const {id,action}=await boundedJson(req);
      if(!recordIDValid(id)||!['approve','reject'].includes(action)) return Response.json({error:'Requête invalide'},{status:400});
      const item=await requests.get(`request:${id}`,{type:'json'});
      if(!item) return Response.json({error:'Demande introuvable'},{status:404});
      if(action==='reject'){
        const updated={...item,status:'rejected',reviewedAt:Date.now()};
        await requests.setJSON(`request:${id}`,updated);
        return Response.json({ok:true,item:updated});
      }
      if(item.status==='approved'&&item.downloadUrl) return Response.json({ok:true,item});
      const entitlements=getStore('ebook-entitlements');
      const token=crypto.randomUUID()+crypto.randomUUID().replaceAll('-','');
      const expiresAt=Date.now()+7*24*60*60*1000;
      await entitlements.setJSON(token,{book:item.book,lang:item.lang,weroRequestID:id,expiresAt,downloads:0,maxDownloads:5});
      const origin=new URL(req.url).origin;
      const downloadUrl=`${origin}/api/download?token=${encodeURIComponent(token)}`;
      const updated={...item,status:'approved',reviewedAt:Date.now(),expiresAt,downloadUrl,maxDownloads:5};
      await requests.setJSON(`request:${id}`,updated);
      return Response.json({ok:true,item:updated});
    }
    return new Response('Method not allowed',{status:405});
  }catch(error){return requestFailure(error,'Erreur serveur',500)}
};

export default withAdminSecurity(handler);
