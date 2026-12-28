import {getStore} from '@netlify/blobs';
import {notifyPaidOrder} from '../lib/payments.mjs';
export const config={schedule:'*/10 * * * *'};
// The only mutable metadata we remove here is the short-lived checkout proof or
// window-specific rate counter created by this release. Orders, ebooks, and
// existing entitlements are never deleted or changed by cleanup.
export async function purgeExpiredMetadata(store=getStore,now=Date.now()){
  const targets=[['paypal-entitlements','checkout:'],['paypal-entitlements','rate:'],['bank-transfer-orders','rate:'],['wero-requests','rate:']];
  for(const [name,prefix] of targets){
    const db=store(name,{consistency:'strong'});let removed=0;
    try{
      scan:for await(const page of db.list({prefix,paginate:true})){
        for(const blob of page.blobs){
          const data=await db.get(blob.key,{type:'json'});
          if(data&&Number.isFinite(data.expiresAt)&&data.expiresAt<=now){await db.delete(blob.key);if(++removed>=100)break scan;}
        }
      }
    }catch{console.error('Temporary security metadata cleanup failed')}
  }
}
export default async()=>{
  try{
    const store=getStore('payment-notifications',{consistency:'strong'});
    let count=0;
    scan:for await(const page of store.list({prefix:'paid:',paginate:true})){
      for(const blob of page.blobs){
        const entry=await store.get(blob.key,{type:'json'});
        if(entry?.status==='pending'){await notifyPaidOrder(entry.order);if(++count>=50)break scan;}
      }
    }
  }finally{await purgeExpiredMetadata()}
};
