import { getStore } from '@netlify/blobs';
import {plain,privateHeaders} from '../lib/request-security.mjs';
import {validEdition} from '../lib/payments.mjs';

const filenames={
  idrissides:{ar:'idrissides-marocains-ar.pdf',fr:'idrissides-marocains-fr.pdf',en:'moroccan-idrisids-en.pdf',es:'idrisies-marroquies-es.pdf',nl:'marokkaanse-idrisiden-nl.pdf',it:'idrisidi-marocchini-it.pdf'},
  almoravides:{ar:'almoravides-marocains-ar.pdf',fr:'almoravides-marocains-fr.pdf',en:'moroccan-almoravids-en.pdf',es:'almoravides-marroquies-es.pdf',nl:'marokkaanse-almoraviden-nl.pdf',it:'almoravidi-marocchini-it.pdf'},
  almohades:{ar:'almohades-marocains-ar.pdf',fr:'almohades-marocains-fr.pdf',en:'moroccan-almohads-en.pdf',es:'almohades-marroquies-es.pdf',nl:'marokkaanse-almohaden-nl.pdf',it:'almohadi-marocchini-it.pdf'},
  marinides:{ar:'marinides-marocains-ar.pdf',fr:'marinides-marocains-fr.pdf',en:'moroccan-marinids-en.pdf',es:'merinies-marroquies-es.pdf',nl:'marokkaanse-meriniden-nl.pdf',it:'merinidi-marocchini-it.pdf'},
  'almoravides-research':{ar:'almoravides-recherche-ould-sanhaja-ar.pdf'}
};

// Two legacy token formats are supported: stable PayPal hex HMAC and
// the existing UUID + unhyphenated UUID from bank/Wero approvals.
const tokenValid=token=>typeof token==='string'&&(/^[a-f0-9]{64}$/i.test(token)||/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}[a-f0-9]{32}$/i.test(token));
export function createHandler({store=getStore,clock=()=>Date.now()}={}){
  return async req=>{
    if(req.method!=='GET')return plain('Method not allowed',405,{Allow:'GET'});
    try{
      const url=new URL(req.url),token=url.searchParams.get('token');
      if(!tokenValid(token))return plain('Lien invalide',400);
      const entitlements=store('ebook-entitlements',{consistency:'strong'});
      const books=store('ebooks-private');let pdf=null,bookKey='';
      for(let attempt=0;attempt<8;attempt++){
        const record=await entitlements.getWithMetadata(token,{type:'json'}),e=record?.data;
        if(!e)return plain('Lien introuvable ou déjà expiré',404);
        if(!validEdition(e.book,e.lang)||!Number.isFinite(e.expiresAt)||!Number.isSafeInteger(e.downloads)||e.downloads<0||!Number.isSafeInteger(e.maxDownloads)||e.maxDownloads<1)return plain('Lien invalide',400);
        if(clock()>=e.expiresAt)return plain('Ce lien de téléchargement a expiré',410);
        if(e.downloads>=e.maxDownloads)return plain('La limite de téléchargements est atteinte',410);
        const key=`${e.book}/${e.lang}.pdf`;
        if(pdf===null||key!==bookKey){pdf=await books.get(key,{type:'arrayBuffer'});bookKey=key;}
        if(!pdf)return plain('Le livre n’est pas encore disponible',503);
        // Compare-and-swap is required: five allowed downloads cannot become
        // unlimited via concurrent requests or reset after another request.
        const saved=await entitlements.setJSON(token,{...e,downloads:e.downloads+1},{onlyIfMatch:record.etag});
        if(!saved?.modified)continue;
        const filename=filenames[e.book]?.[e.lang]||'bawaba-book.pdf';
        const inline=url.searchParams.get('mode')==='inline';
        return new Response(pdf,{status:200,headers:{...privateHeaders,'Content-Type':'application/pdf','Content-Disposition':`${inline?'inline':'attachment'}; filename="${filename}"`}});
      }
      return plain('Téléchargement momentanément indisponible. Réessayez.',409);
    }catch{return plain('Erreur de téléchargement',500)}
  };
}
export default createHandler();
