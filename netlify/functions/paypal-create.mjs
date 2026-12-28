import { getStore } from '@netlify/blobs';
import {PRODUCTS,validEdition,accessToken} from '../lib/payments.mjs';
import {boundedJson,requireSameOrigin,createCheckoutAccess,limitRequest,json,plain,requestFailure,orderIDValid} from '../lib/request-security.mjs';

export function createHandler({store=getStore,tokenProvider=accessToken,env=process.env,clock=()=>Date.now()}={}) {
  return async(req,context={})=>{
    if(req.method!=='POST')return plain('Method not allowed',405,{Allow:'POST'});
    try{
      requireSameOrigin(req);
      const {book='almoravides',lang}=await boundedJson(req);
      if(!validEdition(book,lang))return json({error:'Invalid book selection'},400);
      const privateStore=store('paypal-entitlements',{consistency:'strong'});
      await limitRequest(privateStore,{scope:'paypal-create',identity:context.ip,secret:env.PAYPAL_CLIENT_SECRET||env.PAYPAL_SANDBOX_CLIENT_SECRET,limit:8,windowMs:60000,now:clock()});
      const product=PRODUCTS[book];
      if(!product.manualDelivery){const key=`${book}/${lang}.pdf`;const {blobs}=await store('ebooks-private').list({prefix:key});if(!blobs.some(blob=>blob.key===key))return json({error:'This edition is not available yet'},409)}
      const {api,token}=await tokenProvider();
      // A host-bound browser proof must stay on the origin which initiated payment.
      const origin=new URL(req.url).origin;
      const configured=env.URL?new URL(env.URL).origin:origin;
      const base=configured===origin?configured:origin;
      const checkout=book==='almoravides-research'?'acheter-recherche.html':'acheter.html';
      const checkoutUrl=`${base}/${checkout}?book=${encodeURIComponent(book)}&lang=${encodeURIComponent(lang)}`;
      const requestID=crypto.randomUUID();
      const r=await fetch(`${api}/v2/checkout/orders`,{method:'POST',headers:{Authorization:`Bearer ${token}`,'Content-Type':'application/json','PayPal-Request-Id':requestID},body:JSON.stringify({intent:'CAPTURE',purchase_units:[{custom_id:`${book}:${lang}`,invoice_id:`BAW-${clock()}-${requestID.slice(0,8)}`,description:`Bawaba - ${product.title} (${lang})`,amount:{currency_code:product.currency,value:product.price}}],application_context:{shipping_preference:'NO_SHIPPING',return_url:`${checkoutUrl}&payment=approved`,cancel_url:`${checkoutUrl}&payment=cancelled`,user_action:'PAY_NOW'}})});
      const data=await r.json();if(!r.ok||!orderIDValid(data.id))return json({error:'PayPal order creation failed'},502);
      const approveUrl=data.links?.find(link=>link.rel==='approve'||link.rel==='payer-action')?.href;
      if(typeof approveUrl!=='string'||!/^https:\/\/(?:www\.)?(?:sandbox\.)?paypal\.com(?:\/|$)/i.test(approveUrl))return json({error:'PayPal order creation failed'},502);
      const cookie=await createCheckoutAccess(privateStore,data.id,clock());
      return json({id:data.id,approveUrl,amount:product.price,currency:product.currency,manualDelivery:product.manualDelivery},200,{'Set-Cookie':cookie});
    }catch(error){return requestFailure(error,'Unable to create payment. Please retry.',502)}
  };
}
export default createHandler();
