import { getStore } from '@netlify/blobs';
import { authorizedAdmin, withAdminSecurity } from '../lib/admin-security.mjs';
import {boundedBytes,requireSameOrigin,requestFailure} from '../lib/request-security.mjs';

const UPLOAD_SECRET=process.env.EBOOK_UPLOAD_SECRET||''; // Dedicated credential; never fall back to a payment administrator key.
const books=['idrissides','almoravides','almohades','marinides'];
const langs=['ar','fr','en','es','nl','it'];
const allowed=new Set([...books.flatMap(book=>langs.map(lang=>`${book}/${lang}.pdf`)),'almoravides-research/ar.pdf']);
const MAX_PDF_SIZE=50*1024*1024;
const MAX_CHUNK_SIZE=3*1024*1024;
const json=(body,status=200)=>Response.json(body,{status});

const handler = async (req)=>{
  if(req.method!=='POST') return new Response('Method not allowed',{status:405});
  const url=new URL(req.url);
  if(!authorizedAdmin(req, UPLOAD_SECRET)) return new Response('Forbidden',{status:403});
  try{requireSameOrigin(req)}catch(error){return requestFailure(error)}
  const key=url.searchParams.get('key')||'';
  if(!allowed.has(key)) return new Response('Invalid key',{status:400});
  const action=url.searchParams.get('action')||'direct';
  if(action==='chunk'){
    const uploadId=url.searchParams.get('uploadId')||'',part=Number(url.searchParams.get('part')),total=Number(url.searchParams.get('total'));
    if(!/^[a-zA-Z0-9-]{8,80}$/.test(uploadId)||!Number.isInteger(part)||!Number.isInteger(total)||part<0||part>=total||total>25) return new Response('Paramètres de segment invalides.',{status:400});
    let chunk;try{chunk=await boundedBytes(req,MAX_CHUNK_SIZE)}catch(error){return requestFailure(error)}
    if(!chunk.byteLength||chunk.byteLength>MAX_CHUNK_SIZE) return new Response('Segment trop volumineux.',{status:413});
    await getStore('ebook-upload-chunks',{consistency:'strong'}).set(`${uploadId}/${part}`,chunk.buffer,{metadata:{key,total,part}});
    return json({ok:true,part,total});
  }
  if(action==='finalize'){
    const uploadId=url.searchParams.get('uploadId')||'',total=Number(url.searchParams.get('total'));
    if(!/^[a-zA-Z0-9-]{8,80}$/.test(uploadId)||!Number.isInteger(total)||total<1||total>25) return new Response('Paramètres de finalisation invalides.',{status:400});
    const chunks=getStore('ebook-upload-chunks',{consistency:'strong'}),parts=[];let size=0;
    for(let part=0;part<total;part++){const record=await chunks.getWithMetadata(`${uploadId}/${part}`,{type:'arrayBuffer'}),chunk=record?.data;if(!chunk)return new Response(`Segment ${part+1}/${total} manquant.`,{status:409});if(record.metadata?.key!==key||record.metadata?.total!==total||record.metadata?.part!==part)return new Response('Le segment ne correspond pas au livre demandé.',{status:409});size+=chunk.byteLength;if(size>MAX_PDF_SIZE)return new Response('Le PDF dépasse la limite de 50 Mo.',{status:413});parts.push(new Uint8Array(chunk))}
    const pdf=new Uint8Array(size);let offset=0;for(const part of parts){pdf.set(part,offset);offset+=part.byteLength}
    if(size<10000||new TextDecoder().decode(pdf.slice(0,5))!=='%PDF-') return new Response('Le fichier assemblé n’est pas un PDF valide.',{status:400});
    await getStore('ebooks-private').set(key,pdf.buffer,{metadata:{uploadedAt:Date.now(),contentType:'application/pdf'}});
    await Promise.all(Array.from({length:total},(_,part)=>chunks.delete(`${uploadId}/${part}`)));
    return json({ok:true,key,size});
  }
  return new Response('Utilisez le téléversement segmenté.',{status:400});
};

export default withAdminSecurity(handler);
