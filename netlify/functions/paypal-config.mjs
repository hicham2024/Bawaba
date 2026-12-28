import {json,plain} from '../lib/request-security.mjs';
export default async req=>{
  if(req.method!=='GET')return plain('Method not allowed',405,{Allow:'GET'});
  const clientId=process.env.PAYPAL_CLIENT_ID||'';
  const secret=process.env.PAYPAL_CLIENT_SECRET||'';
  const live=process.env.PAYPAL_ENV==='live';
  return json({clientId:live?clientId:'',environment:'live',configured:Boolean(live&&clientId&&secret),bancontact:true});
};
