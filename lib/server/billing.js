const { sql } = require("./db");
async function fulfill(reference,payload){
 const orders=await sql`SELECT o.id,o.user_id,o.amount_minor,o.currency,o.status,c.item_type,c.sku,c.duration_days FROM public.billing_orders o JOIN public.billing_catalog c ON c.sku=o.sku WHERE o.provider_reference=${reference} LIMIT 1`;
 if(!orders.length)return {ok:false,reason:"Order not found."};
 const o=orders[0];
 if(Number(payload.amount)!==Number(o.amount_minor)||payload.currency!==o.currency||payload.reference!==reference)return {ok:false,reason:"Payment details do not match the order."};
 if(o.status==="success")return {ok:true,alreadyProcessed:true};
 const safePayload={status:payload.status,reference:payload.reference,amount:payload.amount,currency:payload.currency,paid_at:payload.paid_at||null,channel:payload.channel||null};
 const changed=await sql`UPDATE public.billing_orders SET status='success',paid_at=COALESCE(paid_at,now()),provider_payload=${JSON.stringify(safePayload)}::jsonb WHERE id=${o.id} AND status='pending' RETURNING id`;
 if(!changed.length)return {ok:true,alreadyProcessed:true};
 const entitlement=o.item_type==="premium_subscription"?"premium":"cosmetic:"+o.sku;
 await sql`INSERT INTO public.user_entitlements(user_id,entitlement,source_order_id,starts_at,ends_at,metadata)
 VALUES(${o.user_id},${entitlement},${o.id},now(),now()+make_interval(days=>${Number(o.duration_days)}),jsonb_build_object('sku',${o.sku}))
 ON CONFLICT(source_order_id,entitlement) DO NOTHING`;
 return {ok:true,entitlement};
}
module.exports={fulfill};