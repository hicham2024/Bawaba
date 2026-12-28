import { getStore } from '@netlify/blobs';
import {resolvePayment} from '../lib/payments.mjs';
import {boundedJson,requireSameOrigin,ownsCheckout,orderIDValid,limitRequest,json,plain,requestFailure} from '../lib/request-security.mjs';
export function createHandler({store=getStore,resolve=resolvePayment,clock=()=>Date.now(),env=process.env}={}){
  return async(req,context={})=>{
    if(req.method!=='POST')return plain('Method not allowed',405,{Allow:'POST'});
    try{
      requireSameOrigin(req);
      const {orderID}=await boundedJson(req);
      if(!orderIDValid(orderID))return json({error:'Invalid order ID'},400);
      const db=store('paypal-entitlements',{consistency:'strong'});
      if(!await ownsCheckout(req,db,orderID,clock()))return json({error:'Order verification requires the original checkout browser.'},403);
      const limitSecret=env.PAYPAL_CLIENT_SECRET||env.PAYPAL_SANDBOX_CLIENT_SECRET;
      await limitRequest(db,{scope:'paypal-poll',identity:orderID,secret:limitSecret,limit:80,windowMs:60000,now:clock()});
      await limitRequest(db,{scope:'paypal-poll-ip',identity:context.ip,secret:limitSecret,limit:160,windowMs:60000,now:clock()});
      return json(await resolve(orderID,true));
    }catch(error){return requestFailure(error,'Unable to confirm payment. Please retry.',502)}
  };
}
export default createHandler();
